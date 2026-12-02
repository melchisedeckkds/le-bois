import { supabase } from "@/lib/supabase";

const MAX_SIDE = 1600;
const BUCKET = "media";

/** Redimensionne et ré-encode en JPEG : retire au passage les métadonnées EXIF (GPS, appareil…). */
export async function compressImage(file, maxSide = MAX_SIDE, quality = 0.82) {
  if (!file.type.startsWith("image/")) throw new Error("Seules les images sont acceptées.");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * ratio);
  canvas.height = Math.round(bitmap.height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // fond blanc pour les PNG transparents
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("Compression impossible.");
  return blob;
}

/** Envoie une image (déjà compressée) sous un nom aléatoire sans lien avec le compte. */
export async function uploadImage(file) {
  const blob = await compressImage(file);
  if (blob.size > 5 * 1024 * 1024) throw new Error("Image trop lourde (5 Mo maximum après compression).");
  const name = `${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(name, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  return { uri: name, bytes: blob.size };
}

export async function signedUrl(uri, seconds = 900) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(uri, seconds);
  if (error) throw error;
  return data?.signedUrl || "";
}
