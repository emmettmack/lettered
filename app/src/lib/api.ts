import { closed } from '@/lib/door';
import { supabase } from '@/lib/supabase';
import type { Mode } from '@/lib/data';

// Every call the app makes to the backend. Screens use these, never the client directly.
// All of them throw if no project is configured; callers check `live` first.
const db = () => {
  if (!supabase) throw new Error('Backend not configured');
  return supabase;
};
const must = <T,>(r: { data: T; error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};
const m = (x: Mode) => x.toLowerCase() as 'date' | 'friends';

// ----- door -----
// Email sign-in with a emailed code. Phone can replace this once an SMS provider is set up.
// Sign up creates the account. Log in only works for an account that already exists.
export const sendCode = (email: string, create = true) => db().auth.signInWithOtp({ email, options: { shouldCreateUser: create } });
export const verifyCode = (email: string, token: string) => db().auth.verifyOtp({ email, token, type: 'email' });
export const signOut = () => db().auth.signOut();
/** Sends Apple's signed proof of a purchase to our server. The server checks the signature and records it. */
export async function claimPurchase(signedTransaction: string): Promise<string> {
  const { data, error } = await db().functions.invoke('store-claim', { body: { signedTransaction } });
  if (error) throw new Error(error.message);
  return (data as { status: string }).status;
}
/** Only for the App Review account named in flags.ts. */
export const signInWithPassword = (email: string, password: string) => db().auth.signInWithPassword({ email, password });

export type ApplicationInput = { name: string; lastName: string; phone: string; instagram?: string; birthdate: string; categories: string[]; song: string; answer: string; vouch?: string };
/** Texts a code to the phone. Needs an SMS provider in Supabase (see flags.phoneVerify). */
export const sendPhoneCode = (phone: string) => db().auth.updateUser({ phone });
export const verifyPhoneCode = (phone: string, token: string) => db().auth.verifyOtp({ phone, token, type: 'phone_change' });
/** Creates the profile and the application together. */
export async function apply(i: ApplicationInput) {
  must(await db().rpc('submit_application', { p_name: i.name, p_birthdate: i.birthdate, p_categories: i.categories, p_song: i.song, p_answer: i.answer, p_vouch: i.vouch ?? null, p_last_name: i.lastName, p_phone: i.phone, p_instagram: i.instagram ?? null }));
}

/** Uploads one portrait to <uid>/<slot>.jpg and records it. Run after apply(). */
export async function uploadPhoto(uri: string, slot: number) {
  const { data } = await db().auth.getUser();
  const uid = data.user?.id;
  if (!uid) throw new Error('Not signed in');
  const bytes = await (await fetch(uri)).arrayBuffer();
  const path = `${uid}/${slot}.jpg`;
  // No upsert: it needs read access, which only members have. A retry clears the old file first.
  await db().storage.from('photos').remove([path]);
  const up = await db().storage.from('photos').upload(path, bytes, { contentType: 'image/jpeg' });
  if (up.error) throw new Error(up.error.message);
  must(await db().from('photos').upsert({ user_id: uid, path, position: slot }, { onConflict: 'user_id,position' }));
}

/** 'none' | 'received' | 'accepted'. A rejection reads as 'received', forever. */
export const applicationState = async () => must(await db().rpc('my_application_state')) as 'none' | 'received' | 'accepted';
export const redeemCode = async (code: string) => closed ? false : must(await db().rpc('redeem_code', { input: code })) as boolean;

// ----- membership -----
export async function isMember() {
  const { data } = await db().from('memberships').select('user_id').maybeSingle();
  return !!data;
}

// ----- discover -----
export type DeckPerson = { id: string; name: string; age: number; what: string; note: string; song: string; photo_paths: string[] };
export const deck = async (mode: Mode) => must(await db().rpc('discover_deck', { m: m(mode) })) as DeckPerson[];
export const decide = (target: string, mode: Mode, yes: boolean) =>
  Promise.resolve(db().from('decisions').insert({ target_id: target, mode: m(mode), yes })).then(must);
export const photoUrl = async (path: string) => must(await db().storage.from('photos').createSignedUrl(path, 3600))!.signedUrl;

// ----- matches and chat -----
export type MatchRow = { match_id: string; mode: string; other_id: string; name: string; what: string; last_body: string | null; last_at: string | null; unread: number };
export const matches = async () => must(await db().rpc('my_matches')) as MatchRow[];
export const messages = async (matchId: string) =>
  (must(await db().from('messages').select('id,sender,body,created_at').eq('match_id', matchId).order('created_at')) ?? []) as { id: string; sender: string; body: string; created_at: string }[];
export const send = (matchId: string, body: string, me: string) =>
  Promise.resolve(db().from('messages').insert({ match_id: matchId, sender: me, body })).then(must);
export const markRead = (matchId: string) => Promise.resolve(db().rpc('mark_read', { mid: matchId })).then(must);
export const listen = (matchId: string, onMessage: (row: { id: string; sender: string; body: string }) => void) => {
  const ch = db()
    .channel(`chat:${matchId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `match_id=eq.${matchId}` }, (p) => onMessage(p.new as never))
    .subscribe();
  return () => { db().removeChannel(ch); };
};

// ----- places -----
export type TripRow = { id: string; place: string; lat: number; lng: number; start_on: string; end_on: string; reason: string };
export const trips = async () => must(await db().from('trips').select('*').order('start_on')) as TripRow[];
export const saveTrip = (t: Omit<TripRow, 'id'> & { user_id: string }) => Promise.resolve(db().from('trips').insert(t)).then(must);
export const removeTrip = (id: string) => Promise.resolve(db().from('trips').delete().eq('id', id)).then(must);

// ----- you, safety -----
export const updateProfile = (me: string, patch: Record<string, unknown>) => Promise.resolve(db().from('profiles').update(patch).eq('id', me)).then(must);
export const block = (me: string, target: string) => Promise.resolve(db().from('blocks').insert({ blocker: me, blocked: target })).then(must);
/** Reports and blocks in one step. Three reports on one member pause them until a person reviews. */
export const reportUser = (target: string, reason: string, context: 'profile' | 'chat') => Promise.resolve(db().rpc('report_user', { p_target: target, p_reason: reason, p_context: context })).then(must);
export const logScreenshot = async () => must(await db().rpc('log_screenshot')) as number;
export const deleteAccount = async () => { must(await db().rpc('delete_my_account')); await db().auth.signOut(); };
