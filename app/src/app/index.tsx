import { Redirect, router } from 'expo-router';
import { View } from 'react-native';
import { Torch } from '@/components/Torch';
import { Button, Sans, Screen, TextLink } from '@/components/ui';
import { membersOpen } from '@/lib/flags';
import { live } from '@/lib/supabase';
import { useStore } from '@/lib/store';
import { color, font } from '@/lib/theme';

// The cover. Every time: log in or sign up. It never routes you anywhere on its own.
export default function Cover() {
  const { member, setDoor, booted, userId, signOut } = useStore();
  if (!booted) return <Screen><View /></Screen>;

  // The mock demo (no backend) keeps its original cover.
  if (!live) {
    if (member) return <Redirect href="/discover" />;
    const go = (d: 'apply' | 'roster', to: '/join' | '/invite') => { setDoor(d); router.push(to === '/invite' && !membersOpen ? '/join' : to); };
    return (
      <Cover_ title="Apply" onPrimary={() => go('apply', '/join')} secondary="I was invited" onSecondary={() => go('roster', '/invite')} />
    );
  }

  return (
    <Cover_
      title="Sign up"
      // Starting a new sign-up always starts clean, even on a browser that is already signed in.
      onPrimary={async () => { if (userId) await signOut(); router.push({ pathname: '/signin', params: { mode: 'signup' } }); }}
      secondary="Log in"
      onSecondary={() => (userId ? router.push('/status') : router.push({ pathname: '/signin', params: { mode: 'login' } }))}
    />
  );
}

function Cover_({ title, onPrimary, secondary, onSecondary }: { title: string; onPrimary: () => void; secondary: string; onSecondary: () => void }) {
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Torch height={210} />
        <Sans style={{ marginTop: 28, fontFamily: font.serif, fontSize: 64, lineHeight: 68, letterSpacing: -1.4 }}>lettered</Sans>
        <Sans muted style={{ marginTop: 10, fontFamily: font.serif, fontSize: 21, lineHeight: 28, color: color.ash }}>A private room for athletes.</Sans>
      </View>
      <View style={{ gap: 4 }}>
        <Button title={title} onPress={onPrimary} />
        <TextLink title={secondary} onPress={onSecondary} />
      </View>
    </Screen>
  );
}
