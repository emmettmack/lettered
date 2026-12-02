import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { tap } from '@/components/ui';
import { prepareFile, prepareUri } from '@/lib/photos';
import { color, font } from '@/lib/theme';

export const SLOTS = 6;
export const MIN_PHOTOS = 3;
const sampleTones: [string, string][] = [['#3A2A22', '#0F0C0A'], ['#2A3440', '#0C0F12'], ['#40302A', '#120D0B'], ['#25352A', '#0B0F0C'], ['#33302B', '#0F0E0C'], ['#2B3B44', '#0B1013']];

/**
 * Six photo slots. Drag photos in (browser) or tap to choose several at once.
 * Tap a photo, then another slot, to swap or move it. The first photo is the main one.
 * In the demo (`demo`), tapping an empty slot adds a sample instead of opening the library.
 */
export function PhotoGrid({ uris, setUris, demo }: { uris: (string | null)[]; setUris: (f: (u: (string | null)[]) => (string | null)[]) => void; demo?: boolean }) {
  const [selected, setSelected] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const web = Platform.OS === 'web';
  const left = SLOTS - uris.filter(Boolean).length;

  /** Fill empty slots in order. Extras are dropped. */
  const add = useCallback(async (jobs: Promise<string | null>[]) => {
    setWorking(true); setNote(null);
    const done = (await Promise.all(jobs)).filter((x): x is string => !!x);
    if (done.length < jobs.length) setNote('One of those isn’t a photo we can use.');
    setUris((u) => {
      const next = [...u];
      let spare = 0;
      for (const uri of done) {
        const slot = next.findIndex((x) => !x);
        if (slot === -1) { spare++; continue; }
        next[slot] = uri;
      }
      if (spare) setNote('Only six fit. Remove one to add another.');
      return next;
    });
    setWorking(false);
  }, [setUris]);

  // Browser: drop photos anywhere on the page.
  const addRef = useRef(add);
  addRef.current = add;
  useEffect(() => {
    if (!web) return;
    let depth = 0;
    const has = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
    const enter = (e: DragEvent) => { if (has(e)) { e.preventDefault(); depth++; setOver(true); } };
    const overFn = (e: DragEvent) => { if (has(e)) e.preventDefault(); };
    const leave = (e: DragEvent) => { if (has(e)) { depth = Math.max(0, depth - 1); if (!depth) setOver(false); } };
    const drop = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault(); depth = 0; setOver(false);
      const files = Array.from(e.dataTransfer!.files);
      if (files.length) addRef.current(files.map((f) => prepareFile(f)));
    };
    // Copy in Photos, paste here.
    const paste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name));
      if (files.length) { e.preventDefault(); addRef.current(files.map((f) => prepareFile(f))); }
    };
    window.addEventListener('paste', paste);
    window.addEventListener('dragenter', enter); window.addEventListener('dragover', overFn);
    window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter); window.removeEventListener('dragover', overFn);
      window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); window.removeEventListener('paste', paste);
    };
  }, [web]);

  const choose = async () => {
    if (left <= 0) return setNote('Only six fit. Remove one to add another.');
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: left, quality: 0.8 });
    if (!r.canceled) add(r.assets.map((a) => prepareUri(a.uri)));
  };

  const press = (i: number) => {
    tap(); setNote(null);
    const has = !!uris[i];
    if (selected === null) {
      if (has) return setSelected(i);
      if (demo) return setUris((u) => u.map((x, j) => (j === i ? `sample:${i}` : x)));
      return void choose();
    }
    if (selected !== i) setUris((u) => { const n = [...u]; [n[selected], n[i]] = [n[i], n[selected]]; return n; });
    setSelected(null);
  };

  const remove = (i: number) => { tap(); setSelected(null); setNote(null); setUris((u) => u.map((x, j) => (j === i ? null : x))); };

  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 22, padding: 6, marginHorizontal: -6, borderRadius: 18, borderWidth: 1, borderStyle: 'dashed', borderColor: over ? color.bone : 'transparent', backgroundColor: over ? 'rgba(241,238,231,0.06)' : 'transparent' }}>
        {uris.map((uri, i) => (
          <View key={i} style={{ width: '31.6%', aspectRatio: 3 / 4 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={uri ? (selected === i ? `Photo ${i + 1}, selected` : `Photo ${i + 1}`) : `Add photo ${i + 1}`}
              onPress={() => press(i)}
              style={{ flex: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: color.night2, alignItems: 'center', justifyContent: 'center', borderWidth: selected === i ? 2 : 0, borderColor: color.bone }}
            >
              {uri ? (
                uri.startsWith('sample:')
                  ? <LinearGradient colors={sampleTones[i]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
                  : <Image source={{ uri }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" />
              ) : (
                <Text style={{ color: color.smoke, fontSize: 26, fontFamily: font.serif }}>{selected !== null ? '→' : '+'}</Text>
              )}
              {uri && i === 0 && (
                <View style={{ position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: 'rgba(12,12,11,0.7)' }}>
                  <Text style={{ fontFamily: font.sansMedium, fontSize: 11, color: color.bone, letterSpacing: 0.5 }}>Main</Text>
                </View>
              )}
            </Pressable>
            {uri ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove photo ${i + 1}`}
                hitSlop={8}
                onPress={() => remove(i)}
                style={{ position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(12,12,11,0.75)', alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: color.bone, fontSize: 13 }}>✕</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>
      <Text style={{ fontFamily: font.sans, fontSize: 13, color: note ? color.torch : color.smoke, marginTop: 18 }}>
        {working ? 'Getting them ready…' : note ?? `${uris.filter(Boolean).length} of ${SLOTS}. At least ${MIN_PHOTOS}. ${web ? 'Drag photos in from Photos or a folder, paste them, or tap a slot. ' : 'Tap a slot to choose several. '}Tap a photo, then another slot, to swap.`}
      </Text>
    </View>
  );
}
