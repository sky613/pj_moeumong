import { openDatabaseAsync, SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';

export type Row = Record<string, SQLiteBindValue>;

const schemaVersion = 1;

export class AppDatabase {
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(private readonly db: SQLiteDatabase) {}

  static async open(): Promise<AppDatabase> {
    const db = await openDatabaseAsync('moeumong.sqlite');
    await db.execAsync('PRAGMA foreign_keys = ON');
    const version = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
    if (version < schemaVersion) {
      await db.withTransactionAsync(async () => {
        for (const statement of schema) await db.execAsync(statement);
        await db.execAsync(`PRAGMA user_version = ${schemaVersion}`);
      });
    }
    return new AppDatabase(db);
  }

  rows<T = Row>(sql: string, args: SQLiteBindValue[] = []): Promise<T[]> {
    return this.db.getAllAsync<T>(sql, args);
  }

  async write(sql: string, args: SQLiteBindValue[] = []): Promise<void> {
    await this.db.runAsync(sql, args);
  }

  /** Runs transactions one after another; do not nest calls. */
  transaction<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      let result!: T;
      await this.db.withTransactionAsync(async () => {
        result = await task();
      });
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}

const schema = [
  `CREATE TABLE profiles (
    id TEXT PRIMARY KEY CHECK(id = 'local'),
    nickname TEXT NOT NULL, timezone TEXT NOT NULL, locale TEXT NOT NULL DEFAULT 'ko-KR',
    pending_timezone TEXT, timezone_effective_date TEXT,
    investment_notice INTEGER NOT NULL DEFAULT 0,
    sound_enabled INTEGER NOT NULL DEFAULT 1, haptic_enabled INTEGER NOT NULL DEFAULT 1,
    reduce_motion INTEGER NOT NULL DEFAULT 0, onboarding_completed_at TEXT NOT NULL,
    last_active_date TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE savings_goals (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL DEFAULT 'local' REFERENCES profiles(id),
    title TEXT NOT NULL, category TEXT NOT NULL,
    target_amount INTEGER CHECK(target_amount > 0),
    contribution_amount INTEGER NOT NULL CHECK(contribution_amount > 0),
    frequency TEXT NOT NULL, weekday INTEGER, month_day INTEGER,
    start_date TEXT NOT NULL, end_date TEXT, next_start_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('active','paused','completed','ended')),
    paused_at TEXT, target_celebrated INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    CHECK((frequency = 'daily' AND weekday IS NULL AND month_day IS NULL)
      OR (frequency = 'weekly' AND weekday IS NOT NULL AND weekday BETWEEN 1 AND 7 AND month_day IS NULL)
      OR (frequency = 'monthly' AND month_day IS NOT NULL AND month_day BETWEEN 1 AND 31 AND weekday IS NULL))
  )`,
  `CREATE UNIQUE INDEX one_open_goal ON savings_goals(user_id) WHERE status IN ('active', 'paused')`,
  `CREATE TABLE contribution_cycles (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL DEFAULT 'local' REFERENCES profiles(id),
    goal_id TEXT NOT NULL REFERENCES savings_goals(id),
    scheduled_date TEXT NOT NULL, window_end_date TEXT NOT NULL, grace_end_date TEXT NOT NULL,
    expected_amount INTEGER NOT NULL CHECK(expected_amount > 0),
    actual_amount INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK(status IN ('scheduled','partial','achieved','skipped','missed')),
    first_achieved_at TEXT, completed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    CHECK(scheduled_date < window_end_date AND window_end_date < grace_end_date),
    UNIQUE(goal_id, scheduled_date)
  )`,
  `CREATE TABLE savings_records (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL DEFAULT 'local' REFERENCES profiles(id),
    goal_id TEXT NOT NULL REFERENCES savings_goals(id),
    cycle_id TEXT REFERENCES contribution_cycles(id),
    amount INTEGER NOT NULL CHECK(amount > 0), category TEXT NOT NULL CHECK(category IN ('saving','investing')),
    contribution_date TEXT NOT NULL, memo TEXT, idempotency_key TEXT NOT NULL,
    deleted_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    UNIQUE(user_id, idempotency_key)
  )`,
  `CREATE INDEX records_by_cycle ON savings_records(cycle_id, deleted_at)`,
  `CREATE TABLE notification_settings (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL DEFAULT 'local' REFERENCES profiles(id),
    notification_type TEXT NOT NULL, enabled INTEGER NOT NULL, scheduled_time TEXT,
    updated_at TEXT NOT NULL, UNIQUE(user_id, notification_type)
  )`,
  `CREATE TABLE pets (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE DEFAULT 'local' REFERENCES profiles(id),
    name TEXT NOT NULL, species TEXT NOT NULL DEFAULT 'mong', experience INTEGER NOT NULL DEFAULT 0,
    evolution_stage INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE rooms (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE DEFAULT 'local' REFERENCES profiles(id),
    room_type TEXT NOT NULL DEFAULT 'small', wallpaper_id TEXT, flooring_id TEXT,
    expansion_stage INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE items (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
    mount TEXT NOT NULL CHECK(mount IN ('floor','wall','surface')),
    layer TEXT NOT NULL CHECK(layer IN ('rug','furniture','wall','surface')),
    tile_width INTEGER NOT NULL CHECK(tile_width > 0),
    tile_height INTEGER NOT NULL CHECK(tile_height > 0),
    rotatable INTEGER NOT NULL, asset_path TEXT NOT NULL, rarity TEXT,
    unlock_condition TEXT NOT NULL DEFAULT '{}', is_premium INTEGER NOT NULL DEFAULT 0,
    product_id TEXT, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
  )`,
  `CREATE TABLE user_inventory (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL DEFAULT 'local' REFERENCES profiles(id),
    item_id TEXT NOT NULL REFERENCES items(id), quantity INTEGER NOT NULL CHECK(quantity >= 0),
    status TEXT NOT NULL CHECK(status IN ('active','revoked')),
    acquisition_type TEXT NOT NULL, source_id TEXT, acquired_at TEXT NOT NULL,
    UNIQUE(user_id, item_id)
  )`,
  `CREATE TABLE room_placements (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL DEFAULT 'local' REFERENCES profiles(id),
    room_id TEXT NOT NULL REFERENCES rooms(id), item_id TEXT NOT NULL REFERENCES items(id),
    surface TEXT NOT NULL CHECK(surface IN ('floor','left_wall','right_wall')),
    position_x INTEGER NOT NULL CHECK(position_x >= 0), position_y INTEGER NOT NULL CHECK(position_y >= 0),
    rotation INTEGER NOT NULL CHECK(rotation IN (0,1)), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE reward_logs (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL DEFAULT 'local' REFERENCES profiles(id),
    source_type TEXT NOT NULL, source_id TEXT, reward_type TEXT NOT NULL, reward_value INTEGER NOT NULL,
    idempotency_key TEXT NOT NULL, rules_version INTEGER NOT NULL REFERENCES reward_rules(version),
    created_at TEXT NOT NULL, UNIQUE(user_id, idempotency_key)
  )`,
  `CREATE TABLE purchases (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL DEFAULT 'local' REFERENCES profiles(id),
    product_id TEXT NOT NULL, platform TEXT NOT NULL, purchase_token TEXT NOT NULL UNIQUE,
    order_id TEXT, verification_status TEXT NOT NULL, entitlement_status TEXT NOT NULL,
    acknowledged_at TEXT, revoked_at TEXT, purchased_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`,
  `CREATE TRIGGER pet_stage_only_increases BEFORE UPDATE OF evolution_stage ON pets
    WHEN NEW.evolution_stage < OLD.evolution_stage BEGIN
      SELECT RAISE(ABORT, 'evolution_stage cannot decrease');
    END`,
  `CREATE TABLE outbox (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT,
    entity TEXT NOT NULL, entity_id TEXT NOT NULL, operation TEXT NOT NULL, created_at TEXT NOT NULL
  )`,
  `CREATE TABLE reward_rules (
    version INTEGER PRIMARY KEY, xp_per_cycle TEXT NOT NULL, stage_thresholds TEXT NOT NULL,
    grace_days TEXT NOT NULL, created_at TEXT NOT NULL
  )`,
];
