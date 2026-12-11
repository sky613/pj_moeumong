import { router, useLocalSearchParams } from 'expo-router';
import { ReactNode, useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';

import { useStore, useStoreState } from '../../app/store';
import { colors, text, timeLabel } from '../../core/theme/theme';
import {
  AmountField,
  amountError,
  Button,
  Chip,
  ChipGroup,
  confirm,
  Gap,
  investmentNotice,
  ListRow,
  Panel,
  pickTime,
  runAction,
  Screen,
  Sheet,
  SwitchRow,
  TextField,
} from '../../shared/common';
import { UserError } from '../savings/data/savingsRepository';
import { frequencyLabels, Schedule } from '../savings/domain/cycleEngine';
import { AlertSettings, Goal, goalCategories, investmentCategory } from '../savings/domain/savings';
import { ScheduleFields } from '../savings/presentation/ScheduleFields';

type GoalSheet = { goal: Goal | null; replace: boolean };

export function SettingsScreen() {
  const store = useStore();
  const repository = store.repository;
  const { data, permission } = useStoreState();
  const params = useLocalSearchParams<{ new?: string }>();
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [goalSheet, setGoalSheet] = useState<GoalSheet | null>(null);

  useEffect(() => {
    if (params.new === '1' && store.data?.profile) {
      setGoalSheet({ goal: null, replace: true });
      router.setParams({ new: undefined });
    }
  }, [params.new, store]);

  const profile = data?.profile;
  if (!data || !profile) return null;
  const goal = data.goal;
  const alerts = data.alerts;

  const update = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await runAction(() => store.mutate(action));
    } finally {
      setBusy(false);
    }
  };

  const saveAlerts = (changes: Partial<AlertSettings>) => update(() => repository.saveAlerts({ ...alerts, ...changes }));

  return (
    <Screen title="설정">
      <Group title="프로필">
        <ListRow title="캐릭터 이름" subtitle={profile.name} chevron disabled={busy} onPress={() => setRenaming(true)} />
        <SwitchRow
          title="애니메이션 줄이기"
          value={profile.reduceMotion}
          disabled={busy}
          onChange={(value) => update(() => repository.updateProfile({ reduceMotion: value }))}
        />
      </Group>
      <Group title="목표 관리">
        <ListRow
          title={goal?.title ?? '목표 만들기'}
          subtitle={goal ? `${frequencyLabels[goal.schedule.frequency]} · ${goal.active ? '진행 중' : '일시정지'}` : null}
          chevron
          disabled={busy}
          onPress={() => setGoalSheet({ goal, replace: false })}
        />
        {goal && (
          <>
            <ListRow
              title={goal.active ? '일시정지' : '다시 시작'}
              disabled={busy}
              onPress={() => update(() => repository.setPaused(goal.active))}
            />
            <ListRow
              title="목표 종료"
              disabled={busy}
              onPress={async () => {
                if (await confirm('목표를 종료할까요?', '기존 납입 기록은 기록 탭에서 볼 수 있어요.', '종료')) {
                  await update(() => repository.endGoal());
                }
              }}
            />
          </>
        )}
      </Group>
      <Group title="알림">
        {permission === false && <ListRow title="알림 권한 허용" onPress={() => runAction(() => store.requestPermission())} />}
        <ListRow
          title="알림 시각"
          subtitle={timeLabel(alerts.hour, alerts.minute)}
          disabled={busy}
          onPress={async () => {
            const picked = await pickTime(alerts.hour, alerts.minute);
            if (picked) await saveAlerts(picked);
          }}
        />
        <SwitchRow title="회차 알림" value={alerts.due} disabled={busy} onChange={(due) => saveAlerts({ due })} />
        <SwitchRow title="미완료 알림" value={alerts.reminder} disabled={busy} onChange={(reminder) => saveAlerts({ reminder })} />
        <SwitchRow title="복귀 알림" value={alerts.welcome} disabled={busy} onChange={(welcome) => saveAlerts({ welcome })} />
        <SwitchRow
          title="소리"
          value={profile.sound}
          disabled={busy}
          onChange={(sound) => update(() => repository.updateProfile({ sound }))}
        />
        <SwitchRow
          title="진동"
          value={profile.haptic}
          disabled={busy}
          onChange={(haptic) => update(() => repository.updateProfile({ haptic }))}
        />
      </Group>
      <Group title="기기 데이터">
        <ListRow
          title="이 기기의 데이터 삭제"
          disabled={busy}
          onPress={async () => {
            if (!(await confirm('이 기기의 데이터를 삭제할까요?', '목표와 납입 기록을 삭제하면 복구할 수 없어요.', '삭제'))) {
              return;
            }
            if (await runAction(() => store.mutate(() => repository.clearDevice()))) router.navigate('/');
          }}
        />
      </Group>
      {renaming && (
        <RenameDialog
          name={profile.name}
          onClose={async (name) => {
            setRenaming(false);
            if (name) await update(() => repository.updateProfile({ name }));
          }}
        />
      )}
      {goalSheet && <GoalForm {...goalSheet} onClose={() => setGoalSheet(null)} />}
    </Screen>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel style={styles.group}>
      <Text style={[text.titleMedium, { paddingHorizontal: 14 }]}>{title}</Text>
      {children}
    </Panel>
  );
}

function RenameDialog({ name, onClose }: { name: string; onClose: (name?: string) => void }) {
  const [value, setValue] = useState(name);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => onClose()}>
      <View style={styles.dialogBackdrop}>
        <View style={styles.dialog}>
          <Text style={text.headlineSmall}>캐릭터 이름</Text>
          <Gap size={16} />
          <TextField label="이름" value={value} onChangeText={setValue} maxLength={20} autoFocus />
          <View style={styles.dialogActions}>
            <Button variant="text" label="취소" onPress={() => onClose()} />
            <Button label="저장" disabled={value.trim() === ''} onPress={() => onClose(value.trim())} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function GoalForm({ goal, replace, onClose }: GoalSheet & { onClose: () => void }) {
  const store = useStore();
  const [title, setTitle] = useState(goal?.title ?? '');
  const [amount, setAmount] = useState(goal ? String(goal.amount) : '10000');
  const [target, setTarget] = useState(goal?.target != null ? String(goal.target) : '');
  const [category, setCategory] = useState(goal?.category ?? goalCategories[0]);
  const [schedule, setSchedule] = useState<Schedule>(
    goal?.schedule ?? { frequency: 'weekly', weekday: ((new Date().getDay() + 6) % 7) + 1, monthDay: null },
  );
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const errors = {
    title: title.trim() === '' ? '목표 이름을 입력해 주세요.' : null,
    amount: amountError(amount),
    target: amountError(target, true),
  };

  const save = async () => {
    setSubmitted(true);
    if (busy || errors.title || errors.amount || errors.target) return;
    setBusy(true);
    const saved = await runAction(async () => {
      if (category === investmentCategory && store.data?.profile?.investmentNotice !== true) {
        if (!(await investmentNotice())) throw new UserError('투자 안내를 확인해 주세요.');
        await store.mutate(() => store.repository.acknowledgeInvestment());
      }
      await store.mutate(() =>
        store.repository.saveGoal(
          {
            title: title.trim(),
            category,
            amount: Number(amount),
            target: target === '' ? null : Number(target),
            schedule,
          },
          replace,
        ),
      );
    });
    if (saved) onClose();
    else setBusy(false);
  };

  return (
    <Sheet visible busy={busy} onClose={onClose}>
      <Text style={text.headlineSmall}>{goal ? '목표 수정' : '새 목표'}</Text>
      <Gap size={16} />
      <TextField label="목표 이름" value={title} onChangeText={setTitle} maxLength={40} error={submitted ? errors.title : null} />
      <Text style={text.muted}>목적</Text>
      <Gap size={6} />
      <ChipGroup>
        {goalCategories.map((item) => (
          <Chip key={item} label={item} selected={category === item} disabled={busy} onPress={() => setCategory(item)} />
        ))}
      </ChipGroup>
      <Gap size={14} />
      <AmountField label="회차마다 모을 금액" value={amount} onChangeText={setAmount} error={submitted ? errors.amount : null} />
      <AmountField
        label="최종 목표 금액 (선택)"
        value={target}
        onChangeText={setTarget}
        error={submitted ? errors.target : null}
      />
      <ScheduleFields value={schedule} onChange={setSchedule} />
      <Gap size={18} />
      <Button label="저장" disabled={busy} onPress={save} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  group: { paddingTop: 14, paddingBottom: 4, paddingHorizontal: 6, marginBottom: 14 },
  dialogBackdrop: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.32)' },
  dialog: { backgroundColor: colors.background, borderRadius: 28, padding: 24 },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
});
