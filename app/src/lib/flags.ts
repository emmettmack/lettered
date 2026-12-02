import { Platform } from 'react-native';

// Apple rejects apps that unlock paid access with their own codes (guideline 3.1.1).
// Personal codes stay off in iOS builds. Use Apple subscription offer codes there instead.
export const codesEnabled = Platform.OS !== 'ios' || process.env.EXPO_PUBLIC_ALLOW_CODES === 'on';

// App Review can't receive an emailed code. One account, named here, signs in with a password.
// Unset by default. Set it only for the build you submit, and say so in the review notes.
export const reviewEmail = (process.env.EXPO_PUBLIC_REVIEW_EMAIL ?? '').trim().toLowerCase();

// Texting a code to the phone needs an SMS provider (Twilio) connected in Supabase. Off until then:
// the phone number is still collected, just not verified.
export const phoneVerify = process.env.EXPO_PUBLIC_PHONE_VERIFY === 'on';

export const SITE = 'https://letteredclub.com';
