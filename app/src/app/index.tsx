import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Torch } from '@/components/Torch';
import { Button, Sans, Screen, TextLink } from '@/components/ui';
import { codesEnabled, membersOpen } from '@/lib/flags';
import { rulesSeen } from '@/lib/onboarding';
import { live } from '@/lib/supabase';
import { useStore } from '@/lib/store';
import { color, font } from '@/lib/theme';

// Accepted: the letter and the house rules once, then the membership.
function AcceptedGate({ uid }: { uid: string }) {
  const [to, setTo] = useState<'/letter' | '/accepted' | null>(null);
  useEffect(() => { rulesSeen(uid).then((seen) => setTo(seen ? '/accepted' : '/letter')); }, [uid]);
  return to ? <Redirect href={to} /> : <Screen><View /></Screen>;
}

// The cover. Says almost nothing.
export default function Cover() {
  const { member, setDoor, booted, stage, userId, hasProfile, door } = useStore();
  if (!booted) return <Screen><View /></Screen>;
  if (live && userId) {
    if (member) return <Redirect href={hasProfile ? '/discover' : '/join'} />;
    if (stage === 'accepted') return <AcceptedGate uid={userId} />;
    if (stage === 'received') return <Redirect href="/received" />;
    return <Redirect href={door === 'roster' && codesEnabled && membersOpen ? '/invite' : '/join'} />;
  }
  if (member) return <Redirect href="/discover" />;
  const go = (d: 'apply' | 'roster', to: '/join' | '/invite') => { setDoor(d); router.push(live ? '/signin' : to === '/invite' && !membersOpen ? '/join' : to); };

  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Torch height={210} />
        <Sans style={{ marginTop: 28, fontFamily: font.serif, fontSize: 64, lineHeight: 68, letterSpacing: -1.4 }}>lettered</Sans>
        <Sans muted style={{ marginTop: 10, fontFamily: font.serif, fontSize: 21, lineHeight: 28, color: color.ash }}>A private room for athletes.</Sans>
      </View>
      <View style={{ gap: 4 }}>
        <Button title="Apply" onPress={() => go('apply', '/join')} />
        <TextLink title="I was invited" onPress={() => go('roster', '/invite')} />
      </View>
    </Screen>
  );
}
