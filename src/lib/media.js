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

/** Photo de profil Chill : carré 512 px, JPEG sans métadonnées, bucket public « avatars ». Retourne l'adresse https. */
export async function uploadAvatar(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 512, 512);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 512, 512);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("Compression impossible.");
  if (blob.size > 1024 * 1024) throw new Error("Image trop lourde.");
  const name = `${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from("avatars").upload(name, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  return supabase.storage.from("avatars").getPublicUrl(name).data.publicUrl;
}

/** Couverture de boîte : 2:1, JPEG sans métadonnées, même bucket public que les avatars (1 Mo max). */
export async function uploadCover(file) {
  if (!file.type.startsWith("image/")) throw new Error("Seules les images sont acceptées.");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 600;
  const ctx = canvas.getContext("2d");
  const scale = Math.max(1200 / bitmap.width, 600 / bitmap.height);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 1200, 600);
  ctx.drawImage(bitmap, (1200 - bitmap.width * scale) / 2, (600 - bitmap.height * scale) / 2, bitmap.width * scale, bitmap.height * scale);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
  if (!blob || blob.size > 1024 * 1024) throw new Error("Image trop lourde.");
  const name = `${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from("avatars").upload(name, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  return supabase.storage.from("avatars").getPublicUrl(name).data.publicUrl;
}

/** Supprime l'ancienne photo (si c'est un fichier de notre bucket). Silencieux en cas d'échec. */
export async function removeAvatar(url) {
  const match = /\/object\/public\/avatars\/([0-9a-f-]{36}\.jpg)$/i.exec(url || "");
  if (match) await supabase.storage.from("avatars").remove([match[1]]).catch(() => {});
}
