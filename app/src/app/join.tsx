import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { LegalLinks } from '@/components/LegalLinks';
import { MIN_PHOTOS, PhotoGrid } from '@/components/PhotoGrid';
import { Back, Button, Chip, Label, Sans, Screen, Serif } from '@/components/ui';
import * as api from '@/lib/api';
import { sportCategories } from '@/lib/data';
import { clearDraft, loadDraft, saveDraft } from '@/lib/draft';
import { phoneVerify } from '@/lib/flags';
import { useStore } from '@/lib/store';
import { live } from '@/lib/supabase';
import { color, font } from '@/lib/theme';

const STEPS = 4;
// Phone is skipped for now (no SMS provider yet). Flip to collect it again.
const askPhone = false;

// MM/DD/YYYY to ISO. Null if it isn't a real date or the person is under 18.
function isoBirth(t: string): string | null {
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  const eighteen = new Date(); eighteen.setFullYear(eighteen.getFullYear() - 18);
  if (dt > eighteen || y < 1940) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// (303) 555-0123, built up as you type. US numbers for now: Los Angeles first.
const phoneDigits = (t: string) => t.replace(/\D/g, '').replace(/^1(?=\d{10})/, '').slice(0, 10);
const fmtPhone = (d: string) => (d.length > 6 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d.length > 3 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : d.length ? `(${d}` : '');
const igOk = (t: string) => { const h = t.replace(/^@/, ''); return !h || /^[a-z0-9._]{1,30}$/.test(h); };

// Route is /join, not /apply: expo-router's baseUrl (/app) strips the prefix of any path that starts with it, so /apply became /app/ly.
export default function Apply() {
  const { setName, refresh, member, booted, userId } = useStore();
  // Starts empty on purpose: the form never fills in someone else's (or an old test) name.
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneSent, setPhoneSent] = useState(false);
  const [phoneCode, setPhoneCode] = useState('');
  const [phoneOk, setPhoneOk] = useState(false);
  const [insta, setInsta] = useState('');
  const [birth, setBirth] = useState('');
  const [uris, setUris] = useState<(string | null)[]>(Array(6).fill(null));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState(1);
  const [kinds, setKinds] = useState<string[]>([]);
  const scroll = useRef<ScrollViewInstance>(null);
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [step]);
  const [song, setSong] = useState('');
  const [answer, setAnswer] = useState('');
  const [vouch, setVouch] = useState('');
  // Signing up: the whole application first, the email last. Nobody has an account until they have built a profile.
  // Decided once, when the app has checked for a session, so the steps do not change under you.
  const [needEmail, setNeedEmail] = useState<boolean | null>(null);
  useEffect(() => { if (needEmail === null && (booted || !live)) setNeedEmail(live && !userId); }, [booted, userId, needEmail]);
  const total = needEmail ? 5 : 4;
  const [email, setEmail] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [emailCode, setEmailCode] = useState('');

  // The application is saved on this phone as they go, and forgotten once it is sent.
  const [restored, setRestored] = useState(!live);
  useEffect(() => {
    if (!live) return;
    loadDraft().then((d) => {
      if (d) {
        const f = d.fields;
        setFirst(f.first); setLast(f.last); setBirth(f.birth); setInsta(f.insta); setKinds(f.kinds);
        setSong(f.song); setAnswer(f.answer); setVouch(f.vouch); setEmail(f.email); setStep(f.step); setCodeSent(f.codeSent);
        setUris(d.photos);
      }
      setRestored(true);
    });
  }, []);
  useEffect(() => {
    if (!live || !restored) return;
    const t = setTimeout(() => saveDraft({ fields: { first, last, birth, insta, kinds, song, answer, vouch, email, step, codeSent }, photos: uris }), 400);
    return () => clearTimeout(t);
  }, [restored, first, last, birth, insta, kinds, song, answer, vouch, email, step, codeSent, uris]);

  const digits = phoneDigits(phone);
  const photoCount = uris.filter(Boolean).length;
  const verifying = askPhone && live && phoneVerify && !phoneOk;
  const ready =
    step === 1 ? first.trim().length > 1 && last.trim().length > 0 && kinds.length > 0 && (!live || !!isoBirth(birth)) :
    step === 2 ? (!askPhone || !live || digits.length === 10) && igOk(insta) && (!live || insta.replace(/^@/, '').length > 0) && (!phoneSent || phoneCode.length >= 6) :
    step === 3 ? photoCount >= MIN_PHOTOS :
    step === 5 ? (codeSent ? emailCode.length >= 6 : /.+@.+\..+/.test(email.trim())) :
    song.trim().length > 1 && answer.trim().length > 1;

  const sendPhone = async () => {
    setBusy(true); setErr(null);
    const { error } = await api.sendPhoneCode(`+1${digits}`);
    setBusy(false);
    if (error) return setErr('Couldn’t text that number. Check it and try again.');
    setPhoneSent(true);
  };
  const verifyPhone = async () => {
    setBusy(true); setErr(null);
    const { error } = await api.verifyPhoneCode(`+1${digits}`, phoneCode.trim());
    setBusy(false);
    if (error) return setErr('That code didn’t work.');
    setPhoneOk(true); setStep(3);
  };

  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      setName(first.trim());
      await api.apply({ name: first.trim(), lastName: last.trim(), phone: askPhone ? `+1${digits}` : '', instagram: insta.trim().replace(/^@/, '').toLowerCase(), birthdate: isoBirth(birth)!, categories: kinds, song, answer, vouch });
      const chosen = uris.filter((u): u is string => !!u);
      for (let i = 0; i < chosen.length; i++) await api.uploadPhoto(chosen[i], i);
      await clearDraft();
      await refresh();
      router.replace(member ? '/discover' : '/received');
    } catch (e) {
      setErr('Couldn’t submit that. Check your connection and try again.');
    }
    setBusy(false);
  };

  // The last step: email, then the code. The code creates the account and sends the application in one go.
  const sendEmail = async () => {
    setBusy(true); setErr(null);
    const { error } = await api.sendCode(email.trim().toLowerCase(), true);
    setBusy(false);
    if (error) return setErr('Couldn’t send that. Check the address and try again.');
    setCodeSent(true);
  };
  const verifyAndSubmit = async () => {
    setBusy(true); setErr(null);
    const { error } = await api.verifyCode(email.trim().toLowerCase(), emailCode.trim());
    if (error) { setBusy(false); return setErr('That code didn’t work.'); }
    // An address that already has an account is just logged in. Its existing application is not overwritten.
    const state = await api.applicationState().catch(() => 'none');
    if (state !== 'none') { await clearDraft(); await refresh(); setBusy(false); return router.replace('/status'); }
    setBusy(false);
    await submit();
  };

  const next = () => {
    if (step === 2 && verifying) return phoneSent ? verifyPhone() : sendPhone();
    if (step === 5) return codeSent ? verifyAndSubmit() : sendEmail();
    if (step < total) return setStep(step + 1);
    return live ? submit() : router.replace('/received');
  };

  if (needEmail === null || !restored) return <Screen><View /></Screen>;

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Back onPress={step > 1 ? () => setStep(step - 1) : undefined} />
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
          {Array.from({ length: total }, (_, i) => (
            <View key={i} style={{ flex: 1, height: 2, backgroundColor: i < step ? color.sun : color.night3 }} />
          ))}
        </View>

        <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 40, paddingBottom: 24 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {step === 1 && (
            <>
              <Serif>Who are you.</Serif>
              <Label style={{ marginTop: 40 }}>First name</Label>
              <Field value={first} onChangeText={setFirst} placeholder="First name" autoComplete="given-name" autoCapitalize="words" />
              <Label style={{ marginTop: 36 }}>Last name</Label>
              <Field value={last} onChangeText={setLast} placeholder="Last name" autoComplete="family-name" autoCapitalize="words" />
              <Sans muted style={{ fontSize: 13, marginTop: 8 }}>Members only ever see your first name.</Sans>
              {live && (
                <>
                  <Label style={{ marginTop: 36 }}>Birthday</Label>
                  <BirthdayField value={birth} onChange={setBirth} />
                </>
              )}
              <Label style={{ marginTop: 36 }}>What you do</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                {sportCategories.map((k) => (
                  <Chip key={k} label={k} on={kinds.includes(k)} onPress={() => setKinds(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k])} />
                ))}
              </View>
            </>
          )}

          {step === 2 && (
            <>
              <Serif>{askPhone ? 'How we reach you.' : 'Your Instagram.'}</Serif>
              <Sans muted style={{ marginTop: 14 }}>Only the committee sees this. It's never shown to members.</Sans>
              {askPhone && (
                <>
                  <Label style={{ marginTop: 40 }}>Phone</Label>
                  <Field value={fmtPhone(digits)} onChangeText={(t) => { setPhone(t); setPhoneSent(false); setPhoneOk(false); setPhoneCode(''); }} placeholder="(303) 555-0123" keyboardType="phone-pad" autoComplete="tel" />
                </>
              )}
              {askPhone && phoneSent && (
                <>
                  <Label style={{ marginTop: 36 }}>Code we texted you</Label>
                  <Field value={phoneCode} onChangeText={(t) => setPhoneCode(t.replace(/\D/g, '').slice(0, 8))} placeholder="000000" keyboardType="number-pad" autoComplete="one-time-code" />
                </>
              )}
              <Label style={{ marginTop: askPhone ? 36 : 40 }}>{live ? 'Instagram' : 'Instagram · optional'}</Label>
              <Field value={insta} onChangeText={(t) => setInsta(t.toLowerCase().replace(/\s/g, ''))} placeholder="@handle" autoCapitalize="none" />
              {!igOk(insta) && <Sans style={{ fontSize: 13, color: color.torch, marginTop: 8 }}>Letters, numbers, dots and underscores only.</Sans>}
            </>
          )}

          {step === 3 && (
            <>
              <Serif>Your photos.</Serif>
              <Sans muted style={{ marginTop: 14 }}>Three to six. At least one doing what you do.</Sans>
              <PhotoGrid uris={uris} setUris={setUris} demo={!live} />
            </>
          )}

          {step === 4 && (
            <>
              <Serif>{needEmail ? 'Almost there.' : 'Last thing.'}</Serif>
              <Label style={{ marginTop: 40 }}>A song that’s you</Label>
              <Field value={song} onChangeText={setSong} placeholder="Song and artist" />
              <Label style={{ marginTop: 36 }}>What are you the best at?</Label>
              <Field value={answer} onChangeText={setAnswer} placeholder="One line" multiline />
              <Label style={{ marginTop: 36 }}>A member who’ll vouch · optional</Label>
              <Field value={vouch} onChangeText={setVouch} placeholder="Their name" />
            </>
          )}

          {step === 5 && (
            <>
              <Serif>{codeSent ? 'Check your email.' : 'Your email.'}</Serif>
              <Sans muted style={{ marginTop: 14 }}>{codeSent ? `We sent a code to ${email.trim()}.` : 'The last step. We’ll email you a code. It creates your account and sends your application.'}</Sans>
              <Label style={{ marginTop: 40 }}>{codeSent ? 'Code' : 'Email'}</Label>
              {codeSent
                ? <Field value={emailCode} onChangeText={(t) => setEmailCode(t.replace(/\D/g, '').slice(0, 8))} placeholder="00000000" keyboardType="number-pad" autoComplete="one-time-code" />
                : <Field value={email} onChangeText={(t) => { setEmail(t); setErr(null); }} placeholder="you@email.com" keyboardType="email-address" autoComplete="email" autoCapitalize="none" />}
              <Sans muted style={{ fontSize: 13, marginTop: 28, marginBottom: 10 }}>By submitting, you agree to our Terms and Privacy Policy.</Sans>
              <LegalLinks align="flex-start" />
            </>
          )}
        </ScrollView>

        {err && <Sans style={{ fontSize: 14, color: color.torch, marginBottom: 10 }}>{err}</Sans>}
        <Button title={step === 2 && verifying ? (phoneSent ? 'Verify' : 'Send code') : step === 5 && !codeSent ? 'Send code' : step < total ? 'Continue' : busy ? 'Sending…' : 'Submit'} disabled={!ready || busy} onPress={next} />
      </KeyboardAvoidingView>
    </Screen>
  );
}

// MM/DD/YYYY with the slashes always showing. Type digits only; they fill in between the slashes.
const fmtBirth = (d: string) => [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join('/');
function BirthdayField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [focus, setFocus] = useState(false);
  const digits = value.replace(/\D/g, '').slice(0, 8);
  const template: (number | '/')[] = [0, 1, '/', 2, 3, '/', 4, 5, 6, 7];
  const hint = 'MMDDYYYY';
  return (
    <View style={{ marginTop: 10, borderBottomWidth: 1, borderBottomColor: focus ? color.ash : color.night3, paddingVertical: 10 }}>
      <Text style={{ fontFamily: font.sans, fontSize: 19, letterSpacing: 1.5 }}>
        {template.map((c, k) => c === '/'
          ? <Text key={k} style={{ color: color.smoke }}>/</Text>
          : <Text key={k} style={{ color: digits[c] ? color.bone : c === digits.length && focus ? color.ash : color.smoke }}>{digits[c] ?? hint[c]}</Text>)}
      </Text>
      <TextInput
        accessibilityLabel="Birthday, month day year"
        value={digits}
        onChangeText={(t) => onChange(fmtBirth(t.replace(/\D/g, '').slice(0, 8)))}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        keyboardType="number-pad"
        maxLength={8}
        caretHidden
        style={[StyleSheet.absoluteFill, { opacity: 0, color: 'transparent' }]}
      />
    </View>
  );
}

function Field(p: { value: string; onChangeText: (t: string) => void; placeholder: string; multiline?: boolean; keyboardType?: 'phone-pad' | 'number-pad' | 'email-address'; autoComplete?: 'tel' | 'given-name' | 'family-name' | 'one-time-code' | 'email'; autoCapitalize?: 'none' | 'words' }) {
  return (
    <TextInput
      {...p}
      placeholderTextColor={color.smoke}
      style={{ marginTop: 10, fontFamily: font.sans, fontSize: 19, color: color.bone, borderBottomWidth: 1, borderBottomColor: color.night3, paddingVertical: 10 }}
    />
  );
}
