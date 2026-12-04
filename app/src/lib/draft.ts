// A half-finished application, kept on this phone only until it is sent.
// Native: photo URIs are files on the phone, so saving the URIs is enough. Web version: draft.web.ts.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Draft } from './draft.types';

const KEY = 'lettered.application.draft';

export async function loadDraft(): Promise<Draft | null> {
  try { const raw = await AsyncStorage.getItem(KEY); return raw ? (JSON.parse(raw) as Draft) : null; } catch { return null; }
}
export async function saveDraft(draft: Draft): Promise<void> {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(draft)); } catch { /* saving is a convenience; never block the form */ }
}
export async function clearDraft(): Promise<void> {
  try { await AsyncStorage.removeItem(KEY); } catch { /* same */ }
}
