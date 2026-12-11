import { StyleSheet } from 'react-native';

export const colors = {
  primary: '#729B79',
  background: '#FAF6ED',
  secondary: '#DFC9A6',
  accent: '#E5B77B',
  text: '#39483D',
  muted: '#8C958B',
  white: '#FFFFFF',
  darkGreen: '#355A3D',
  primaryContainer: '#DFEADB',
  border: '#D5D2C8',
  error: '#B3261E',
};

export const text = StyleSheet.create({
  body: { fontSize: 15, color: colors.text, lineHeight: 22 },
  muted: { fontSize: 14, color: colors.muted },
  titleMedium: { fontSize: 16, fontWeight: '600', color: colors.text },
  titleLarge: { fontSize: 21, fontWeight: '500', color: colors.text },
  headlineSmall: { fontSize: 23, fontWeight: '500', color: colors.text },
  headlineMedium: { fontSize: 27, fontWeight: '500', color: colors.text },
  number: { fontVariant: ['tabular-nums'] },
});

export function won(amount: number) {
  return `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}원`;
}

export const timeLabel = (hour: number, minute: number) =>
  `${hour < 12 ? '오전' : '오후'} ${hour % 12 === 0 ? 12 : hour % 12}:${String(minute).padStart(2, '0')}`;
