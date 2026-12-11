import { Ionicons } from '@expo/vector-icons';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  ToastAndroid,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, text } from '../core/theme/theme';
import { DateKey, dateParts, makeDate } from '../features/savings/domain/cycleEngine';
import { UserError } from '../features/savings/data/savingsRepository';

export const confirm = (title: string, message: string, action: string) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: '취소', style: 'cancel', onPress: () => resolve(false) },
        { text: action, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );

export const investmentNotice = () => confirm('투자 안내', '투자에는 원금 손실 가능성이 있어요.', '확인');

export function showMessage(message: string) {
  if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT);
  else Alert.alert(message);
}

export async function runAction(action: () => Promise<void>): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (error) {
    showMessage(error instanceof UserError ? error.message : '저장하지 못했어요. 다시 시도해 주세요.');
    return false;
  }
}

/** Opens the Android date picker; resolves with the chosen date or null. */
export const pickDate = (value: DateKey, minimum: DateKey, maximum: DateKey) =>
  new Promise<DateKey | null>((resolve) => {
    const local = (key: DateKey) => {
      const { year, month, day } = dateParts(key);
      return new Date(year, month - 1, day);
    };
    DateTimePickerAndroid.open({
      value: local(value),
      minimumDate: local(minimum),
      maximumDate: local(maximum),
      mode: 'date',
      onChange: (event, date) =>
        resolve(event.type === 'set' && date ? makeDate(date.getFullYear(), date.getMonth() + 1, date.getDate()) : null),
    });
  });

export const pickTime = (hour: number, minute: number) =>
  new Promise<{ hour: number; minute: number } | null>((resolve) => {
    const value = new Date();
    value.setHours(hour, minute, 0, 0);
    DateTimePickerAndroid.open({
      value,
      mode: 'time',
      onChange: (event, date) =>
        resolve(event.type === 'set' && date ? { hour: date.getHours(), minute: date.getMinutes() } : null),
    });
  });

export function Screen(props: { title: ReactNode; children: ReactNode; footer?: ReactNode; left?: ReactNode }) {
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        {props.left}
        {typeof props.title === 'string' ? <Text style={styles.headerTitle}>{props.title}</Text> : props.title}
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.column}>{props.children}</View>
      </ScrollView>
      {props.footer}
    </SafeAreaView>
  );
}

export function Panel(props: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.panel, props.style]}>{props.children}</View>;
}

export function Gap({ size }: { size: number }) {
  return <View style={{ height: size }} />;
}

export function Divider() {
  return <View style={styles.divider} />;
}

type ButtonProps = {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  variant?: 'filled' | 'outlined' | 'text';
  icon?: ComponentProps<typeof Ionicons>['name'];
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, onPress, disabled, variant = 'filled', icon, style }: ButtonProps) {
  const color = variant === 'filled' ? colors.white : colors.darkGreen;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'filled' && styles.filled,
        variant === 'outlined' && styles.outlined,
        variant === 'text' && styles.textButton,
        pressed && { opacity: 0.75 },
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      {icon && <Ionicons name={icon} size={20} color={color} />}
      <Text style={[styles.buttonLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip(props: { label: string; selected?: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!props.selected, disabled: !!props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      style={[styles.chip, props.selected && styles.chipSelected]}
    >
      {props.selected && <Ionicons name="checkmark" size={16} color={colors.text} />}
      <Text style={text.body}>{props.label}</Text>
    </Pressable>
  );
}

export function ChipGroup({ children }: { children: ReactNode }) {
  return <View style={styles.chips}>{children}</View>;
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string | null;
  maxLength?: number;
  numeric?: boolean;
  suffix?: string;
  autoFocus?: boolean;
  editable?: boolean;
};

export function TextField(props: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{props.label}</Text>
      <View style={[styles.input, props.error ? { borderColor: colors.error } : null]}>
        <TextInput
          style={styles.inputText}
          value={props.value}
          onChangeText={props.onChangeText}
          maxLength={props.maxLength}
          keyboardType={props.numeric ? 'number-pad' : 'default'}
          autoFocus={props.autoFocus}
          editable={props.editable}
          accessibilityLabel={props.label}
        />
        {props.suffix && <Text style={text.body}>{props.suffix}</Text>}
      </View>
      {props.error ? <Text style={styles.error}>{props.error}</Text> : null}
    </View>
  );
}

export const amountError = (value: string, optional = false) => {
  if (optional && value === '') return null;
  const number = Number(value);
  return value === '' || !Number.isInteger(number) || number <= 0 ? '1원 이상 입력해 주세요.' : null;
};

export function AmountField(props: Omit<FieldProps, 'numeric' | 'suffix' | 'maxLength'>) {
  return (
    <TextField
      {...props}
      numeric
      suffix="원"
      maxLength={12}
      onChangeText={(value) => props.onChangeText(value.replace(/\D/g, ''))}
    />
  );
}

export function ListRow(props: { title: string; subtitle?: string | null; onPress?: () => void; disabled?: boolean; chevron?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={props.disabled || !props.onPress}
      onPress={props.onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.primaryContainer }]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[text.body, props.disabled && { color: colors.muted }]}>{props.title}</Text>
        {props.subtitle ? <Text style={text.muted}>{props.subtitle}</Text> : null}
      </View>
      {props.chevron && <Ionicons name="chevron-forward" size={20} color={colors.muted} />}
    </Pressable>
  );
}

export function SwitchRow(props: { title: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[text.body, { flex: 1 }]}>{props.title}</Text>
      <Switch
        accessibilityLabel={props.title}
        value={props.value}
        onValueChange={props.onChange}
        disabled={props.disabled}
        trackColor={{ true: colors.primary, false: colors.border }}
        thumbColor={props.value ? colors.darkGreen : colors.white}
      />
    </View>
  );
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  return (
    <View style={styles.progress} accessibilityLabel={label} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      <View style={[styles.progressFill, { width: `${Math.min(Math.max(value, 0), 1) * 100}%` }]} />
    </View>
  );
}

/** Bottom sheet; while `busy` it cannot be dismissed. */
export function Sheet(props: { visible: boolean; onClose: () => void; busy?: boolean; children: ReactNode }) {
  const close = () => {
    if (!props.busy) props.onClose();
  };
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="닫기" />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.handle} />
          <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
            {props.children}
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Loading() {
  return (
    <View style={[styles.screen, { justifyContent: 'center', alignItems: 'center' }]}>
      <ActivityIndicator color={colors.darkGreen} size="large" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 16, gap: 4 },
  headerTitle: { fontSize: 22, color: colors.text, fontWeight: '500' },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24, alignItems: 'center' },
  column: { width: '100%', maxWidth: 620 },
  panel: { backgroundColor: colors.white, borderRadius: 20, padding: 20 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 13 },
  button: {
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  filled: { backgroundColor: colors.darkGreen },
  outlined: { borderWidth: 1, borderColor: colors.border },
  textButton: { minHeight: 44 },
  buttonLabel: { fontSize: 16, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: { backgroundColor: colors.secondary, borderColor: colors.secondary },
  field: { marginBottom: 12 },
  fieldLabel: { fontSize: 13, color: colors.muted, marginBottom: 4 },
  input: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 52,
  },
  inputText: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 12 },
  error: { color: colors.error, fontSize: 13, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 14, borderRadius: 12 },
  progress: { height: 6, borderRadius: 10, backgroundColor: colors.primaryContainer, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.darkGreen },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.32)' },
  sheet: { backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '90%' },
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, backgroundColor: colors.muted, marginVertical: 16 },
});
