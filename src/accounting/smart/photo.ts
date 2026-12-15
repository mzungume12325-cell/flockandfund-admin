// Getting a photo ready to be read: any phone photo or scan becomes a JPG at the size the reader
// actually looks at, so it is small enough to send and the line positions it gives back match it.

/** The reader's limits for one image (Claude 4.7 and later): the longest side, and 28-pixel tiles. */
const MAX_EDGE = 2576;
const MAX_TILES = 4784;

function fits(w: number, h: number) {
  return Math.ceil(w / 28) * 28 <= MAX_EDGE && Math.ceil(h / 28) * 28 <= MAX_EDGE && Math.ceil(w / 28) * Math.ceil(h / 28) <= MAX_TILES;
}

/** The largest size, same shape, that the reader takes without shrinking it again. */
export function readerSize(width: number, height: number): { width: number; height: number } {
  if (width < 1 || height < 1) return { width: 0, height: 0 };
  if (fits(width, height)) return { width, height };
  if (height > width) { const r = readerSize(height, width); return { width: r.height, height: r.width }; }
  const aspect = width / height;
  let lo = 1;
  let hi = width;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid, Math.max(Math.round(mid / aspect), 1))) lo = mid; else hi = mid;
  }
  return { width: lo, height: Math.max(Math.round(lo / aspect), 1) };
}

/** Well under the server's 10 MB limit once it is base64 in a JSON body. */
export const MAX_BASE64 = 9_000_000;

export interface ReadyPhoto { mediaType: "image/jpeg"; data: string; width: number; height: number; url: string; name: string }

export class PhotoError extends Error {}

export const isPhotoFile = (f: { type: string; name: string }) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name);

/** A file from the picker or the camera, as a JPG ready to send. Refuses anything that isn't a picture. */
export async function preparePhoto(file: File): Promise<ReadyPhoto> {
  if (!isPhotoFile(file)) throw new PhotoError("That file isn't a photo. Choose a JPG or PNG picture of the sheet or the bill.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoError(/\.hei[cf]$/i.test(file.name)
      ? "This browser can't open HEIC photos. On an iPhone, take the photo with Take a photo here, or share it as a JPG."
      : "We couldn't open that photo. Try another one.");
  }
  const size = readerSize(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const g = canvas.getContext("2d");
  if (!g) throw new PhotoError("We couldn't open that photo. Try another one.");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, size.width, size.height);
  g.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close?.();
  for (const quality of [0.86, 0.75, 0.6]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    const data = url.slice(url.indexOf(",") + 1);
    if (data.length <= MAX_BASE64) return { mediaType: "image/jpeg", data, width: size.width, height: size.height, url, name: file.name || "photo.jpg" };
  }
  throw new PhotoError("That photo is too big to send. Take it again a little further away.");
}
