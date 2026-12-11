import type { Row } from '../../../core/database/appDatabase';
import { CycleStatus, DateKey, Frequency, Schedule } from './cycleEngine';

export type EntryKind = 'saving' | 'investing';
export const entryKinds: EntryKind[] = ['saving', 'investing'];
export const entryKindLabels: Record<EntryKind, string> = { saving: '저축', investing: '투자' };

export const investmentCategory = '주식 및 ETF 투자';
export const goalCategories = ['시드머니', investmentCategory, '비상금', '여행', '내 집 마련', '결혼', '직접 입력'];
export const weekdays = ['월', '화', '수', '목', '금', '토', '일'];

export type GoalInput = {
  title: string;
  category: string;
  amount: number;
  target: number | null;
  schedule: Schedule;
};

export type Profile = {
  name: string;
  timezone: string;
  pendingTimezone: string | null;
  timezoneEffective: DateKey | null;
  investmentNotice: boolean;
  sound: boolean;
  haptic: boolean;
  reduceMotion: boolean;
};

export type Goal = {
  id: string;
  title: string;
  category: string;
  status: string;
  amount: number;
  target: number | null;
  start: DateKey;
  nextStart: DateKey;
  schedule: Schedule;
  active: boolean;
  defaultKind: EntryKind;
};

export type Cycle = {
  id: string;
  goalId: string;
  start: DateKey;
  end: DateKey;
  graceEnd: DateKey;
  expected: number;
  actual: number;
  status: CycleStatus;
};

export type SavingsRecord = {
  id: string;
  goalId: string;
  cycleId: string | null;
  amount: number;
  date: DateKey;
  kind: EntryKind;
  memo: string;
};

export type AlertSettings = {
  hour: number;
  minute: number;
  due: boolean;
  reminder: boolean;
  welcome: boolean;
};

export const defaultAlerts: AlertSettings = { hour: 20, minute: 0, due: true, reminder: true, welcome: true };

export type SavingsSnapshot = {
  profile: Profile | null;
  goal: Goal | null;
  cycles: Cycle[];
  records: SavingsRecord[];
  today: DateKey;
  alerts: AlertSettings;
  targetCelebrated: boolean;
};

const date = (value: Row[string]): DateKey | null => (value == null ? null : String(value).slice(0, 10));

export const toProfile = (row: Row): Profile => ({
  name: row.nickname as string,
  timezone: row.timezone as string,
  pendingTimezone: (row.pending_timezone as string | null) ?? null,
  timezoneEffective: date(row.timezone_effective_date),
  investmentNotice: row.investment_notice === 1,
  sound: row.sound_enabled === 1,
  haptic: row.haptic_enabled === 1,
  reduceMotion: row.reduce_motion === 1,
});

export const toGoal = (row: Row): Goal => {
  const category = row.category as string;
  const status = row.status as string;
  return {
    id: row.id as string,
    title: row.title as string,
    category,
    status,
    amount: row.contribution_amount as number,
    target: (row.target_amount as number | null) ?? null,
    start: date(row.start_date)!,
    nextStart: date(row.next_start_date)!,
    schedule: {
      frequency: row.frequency as Frequency,
      weekday: (row.weekday as number | null) ?? null,
      monthDay: (row.month_day as number | null) ?? null,
    },
    active: status === 'active',
    defaultKind: category === investmentCategory ? 'investing' : 'saving',
  };
};

export const toCycle = (row: Row): Cycle => ({
  id: row.id as string,
  goalId: row.goal_id as string,
  start: date(row.scheduled_date)!,
  end: date(row.window_end_date)!,
  graceEnd: date(row.grace_end_date)!,
  expected: row.expected_amount as number,
  actual: row.actual_amount as number,
  status: row.status as CycleStatus,
});

export const toRecord = (row: Row): SavingsRecord => ({
  id: row.id as string,
  goalId: row.goal_id as string,
  cycleId: (row.cycle_id as string | null) ?? null,
  amount: row.amount as number,
  date: date(row.contribution_date)!,
  kind: row.category as EntryKind,
  memo: (row.memo as string | null) ?? '',
});

export const remaining = (cycle: Cycle) => (cycle.actual < cycle.expected ? cycle.expected - cycle.actual : 0);
export const contains = (cycle: Cycle, day: DateKey) => day >= cycle.start && day < cycle.end;
export const accepts = (cycle: Cycle, day: DateKey, today: DateKey) =>
  contains(cycle, day) && today < cycle.graceEnd && cycle.status !== 'skipped' && cycle.status !== 'missed';

export const currentCycle = (data: SavingsSnapshot) =>
  data.cycles.find((cycle) => cycle.goalId === data.goal?.id && contains(cycle, data.today)) ?? null;
export const nextCycle = (data: SavingsSnapshot) =>
  data.cycles.find((cycle) => cycle.goalId === data.goal?.id && cycle.start > data.today) ?? null;
export const totalAmount = (data: SavingsSnapshot) => data.records.reduce((sum, record) => sum + record.amount, 0);
export const goalTotal = (data: SavingsSnapshot) =>
  data.records.filter((record) => record.goalId === data.goal?.id).reduce((sum, record) => sum + record.amount, 0);
export const targetReached = (data: SavingsSnapshot) =>
  data.goal?.target != null && goalTotal(data) >= data.goal.target;
export const achievedCount = (data: SavingsSnapshot) => data.cycles.filter((cycle) => cycle.status === 'achieved').length;
export function streak(data: SavingsSnapshot) {
  let count = 0;
  for (let i = data.cycles.length - 1; i >= 0; i--) {
    const cycle = data.cycles[i];
    if (cycle.status === 'missed') break;
    if (cycle.status === 'achieved') count++;
  }
  return count;
}
