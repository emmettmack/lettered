import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Screen } from '@/components/ui';
import { codesEnabled, membersOpen } from '@/lib/flags';
import { rulesSeen } from '@/lib/onboarding';
import { useStore } from '@/lib/store';

// Accepted: the letter and the house rules once, then the membership.
function AcceptedGate({ uid }: { uid: string }) {
  const [to, setTo] = useState<'/letter' | '/accepted' | null>(null);
  useEffect(() => { rulesSeen(uid).then((seen) => setTo(seen ? '/accepted' : '/letter')); }, [uid]);
  return to ? <Redirect href={to} /> : <Screen><View /></Screen>;
}

// After logging in or signing up: send the person to wherever they are. Never reached without a login.
export default function Status() {
  const { member, booted, stage, userId, hasProfile, door } = useStore();
  if (!booted) return <Screen><View /></Screen>;
  if (!userId) return <Redirect href="/" />;
  if (member) return <Redirect href={hasProfile ? '/discover' : '/join'} />;
  if (stage === 'accepted') return <AcceptedGate uid={userId} />;
  if (stage === 'received') return <Redirect href="/received" />;
  return <Redirect href={door === 'roster' && codesEnabled && membersOpen ? '/invite' : '/join'} />;
}
