import { closed } from '@/lib/door';
import { membersOpen } from '@/lib/flags';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as api from './api';
import { openers, people as mockPeople, type Message, type Mode, type Person } from './data';
import { overlaps, today } from './dates';
import { LA, type GeoPlace } from './geo';
import { live, supabase } from './supabase';

// App state. With a Supabase project configured it syncs to the backend. Without one it runs on mock data (the public demo).
export type Trip = { id: string; place: GeoPlace; start: string; end: string; reason: string };
export const MAX_TRIPS = 2;

/** Why a window can't be saved, or null if it can. */
export function tripProblem(existing: Trip[], t: Trip): string | null {
  const others = existing.filter((x) => x.id !== t.id);
  if (others.length >= MAX_TRIPS) return 'You can have two windows at a time.';
  if (t.end < today()) return 'That window has already passed.';
  if (others.some((x) => overlaps(x, t))) return 'That overlaps another window.';
  return null;
}

/** Where a signed-in person stands. A rejection reads as 'received', forever. */
export type Stage = 'out' | 'none' | 'received' | 'accepted' | 'member';

type Preview = { text: string; unread: boolean; talked: boolean };

type State = {
  booted: boolean; // live only: session checked
  userId: string | null;
  stage: Stage;
  hasProfile: boolean;
  door: 'roster' | 'apply' | null;
  name: string;
  member: boolean;
  mode: Mode;
  seen: Record<Mode, string[]>;
  matches: string[]; // other people's ids, newest first
  threads: Record<string, Message[]>;
  read: Record<string, number>;
  hideFromSchool: boolean;
  paused: boolean;
  noticed: boolean;
  vouchesLeft: number;
  home: GeoPlace;
  trips: Trip[];
  people: Person[]; // everyone the app can show right now
};

const initial: State = {
  booted: !live,
  userId: null,
  stage: 'out',
  hasProfile: false,
  door: null,
  name: '',
  member: false,
  mode: 'Date',
  seen: { Date: [], Friends: [] },
  matches: [],
  threads: {},
  read: {},
  hideFromSchool: false,
  paused: false,
  noticed: false,
  vouchesLeft: 2,
  home: LA,
  trips: [],
  people: live ? [] : mockPeople,
};

const DEFAULT_TONES: [string, string][] = [['#2D2D2A', '#0D0D0C']];
const modeOf = (s: string): Mode => (s === 'friends' ? 'Friends' : 'Date');

type Actions = {
  setDoor: (d: State['door']) => void;
  setName: (n: string) => void;
  becomeMember: () => void;
  setMode: (m: Mode) => void;
  decide: (id: string, yes: boolean) => Promise<boolean>; // true on a match
  send: (id: string, text: string) => void;
  markRead: (id: string, count: number) => void;
  loadThread: (id: string) => () => void; // returns an unsubscribe
  preview: (id: string) => Preview;
  saveTrip: (t: Trip) => Promise<string | null>; // an error message, or null
  removeTrip: (id: string) => void;
  setHome: (p: GeoPlace) => void;
  set: (patch: Partial<State>) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  reset: () => void;
};

const Ctx = createContext<(State & Actions) | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<State>(initial);
  const latest = useRef(s);
  latest.current = s;
  const matchIds = useRef<Record<string, string>>({}); // other person's id -> match id
  const previews = useRef<Record<string, Preview>>({});
  const [, bump] = useState(0);

  // ---- live: load everything for a signed-in member ----
  const loadMember = useCallback(async (uid: string) => {
    const [decks, ms, tr, prof] = await Promise.all([
      Promise.all((['Date', 'Friends'] as const).map(async (m) => ({ m, rows: await api.deck(m) }))),
      api.matches(),
      api.trips(),
      supabase!.from('profiles').select('name,home_city,home_lat,home_lng,hide_from_school,paused,noticed_privacy,vouches_left').eq('id', uid).maybeSingle(),
    ]);
    const ppl: Person[] = [];
    for (const { m, rows } of decks) {
      for (const r of rows) {
        const photos = await Promise.all(r.photo_paths.map((p) => api.photoUrl(p).catch(() => '')));
        ppl.push({ id: r.id, name: r.name, age: r.age, what: r.what, note: r.note, song: r.song, mode: m, likesYou: false, tones: DEFAULT_TONES.concat(DEFAULT_TONES, DEFAULT_TONES), photos: photos.filter(Boolean) });
      }
    }
    matchIds.current = {};
    previews.current = {};
    for (const r of ms) {
      matchIds.current[r.other_id] = r.match_id;
      previews.current[r.other_id] = { text: r.last_body ?? '', unread: r.unread > 0, talked: !!r.last_body };
      if (!ppl.some((p) => p.id === r.other_id)) {
        ppl.push({ id: r.other_id, name: r.name, age: 0, what: r.what, note: '', song: '', mode: modeOf(r.mode), likesYou: true, tones: DEFAULT_TONES.concat(DEFAULT_TONES, DEFAULT_TONES) });
      }
    }
    const d = prof.data;
    setS((p) => ({
      ...p,
      people: ppl,
      matches: ms.map((r) => r.other_id),
      trips: tr.map((t) => ({ id: t.id, place: { name: t.place, lat: Number(t.lat), lng: Number(t.lng) }, start: t.start_on, end: t.end_on, reason: t.reason })),
      hasProfile: !!d,
      name: d?.name ?? p.name,
      home: d ? { name: d.home_city, lat: Number(d.home_lat), lng: Number(d.home_lng) } : p.home,
      hideFromSchool: d?.hide_from_school ?? false,
      paused: d?.paused ?? false,
      noticed: d?.noticed_privacy ?? false,
      vouchesLeft: d?.vouches_left ?? 2,
    }));
    bump((n) => n + 1);
  }, []);

  /** Re-check where this person stands and load their data if they're in. */
  const refresh = useCallback(async () => {
    if (!live || !supabase) return;
    const { data } = await supabase.auth.getSession();
    const uid = data.session?.user.id ?? null;
    if (!uid) return setS((p) => ({ ...p, booted: true, userId: null, stage: 'out', member: false }));
    try {
      const member = membersOpen && (await api.isMember());
      const applied = member ? 'member' : await api.applicationState();
      // Door closed: accepted is not a place. Everyone who applied ends at Received.
      const state = closed && applied === 'accepted' ? 'received' : applied;
      // Load the member's data first, so the cover never routes on a half-loaded profile.
      if (member) await loadMember(uid);
      setS((p) => ({ ...p, booted: true, userId: uid, stage: state === 'none' ? 'none' : state, member }));
    } catch {
      setS((p) => ({ ...p, booted: true, userId: uid, stage: 'none' }));
    }
  }, [loadMember]);

  useEffect(() => {
    if (!live || !supabase) return;
    refresh();
    const { data } = supabase.auth.onAuthStateChange((evt) => { if (evt === 'SIGNED_IN' || evt === 'SIGNED_OUT') refresh(); });
    return () => data.subscription.unsubscribe();
  }, [refresh]);

  const actions = useMemo<Actions>(
    () => ({
      setDoor: (door) => setS((p) => ({ ...p, door })),
      setName: (name) => setS((p) => ({ ...p, name })),
      becomeMember: () => (live ? void refresh() : setS((p) => ({ ...p, member: true, stage: 'member' }))),
      setMode: (mode) => setS((p) => ({ ...p, mode })),

      decide: async (id, yes) => {
        const mode = latest.current.mode;
        if (!live) {
          const person = mockPeople.find((x) => x.id === id);
          const match = !!(yes && person?.likesYou);
          setS((p) => ({
            ...p,
            seen: { ...p.seen, [p.mode]: [...p.seen[p.mode], id] },
            matches: match ? [id, ...p.matches.filter((m) => m !== id)] : p.matches,
            threads: match && !p.threads[id] && openers[id] ? { ...p.threads, [id]: [{ from: 'them', text: openers[id] }] } : p.threads,
          }));
          return match;
        }
        setS((p) => ({ ...p, seen: { ...p.seen, [p.mode]: [...p.seen[p.mode], id] } }));
        try {
          await api.decide(id, mode, yes);
          if (!yes) return false;
          const ms = await api.matches();
          const hit = ms.find((r) => r.other_id === id);
          if (!hit) return false;
          matchIds.current[id] = hit.match_id;
          setS((p) => ({ ...p, matches: [id, ...p.matches.filter((m) => m !== id)] }));
          return true;
        } catch {
          return false;
        }
      },

      send: (id, text) => {
        if (!live) {
          setS((p) => ({ ...p, threads: { ...p.threads, [id]: [...(p.threads[id] ?? []), { from: 'me', text }] } }));
          setTimeout(() => setS((p) => ({ ...p, threads: { ...p.threads, [id]: [...(p.threads[id] ?? []), { from: 'them', text: 'Deal.' }] } })), 1800);
          return;
        }
        const mid = matchIds.current[id];
        const me = latest.current.userId;
        if (mid && me) api.send(mid, text, me).catch(() => {});
      },

      markRead: (id, count) => {
        if (live) {
          const mid = matchIds.current[id];
          if (mid && previews.current[id]?.unread) { api.markRead(mid).catch(() => {}); previews.current[id] = { ...previews.current[id], unread: false }; bump((n) => n + 1); }
          return;
        }
        setS((p) => (p.read[id] === count ? p : { ...p, read: { ...p.read, [id]: count } }));
      },

      loadThread: (id) => {
        if (!live) return () => {};
        const mid = matchIds.current[id];
        if (!mid) return () => {};
        let off = () => {};
        (async () => {
          const rows = await api.messages(mid);
          const { data } = await supabase!.auth.getUser();
          const me = data.user?.id;
          const toMsg = (r: { id: string; sender: string; body: string }): Message => ({ id: r.id, from: r.sender === me ? 'me' : 'them', text: r.body });
          setS((p) => ({ ...p, threads: { ...p.threads, [id]: rows.map(toMsg) } }));
          off = api.listen(mid, (row) => {
            setS((p) => {
              const cur = p.threads[id] ?? [];
              if (cur.some((m) => m.id === row.id)) return p;
              return { ...p, threads: { ...p.threads, [id]: [...cur, toMsg(row)] } };
            });
            previews.current[id] = { text: row.body, unread: row.sender !== me, talked: true };
            bump((n) => n + 1);
          });
        })().catch(() => {});
        return () => off();
      },

      preview: (id) => {
        if (live) return previews.current[id] ?? { text: '', unread: false, talked: false };
        const t = latest.current.threads[id] ?? [];
        return { text: t.at(-1)?.text ?? '', unread: t.length > (latest.current.read[id] ?? 0), talked: t.some((m) => m.from === 'me') };
      },

      saveTrip: async (t) => {
        if (!live) {
          setS((p) => ({ ...p, trips: [...p.trips.filter((x) => x.id !== t.id), t].sort((x, y) => x.start.localeCompare(y.start)) }));
          return null;
        }
        try {
          const uuid = /^[0-9a-f-]{36}$/.test(t.id);
          if (uuid) await api.removeTrip(t.id);
          const { data } = await supabase!.auth.getUser();
          await api.saveTrip({ user_id: data.user!.id, place: t.place.name, lat: t.place.lat, lng: t.place.lng, start_on: t.start, end_on: t.end, reason: t.reason });
          const tr = await api.trips();
          setS((p) => ({ ...p, trips: tr.map((x) => ({ id: x.id, place: { name: x.place, lat: Number(x.lat), lng: Number(x.lng) }, start: x.start_on, end: x.end_on, reason: x.reason })) }));
          return null;
        } catch (e) {
          return e instanceof Error && /overlap|exclusion/i.test(e.message) ? 'That overlaps another window.' : 'Couldn’t save that. Try again.';
        }
      },

      removeTrip: (id) => {
        setS((p) => ({ ...p, trips: p.trips.filter((x) => x.id !== id) }));
        if (live && /^[0-9a-f-]{36}$/.test(id)) api.removeTrip(id).catch(() => {});
      },

      setHome: (home) => {
        const me = latest.current.userId;
        if (live && me) api.updateProfile(me, { home_city: home.name, home_lat: home.lat, home_lng: home.lng }).catch(() => {});
        setS((p) => ({ ...p, home }));
      },

      set: (patch) => {
        const me = latest.current.userId;
        if (live && me) {
          const db: Record<string, unknown> = {};
          if (patch.hideFromSchool !== undefined) db.hide_from_school = patch.hideFromSchool;
          if (patch.paused !== undefined) db.paused = patch.paused;
          if (patch.noticed !== undefined) db.noticed_privacy = patch.noticed;
          if (Object.keys(db).length) api.updateProfile(me, db).catch(() => {});
        }
        setS((p) => ({ ...p, ...patch }));
      },

      refresh,
      signOut: async () => { if (live) await api.signOut(); setS({ ...initial, booted: true, people: live ? [] : mockPeople }); },
      deleteAccount: async () => { if (live) await api.deleteAccount(); setS({ ...initial, booted: true, people: live ? [] : mockPeople }); },
      reset: () => setS({ ...initial, booted: true, people: live ? [] : mockPeople }),
    }),
    [refresh],
  );

  return <Ctx.Provider value={{ ...s, ...actions }}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside StoreProvider');
  return v;
}
