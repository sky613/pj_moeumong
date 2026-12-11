import { Text, View } from 'react-native';

import { text } from '../../../core/theme/theme';
import { frequencies, frequencyLabels, Schedule } from '../domain/cycleEngine';
import { weekdays } from '../domain/savings';
import { Chip, ChipGroup, Gap } from '../../../shared/common';

const today = () => {
  const now = new Date();
  return { weekday: ((now.getDay() + 6) % 7) + 1, day: now.getDate() };
};

export function ScheduleFields({ value, onChange }: { value: Schedule; onChange: (value: Schedule) => void }) {
  return (
    <View>
      <ChipGroup>
        {frequencies.map((frequency) => (
          <Chip
            key={frequency}
            label={frequencyLabels[frequency]}
            selected={value.frequency === frequency}
            onPress={() =>
              onChange({
                frequency,
                weekday: frequency === 'weekly' ? (value.weekday ?? today().weekday) : null,
                monthDay: frequency === 'monthly' ? (value.monthDay ?? today().day) : null,
              })
            }
          />
        ))}
      </ChipGroup>
      {value.frequency === 'weekly' && (
        <>
          <Gap size={14} />
          <Text style={text.muted}>매주 모으는 요일</Text>
          <Gap size={6} />
          <ChipGroup>
            {weekdays.map((label, index) => (
              <Chip
                key={label}
                label={label}
                selected={value.weekday === index + 1}
                onPress={() => onChange({ frequency: 'weekly', weekday: index + 1, monthDay: null })}
              />
            ))}
          </ChipGroup>
        </>
      )}
      {value.frequency === 'monthly' && (
        <>
          <Gap size={14} />
          <Text style={text.muted}>매월 모으는 날</Text>
          <Gap size={6} />
          <ChipGroup>
            {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
              <Chip
                key={day}
                label={`${day}일`}
                selected={value.monthDay === day}
                onPress={() => onChange({ frequency: 'monthly', weekday: null, monthDay: day })}
              />
            ))}
          </ChipGroup>
        </>
      )}
    </View>
  );
}
