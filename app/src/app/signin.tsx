import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { Back, Button, Label, Sans, Screen, Serif, TextLink } from '@/components/ui';
import * as api from '@/lib/api';
import { reviewEmail } from '@/lib/flags';
import { useStore } from '@/lib/store';
import { color, font } from '@/lib/theme';

// Email, then an emailed code (Supabase sends 8 digits). No passwords.
export default function SignIn() {
  const { refresh } = useStore();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const signup = mode === 'signup'; // this screen is for logging in; signing up ends the application instead
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pw, setPw] = useState('');
  const review = !!reviewEmail && !sent && email.trim().toLowerCase() === reviewEmail;

  const send = async () => {
    setBusy(true); setErr(null);
    const { error } = await api.sendCode(email.trim().toLowerCase(), signup);
    setBusy(false);
    if (error) return setErr(signup ? 'Couldn’t send that. Check the address and try again.' : 'We couldn’t find an account for that address. Check it, or sign up.');
    setSent(true);
  };

  const signInReview = async () => {
    setBusy(true); setErr(null);
    const { error } = await api.signInWithPassword(email.trim().toLowerCase(), pw);
    if (error) { setBusy(false); return setErr('That didn’t work.'); }
    await refresh();
    setBusy(false);
    router.replace('/status');
  };

  const verify = async () => {
    setBusy(true); setErr(null);
    const { error } = await api.verifyCode(email.trim().toLowerCase(), code.trim());
    if (error) { setBusy(false); return setErr('That code didn’t work.'); }
    await refresh();
    setBusy(false);
    router.replace('/status');
  };

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Back onPress={sent ? () => { setSent(false); setCode(''); setErr(null); } : undefined} />
        <View style={{ flex: 1, paddingTop: 48 }}>
          <Serif>{sent ? 'Check your email.' : 'Your email.'}</Serif>
          <Sans muted style={{ marginTop: 18 }}>{sent ? `We sent a code to ${email.trim()}.` : 'We’ll send you a code. No password.'}</Sans>
          <Label style={{ marginTop: 48 }}>{sent ? 'Code' : 'Email'}</Label>
          {sent ? (
            <TextInput value={code} onChangeText={(t) => { setCode(t.replace(/\D/g, '').slice(0, 8)); setErr(null); }} keyboardType="number-pad" textContentType="oneTimeCode" autoFocus placeholder="00000000" placeholderTextColor={color.smoke}
              style={{ marginTop: 10, fontFamily: font.sans, fontSize: 28, letterSpacing: 8, color: color.bone, borderBottomWidth: 1, borderBottomColor: err ? color.torch : color.night3, paddingVertical: 10 }} />
          ) : (
            <TextInput value={email} onChangeText={(t) => { setEmail(t); setErr(null); }} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" autoFocus placeholder="you@email.com" placeholderTextColor={color.smoke}
              style={{ marginTop: 10, fontFamily: font.sans, fontSize: 20, color: color.bone, borderBottomWidth: 1, borderBottomColor: err ? color.torch : color.night3, paddingVertical: 10 }} />
          )}
          {review && (
            <TextInput value={pw} onChangeText={(t) => { setPw(t); setErr(null); }} secureTextEntry autoCapitalize="none" placeholder="Password" placeholderTextColor={color.smoke}
              style={{ marginTop: 18, fontFamily: font.sans, fontSize: 20, color: color.bone, borderBottomWidth: 1, borderBottomColor: color.night3, paddingVertical: 10 }} />
          )}
          {err && <Sans style={{ marginTop: 12, fontSize: 14, color: color.torch }}>{err}</Sans>}
        </View>
        {sent && <TextLink title="Send it again" onPress={send} />}
        <Button title={sent ? 'Continue' : 'Send code'} disabled={busy || (review ? pw.length < 1 : sent ? code.length < 6 : !/.+@.+\..+/.test(email.trim()))} onPress={review ? signInReview : sent ? verify : send} />
      </KeyboardAvoidingView>
    </Screen>
  );
}
