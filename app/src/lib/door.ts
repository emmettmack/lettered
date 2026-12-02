import { membersOpen } from '@/lib/flags';
import { live } from '@/lib/supabase';

// The door. While it is closed nobody reaches the app (Discover, Messages, You, chat, matches, travel),
// whatever their account says. The furthest anyone goes is "applied." Opened by EXPO_PUBLIC_MEMBERS_OPEN=on
// in the build and members_open = 'true' in the database (two locks, so neither alone lets anyone in).
// The mock demo (no backend) is never closed: it holds no real people.
export const closed = live && !membersOpen;

// The only screens a signed-in person can reach while the door is closed.
export const OPEN_SEGMENTS = new Set<string | undefined>([undefined, 'signin', 'status', 'join', 'received']);
