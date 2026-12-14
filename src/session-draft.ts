import type { EditableBackgroundImage } from "./image-editor";

const KEY_PREFIX = "svb-generator:v1:";
// Leave space for three uploads and the form even when strings count as UTF-16.
const MAX_IMAGE_LENGTH = 750_000;
const encodedImages = new WeakMap<HTMLCanvasElement, string>();

type PhotoSlot = "background" | "announcement";
type StoredPhoto = Omit<EditableBackgroundImage, "source"> & { dataUrl: string };

export function readSessionDraft<T>(key: string): T | null {
  const value = window.sessionStorage.getItem(KEY_PREFIX + key);
  return value === null ? null : JSON.parse(value) as T;
}

export function writeSessionDraft(key: string, value: unknown) {
  const storage = window.sessionStorage;
  const storageKey = KEY_PREFIX + key;
  if (value === null) {
    storage.removeItem(storageKey);
  } else {
    try {
      storage.setItem(storageKey, JSON.stringify(value));
    } catch (error) {
      // Avoid restoring an older value after a failed replacement.
      storage.removeItem(storageKey);
      throw error;
    }
  }
}

function encodeCanvas(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<string>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Das Entwurfsbild konnte nicht gespeichert werden."));
        return;
      }
      if (blob.size > MAX_IMAGE_LENGTH * 0.75 - 30) {
        resolve("");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    }, type, quality);
  });
}

export async function encodeDraftImage(source: HTMLCanvasElement) {
  const cached = encodedImages.get(source);
  if (cached) return cached;

  let dataUrl = await encodeCanvas(source, "image/png");
  if (!dataUrl) {
    const scaled = document.createElement("canvas");
    const context = scaled.getContext("2d", { colorSpace: "srgb" });
    if (!context) throw new Error("Das Entwurfsbild konnte nicht verkleinert werden.");

    dataUrl = await encodeCanvas(source, "image/webp", 0.9);
    for (let scale = 0.75; !dataUrl; scale *= 0.75) {
      scaled.width = Math.max(1, Math.round(source.width * scale));
      scaled.height = Math.max(1, Math.round(source.height * scale));
      context.imageSmoothingQuality = "high";
      context.drawImage(source, 0, 0, scaled.width, scaled.height);
      dataUrl = await encodeCanvas(scaled, "image/webp", 0.9);
    }
  }
  encodedImages.set(source, dataUrl);
  return dataUrl;
}

export function writeDraftPhoto(slot: PhotoSlot, image: EditableBackgroundImage | null) {
  if (!image) {
    writeSessionDraft(slot, null);
    return;
  }
  const { source, ...settings } = image;
  const dataUrl = encodedImages.get(source);
  if (!dataUrl) {
    writeSessionDraft(slot, null);
    throw new Error("Das Entwurfsbild konnte nicht gespeichert werden.");
  }
  writeSessionDraft(slot, { ...settings, dataUrl } satisfies StoredPhoto);
}

export async function readDraftPhoto(
  slot: PhotoSlot,
  loadImage: (src: string) => Promise<HTMLImageElement>,
): Promise<EditableBackgroundImage | null> {
  const stored = readSessionDraft<StoredPhoto>(slot);
  if (!stored) return null;

  const { dataUrl, ...settings } = stored;
  const image = await loadImage(dataUrl);
  const source = document.createElement("canvas");
  source.width = image.naturalWidth;
  source.height = image.naturalHeight;
  const context = source.getContext("2d", { colorSpace: "srgb" });
  if (!context) throw new Error("Das Entwurfsbild konnte nicht wiederhergestellt werden.");
  context.drawImage(image, 0, 0);
  encodedImages.set(source, dataUrl);
  return { ...settings, source };
}
