// Native: the picker already hands back a JPEG, resized by `quality`. Nothing more to do.
// (The browser version, photos.web.ts, converts HEIC and shrinks big originals.)
export async function prepareUri(uri: string): Promise<string | null> {
  return uri;
}
export async function prepareFile(_file: unknown): Promise<string | null> {
  return null;
}
