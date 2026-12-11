import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useStore, useStoreState } from '../../app/store';
import { colors, text, won } from '../../core/theme/theme';
import { Button, Divider, Gap, Panel, runAction, Screen, showMessage } from '../../shared/common';
import { addDays, dateParts, makeDate } from '../savings/domain/cycleEngine';
import {
  achievedCount,
  currentCycle,
  nextCycle,
  remaining,
  streak,
  targetReached,
  totalAmount,
} from '../savings/domain/savings';
import { ContributionOutcome, ContributionSheet } from '../savings/presentation/ContributionSheet';
import { RoomPreview } from './RoomPreview';

export const openNewGoal = () => router.navigate({ pathname: '/settings', params: { new: '1' } });

const askNewGoal = () =>
  new Promise<boolean | null>((resolve) =>
    Alert.alert(
      '목표 완주!',
      '모으기로 정한 금액에 도달했어요.',
      [
        { text: '계속하기', onPress: () => resolve(false) },
        { text: '새 목표', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    ),
  );

export function HomeScreen() {
  const store = useStore();
  const { data, permission } = useStoreState();
  const [recording, setRecording] = useState(false);
  if (!data?.profile) return null;
  const goal = data.goal;
  const cycle = currentCycle(data);
  const next = nextCycle(data);
  const { year, month, weekday } = dateParts(data.today);
  const weekStart = addDays(data.today, 1 - weekday);
  const monthStart = makeDate(year, month, 1);
  const achievedSince = (from: string) => data.cycles.filter((c) => c.status === 'achieved' && c.start >= from).length;

  const finish = async (outcome?: ContributionOutcome) => {
    setRecording(false);
    if (!outcome) return;
    const current = store.data;
    if (outcome === 'saved' && data.profile?.haptic) {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    if (outcome === 'saved' && current && targetReached(current) && !current.targetCelebrated) {
      const makeNew = await askNewGoal();
      if (makeNew != null && (await runAction(() => store.mutate(() => store.repository.acknowledgeTarget()))) && makeNew) {
        openNewGoal();
      }
      return;
    }
    showMessage(outcome === 'saved' ? '모으기 기록을 저장했어요!' : '이번 회차는 쉬어 가요.');
  };

  return (
    <Screen
      title={<Text style={[text.headlineSmall, { fontWeight: '700' }]}>{data.profile.name}</Text>}
      footer={
        <SafeAreaView edges={['bottom']} style={styles.footer}>
          <Button
            icon="add-circle-outline"
            label={goal ? '모으기 완료' : '새 목표 만들기'}
            onPress={goal ? () => setRecording(true) : openNewGoal}
          />
        </SafeAreaView>
      }
    >
      {permission === false && (
        <Panel style={styles.notice}>
          <Text style={[text.body, { flex: 1 }]}>알림이 꺼져 있어요.</Text>
          <Button variant="text" label="설정" onPress={() => router.navigate('/settings')} />
        </Panel>
      )}
      <RoomPreview />
      <Gap size={16} />
      <Panel>
        <Text style={text.titleLarge}>{goal?.title ?? '저축 목표'}</Text>
        <Gap size={12} />
        <Text style={text.body}>누적 기록 금액</Text>
        <Text style={[text.headlineMedium, text.number]}>{won(totalAmount(data))}</Text>
        <Divider />
        <View style={styles.stats}>
          <Text style={text.titleLarge}>총 달성 {achievedCount(data)}회</Text>
          <Text style={text.body}>연속 달성 {streak(data)}회</Text>
        </View>
        <Gap size={10} />
        <Text style={text.body}>
          이번 주 {achievedSince(weekStart)}회 · 이번 달 {achievedSince(monthStart)}회
        </Text>
      </Panel>
      <Gap size={12} />
      <Panel>
        <Text style={text.titleMedium}>{!goal ? '새 목표를 만들어 보세요' : !goal.active ? '목표를 쉬고 있어요' : '이번 회차'}</Text>
        {cycle && goal?.active && (
          <>
            <Gap size={8} />
            <Text style={text.body}>
              예정 {won(cycle.expected)} · 남은 금액 {won(remaining(cycle))}
            </Text>
            {cycle.status === 'achieved' && <Text style={text.body}>회차 달성</Text>}
            {cycle.status === 'skipped' && <Text style={text.body}>건너뛴 회차</Text>}
          </>
        )}
        {next && goal?.active && (
          <>
            <Gap size={6} />
            <Text style={text.body}>다음 예정일 {next.start}</Text>
          </>
        )}
      </Panel>
      {recording && <ContributionSheet data={data} onClose={finish} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 12, backgroundColor: colors.background },
  notice: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, paddingHorizontal: 14, marginBottom: 12 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 24, rowGap: 4 },
});
