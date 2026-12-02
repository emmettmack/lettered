import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { tap } from '@/components/ui';
import * as api from '@/lib/api';
import { useStore } from '@/lib/store';
import { color, font } from '@/lib/theme';

const REASONS = ['Fake profile or not an athlete', 'Harassment or threats', 'Nudity or sexual content', 'Looks under 18', 'Spam or a scam', 'Something else'];

/**
 * Report or block, from a profile or a chat. Reporting also blocks.
 * Every report is read within 24 hours (see docs/app-review.md).
 */
export function SafetyMenu({ targetId, name, context, onClose, onDone }: { targetId: string; name: string; context: 'profile' | 'chat'; onClose: () => void; onDone?: () => void }) {
  const { userId } = useStore();
  const [step, setStep] = useState<'menu' | 'reasons' | 'done'>('menu');
  const [msg, setMsg] = useState('');
  const [failed, setFailed] = useState(false);

  const finish = (m: string) => { setMsg(m); setStep('done'); };
  const block = async () => {
    if (!userId) return;
    try { await api.block(userId, targetId); finish(`Blocked. You won’t see each other again.`); } catch { setFailed(true); }
  };
  const report = async (reason: string) => {
    try { await api.reportUser(targetId, reason, context); finish('Reported, and blocked. We review every report within 24 hours.'); } catch { setFailed(true); }
  };

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end', zIndex: 50 }}>
      <Pressable accessibilityLabel="Close" onPress={() => { if (step === 'done') onDone?.(); onClose(); }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(12,12,11,0.7)' }} />
      <View style={{ backgroundColor: color.night2, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 36, gap: 4 }}>
        {step === 'done' ? (
          <>
            <Text style={{ fontFamily: font.serif, fontSize: 26, color: color.bone, lineHeight: 30 }}>{msg}</Text>
            <Row label="Done" onPress={() => { onDone?.(); onClose(); }} />
          </>
        ) : step === 'reasons' ? (
          <>
            <Text style={{ fontFamily: font.serif, fontSize: 26, color: color.bone, marginBottom: 8 }}>What’s wrong?</Text>
            {REASONS.map((r) => <Row key={r} label={r} onPress={() => report(r)} />)}
            <Row label="Back" muted onPress={() => setStep('menu')} />
          </>
        ) : (
          <>
            <Text style={{ fontFamily: font.serif, fontSize: 26, color: color.bone, marginBottom: 8 }}>{name}</Text>
            <Row label={`Report ${name}`} danger onPress={() => setStep('reasons')} />
            <Row label={`Block ${name}`} onPress={block} />
            <Row label="Cancel" muted onPress={onClose} />
          </>
        )}
        {failed && <Text style={{ fontFamily: font.sans, fontSize: 13, color: color.torch, marginTop: 8 }}>That didn’t go through. Check your connection and try again.</Text>}
      </View>
    </View>
  );
}

function Row({ label, onPress, danger, muted }: { label: string; onPress: () => void; danger?: boolean; muted?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: color.night3, opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ fontFamily: font.sansMedium, fontSize: 16, color: danger ? color.torch : muted ? color.ash : color.bone }}>{label}</Text>
    </Pressable>
  );
}
