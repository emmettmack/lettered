import AsyncStorage from '@react-native-async-storage/async-storage';

// After acceptance: the letter, the house rules, then the membership. Remember it was seen, per person, on this device.
const key = (uid: string) => `lettered.rules.${uid}`;
export const rulesSeen = async (uid: string) => { try { return (await AsyncStorage.getItem(key(uid))) === '1'; } catch { return false; } };
export const markRulesSeen = async (uid: string) => { try { await AsyncStorage.setItem(key(uid), '1'); } catch { /* fine */ } };
