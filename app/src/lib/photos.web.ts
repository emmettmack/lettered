// Browsers can't show HEIC (only Safari can), and desktop originals can be huge.
// Every photo goes through here: decode (converting HEIC if needed), shrink to 2048px, save as JPEG.
const MAX = 2048;

async function decode(blob: Blob): Promise<ImageBitmap | null> {
  try { return await createImageBitmap(blob); } catch { return null; }
}

async function toJpegUrl(blob: Blob): Promise<string | null> {
  let bmp = await decode(blob);
  if (!bmp) {
    // Chrome and Firefox can't decode HEIC. Convert it (loaded only when needed).
    try {
      const heic2any = (await import('heic2any')).default;
      const out = await heic2any({ blob, toType: 'image/jpeg', quality: 0.9 });
      bmp = await decode(Array.isArray(out) ? out[0] : out);
    } catch { /* not a photo */ }
  }
  if (!bmp) return null;
  const scale = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const out = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.85));
  return out ? URL.createObjectURL(out) : null;
}

/** A blob: URL from the picker. */
export async function prepareUri(uri: string): Promise<string | null> {
  try { return await toJpegUrl(await (await fetch(uri)).blob()); } catch { return null; }
}

/** A dropped file. */
export async function prepareFile(file: File): Promise<string | null> {
  return toJpegUrl(file);
}
