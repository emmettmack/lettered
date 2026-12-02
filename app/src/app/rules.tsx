import { closed } from '@/lib/door';
import { router, Redirect } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { Band, Button, Sans, Screen, Serif } from '@/components/ui';
import { markRulesSeen } from '@/lib/onboarding';
import { useStore } from '@/lib/store';
import { color, font } from '@/lib/theme';

const RULES = [
  'Members only. Nobody outside sees you here.',
  'No screenshots. The first is a warning. The second removes you.',
  'Don’t say who is a member.',
  'Be who your photos say you are.',
  'Be kind. We remove anyone who isn’t.',
];

// Shown once, right after the letter.
export default function Rules() {
  if (closed) return <Redirect href="/" />; // the door is shut: only sign-in, the application and Received are reachable
  const { userId } = useStore();
  const agree = async () => { if (userId) await markRulesSeen(userId); router.replace('/nominate'); };
  return (
    <Screen>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 72, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        <Serif style={{ fontSize: 48, lineHeight: 52 }}>House rules.</Serif>
        <Band style={{ marginTop: 22 }} />
        <View style={{ marginTop: 36 }}>
          {RULES.map((r, i) => (
            <View key={r} style={{ flexDirection: 'row', gap: 18, paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: color.night3 }}>
              <Sans muted style={{ fontFamily: font.serif, fontSize: 22, width: 22 }}>{i + 1}</Sans>
              <Sans style={{ flex: 1, fontSize: 18, lineHeight: 26 }}>{r}</Sans>
            </View>
          ))}
        </View>
      </ScrollView>
      <Button title="I agree" onPress={agree} />
    </Screen>
  );
}
