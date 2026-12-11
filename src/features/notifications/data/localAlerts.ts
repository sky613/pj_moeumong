import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { zonedTime } from '../../../core/time';
import { addDays, CycleEngine, DateKey } from '../../savings/domain/cycleEngine';
import { currentCycle, SavingsSnapshot } from '../../savings/domain/savings';

type AlertType = 'due' | 'reminder' | 'welcome';
type Repeat = 'daily' | 'weekly';

const channelNames: Record<AlertType, string> = {
  due: '모으기 알림',
  reminder: '미완료 알림',
  welcome: '복귀 알림',
};

const hours = (count: number) => count * 60 * 60 * 1000;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export class LocalAlerts {
  private channels = new Set<string>();

  constructor(readonly engine: CycleEngine) {}

  private async channel(type: AlertType, sound: boolean, haptic: boolean) {
    const id = `moeumong_${type}_${sound ? 'sound' : 'silent'}_${haptic ? 'vibrate' : 'still'}`;
    if (!this.channels.has(id)) {
      await Notifications.setNotificationChannelAsync(id, {
        name: channelNames[type],
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: sound ? 'default' : null,
        enableVibrate: haptic,
      });
      this.channels.add(id);
    }
    return id;
  }

  async allowed(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;
    return (await Notifications.getPermissionsAsync()).granted;
  }

  async requestPermission(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;
    // Android 13+ shows the permission prompt only after a channel exists.
    await this.channel('due', true, true);
    return (await Notifications.requestPermissionsAsync()).granted;
  }

  async refresh(state: SavingsSnapshot): Promise<void> {
    if (Platform.OS !== 'android') return;
    const canNotify = await this.allowed();
    const goal = state.goal;
    if (!goal || !goal.active || !canNotify) {
      await Notifications.cancelAllScheduledNotificationsAsync();
      return;
    }
    const engine = this.engine;
    const profile = state.profile!;
    const now = Date.now();
    const alerts = state.alerts;
    const expectedIds = new Set<string>();
    const cycle = currentCycle(state);
    const direction = goal.schedule.frequency;
    const nominal = engine.onOrAfter(state.today, goal.schedule);
    const currentIsRegular = cycle?.start === nominal;
    const upcomingZone = profile.pendingTimezone ?? profile.timezone;

    const at = (date: DateKey, zone: string) => zonedTime(date, alerts.hour, alerts.minute, zone);

    const schedule = async (date: DateKey, fire: number, type: AlertType, body: string, repeat?: Repeat) => {
      if (fire <= now) return;
      const identifier = notificationId(goal.id, date, type);
      expectedIds.add(identifier);
      const channelId = await this.channel(type, profile.sound, profile.haptic);
      // Repeating triggers use the device's wall clock at the first fire time.
      const local = new Date(fire);
      const trigger: Notifications.NotificationTriggerInput =
        repeat === 'daily'
          ? {
              type: Notifications.SchedulableTriggerInputTypes.DAILY,
              channelId,
              hour: local.getHours(),
              minute: local.getMinutes(),
            }
          : repeat === 'weekly'
            ? {
                type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
                channelId,
                weekday: local.getDay() + 1,
                hour: local.getHours(),
                minute: local.getMinutes(),
              }
            : { type: Notifications.SchedulableTriggerInputTypes.DATE, channelId, date: fire };
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: { title: '모으몽', body, sound: profile.sound ? 'default' : false },
        trigger,
      });
    };

    const due = '오늘은 몽이와 함께 돈을 모으는 날이에요.';
    const upcoming = state.cycles.find((item) => item.goalId === goal.id && item.start > state.today);
    const next = upcoming?.start ?? nominal;
    if (alerts.due) {
      const hasStarter =
        cycle != null && !currentIsRegular && cycle.start === state.today && at(cycle.start, profile.timezone) > now;
      if (hasStarter) await schedule(cycle.start, at(cycle.start, profile.timezone), 'due', due);
      if (direction === 'monthly') {
        let date = currentIsRegular && at(nominal, profile.timezone) > now ? nominal : next;
        for (let i = hasStarter ? 1 : 0; i < 3; i++) {
          const zone = date === state.today ? profile.timezone : upcomingZone;
          if (at(date, zone) > now) {
            await schedule(date, at(date, zone), 'due', due);
          } else {
            i--;
          }
          date = engine.next(date, goal.schedule);
        }
      } else {
        if (next !== engine.onOrAfter(next, goal.schedule)) {
          await schedule(next, at(next, upcomingZone), 'due', due);
        }
        let date = cycle == null && next > nominal ? engine.onOrAfter(next, goal.schedule) : nominal;
        let zone = date === state.today && cycle != null ? profile.timezone : upcomingZone;
        if (at(date, zone) <= now) {
          date = engine.next(date, goal.schedule);
          zone = upcomingZone;
        }
        await schedule(date, at(date, zone), 'due', due, direction === 'daily' ? 'daily' : 'weekly');
      }
    }
    if (alerts.reminder) {
      const reminder = '오늘의 실천으로 우리 방이 조금 더 자라나요.';
      if (cycle && cycle.status !== 'achieved' && cycle.status !== 'skipped') {
        await schedule(cycle.start, at(cycle.start, profile.timezone) + hours(3), 'reminder', reminder);
      }
      let date = next;
      const count = { daily: 14, weekly: 4, monthly: 3 }[direction];
      for (let i = 0; i < count; i++) {
        if (date > state.today || cycle == null) {
          await schedule(date, at(date, upcomingZone) + hours(3), 'reminder', reminder);
        }
        date = engine.next(date, goal.schedule);
      }
    }
    if (alerts.welcome) {
      const date = addDays(state.today, 14);
      const latest = state.cycles.filter((item) => item.goalId === goal.id).at(-1);
      const fireDate = latest && latest.start > date ? latest.start : date;
      await schedule(fireDate, at(fireDate, upcomingZone), 'welcome', '쉬어도 괜찮아요. 다시 시작할 수 있어요.');
    }
    for (const alarm of await Notifications.getAllScheduledNotificationsAsync()) {
      if (!expectedIds.has(alarm.identifier)) {
        await Notifications.cancelScheduledNotificationAsync(alarm.identifier);
      }
    }
  }
}

/** FNV-1a hash, so the same goal, date and type keep the same notification. */
export function notificationId(goalId: string, date: DateKey, type: string): string {
  let hash = 0x811c9dc5;
  const text = `${goalId}|${date}|${type}`;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return String(hash & 0x7fffffff);
}
