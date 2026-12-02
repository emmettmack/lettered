import { closed } from '@/lib/door';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { Back, Button, Label, Sans, Screen, Serif } from '@/components/ui';
import * as api from '@/lib/api';
import { useStore } from '@/lib/store';
import { live } from '@/lib/supabase';
import { color, font } from '@/lib/theme';

// The Roster door: Olympians, pros, top D1.
export default function Invite() {
  if (closed) return <Redirect href="/" />; // the door is shut: only sign-in, the application and Received are reachable
  const { refresh } = useStore();
  // Codes stay in the build but are closed until acceptance exists (see lib/door.ts).
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(false);
  const go = async () => {
    if (!live) return router.replace('/accepted');
    const ok = await api.redeemCode(code).catch(() => false);
    if (!ok) return setWrong(true);
    await refresh();
    router.replace('/');
  };
  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Back />
        <View style={{ flex: 1, paddingTop: 48 }}>
          <Serif>You don’t need to apply.</Serif>
          <Sans muted style={{ marginTop: 18 }}>Enter the invitation you were sent. We’ll check the roster and have you in shortly.</Sans>
          <Label style={{ marginTop: 48 }}>Invitation</Label>
          <TextInput
            value={code}
            onChangeText={(t) => { setCode(t); setWrong(false); }}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="XXXX-XXXX"
            placeholderTextColor={color.smoke}
            style={{ marginTop: 10, fontFamily: font.sans, fontSize: 22, letterSpacing: 2, color: color.bone, borderBottomWidth: 1, borderBottomColor: color.night3, paddingVertical: 10 }}
          />
          {wrong && <Sans style={{ marginTop: 12, fontSize: 14, color: color.torch }}>That invitation doesn’t work.</Sans>}
        </View>
        <Button title="Continue" disabled={code.trim().length < 4} onPress={go} />
      </KeyboardAvoidingView>
    </Screen>
  );
}
