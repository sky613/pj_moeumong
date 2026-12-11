import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { ComponentProps } from 'react';
import { ColorValue, View } from 'react-native';

import { useStore, useStoreState } from '../../src/app/store';
import { colors } from '../../src/core/theme/theme';
import { OnboardingScreen } from '../../src/features/onboarding/OnboardingScreen';
import { Button, Loading } from '../../src/shared/common';

type IconName = ComponentProps<typeof Ionicons>['name'];

const icon =
  (name: IconName, selected: IconName = name) =>
  ({ focused, color, size }: { focused: boolean; color: ColorValue; size: number }) => (
    <Ionicons name={focused ? selected : name} color={color as string} size={size} />
  );

export default function TabsLayout() {
  const store = useStore();
  const { status, data } = useStoreState();
  if (status === 'error') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <Button variant="outlined" label="다시 열기" onPress={() => void store.load()} />
      </View>
    );
  }
  if (status === 'loading' || !data) return <Loading />;
  if (!data.profile) return <OnboardingScreen />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.darkGreen,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.white },
      }}
    >
      <Tabs.Screen name="index" options={{ title: '홈', tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen name="records" options={{ title: '기록', tabBarIcon: icon('bar-chart-outline', 'bar-chart') }} />
      <Tabs.Screen name="room" options={{ title: '꾸미기', tabBarIcon: icon('bed-outline', 'bed') }} />
      <Tabs.Screen name="settings" options={{ title: '설정', tabBarIcon: icon('settings-outline', 'settings') }} />
    </Tabs>
  );
}
