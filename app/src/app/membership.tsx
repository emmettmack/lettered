import { closed } from '@/lib/door';
import { router, Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { LegalLinks } from '@/components/LegalLinks';
import { tap, TextLink } from '@/components/ui';
import * as api from '@/lib/api';
import { codesEnabled } from '@/lib/flags';
import { store } from '@/lib/purchases';
import { useStore } from '@/lib/store';
import { live } from '@/lib/supabase';
import { color, font } from '@/lib/theme';

// Stand-in for the App Store subscription sheet. Wired to real in-app purchase later.
export default function Membership() {
  if (closed) return <Redirect href="/" />; // the door is shut: only sign-in, the application and Received are reachable
  const { becomeMember, refresh, userId } = useStore();
  const [busy, setBusy] = useState(false);
  const [price, setPrice] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (live && store.available) store.offer().then((o) => setPrice(o?.price ?? null)).catch(() => {}); }, []);

  // Live: buy from the App Store, then wait for the server to record it. The server decides, not the app.
  const buy = async () => {
    if (!userId) return;
    tap(); setBusy(true); setErr(null);
    const r = await store.buy(userId).catch(() => 'cancelled' as const);
    if (r === 'unclaimed') setErr('Your purchase went through. We’re finishing setting it up. Tap Restore purchases in a minute.');
    if (r === 'bought') {
      for (let i = 0; i < 12; i++) {
        if (await api.isMember().catch(() => false)) { await refresh(); if (router.canDismiss()) router.dismissAll(); return router.replace('/'); }
        await new Promise((res) => setTimeout(res, 1500));
      }
      setErr('Your purchase is going through. Reopen the app in a minute.');
    }
    setBusy(false);
  };

  const confirm = () => {
    tap();
    setBusy(true);
    setTimeout(() => {
      becomeMember();
      if (router.canDismiss()) router.dismissAll();
      router.replace('/discover');
    }, 900);
  };

  return (
    <View style={{ flex: 1, backgroundColor: color.night2, padding: 24, paddingTop: 28 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontFamily: font.sansSemi, fontSize: 17, color: color.bone }}>Subscription</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={() => router.back()} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#9A9AA0', fontSize: 15 }}>✕</Text>
        </Pressable>
      </View>
      <Line k="lettered" v="Membership" />
      <Line k="Price" v={price ?? '$7.99 per month'} />
      <Line k="Renews" v="Monthly until cancelled" />
      <View style={{ flex: 1 }} />
      {live && store.available ? (
        <Pressable accessibilityRole="button" disabled={busy} onPress={buy} style={({ pressed }) => ({ height: 54, borderRadius: 16, backgroundColor: color.bone, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.9 : 1 })}>
          {busy ? <ActivityIndicator color={color.night} /> : <Text style={{ fontFamily: font.sansSemi, fontSize: 16, color: color.night }}>Subscribe</Text>}
        </Pressable>
      ) : live ? (
        <Text style={{ fontFamily: font.serif, fontSize: 20, color: color.ash, textAlign: 'center', marginBottom: 8 }}>Membership opens at launch.{codesEnabled ? ' Have a code? Use it from the last screen.' : ''}</Text>
      ) : (
      <Pressable accessibilityRole="button" disabled={busy} onPress={confirm} style={({ pressed }) => ({ height: 54, borderRadius: 16, backgroundColor: color.bone, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.9 : 1 })}>
        {busy ? <ActivityIndicator color={color.night} /> : <Text style={{ fontFamily: font.sansSemi, fontSize: 16, color: color.night }}>Subscribe</Text>}
      </Pressable>
      )}
      {err && <Text style={{ fontFamily: font.sans, fontSize: 13, color: color.torch, textAlign: 'center', marginTop: 10 }}>{err}</Text>}
      {live && <TextLink title="Restore purchases" onPress={async () => { if (store.available && userId) await store.restore(userId).catch(() => 'nothing'); await refresh(); router.replace('/'); }} />}
      <Text style={{ fontFamily: font.sans, fontSize: 11, lineHeight: 16, color: color.smoke, textAlign: 'center', marginTop: 12 }}>
        Payment is charged to your Apple ID when you confirm. Your membership renews monthly at $7.99 unless you cancel at least 24 hours before the period ends. Manage or cancel in your Apple ID settings.
      </Text>
      {!live && <Text style={{ fontFamily: font.sans, fontSize: 12, color: color.smoke, textAlign: 'center', marginTop: 8 }}>Demo. No charge is made.</Text>}
      <View style={{ marginTop: 14 }}><LegalLinks /></View>
    </View>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: '#2C2C2E' }}>
      <Text style={{ fontFamily: font.sans, fontSize: 15, color: '#9A9AA0' }}>{k}</Text>
      <Text style={{ fontFamily: font.sans, fontSize: 15, color: color.bone }}>{v}</Text>
    </View>
  );
}
