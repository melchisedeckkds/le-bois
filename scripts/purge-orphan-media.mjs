// Supprime du bucket « media » les images que plus aucune publication ne référence
// (publication supprimée, média expiré, upload abandonné). Gratuit : tourne dans GitHub Actions.
// Variables : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (secrets GitHub — ne jamais les mettre dans le front).
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dryRun = process.argv.includes("--dry-run");
if (!url || !key) {
  console.error("SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis.");
  process.exit(1);
}
const sb = createClient(url, key, { auth: { persistSession: false } });
const GRACE_MS = 24 * 3600 * 1000; // on laisse 24 h aux uploads en cours

const referenced = new Set();
for (let from = 0; ; from += 1000) {
  const { data, error } = await sb.from("posts").select("media_uris").neq("media_uris", "{}").range(from, from + 999);
  if (error) throw error;
  for (const row of data) for (const uri of row.media_uris || []) referenced.add(uri);
  if (data.length < 1000) break;
}

const orphans = [];
for (let offset = 0; ; offset += 100) {
  const { data, error } = await sb.storage.from("media").list("", { limit: 100, offset });
  if (error) throw error;
  for (const f of data) {
    const age = Date.now() - new Date(f.created_at || 0).getTime();
    if (f.name && !referenced.has(f.name) && age > GRACE_MS) orphans.push(f.name);
  }
  if (data.length < 100) break;
}

console.log(`${referenced.size} image(s) référencée(s), ${orphans.length} orpheline(s).`);
if (!dryRun && orphans.length) {
  for (let i = 0; i < orphans.length; i += 100) {
    const { error } = await sb.storage.from("media").remove(orphans.slice(i, i + 100));
    if (error) throw error;
  }
  console.log("Supprimées.");
}
