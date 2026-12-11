import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createStore, SavingsStore, StoreContext } from '../src/app/store';
import { colors } from '../src/core/theme/theme';
import { Button, Loading } from '../src/shared/common';

export default function RootLayout() {
  const [store, setStore] = useState<SavingsStore | null>(null);
  const [failed, setFailed] = useState(false);

  const open = () => {
    setFailed(false);
    createStore()
      .then(async (created) => {
        setStore(created);
        await created.load();
      })
      .catch((error: unknown) => {
        console.warn('Could not open local data', error);
        setFailed(true);
      });
  };

  useEffect(open, []);

  useEffect(() => {
    if (!store) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const refresh = (ifChanged: boolean) =>
      (ifChanged ? store.refreshIfChanged() : store.mutate()).catch(() => console.warn('Could not refresh local data.'));
    const start = () => {
      clearInterval(timer);
      timer = setInterval(() => void refresh(true), 60 * 1000);
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void store.checkPermission();
        if (store.data?.profile) void refresh(false);
        start();
      } else if (state === 'background') {
        clearInterval(timer);
      }
    });
    start();
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [store]);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {failed ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
          <Button variant="outlined" label="다시 열기" onPress={open} />
        </View>
      ) : !store ? (
        <Loading />
      ) : (
        <StoreContext.Provider value={store}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
        </StoreContext.Provider>
      )}
    </SafeAreaProvider>
  );
}
