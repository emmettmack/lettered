export type DraftFields = {
  first: string; last: string; birth: string; insta: string; kinds: string[];
  song: string; answer: string; vouch: string; email: string; step: number; codeSent: boolean;
};
export type Draft = { fields: DraftFields; photos: (string | null)[] };
