import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { useStore, useStoreState } from '../../app/store';
import { colors, text, won } from '../../core/theme/theme';
import { Button, Chip, ChipGroup, confirm, Gap, Panel, ProgressBar, runAction, Screen } from '../../shared/common';
import { DateKey, dateParts, daysInMonth, makeDate } from '../savings/domain/cycleEngine';
import {
  achievedCount,
  entryKindLabels,
  Goal,
  goalTotal,
  nextCycle,
  SavingsRecord,
  SavingsSnapshot,
  streak,
  totalAmount,
  weekdays,
} from '../savings/domain/savings';
import { ContributionSheet } from '../savings/presentation/ContributionSheet';

/** Month keys are the first day of the month. */
const monthOf = (date: DateKey) => date.slice(0, 8) + '01';
const shiftMonth = (month: DateKey, offset: number) => {
  const { year, month: value } = dateParts(month);
  return makeDate(year, value + offset, 1);
};

export function RecordsScreen() {
  const store = useStore();
  const { data } = useStoreState();
  const [month, setMonth] = useState<DateKey | null>(null);
  const [selected, setSelected] = useState<DateKey | null>(null);
  const [editing, setEditing] = useState<SavingsRecord | null>(null);
  if (!data?.profile) return null;

  const currentMonth = monthOf(data.today);
  const shown = month ?? currentMonth;
  const totals = new Map<DateKey, number>();
  for (const record of data.records) {
    const key = monthOf(record.date);
    totals.set(key, (totals.get(key) ?? 0) + record.amount);
  }
  const records = data.records.filter((record) => selected == null || record.date === selected);
  const target = data.goal?.target;
  const progress = target == null ? null : Math.min(Math.max(goalTotal(data) / target, 0), 1);

  const remove = async (record: SavingsRecord) => {
    if (!(await confirm('기록을 삭제할까요?', `${record.date}에 입력한 기록을 삭제해요.`, '삭제'))) return;
    await runAction(() => store.mutate(() => store.repository.deleteRecord(record)));
  };

  const manage = (record: SavingsRecord) =>
    Alert.alert('기록 관리', undefined, [
      { text: '수정', onPress: () => setEditing(record) },
      { text: '삭제', style: 'destructive', onPress: () => void remove(record) },
      { text: '취소', style: 'cancel' },
    ]);

  return (
    <Screen title="기록">
      <Text style={text.body}>직접 입력한 기록입니다. 금융기관이 검증한 거래 내역이 아닙니다.</Text>
      <Gap size={14} />
      <Panel>
        <Text style={text.body}>누적 기록 금액</Text>
        <Text style={[text.headlineMedium, text.number]}>{won(totalAmount(data))}</Text>
        <Gap size={10} />
        <Text style={text.body}>이번 달 {won(totals.get(currentMonth) ?? 0)}</Text>
        <Text style={text.body}>
          납입 {data.records.length}회 · 달성 {achievedCount(data)}회 · 연속 {streak(data)}회
        </Text>
        {progress != null && (
          <>
            <Gap size={12} />
            <Text style={text.body}>목표 달성률 {Math.floor(progress * 100)}%</Text>
            <Gap size={6} />
            <ProgressBar value={progress} />
          </>
        )}
      </Panel>
      <Gap size={14} />
      <Panel>
        <MonthlyBars totals={totals} month={currentMonth} />
      </Panel>
      <Gap size={14} />
      <Panel>
        <Calendar
          data={data}
          month={shown}
          currentMonth={currentMonth}
          selected={selected}
          onMonth={setMonth}
          onSelect={setSelected}
        />
      </Panel>
      {data.goal && (
        <>
          <Gap size={14} />
          <Panel>
            <Projection goal={data.goal} today={data.today} total={goalTotal(data)} nextDate={nextCycle(data)?.start ?? null} />
          </Panel>
        </>
      )}
      <Gap size={22} />
      <View style={styles.listHeader}>
        <Text style={[text.titleLarge, { flex: 1 }]}>{selected ?? '전체 납입 기록'}</Text>
        {selected != null && <Button variant="text" label="전체" onPress={() => setSelected(null)} />}
      </View>
      {records.length === 0 && <Text style={[text.body, { paddingVertical: 12 }]}>저장된 기록이 없어요.</Text>}
      {records.map((record) => (
        <Pressable
          key={record.id}
          accessibilityRole="button"
          onPress={() => setEditing(record)}
          style={({ pressed }) => [styles.record, pressed && { opacity: 0.8 }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[text.titleMedium, text.number]}>{won(record.amount)}</Text>
            <Text style={text.muted}>
              {record.date} · {entryKindLabels[record.kind]}
              {record.memo ? `\n${record.memo}` : ''}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="기록 관리" hitSlop={12} onPress={() => manage(record)}>
            <Ionicons name="ellipsis-vertical" size={20} color={colors.muted} />
          </Pressable>
        </Pressable>
      ))}
      {editing && <ContributionSheet data={data} record={editing} onClose={() => setEditing(null)} />}
    </Screen>
  );
}

function Calendar(props: {
  data: SavingsSnapshot;
  month: DateKey;
  currentMonth: DateKey;
  selected: DateKey | null;
  onMonth: (month: DateKey) => void;
  onSelect: (date: DateKey | null) => void;
}) {
  const { data, month, selected } = props;
  const dates = new Set(data.records.map((record) => record.date));
  const { year, month: value, weekday } = dateParts(month);
  const firstCell = weekday - 1;
  const days = daysInMonth(year, value);
  const rows = Math.floor((firstCell + days + 6) / 7);
  return (
    <View>
      <View style={styles.calendarHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="이전 달" hitSlop={8} onPress={() => props.onMonth(shiftMonth(month, -1))}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[text.titleMedium, styles.monthTitle]}>
          {year}년 {value}월
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="다음 달"
          hitSlop={8}
          disabled={month >= props.currentMonth}
          onPress={() => props.onMonth(shiftMonth(month, 1))}
        >
          <Ionicons name="chevron-forward" size={24} color={month >= props.currentMonth ? colors.border : colors.text} />
        </Pressable>
      </View>
      <View style={styles.week}>
        {weekdays.map((day) => (
          <Text key={day} style={[text.body, styles.cell]}>
            {day}
          </Text>
        ))}
      </View>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} style={styles.week}>
          {Array.from({ length: 7 }, (_, column) => {
            const day = row * 7 + column - firstCell + 1;
            if (day < 1 || day > days) return <View key={column} style={[styles.cell, { height: 42 }]} />;
            const date = makeDate(year, value, day);
            const recorded = dates.has(date);
            const future = date > data.today;
            return (
              <Pressable
                key={column}
                accessibilityLabel={`${value}월 ${day}일${recorded ? ', 기록 있음' : ''}`}
                accessibilityState={{ selected: date === selected, disabled: future }}
                disabled={future}
                onPress={() => props.onSelect(date === selected ? null : date)}
                style={[styles.cell, styles.day, date === selected && { backgroundColor: colors.primaryContainer }]}
              >
                <Text style={[text.body, future && { color: colors.muted }]}>{day}</Text>
                <View style={[styles.dot, recorded && { backgroundColor: colors.darkGreen }]} />
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function MonthlyBars({ totals, month }: { totals: Map<DateKey, number>; month: DateKey }) {
  const months = Array.from({ length: 6 }, (_, index) => shiftMonth(month, index - 5));
  const peak = Math.max(1, ...months.map((date) => totals.get(date) ?? 0));
  return (
    <View>
      <Text style={text.titleMedium}>월별 기록 금액</Text>
      <Gap size={12} />
      <View style={styles.bars}>
        {months.map((date) => {
          const { year, month: value } = dateParts(date);
          const total = totals.get(date) ?? 0;
          return (
            <View key={date} style={styles.barColumn} accessible accessibilityLabel={`${year}년 ${value}월 ${won(total)}`}>
              <View style={[styles.bar, { height: 4 + 86 * (total / peak) }]} />
              <Gap size={5} />
              <Text style={text.body}>{value}월</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Projection(props: { goal: Goal; today: DateKey; total: number; nextDate: DateKey | null }) {
  const engine = useStore().repository.engine;
  const [months, setMonths] = useState(3);
  const { year, month, day } = dateParts(props.today);
  const end = makeDate(year, month + months, day);
  let next = props.nextDate ?? engine.next(props.today, props.goal.schedule);
  let count = 0;
  if (props.goal.active) {
    while (next <= end) {
      count++;
      next = engine.next(next, props.goal.schedule);
    }
  }
  return (
    <View>
      <Text style={text.titleMedium}>미래 누적 원금</Text>
      <Gap size={8} />
      <ChipGroup>
        {[3, 6, 12].map((value) => (
          <Chip key={value} label={`${value}개월`} selected={value === months} onPress={() => setMonths(value)} />
        ))}
      </ChipGroup>
      <Gap size={8} />
      <Text style={[text.titleLarge, text.number]}>{won(props.total + count * props.goal.amount)}</Text>
      <Text style={text.body}>현재 목표 기록 + 예정 납입 {count}회</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  listHeader: { flexDirection: 'row', alignItems: 'center' },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 48 },
  monthTitle: { flex: 1, textAlign: 'center' },
  week: { flexDirection: 'row' },
  cell: { flex: 1, textAlign: 'center' },
  day: { alignItems: 'center', paddingVertical: 8, borderRadius: 10 },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 2 },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  barColumn: { flex: 1, alignItems: 'center' },
  bar: { width: 20, borderRadius: 5, backgroundColor: colors.primary },
});
