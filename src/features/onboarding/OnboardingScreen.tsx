import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, Text } from 'react-native';

import { useStore } from '../../app/store';
import { colors, text, timeLabel, won } from '../../core/theme/theme';
import { deviceTimezone } from '../../core/time';
import {
  AmountField,
  amountError,
  Button,
  Chip,
  ChipGroup,
  Gap,
  investmentNotice,
  pickTime,
  ProgressBar,
  runAction,
  Screen,
  showMessage,
  TextField,
} from '../../shared/common';
import { RoomPreview } from '../home/RoomPreview';
import { Schedule } from '../savings/domain/cycleEngine';
import { defaultAlerts, goalCategories, investmentCategory } from '../savings/domain/savings';
import { ScheduleFields } from '../savings/presentation/ScheduleFields';

const titles = [
  '무엇을 위해 모을까요?',
  '한 번에 얼마를 모을까요?',
  '언제 모을까요?',
  '캐릭터의 이름을 지어 주세요',
  '작은 방이 준비됐어요',
];

export function OnboardingScreen() {
  const store = useStore();
  const [step, setStep] = useState(0);
  const [category, setCategory] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('10000');
  const [name, setName] = useState('몽이');
  const [schedule, setSchedule] = useState<Schedule>({ frequency: 'weekly', weekday: 1, monthDay: null });
  const [time, setTime] = useState({ hour: 20, minute: 0 });
  const [notice, setNotice] = useState(false);
  const [requested, setRequested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 0) return false;
      if (!busy) {
        setStep(step - 1);
        setSubmitted(false);
      }
      return true;
    });
    return () => subscription.remove();
  }, [step, busy]);

  const errors = {
    title: category === '직접 입력' && title.trim() === '' ? '목표 이름을 입력해 주세요.' : null,
    amount: amountError(amount),
    name: name.trim() === '' ? '이름을 입력해 주세요.' : null,
  };
  const stepError = [errors.title, errors.amount, null, errors.name, null][step];

  const selectCategory = async (item: string) => {
    if (item === investmentCategory && !notice) {
      if (!(await investmentNotice())) return;
      setNotice(true);
    }
    setCategory(item);
  };

  const forward = async () => {
    setSubmitted(true);
    if (busy || stepError || !category) return;
    setBusy(true);
    try {
      if (step === 2 && !requested) {
        setRequested(true);
        try {
          await store.requestPermission();
        } catch {
          showMessage('알림은 설정에서 다시 켤 수 있어요.');
        }
      }
      if (step < 4) {
        setStep(step + 1);
        setSubmitted(false);
        return;
      }
      await runAction(async () => {
        const timezone = await deviceTimezone();
        await store.mutate(() =>
          store.repository.onboard({
            name: name.trim(),
            timezone,
            investmentNotice: notice,
            input: {
              title: category === '직접 입력' ? title.trim() : category,
              category,
              amount: Number(amount),
              target: null,
              schedule,
            },
            alerts: { ...defaultAlerts, ...time },
          }),
        );
      });
    } finally {
      setBusy(false);
    }
  };

  const back =
    step === 0 ? undefined : (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로"
        disabled={busy}
        hitSlop={12}
        onPress={() => {
          setStep(step - 1);
          setSubmitted(false);
        }}
      >
        <Ionicons name="arrow-back" size={24} color={colors.text} />
      </Pressable>
    );

  return (
    <Screen title="모으몽" left={back}>
      <Gap size={12} />
      <ProgressBar value={(step + 1) / 5} label={`${step + 1} / 5 단계`} />
      <Gap size={34} />
      <Text style={[text.headlineMedium, { fontWeight: '700' }]}>{titles[step]}</Text>
      <Gap size={20} />
      {step === 0 && (
        <>
          <ChipGroup>
            {goalCategories.map((item) => (
              <Chip key={item} label={item} selected={category === item} onPress={() => selectCategory(item)} />
            ))}
          </ChipGroup>
          {category === '직접 입력' && (
            <>
              <Gap size={16} />
              <TextField
                label="목표 이름"
                value={title}
                onChangeText={setTitle}
                maxLength={40}
                error={submitted ? errors.title : null}
              />
            </>
          )}
        </>
      )}
      {step === 1 && (
        <>
          <ChipGroup>
            {[5000, 10000, 30000, 50000, 100000].map((value) => (
              <Chip key={value} label={won(value)} onPress={() => setAmount(String(value))} />
            ))}
          </ChipGroup>
          <Gap size={16} />
          <AmountField
            label="회차마다 모을 금액"
            value={amount}
            onChangeText={setAmount}
            error={submitted ? errors.amount : null}
          />
        </>
      )}
      {step === 2 && (
        <>
          <ScheduleFields value={schedule} onChange={setSchedule} />
          <Gap size={16} />
          <Button
            variant="outlined"
            icon="time-outline"
            label={`알림 ${timeLabel(time.hour, time.minute)}`}
            onPress={async () => {
              const picked = await pickTime(time.hour, time.minute);
              if (picked) setTime(picked);
            }}
          />
        </>
      )}
      {step === 3 && (
        <TextField
          label="캐릭터 이름"
          value={name}
          onChangeText={setName}
          maxLength={20}
          error={submitted ? errors.name : null}
        />
      )}
      {step === 4 && (
        <>
          <RoomPreview />
          <Gap size={12} />
          <Text style={text.body}>{name.trim()}와 함께 첫 회차를 시작해요.</Text>
        </>
      )}
      <Gap size={30} />
      <Button label={step === 4 ? '작은 방으로 가기' : '다음'} disabled={busy || !category} onPress={forward} />
    </Screen>
  );
}
