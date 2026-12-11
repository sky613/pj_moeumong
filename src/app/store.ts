import { createContext, useContext, useSyncExternalStore } from 'react';

import rulesJson from '../../assets/data/reward_rules.json';
import { AppDatabase } from '../core/database/appDatabase';
import { initializeCloud } from '../core/services/cloud';
import { dateIn, deviceTimezone } from '../core/time';
import { uuidv7 } from '../core/uuid';
import { LocalAlerts } from '../features/notifications/data/localAlerts';
import { RewardRules, SavingsRepository } from '../features/savings/data/savingsRepository';
import { CycleEngine, Frequency } from '../features/savings/domain/cycleEngine';
import { SavingsSnapshot } from '../features/savings/domain/savings';

export type StoreState = {
  status: 'loading' | 'error' | 'ready';
  data: SavingsSnapshot | null;
  /** Notification permission; undefined until checked. */
  permission: boolean | undefined;
};

export class SavingsStore {
  private state: StoreState = { status: 'loading', data: null, permission: undefined };
  private listeners = new Set<() => void>();
  private pending: Promise<void> = Promise.resolve();
  private scheduling: Promise<void> = Promise.resolve();

  constructor(
    readonly repository: SavingsRepository,
    readonly alerts: LocalAlerts,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.state;

  private set(changes: Partial<StoreState>) {
    this.state = { ...this.state, ...changes };
    this.listeners.forEach((listener) => listener());
  }

  get data() {
    return this.state.data;
  }

  private schedule(data: SavingsSnapshot) {
    this.scheduling = this.scheduling
      .then(() => this.alerts.refresh(data))
      .catch((error: unknown) => console.warn('Local notification scheduling failed', error));
  }

  async load() {
    this.set({ status: 'loading' });
    try {
      const data = await this.repository.refresh(await deviceTimezone());
      this.set({ status: 'ready', data });
      this.schedule(data);
    } catch (error) {
      console.warn('Could not open local data', error);
      this.set({ status: 'error' });
    }
    void this.checkPermission();
  }

  async checkPermission() {
    try {
      this.set({ permission: await this.alerts.allowed() });
    } catch {
      this.set({ permission: undefined });
    }
  }

  /** Serializes changes, then reloads the stored data. */
  mutate(mutation?: () => Promise<void>): Promise<void> {
    const operation = this.pending.then(async () => {
      if (mutation) await mutation();
      const data = await this.repository.refresh(await deviceTimezone());
      this.set({ status: 'ready', data });
      this.schedule(data);
    });
    this.pending = operation.catch(() => undefined);
    return operation;
  }

  async refreshIfChanged() {
    const profile = this.state.data?.profile;
    if (!profile) return;
    const zone = await deviceTimezone();
    if (zone !== (profile.pendingTimezone ?? profile.timezone) || dateIn(profile.timezone) !== this.state.data!.today) {
      await this.mutate();
    }
  }

  async requestPermission() {
    await this.alerts.requestPermission();
    await this.checkPermission();
    if (this.state.data?.profile) await this.mutate();
  }

  newEntry() {
    return { id: uuidv7(), key: uuidv7() };
  }
}

export async function createStore(): Promise<SavingsStore> {
  const rules = rulesJson as RewardRules;
  const engine = new CycleEngine(rules.grace_days as Record<Frequency, number>);
  const repository = new SavingsRepository(await AppDatabase.open(), engine);
  await repository.storeRules(rules);
  const store = new SavingsStore(repository, new LocalAlerts(engine));
  initializeCloud().catch((error: unknown) => console.warn('Supabase initialization failed', error));
  return store;
}

export const StoreContext = createContext<SavingsStore | null>(null);

export function useStore(): SavingsStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error('Store missing');
  return store;
}

export function useStoreState(): StoreState {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, store.getState);
}

/** The loaded snapshot; screens render only after onboarding, so it is present. */
export function useSavings(): SavingsSnapshot {
  return useStoreState().data!;
}
