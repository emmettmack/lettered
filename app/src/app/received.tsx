import { closed } from '@/lib/door';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Screen, Serif, TextLink } from '@/components/ui';
import { useStore } from '@/lib/store';
import { live } from '@/lib/supabase';
import { color, font } from '@/lib/theme';

// After applying: one word. No place in line, no timeline.
export default function Received() {
  const { refresh, stage, signOut } = useStore();
  // Live: look again now and every half minute. Acceptance arrives as a surprise.
  useEffect(() => {
    if (!live) return;
    refresh();
    const t = setInterval(refresh, 30000);
    return () => clearInterval(t);
  }, [refresh]);
  useEffect(() => { if (live && !closed && stage === 'accepted') router.replace('/letter'); }, [stage]);
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Serif style={{ fontSize: 56, lineHeight: 60 }}>Received.</Serif>
      </View>
      {live && <TextLink title="Log out" onPress={async () => { await signOut(); router.replace('/'); }} />}
      {/* Demo only: stands in for the acceptance email arriving. */}
      {!live && (
      <Pressable accessibilityRole="button" onPress={() => router.push('/letter')} style={{ alignSelf: 'center', paddingVertical: 14 }}>
        <Text style={{ fontFamily: font.sans, fontSize: 12, letterSpacing: 1.4, textTransform: 'uppercase', color: color.smoke }}>Demo · open the email</Text>
      </Pressable>
      )}
    </Screen>
  );
}
