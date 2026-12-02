import { HankenGrotesk_400Regular, HankenGrotesk_500Medium, HankenGrotesk_600SemiBold } from '@expo-google-fonts/hanken-grotesk';
import { Newsreader_300Light, Newsreader_300Light_Italic } from '@expo-google-fonts/newsreader';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DemoGate } from '@/components/DemoGate';
import { PhoneFrame } from '@/components/PhoneFrame';
import { demoUnlocked } from '@/lib/demoGate';
import { StoreProvider } from '@/lib/store';
import { live } from '@/lib/supabase';
import '@/lib/webInputReset';
import { color } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

export default function Root() {
  const [loaded] = useFonts({
    Newsreader_300Light,
    Newsreader_300Light_Italic,
    HankenGrotesk_400Regular,
    HankenGrotesk_500Medium,
    HankenGrotesk_600SemiBold,
  });

  // The mock build (/demo/, no Supabase) is locked until the password is entered. Web only.
  const [unlocked, setUnlocked] = useState(demoUnlocked);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;
  if (Platform.OS === 'web' && !live && !unlocked) return <DemoGate onOk={() => setUnlocked(true)} />;

  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style="light" />
        <PhoneFrame>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.night }, animation: 'fade_from_bottom' }}>
            <Stack.Screen name="index" options={{ animation: 'fade' }} />
            <Stack.Screen name="(tabs)" options={{ animation: 'fade', gestureEnabled: false }} />
            <Stack.Screen name="membership" options={{ presentation: 'formSheet', sheetAllowedDetents: [0.52], sheetCornerRadius: 38, contentStyle: { backgroundColor: color.night2 } }} />
            <Stack.Screen name="match/[id]" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
            <Stack.Screen name="chat/[id]" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="travel" options={{ animation: 'slide_from_right' }} />
          </Stack>
        </PhoneFrame>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
