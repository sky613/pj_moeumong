import { AppDatabase, Row } from '../../../core/database/appDatabase';
import { dateIn, nowStamp } from '../../../core/time';
import { uuidv7 } from '../../../core/uuid';
import { addDays, CycleEngine, DateKey, sameSchedule } from '../domain/cycleEngine';
import {
  accepts,
  AlertSettings,
  contains,
  Cycle,
  EntryKind,
  Goal,
  GoalInput,
  Profile,
  SavingsRecord,
  SavingsSnapshot,
  toCycle,
  toGoal,
  toProfile,
  toRecord,
} from '../domain/savings';

/** An error whose message can be shown to the user as is. */
export class UserError extends Error {}

export type RewardRules = {
  version: number;
  xp_per_cycle: Record<string, number>;
  stage_thresholds: Record<string, number>;
  grace_days: Record<string, number>;
};

export class SavingsRepository {
  constructor(
    readonly db: AppDatabase,
    readonly engine: CycleEngine,
  ) {}

  private async profile(): Promise<Profile | null> {
    const [row] = await this.db.rows('SELECT * FROM profiles');
    return row ? toProfile(row) : null;
  }

  private async goal(): Promise<Goal | null> {
    const [row] = await this.db.rows("SELECT * FROM savings_goals WHERE status IN ('active','paused') LIMIT 1");
    return row ? toGoal(row) : null;
  }

  private async cycles(): Promise<Cycle[]> {
    return (await this.db.rows('SELECT * FROM contribution_cycles ORDER BY scheduled_date, created_at')).map(toCycle);
  }

  private async records(): Promise<SavingsRecord[]> {
    return (
      await this.db.rows(
        'SELECT * FROM savings_records WHERE deleted_at IS NULL ORDER BY contribution_date DESC, id DESC',
      )
    ).map(toRecord);
  }

  private async today(): Promise<DateKey> {
    return dateIn((await this.profile())!.timezone);
  }

  private mark(entity: string, id: string, operation = 'upsert') {
    return this.db.write('INSERT INTO outbox(entity, entity_id, operation, created_at) VALUES (?, ?, ?, ?)', [
      entity,
      id,
      operation,
      nowStamp(),
    ]);
  }

  storeRules(rules: RewardRules) {
    return this.db.write('INSERT OR IGNORE INTO reward_rules VALUES (?, ?, ?, ?, ?)', [
      rules.version,
      JSON.stringify(rules.xp_per_cycle),
      JSON.stringify(rules.stage_thresholds),
      JSON.stringify(rules.grace_days),
      nowStamp(),
    ]);
  }

  onboard(args: {
    name: string;
    timezone: string;
    input: GoalInput;
    alerts: AlertSettings;
    investmentNotice: boolean;
  }) {
    return this.db.transaction(async () => {
      if (await this.profile()) return;
      const now = nowStamp();
      await this.db.write(
        `INSERT INTO profiles
        (id,nickname,timezone,investment_notice,onboarding_completed_at,created_at,updated_at)
        VALUES ('local',?,?,?,?,?,?)`,
        [args.name, args.timezone, args.investmentNotice ? 1 : 0, now, now, now],
      );
      await this.mark('profiles', 'local');
      const petId = uuidv7();
      await this.db.write('INSERT INTO pets(id,name,created_at,updated_at) VALUES (?,?,?,?)', [petId, args.name, now, now]);
      await this.mark('pets', petId);
      const roomId = uuidv7();
      await this.db.write('INSERT INTO rooms(id,created_at,updated_at) VALUES (?,?,?)', [roomId, now, now]);
      await this.mark('rooms', roomId);
      await this.insertGoal(args.input, dateIn(args.timezone));
      await this.writeAlerts(args.alerts);
    });
  }

  private async insertGoal(input: GoalInput, today: DateKey) {
    const id = uuidv7();
    await this.db.write(
      `INSERT INTO savings_goals
      (id,title,category,target_amount,contribution_amount,frequency,weekday,month_day,
        start_date,next_start_date,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,'active',?,?)`,
      [
        id,
        input.title,
        input.category,
        input.target,
        input.amount,
        input.schedule.frequency,
        input.schedule.weekday,
        input.schedule.monthDay,
        today,
        today,
        nowStamp(),
        nowStamp(),
      ],
    );
    await this.mark('savings_goals', id);
  }

  saveGoal(input: GoalInput, replace = false) {
    return this.db.transaction(async () => {
      const today = await this.today();
      const goal = await this.goal();
      if (replace && goal) await this.end(goal, today);
      if (!goal || replace) {
        await this.insertGoal(input, today);
        return;
      }
      await this.maintain(goal, today);
      if (!sameSchedule(goal.schedule, input.schedule) || goal.amount !== input.amount) {
        await this.removeFuture(goal.id, today);
      }
      await this.db.write(
        `UPDATE savings_goals SET title=?, category=?, target_amount=?,
        contribution_amount=?, frequency=?, weekday=?, month_day=?,
        target_celebrated=CASE WHEN target_amount IS ? THEN target_celebrated ELSE 0 END,
        updated_at=? WHERE id=?`,
        [
          input.title,
          input.category,
          input.target,
          input.amount,
          input.schedule.frequency,
          input.schedule.weekday,
          input.schedule.monthDay,
          input.target,
          nowStamp(),
          goal.id,
        ],
      );
      await this.mark('savings_goals', goal.id);
    });
  }

  private async removeFuture(goalId: string, today: DateKey) {
    const rows = await this.db.rows<{ id: string }>(
      'SELECT id FROM contribution_cycles WHERE goal_id=? AND scheduled_date>?',
      [goalId, today],
    );
    for (const { id } of rows) {
      await this.db.write('DELETE FROM contribution_cycles WHERE id=?', [id]);
      await this.mark('contribution_cycles', id, 'delete');
    }
  }

  private async end(goal: Goal, today: DateKey) {
    await this.maintain(goal, today);
    await this.removeFuture(goal.id, today);
    await this.db.write("UPDATE savings_goals SET status='ended',end_date=?,updated_at=? WHERE id=?", [
      today,
      nowStamp(),
      goal.id,
    ]);
    await this.mark('savings_goals', goal.id);
  }

  endGoal() {
    return this.db.transaction(async () => {
      const goal = await this.goal();
      if (goal) await this.end(goal, await this.today());
    });
  }

  setPaused(paused: boolean) {
    return this.db.transaction(async () => {
      const goal = await this.goal();
      if (!goal || goal.active !== paused) return;
      const today = await this.today();
      if (paused) {
        await this.maintain(goal, today);
        await this.removeFuture(goal.id, today);
      }
      const nextStart = paused ? goal.nextStart : this.engine.onOrAfter(today, goal.schedule);
      await this.db.write(
        `UPDATE savings_goals SET status=?, paused_at=?, next_start_date=?,
        updated_at=? WHERE id=?`,
        [paused ? 'paused' : 'active', paused ? nowStamp() : null, nextStart, nowStamp(), goal.id],
      );
      await this.mark('savings_goals', goal.id);
    });
  }

  acknowledgeTarget() {
    return this.db.transaction(async () => {
      const goal = await this.goal();
      if (!goal) return;
      await this.db.write('UPDATE savings_goals SET target_celebrated=1, updated_at=? WHERE id=?', [nowStamp(), goal.id]);
      await this.mark('savings_goals', goal.id);
    });
  }

  acknowledgeInvestment() {
    return this.db.transaction(async () => {
      await this.db.write("UPDATE profiles SET investment_notice=1,updated_at=? WHERE id='local'", [nowStamp()]);
      await this.mark('profiles', 'local');
    });
  }

  updateProfile(changes: { name?: string; sound?: boolean; haptic?: boolean; reduceMotion?: boolean }) {
    const flag = (value?: boolean) => (value == null ? null : value ? 1 : 0);
    return this.db.transaction(async () => {
      await this.db.write(
        `UPDATE profiles SET nickname=COALESCE(?,nickname),
        sound_enabled=COALESCE(?,sound_enabled), haptic_enabled=COALESCE(?,haptic_enabled),
        reduce_motion=COALESCE(?,reduce_motion), updated_at=? WHERE id='local'`,
        [changes.name ?? null, flag(changes.sound), flag(changes.haptic), flag(changes.reduceMotion), nowStamp()],
      );
      if (changes.name != null) {
        await this.db.write('UPDATE pets SET name=?, updated_at=?', [changes.name, nowStamp()]);
        const [pet] = await this.db.rows<{ id: string }>('SELECT id FROM pets');
        if (pet) await this.mark('pets', pet.id);
      }
      await this.mark('profiles', 'local');
    });
  }

  clearDevice() {
    return this.db.transaction(async () => {
      for (const table of [
        'savings_records',
        'contribution_cycles',
        'savings_goals',
        'notification_settings',
        'reward_logs',
        'purchases',
        'user_inventory',
        'room_placements',
        'pets',
        'rooms',
        'outbox',
        'profiles',
      ]) {
        await this.db.write(`DELETE FROM ${table}`);
      }
    });
  }

  saveAlerts(alerts: AlertSettings) {
    return this.db.transaction(() => this.writeAlerts(alerts));
  }

  private async writeAlerts(alerts: AlertSettings) {
    const time = `${String(alerts.hour).padStart(2, '0')}:${String(alerts.minute).padStart(2, '0')}`;
    const entries: [string, boolean][] = [
      ['due', alerts.due],
      ['reminder', alerts.reminder],
      ['welcome', alerts.welcome],
    ];
    for (const [type, enabled] of entries) {
      const [existing] = await this.db.rows<{ id: string }>(
        'SELECT id FROM notification_settings WHERE notification_type=?',
        [type],
      );
      const id = existing?.id ?? uuidv7();
      await this.db.write(
        `INSERT INTO notification_settings (id,notification_type,enabled,scheduled_time,updated_at)
        VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled,
        scheduled_time=excluded.scheduled_time,updated_at=excluded.updated_at`,
        [id, type, enabled ? 1 : 0, type === 'due' ? time : null, nowStamp()],
      );
      await this.mark('notification_settings', id);
    }
  }

  private async alerts(): Promise<AlertSettings> {
    const settings = new Map<string, Row>();
    for (const row of await this.db.rows('SELECT * FROM notification_settings')) {
      settings.set(row.notification_type as string, row);
    }
    const [hour, minute] = ((settings.get('due')?.scheduled_time as string | null) ?? '20:00').split(':').map(Number);
    const enabled = (type: string) => settings.get(type)?.enabled !== 0;
    return { hour, minute, due: enabled('due'), reminder: enabled('reminder'), welcome: enabled('welcome') };
  }

  refresh(deviceZone: string): Promise<SavingsSnapshot> {
    return this.db.transaction(async () => {
      let profile = await this.profile();
      const goal = await this.goal();
      if (profile) {
        await this.updateTimezone(profile, goal, deviceZone);
        profile = (await this.profile())!;
      }
      const today = dateIn(profile?.timezone ?? deviceZone);
      if (goal) await this.maintain(goal, today);
      const due = await this.db.rows<{ id: string }>(
        `SELECT id FROM contribution_cycles WHERE
        status IN ('scheduled','partial') AND grace_end_date<=?`,
        [today],
      );
      for (const { id } of due) await this.recalculate(id, today);
      const [target] = goal
        ? await this.db.rows<{ target_celebrated: number }>('SELECT target_celebrated FROM savings_goals WHERE id=?', [
            goal.id,
          ])
        : [];
      return {
        profile,
        goal,
        today,
        cycles: await this.cycles(),
        records: await this.records(),
        alerts: await this.alerts(),
        targetCelebrated: target?.target_celebrated === 1,
      };
    });
  }

  private async updateTimezone(profile: Profile, goal: Goal | null, deviceZone: string) {
    if (profile.timezone === deviceZone && profile.pendingTimezone == null) return;
    const today = dateIn(profile.timezone);
    const current = (await this.cycles()).find((cycle) => cycle.goalId === goal?.id && contains(cycle, today));
    const effective = profile.pendingTimezone === deviceZone ? profile.timezoneEffective : (current?.end ?? null);
    const apply = deviceZone === profile.timezone || effective == null || today >= effective;
    const pending = apply ? null : deviceZone;
    if (pending === profile.pendingTimezone && (apply ? deviceZone : profile.timezone) === profile.timezone) return;
    await this.db.write(
      `UPDATE profiles SET timezone=?, pending_timezone=?,
      timezone_effective_date=?, updated_at=? WHERE id='local'`,
      [apply ? deviceZone : profile.timezone, pending, pending == null ? null : effective, nowStamp()],
    );
    await this.mark('profiles', 'local');
  }

  private async maintain(goal: Goal, today: DateKey) {
    if (!goal.active) return;
    const cycles = (await this.cycles()).filter((cycle) => cycle.goalId === goal.id);
    const lastStarted = cycles.filter((cycle) => cycle.start <= today).at(-1);
    let next = lastStarted?.end ?? goal.nextStart;
    if (next < goal.nextStart) next = goal.nextStart;
    while (next <= today) {
      await this.insertCycle(goal, next, today);
      next = this.engine.next(next, goal.schedule);
    }
    await this.insertCycle(goal, next, today);
  }

  private async insertCycle(goal: Goal, start: DateKey, today: DateKey) {
    const existing = await this.db.rows('SELECT id FROM contribution_cycles WHERE goal_id=? AND scheduled_date=?', [
      goal.id,
      start,
    ]);
    if (existing.length > 0) return;
    const end = this.engine.next(start, goal.schedule);
    const grace = this.engine.graceEnd(end, goal.schedule.frequency);
    const id = uuidv7();
    await this.db.write(
      `INSERT INTO contribution_cycles
      (id,goal_id,scheduled_date,window_end_date,grace_end_date,expected_amount,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`,
      [id, goal.id, start, end, grace, goal.amount, today < grace ? 'scheduled' : 'missed', nowStamp(), nowStamp()],
    );
    await this.mark('contribution_cycles', id);
  }

  saveRecord(args: {
    id: string;
    key: string;
    date: DateKey;
    amount: number;
    kind: EntryKind;
    memo: string;
    previous?: SavingsRecord;
  }) {
    const { id, key, date, amount, kind, memo, previous } = args;
    return this.db.transaction(async () => {
      const today = await this.today();
      const goal = await this.goal();
      if (amount <= 0 || date > today || (!goal && !previous)) {
        throw new UserError('금액, 날짜, 또는 목표를 확인해 주세요.');
      }
      if (
        !previous &&
        (await this.db.rows('SELECT id FROM savings_records WHERE id=? OR idempotency_key=?', [id, key])).length > 0
      ) {
        return;
      }
      if (goal) await this.maintain(goal, today);
      const goalId = previous?.goalId ?? goal!.id;
      const matching = (await this.cycles())
        .filter((cycle) => cycle.goalId === goalId && accepts(cycle, date, today))
        .at(-1);
      const oldest = addDays(today, -this.engine.graceDays[goal?.schedule.frequency ?? 'monthly']);
      if (date !== previous?.date && !matching && date < oldest) {
        throw new UserError('기록할 수 있는 기간을 벗어났어요.');
      }
      const cycleId =
        date === previous?.date
          ? previous.cycleId
          : goal?.active === true || previous
            ? (matching?.id ?? null)
            : null;
      if (!previous) {
        await this.db.write(
          `INSERT INTO savings_records
          (id,goal_id,cycle_id,amount,category,contribution_date,memo,idempotency_key,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?)`,
          [id, goalId, cycleId, amount, kind, date, memo || null, key, nowStamp(), nowStamp()],
        );
      } else {
        await this.db.write(
          `UPDATE savings_records SET cycle_id=?,amount=?,category=?,
          contribution_date=?,memo=?,updated_at=? WHERE id=? AND deleted_at IS NULL`,
          [cycleId, amount, kind, date, memo || null, nowStamp(), id],
        );
      }
      await this.mark('savings_records', id);
      for (const affected of new Set([previous?.cycleId, cycleId])) {
        if (affected) await this.recalculate(affected, today);
      }
    });
  }

  deleteRecord(record: SavingsRecord) {
    return this.db.transaction(async () => {
      const today = await this.today();
      await this.db.write('UPDATE savings_records SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL', [
        nowStamp(),
        nowStamp(),
        record.id,
      ]);
      await this.mark('savings_records', record.id, 'delete');
      if (record.cycleId) await this.recalculate(record.cycleId, today);
    });
  }

  skip(id: string) {
    return this.db.transaction(async () => {
      const today = await this.today();
      const cycle = (await this.cycles()).find((item) => item.id === id);
      if (
        (await this.goal())?.active !== true ||
        !cycle ||
        !contains(cycle, today) ||
        !['scheduled', 'partial'].includes(cycle.status)
      ) {
        return;
      }
      await this.db.write("UPDATE contribution_cycles SET status='skipped',updated_at=? WHERE id=?", [nowStamp(), id]);
      await this.mark('contribution_cycles', id);
    });
  }

  private async recalculate(id: string, today: DateKey) {
    const [row] = await this.db.rows('SELECT * FROM contribution_cycles WHERE id=?', [id]);
    const cycle = toCycle(row);
    const [{ total }] = await this.db.rows<{ total: number }>(
      `SELECT COALESCE(SUM(amount),0) AS total
      FROM savings_records WHERE cycle_id=? AND deleted_at IS NULL`,
      [id],
    );
    const status = this.engine.status({
      actual: total,
      expected: cycle.expected,
      today,
      graceEnd: cycle.graceEnd,
      skipped: cycle.status === 'skipped',
    });
    if (total === cycle.actual && status === cycle.status) return;
    const achieved = status === 'achieved' ? nowStamp() : null;
    await this.db.write(
      `UPDATE contribution_cycles SET actual_amount=?, status=?,
      first_achieved_at=COALESCE(first_achieved_at,?), completed_at=?, updated_at=? WHERE id=?`,
      [total, status, achieved, achieved, nowStamp(), id],
    );
    await this.mark('contribution_cycles', id);
  }
}
