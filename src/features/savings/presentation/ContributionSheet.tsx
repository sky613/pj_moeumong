import { useState } from 'react';
import { Text } from 'react-native';

import { useStore } from '../../../app/store';
import { text } from '../../../core/theme/theme';
import {
  AmountField,
  amountError,
  Button,
  Chip,
  ChipGroup,
  Gap,
  investmentNotice,
  pickDate,
  runAction,
  Sheet,
  TextField,
} from '../../../shared/common';
import { addDays } from '../domain/cycleEngine';
import {
  accepts,
  currentCycle,
  Cycle,
  EntryKind,
  entryKindLabels,
  entryKinds,
  SavingsRecord,
  SavingsSnapshot,
} from '../domain/savings';

export type ContributionOutcome = 'saved' | 'skipped';

type Props = {
  data: SavingsSnapshot;
  record?: SavingsRecord;
  /** Called with the outcome, or undefined when dismissed. */
  onClose: (outcome?: ContributionOutcome) => void;
};

/** Mount it to open; it closes through `onClose`. */
export function ContributionSheet({ data, record, onClose }: Props) {
  const store = useStore();
  const [entry] = useState(() => store.newEntry());
  const [amount, setAmount] = useState(String(record?.amount ?? currentCycle(data)?.expected ?? data.goal?.amount ?? ''));
  const [memo, setMemo] = useState(record?.memo ?? '');
  const [date, setDate] = useState(record?.date ?? data.today);
  const [kind, setKind] = useState<EntryKind>(record?.kind ?? data.goal?.defaultKind ?? 'saving');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const cycle = currentCycle(data);
  const error = submitted ? amountError(amount) : null;

  const save = async () => {
    setSubmitted(true);
    if (busy || amountError(amount)) return;
    setBusy(true);
    const saved = await runAction(() =>
      store.mutate(() =>
        store.repository.saveRecord({
          id: record?.id ?? entry.id,
          key: entry.key,
          date,
          amount: Number(amount),
          kind,
          memo: memo.trim(),
          previous: record,
        }),
      ),
    );
    if (saved) onClose('saved');
    else setBusy(false);
  };

  const chooseDate = async () => {
    const engine = store.repository.engine;
    let first = addDays(data.today, -engine.graceDays[data.goal?.schedule.frequency ?? 'monthly']);
    for (const item of data.cycles.filter((c) => c.goalId === (record?.goalId ?? data.goal?.id))) {
      if (item.start < first && accepts(item, item.start, data.today)) first = item.start;
    }
    const picked = await pickDate(date < first || date > data.today ? data.today : date, first, data.today);
    if (picked) setDate(picked);
  };

  const chooseKind = async (next: EntryKind) => {
    if (busy) return;
    if (next === 'investing' && store.data?.profile?.investmentNotice !== true) {
      setBusy(true);
      const accepted = await investmentNotice();
      const saved = accepted && (await runAction(() => store.mutate(() => store.repository.acknowledgeInvestment())));
      setBusy(false);
      if (saved) setKind(next);
      return;
    }
    setKind(next);
  };

  const skip = async (target: Cycle) => {
    if (busy) return;
    setBusy(true);
    const saved = await runAction(() => store.mutate(() => store.repository.skip(target.id)));
    if (saved) onClose('skipped');
    else setBusy(false);
  };

  return (
    <Sheet visible busy={busy} onClose={() => onClose()}>
      <Text style={text.headlineSmall}>{record ? '기록 수정' : '모으기 기록'}</Text>
      <Gap size={18} />
      <AmountField label="실제로 모은 금액" value={amount} onChangeText={setAmount} error={error} />
      <Button variant="outlined" icon="calendar-outline" label={`날짜 ${date}`} disabled={busy} onPress={chooseDate} />
      <Gap size={14} />
      <Text style={text.muted}>구분</Text>
      <Gap size={6} />
      <ChipGroup>
        {entryKinds.map((item) => (
          <Chip
            key={item}
            label={entryKindLabels[item]}
            selected={kind === item}
            disabled={busy}
            onPress={() => chooseKind(item)}
          />
        ))}
      </ChipGroup>
      <Gap size={14} />
      <TextField label="메모 (선택)" value={memo} onChangeText={setMemo} maxLength={200} />
      <Button label={record ? '저장' : '기록하기'} disabled={busy} onPress={save} />
      {!record && cycle && data.goal?.active && (cycle.status === 'scheduled' || cycle.status === 'partial') && (
        <Button variant="text" label="이번 회차 건너뛰기" disabled={busy} onPress={() => skip(cycle)} />
      )}
    </Sheet>
  );
}
