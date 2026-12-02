import { useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { demoPasswordOk, lockDemo, unlockDemo } from '@/lib/demoGate';
import { SITE } from '@/lib/flags';
import { color, font } from '@/lib/theme';

// The small dark card: serif headline, password, one bone button, Cancel.
export function DemoPrompt({ onOk, onCancel }: { onOk: () => void; onCancel: () => void }) {
  const [pw, setPw] = useState('');
  const [wrong, setWrong] = useState(false);
  const submit = () => (demoPasswordOk(pw) ? (unlockDemo(), onOk()) : setWrong(true));
  return (
    <View style={{ width: '100%', maxWidth: 340, backgroundColor: color.night2, borderRadius: 24, padding: 28, borderWidth: 1, borderColor: color.night3 }}>
      <Text style={{ fontFamily: font.serif, fontSize: 30, lineHeight: 34, color: color.bone, letterSpacing: -0.4 }}>Developer demo</Text>
      <TextInput
        value={pw}
        onChangeText={(t) => { setPw(t); setWrong(false); }}
        onSubmitEditing={submit}
        secureTextEntry autoCapitalize="none" autoCorrect={false} autoFocus placeholder="Password" placeholderTextColor={color.smoke}
        accessibilityLabel="Password"
        style={{ marginTop: 22, fontFamily: font.sans, fontSize: 16, color: color.bone, borderBottomWidth: 1, borderBottomColor: wrong ? color.torch : color.night3, paddingVertical: 8, outlineStyle: 'none' } as any}
      />
      <Text style={{ height: 20, marginTop: 8, fontFamily: font.sans, fontSize: 13, color: color.torch }}>{wrong ? 'Wrong password.' : ''}</Text>
      <Pressable accessibilityRole="button" onPress={submit} style={({ pressed }) => ({ marginTop: 12, height: 52, borderRadius: 26, backgroundColor: color.bone, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.9 : 1 })}>
        <Text style={{ fontFamily: font.sansSemi, fontSize: 16, color: color.night }}>Open</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onCancel} style={{ paddingTop: 18, alignItems: 'center' }}>
        <Text style={{ fontFamily: font.sans, fontSize: 15, color: color.ash }}>Cancel</Text>
      </Pressable>
    </View>
  );
}

/** Full screen, before any of the demo. Shown when /demo/ is opened without the unlock. */
export function DemoGate({ onOk }: { onOk: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: color.night, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <DemoPrompt onOk={onOk} onCancel={() => { if (Platform.OS === 'web') window.location.assign('/'); }} />
    </View>
  );
}

/** Quiet corner text on the app's outer frame (wide windows). Opens the prompt; success goes to /demo/. */
export function DeveloperDemoButton() {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button" onPress={() => setOpen(true)}
        // @ts-ignore web-only hover events
        onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
        style={{ position: 'absolute', right: 20, bottom: 14, zIndex: 20 }}
      >
        <Text style={{ fontFamily: font.sans, fontSize: 12, color: hover ? color.ash : color.smoke }}>Developer Demo</Text>
      </Pressable>
      {open && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100, backgroundColor: 'rgba(12,12,11,0.72)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <DemoPrompt onOk={() => { window.location.assign(SITE + '/demo/'); }} onCancel={() => setOpen(false)} />
        </View>
      )}
    </>
  );
}

/** Inside the demo: clears the unlock and returns to the front page. */
export function ExitDemo({ style }: { style?: object }) {
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => { lockDemo(); if (Platform.OS === 'web') window.location.assign('/'); }}
      // @ts-ignore web-only hover events
      onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
      style={style}
    >
      <Text style={{ fontFamily: font.sans, fontSize: 12, color: hover ? color.ash : color.smoke }}>Exit demo</Text>
    </Pressable>
  );
}
