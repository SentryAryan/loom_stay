import { Platform } from "react-native";

// Reads a picked photo into raw bytes and its real content type, for the stay-image route. Web has a
// File object on the asset; native reads the file with expo-file-system. Kept out of the components so
// both screens share one path. The server sniffs the bytes too, so the type we send must match them.

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export interface PickedPhoto {
  uri: string;
  mimeType?: string;
  fileName?: string | null;
  width: number;
  height: number;
  file?: File;
  base64?: string | null;
}

export interface PhotoBytes {
  bytes: Uint8Array;
  contentType: string;
}

function contentTypeFor(photo: PickedPhoto): string | null {
  if (photo.mimeType && MIME_BY_EXTENSION[photo.mimeType.split("/")[1] ?? ""]) return photo.mimeType;
  const extension = (photo.fileName ?? photo.uri).split("?")[0].split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[extension] ?? null;
}

/** Raw bytes and a matching content type, or null when the platform could not read the file. */
export async function readPhotoBytes(photo: PickedPhoto): Promise<PhotoBytes | null> {
  const contentType = contentTypeFor(photo);
  if (!contentType) return null;

  if (Platform.OS === "web") {
    if (photo.file) {
      const bytes = new Uint8Array(await photo.file.arrayBuffer());
      return { bytes, contentType };
    }
    if (photo.base64) return { bytes: base64ToBytes(photo.base64), contentType };
    const res = await fetch(photo.uri).catch(() => null);
    if (!res) return null;
    return { bytes: new Uint8Array(await res.arrayBuffer()), contentType };
  }

  const FileSystem = await import("expo-file-system").catch(() => null);
  if (!FileSystem) return null;
  const file = new FileSystem.File(photo.uri);
  const buffer = await file.arrayBuffer();
  return { bytes: new Uint8Array(buffer), contentType };
}

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.includes(",") ? base64.slice(base64.indexOf(",") + 1) : base64;
  const binary = typeof atob === "function" ? atob(clean) : "";
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
