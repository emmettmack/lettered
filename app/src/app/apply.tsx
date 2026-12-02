import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Back, Button, Chip, Label, Sans, Screen, Serif, tap } from '@/components/ui';
import * as api from '@/lib/api';
import { sportCategories } from '@/lib/data';
import { useStore } from '@/lib/store';
import { live } from '@/lib/supabase';
import { color, font } from '@/lib/theme';

const STEPS = 3;
const photoTones: [string, string][] = [['#3A2A22', '#0F0C0A'], ['#2A3440', '#0C0F12'], ['#40302A', '#120D0B'], ['#25352A', '#0B0F0C'], ['#33302B', '#0F0E0C'], ['#2B3B44', '#0B1013']];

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

export default function Apply() {
  const { name, setName, refresh, member } = useStore();
  const [birth, setBirth] = useState('');
  const [uris, setUris] = useState<(string | null)[]>(Array(6).fill(null));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState(1);
  const [kinds, setKinds] = useState<string[]>([]);
  const [photos, setPhotos] = useState<boolean[]>(Array(6).fill(false));
  const [song, setSong] = useState('');
  const [answer, setAnswer] = useState('');
  const [vouch, setVouch] = useState('');

  const ready =
    step === 1 ? name.trim().length > 1 && kinds.length > 0 && (!live || !!isoBirth(birth)) :
    step === 2 ? (live ? uris.filter(Boolean).length === 6 : photos.filter(Boolean).length === 6) :
    song.trim().length > 1 && answer.trim().length > 1;

  const pick = async (i: number) => {
    tap();
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [3, 4], quality: 0.7 });
    if (!r.canceled) setUris((u) => u.map((x, j) => (j === i ? r.assets[0].uri : x)));
  };

  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      await api.apply({ name, birthdate: isoBirth(birth)!, categories: kinds, song, answer, vouch });
      for (let i = 0; i < 6; i++) await api.uploadPhoto(uris[i]!, i);
      await refresh();
      router.replace(member ? '/discover' : '/received');
    } catch (e) {
      setErr('Couldn’t submit that. Check your connection and try again.');
    }
    setBusy(false);
  };

  const next = () => (step < STEPS ? setStep(step + 1) : live ? submit() : router.replace('/received'));

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Back onPress={step > 1 ? () => setStep(step - 1) : undefined} />
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
          {Array.from({ length: STEPS }, (_, i) => (
            <View key={i} style={{ flex: 1, height: 2, backgroundColor: i < step ? color.sun : color.night3 }} />
          ))}
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 40, paddingBottom: 24 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {step === 1 && (
            <>
              <Serif>Who are you.</Serif>
              <Label style={{ marginTop: 40 }}>First name</Label>
              <Field value={name} onChangeText={setName} placeholder="Your name" />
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
              <Serif>Six photos.</Serif>
              <Sans muted style={{ marginTop: 14 }}>At least one doing what you do.</Sans>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 32 }}>
                {photos.map((on, i) => (
                  <Pressable
                    key={i}
                    accessibilityRole="button"
                    accessibilityLabel={on ? `Photo ${i + 1} added` : `Add photo ${i + 1}`}
                    onPress={() => (live ? pick(i) : (tap(), setPhotos(photos.map((p, j) => (j === i ? !p : p)))))}
                    style={{ width: '31.6%', aspectRatio: 3 / 4, borderRadius: 12, overflow: 'hidden', backgroundColor: color.night2, alignItems: 'center', justifyContent: 'center' }}
                  >
                    {live && uris[i] ? <Image source={{ uri: uris[i]! }} style={{ position: 'absolute', inset: 0 }} contentFit="cover" /> : on ? <LinearGradient colors={photoTones[i]} style={{ position: 'absolute', inset: 0 }} /> : <Text style={{ color: color.smoke, fontSize: 26, fontFamily: font.serif }}>+</Text>}
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {step === 3 && (
            <>
              <Serif>Last thing.</Serif>
              <Label style={{ marginTop: 40 }}>A song that’s you</Label>
              <Field value={song} onChangeText={setSong} placeholder="Song and artist" />
              <Label style={{ marginTop: 36 }}>What are you the best at?</Label>
              <Field value={answer} onChangeText={setAnswer} placeholder="One line" multiline />
              <Label style={{ marginTop: 36 }}>A member who’ll vouch · optional</Label>
              <Field value={vouch} onChangeText={setVouch} placeholder="Their name" />
            </>
          )}
        </ScrollView>

        {err && <Sans style={{ fontSize: 14, color: color.torch, marginBottom: 10 }}>{err}</Sans>}
        <Button title={step < STEPS ? 'Continue' : busy ? 'Sending…' : 'Submit'} disabled={!ready || busy} onPress={next} />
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

function Field(p: { value: string; onChangeText: (t: string) => void; placeholder: string; multiline?: boolean }) {
  return (
    <TextInput
      {...p}
      placeholderTextColor={color.smoke}
      style={{ marginTop: 10, fontFamily: font.sans, fontSize: 19, color: color.bone, borderBottomWidth: 1, borderBottomColor: color.night3, paddingVertical: 10 }}
    />
  );
}
