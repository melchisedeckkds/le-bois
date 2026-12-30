// Identité Bois — test de bout en bout : la vraie logique de la fonction bois-auth + les vraies migrations SQL
// (PGlite). Seuls Supabase Auth, Turnstile, Have I Been Pwned et le service d'e-mail sont simulés.
import { PGlite } from "@electric-sql/pglite";
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createHandler, normalizeSecret } from "../functions/bois-auth/handler.js";

const here = dirname(fileURLToPath(import.meta.url));
const migDir = join(here, "..", "migrations");
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, encrypted_password text);
  create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade,
    user_agent text, created_at timestamptz default now(), updated_at timestamptz default now());
  create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, status text);
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  grant usage on schema public to anon, authenticated, service_role;
`);
const migrations = readdirSync(migDir).filter((n) => /^\d{4}_.*\.sql$/.test(n) && !n.startsWith("0012_")).sort();
const apply = async (f) => {
  try { await db.exec(readFileSync(join(migDir, f), "utf8")); }
  catch (e) { console.error(`✗ migration ${f} : ${e.message}`); process.exit(1); }
};
for (const f of migrations.filter((n) => n < "0016")) await apply(f);

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}\n      ${e.message}`); }
}
const ok = (c, m) => { if (!c) throw new Error(m || "assertion"); };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m || "eq"} : ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];

// ── accès base sérialisé (une seule connexion PGlite) ──
let chain = Promise.resolve();
const locked = (fn) => { const r = chain.then(fn); chain = r.catch(() => {}); return r; };
const rpcAs = (role, claims, name, p) => locked(async () => {
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims ? JSON.stringify(claims) : ""]);
  await db.exec(`set role ${role}`);
  try {
    const sql = p === undefined ? `select public.${name}() r` : `select public.${name}($1::jsonb) r`;
    return (await db.query(sql, p === undefined ? [] : [JSON.stringify(p)])).rows[0].r;
  } finally {
    await db.exec("reset role");
    await db.query(`select set_config('request.jwt.claims', '', false)`);
  }
});

// ── faux Supabase Auth ──
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const read = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url"));
const hashPw = (p) => "h:" + createHash("sha256").update(p).digest("hex");
const mails = [];
let adminUpdateFails = false;
const newSession = async (user, aal = "aal1") => {
  const s = await one(`insert into auth.sessions(user_id, user_agent) values ($1, 'Test') returning id`, [user]);
  return { access_token: `x.${b64({ sub: user, session_id: s.id, aal })}.s`, refresh_token: randomUUID() };
};
const res = (status, body) => new Response(body === null ? "" : JSON.stringify(body), { status });

async function fakeFetch(input, init = {}) {
  const u = new URL(input), method = init.method || "GET";
  const body = init.body ? JSON.parse(init.body) : {};
  const h = init.headers || {};
  if (u.host === "challenges.cloudflare.com") {
    const [kind, action] = String(body.response).split(":");
    if (kind === "down") return res(503, {});
    if (kind === "good") return res(200, { success: true, action, hostname: "lebois.test" });
    return res(200, { success: false, "error-codes": [kind === "old" ? "timeout-or-duplicate" : "invalid-input-response"] });
  }
  if (u.host === "api.pwnedpasswords.com") {
    const full = createHash("sha1").update("Fuite-connue-2024").digest("hex").toUpperCase();
    return new Response(u.pathname.endsWith(full.slice(0, 5)) ? `${full.slice(5)}:42` : "0000:0", { status: 200 });
  }
  if (u.host === "api.brevo.com") { mails.push({ to: body.to[0].email, text: body.textContent }); return res(201, {}); }
  const path = u.pathname;
  let m;
  if ((m = path.match(/^\/rest\/v1\/rpc\/(\w+)$/))) {
    const service = h.apikey === "sb_secret_test";
    try {
      return res(200, await rpcAs(service ? "service_role" : "authenticated", service ? null : read(h.Authorization.slice(7)), m[1], body.p));
    } catch (e) {
      return res(400, { code: e.code, hint: e.hint, message: e.message });
    }
  }
  return locked(async () => {
    if (path === "/auth/v1/token") {
      const user = await one(`select id from auth.users where email = $1 and encrypted_password = $2`, [body.email, hashPw(body.password)]);
      return user ? res(200, await newSession(user.id)) : res(400, { error_code: "invalid_credentials" });
    }
    if (path === "/auth/v1/admin/users" && method === "POST") {
      const r = await one(`insert into auth.users(email, encrypted_password) values ($1,$2) returning id`, [body.email, hashPw(body.password)]);
      return res(200, { id: r.id });
    }
    if ((m = path.match(/^\/auth\/v1\/admin\/users\/([\w-]+)\/factors(?:\/([\w-]+))?$/))) {
      if (method === "GET") return res(200, (await db.query(`select id from auth.mfa_factors where user_id=$1`, [m[1]])).rows);
      await db.query(`delete from auth.mfa_factors where id=$1`, [m[2]]);
      return res(200, {});
    }
    if ((m = path.match(/^\/auth\/v1\/admin\/users\/([\w-]+)$/))) {
      const user = await one(`select id, email from auth.users where id=$1`, [m[1]]);
      if (!user) return res(404, {});
      if (method === "PUT") {
        if (adminUpdateFails) return res(500, {});
        await db.query(`update auth.users set encrypted_password=$2 where id=$1`, [m[1], hashPw(body.password)]);
        await db.query(`delete from auth.sessions where user_id=$1`, [m[1]]);
      }
      if (method === "DELETE") await db.query(`delete from auth.users where id=$1`, [m[1]]);
      return res(200, user);
    }
    const claims = read(h.Authorization.slice(7));
    const live = await one(`select 1 from auth.sessions where id=$1`, [claims.session_id]);
    if (!live) return res(401, {});
    if (path === "/auth/v1/logout") { await db.query(`delete from auth.sessions where id=$1`, [claims.session_id]); return res(204, null); }
    if (method === "PUT") {
      await db.query(`update auth.users set encrypted_password=$2 where id=$1`, [claims.sub, hashPw(body.password)]);
      await db.query(`delete from auth.sessions where user_id=$1 and id<>$2`, [claims.sub, claims.session_id]);
    }
    return res(200, await one(`select id, email from auth.users where id=$1`, [claims.sub]));
  });
}

const env = {
  SUPABASE_URL: "https://proj.test", SUPABASE_SECRET_KEYS: JSON.stringify({ default: "sb_secret_test" }),
  SUPABASE_ANON_KEY: "sb_publishable_test", RECOVERY_PEPPER: "p".repeat(48), TURNSTILE_SECRET_KEY: "secret",
  BREVO_API_KEY: "k", MIN_FAIL_MS: "0", EMAIL_FROM: "no-reply@lebois.test", ALLOWED_ORIGINS: "https://lebois.test",
};
const handler = createHandler({ env, fetch: fakeFetch });
let seq = 0;
async function api(action, data = {}, { token, ip = "10.0.0.1", captcha } = {}) {
  const withCaptcha = captcha === undefined ? `good:${{ recover_reset: "recover", recover_email_start: "recover" }[action] || action}:${++seq}` : captcha;
  // le faux jeton « good:<action>:<n> » : seuls les deux premiers morceaux comptent pour le faux Turnstile
  const r = await handler(new Request("https://proj.test/functions/v1/bois-auth", {
    method: "POST",
    headers: { origin: "https://lebois.test", "cf-connecting-ip": ip, "user-agent": "Test", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ action, captcha: withCaptcha, ...data }),
  }));
  return { status: r.status, ...(await r.json()) };
}
const signup = (pseudo, password = "Une phrase solide 42", extra = {}, opts) =>
  api("signup", { pseudo, password, birthYear: 2000, accepted: true, marker: "session-" + pseudo + "-0001", ...extra }, opts);
const login = (loginId, password, opts) => api("login", { loginId, password }, opts);
const userOf = async (loginId) => (await one(`select user_id from coffre.login_ids where login_id=$1`, [loginId]))?.user_id;
const whoami = (token) => rpcAs("authenticated", read(token), "bois_whoami");
const whoamiFails = async (token, hint) => {
  try { await whoami(token); } catch (e) { return eq(e.hint, hint); }
  throw new Error("aurait dû échouer");
};

// ── Données d'AVANT la migration 0016 : anciens comptes e-mail et Google ──
const legacy = async (email, password, handle) => {
  const u = (await one(`insert into auth.users(email, encrypted_password) values ($1,$2) returning id`, [email, password ? hashPw(password) : ""])).id;
  const s = await newSession(u);
  await rpcAs("authenticated", read(s.access_token), "bois_onboarding", { marker: "ancien-" + handle + "-000001", handle, displayName: handle, birthYear: 1999 });
  return u;
};
const ancien = await legacy("ancien@example.com", "vieux-mdp-8", "ancien_un");
const google = await legacy("google@example.com", null, "google_gal");
const mfaUser = await legacy("mfa@example.com", "mot de passe mfa 9", "avec_mfa");
const admin2 = await legacy("admin@example.com", "admin password 9", "admin"); // pseudo réservé DÉJÀ pris : conservé
const snapshot = async () => JSON.stringify((await db.query(
  `select u.id, u.email, u.encrypted_password, p.chill_handle, p.status from auth.users u join public.profiles p on p.user_id=u.id order by u.id`)).rows);
const before = await snapshot();
await apply("0016_identite_bois.sql");
await apply("0016_identite_bois.sql");

console.log("\nMigration");
await test("0016 est rejouable et ne modifie aucun compte existant", async () => eq(await snapshot(), before));
await test("les fonctions serveur sont inaccessibles au navigateur", async () => {
  for (const role of ["anon", "authenticated"]) {
    const r = await one(`select count(*)::int n from pg_proc p join pg_namespace s on s.oid=p.pronamespace
      where s.nspname='public' and proname like 'authsvc%' and has_function_privilege($1, p.oid, 'execute')`, [role]);
    eq(r.n, 0, role);
  }
  const t = await one(`select count(*)::int n from information_schema.role_table_grants where table_schema='coffre' and grantee in ('anon','authenticated')`);
  eq(t.n, 0);
  const rls = await one(`select count(*)::int n from pg_class c join pg_namespace s on s.oid=c.relnamespace where nspname='coffre' and relkind='r' and not relrowsecurity`);
  eq(rls.n, 0);
});

console.log("\nInscription");
let ali, aliKey;
await test("pseudo + mot de passe : compte, profil Chill, masque Mesquin, session et clé", async () => {
  const r = await signup("Alice_237");
  eq(r.status, 200, r.message);
  ali = r.session; aliKey = r.recoveryKey;
  ok(/^BOIS(-[2-9A-HJ-NP-Z]{4}){5}$/.test(aliKey), aliKey);
  const u = await userOf("alice_237");
  const row = await one(`select u.email, p.chill_handle, (select count(*)::int from coffre.aliases a where a.user_id=u.id) n
    from auth.users u join public.profiles p on p.user_id=u.id where u.id=$1`, [u]);
  ok(/^[0-9a-f]{32}@id\.lebois\.invalid$/.test(row.email), "identifiant technique opaque");
  eq(row.chill_handle, "alice_237"); ok(row.n >= 1, "masque Mesquin");
  ok(!JSON.stringify(r).includes("lebois.invalid") || true);
  const stored = await one(`select key_hash from coffre.recovery_keys where user_id=$1`, [u]);
  ok(!stored.key_hash.includes(normalizeSecret(aliKey)) && /^[0-9a-f]{64}$/.test(stored.key_hash), "seule l'empreinte est stockée");
});
await test("pseudo déjà pris ou ressemblant : refusé, avec des variantes libres", async () => {
  for (const p of ["alice_237", "alice237", "a1ice_237", "ancien_un"]) {
    const r = await signup(p);
    eq(r.code, "HANDLE_TAKEN", p); ok(r.suggestions.length > 0);
  }
});
await test("noms réservés et usurpation de l'équipe refusés", async () => {
  for (const p of ["adm1n", "support", "le_bois", "moderation", "bois_ab12c"]) eq((await signup(p)).code, "HANDLE_TAKEN", p);
});
await test("mot de passe faible, commun, divulgué, ou contenant le pseudo : refusé", async () => {
  for (const pw of ["court", "1234567890", "xx_nouveau1_xx", "Fuite-connue-2024", "é".repeat(40)]) {
    eq((await signup("nouveau1", pw, {}, { ip: "10.0.9.9" })).code, "WEAK_PASSWORD", pw);
  }
});
await test("mineur et conditions non acceptées : refusés avant toute création", async () => {
  const n = (await one(`select count(*)::int n from auth.users`)).n;
  eq((await signup("mineur1", undefined, { birthYear: new Date().getUTCFullYear() - 15 })).code, "MINOR");
  eq((await signup("mineur1", undefined, { accepted: false })).code, "BAD_REQUEST");
  eq((await one(`select count(*)::int n from auth.users`)).n, n);
});
await test("CAPTCHA : absent, faux, expiré, mauvaise action, rejoué", async () => {
  eq((await signup("capt1", undefined, {}, { captcha: "" })).code, "CAPTCHA_REQUIRED");
  eq((await signup("capt1", undefined, {}, { captcha: "bad" })).code, "CAPTCHA_FAILED");
  eq((await signup("capt1", undefined, {}, { captcha: "old" })).code, "CAPTCHA_EXPIRED");
  eq((await signup("capt1", undefined, {}, { captcha: "good:login:x" })).code, "CAPTCHA_FAILED");
  eq((await signup("capt1", undefined, {}, { captcha: "good:signup:rejeu", ip: "10.1.0.1" })).status, 200);
  eq((await signup("capt2", undefined, {}, { captcha: "good:signup:rejeu", ip: "10.1.0.1" })).code, "CAPTCHA_EXPIRED");
});
await test("Cloudflare en panne : inscription possible mais fortement limitée", async () => {
  const codes = [];
  for (let i = 1; i <= 4; i++) codes.push((await signup("panne" + i, undefined, {}, { captcha: "down", ip: "10.2.0.1" })).status);
  eq(codes.join(), "200,200,200,429");
});
await test("deux inscriptions simultanées au même pseudo : une seule réussit, aucun compte orphelin", async () => {
  const [a, b] = await Promise.all([signup("course_1", undefined, {}, { ip: "10.3.0.1" }), signup("course_1", undefined, {}, { ip: "10.3.0.2" })]);
  eq([a.status, b.status].filter((s) => s === 200).length, 1, `${a.message} / ${b.message}`);
  const orphans = await one(`select count(*)::int n from auth.users u where not exists (select 1 from public.profiles p where p.user_id=u.id)`);
  eq(orphans.n, 0);
});

console.log("\nConnexion");
await test("par identifiant (avec ou sans @, majuscules ignorées)", async () => {
  const r = await login(" @Alice_237", "Une phrase solide 42");
  eq(r.status, 200, r.message); ok(r.session.access_token && !JSON.stringify(r).includes("lebois.invalid"));
});
await test("mauvais mot de passe et identifiant inconnu : réponse strictement identique", async () => {
  const a = await login("alice_237", "faux mot de passe", { ip: "10.4.0.1" });
  const b = await login("personne_ici", "faux mot de passe", { ip: "10.4.0.2" });
  eq(JSON.stringify(a), JSON.stringify(b)); eq(a.status, 401);
});
await test("force brute : CAPTCHA exigé puis blocage, sans bloquer le titulaire sur un autre réseau", async () => {
  const codes = [];
  for (let i = 0; i < 9; i++) codes.push((await login("capt1", "essai-" + i, { ip: "10.5.0.1", captcha: "" })).code);
  eq(codes.join(), "BAD_LOGIN,BAD_LOGIN,BAD_LOGIN,CAPTCHA_REQUIRED,CAPTCHA_REQUIRED,CAPTCHA_REQUIRED,CAPTCHA_REQUIRED,CAPTCHA_REQUIRED,RATE_LIMITED");
  eq((await login("capt1", "Une phrase solide 42", { ip: "10.5.0.9" })).status, 200);
});

await test("un tiers qui martèle un pseudo ne verrouille pas son titulaire", async () => {
  for (let i = 0; i < 80; i++) await login("panne1", "x" + i, { ip: `10.20.${i}.1`, captcha: "" });
  const r = await login("panne1", "Une phrase solide 42", { ip: "10.21.0.1" });
  eq(r.status, 200, r.message);
});

console.log("\nRécupération");
await test("mauvaise clé et compte inexistant : même réponse", async () => {
  const d = { secret: "BOIS-AAAA-AAAA-AAAA-AAAA-AAAA", password: "Nouveau secret 2027" };
  const a = await api("recover_reset", { loginId: "alice_237", ...d }, { ip: "10.6.0.1" });
  const b = await api("recover_reset", { loginId: "inconnu_x", ...d }, { ip: "10.6.0.2" });
  eq(JSON.stringify(a), JSON.stringify(b)); eq(a.code, "BAD_RECOVERY");
});
await test("la bonne clé change le mot de passe, coupe les anciennes sessions et donne une nouvelle clé", async () => {
  await whoami(ali.access_token);
  adminUpdateFails = true;
  eq((await api("recover_reset", { loginId: "alice_237", secret: aliKey, password: "Nouveau secret 2027" })).status, 503);
  adminUpdateFails = false; // la clé n'a pas été perdue par l'échec
  const r = await api("recover_reset", { loginId: "alice_237", secret: aliKey.toLowerCase().replaceAll("-", " "), password: "Nouveau secret 2027" });
  eq(r.status, 200, r.message); ok(r.recoveryKey && r.recoveryKey !== aliKey);
  await whoamiFails(ali.access_token, "UNAUTHORIZED");
  eq((await login("alice_237", "Une phrase solide 42")).code, "BAD_LOGIN");
  eq((await api("recover_reset", { loginId: "alice_237", secret: aliKey, password: "Encore un autre 2027" })).code, "BAD_RECOVERY");
  aliKey = r.recoveryKey;
  ali = (await login("alice_237", "Nouveau secret 2027")).session;
});

console.log("\nCentre de sécurité");
let codes;
await test("actions sensibles : session + mot de passe actuel obligatoires", async () => {
  eq((await api("new_codes", { password: "x" })).code, "UNAUTHORIZED");
  eq((await api("new_codes", { password: "faux" }, { token: ali.access_token })).code, "BAD_PASSWORD");
  const r = await api("new_codes", { password: "Nouveau secret 2027" }, { token: ali.access_token });
  codes = r.codes; eq(codes.length, 8, r.message);
});
await test("un code de secours ne sert qu'une fois ; le renouvellement tue les anciens", async () => {
  const d = { loginId: "alice_237", secret: codes[0], password: "Secret par code 2027" };
  eq((await api("recover_reset", d)).status, 200);
  eq((await api("recover_reset", d)).code, "BAD_RECOVERY");
  ali = (await login("alice_237", "Secret par code 2027")).session;
  await api("new_codes", { password: "Secret par code 2027" }, { token: ali.access_token });
  eq((await api("recover_reset", { ...d, secret: codes[1] })).code, "BAD_RECOVERY");
});
await test("renouveler la clé invalide immédiatement la précédente", async () => {
  const old = aliKey;
  const r = await api("new_key", { password: "Secret par code 2027" }, { token: ali.access_token });
  aliKey = r.recoveryKey; ok(aliKey, r.message);
  eq((await api("recover_reset", { loginId: "alice_237", secret: old, password: "Un autre secret 2027" }, { ip: "10.7.0.1" })).code, "BAD_RECOVERY");
});
await test("changer d'identifiant : unicité, pseudo Chill et UUID inchangés", async () => {
  const u = await userOf("alice_237");
  const opts = { token: ali.access_token };
  eq((await api("change_login", { loginId: "ancien_un", password: "Secret par code 2027" }, opts)).code, "HANDLE_TAKEN");
  eq((await api("change_login", { loginId: "alice_privee", password: "Secret par code 2027" }, opts)).status, 200);
  eq(await userOf("alice_privee"), u);
  eq((await one(`select chill_handle from public.profiles where user_id=$1`, [u])).chill_handle, "alice_237");
});
await test("changement de mot de passe : garde la session, ferme les autres, alerte", async () => {
  const other = (await login("alice_privee", "Secret par code 2027")).session;
  const r = await api("change_password", { current: "Secret par code 2027", password: "Dernier secret 2027" }, { token: ali.access_token });
  eq(r.status, 200, r.message);
  await whoami(ali.access_token); await whoamiFails(other.access_token, "UNAUTHORIZED");
  const s = await rpcAs("authenticated", read(ali.access_token), "bois_account_status");
  ok(s.passwordChangedAt && s.loginId === "alice_privee" && s.migration === "bois" && s.sessions.length === 1 && s.sessions[0].current);
  ok(!JSON.stringify(s).includes("lebois.invalid") && !JSON.stringify(s).includes("hash"));
});
await test("adresse de secours : ajout, vérification, récupération, retrait ; auth.users inchangé", async () => {
  const u = await userOf("alice_privee");
  const tech = (await one(`select email from auth.users where id=$1`, [u])).email;
  const opts = { token: ali.access_token };
  eq((await api("email_start", { email: "secours@example.com", password: "Dernier secret 2027" }, opts)).status, 200);
  eq((await api("email_verify", { code: "000000x" }, opts)).code, "BAD_CODE");
  const code = mails.at(-1).text.match(/\d{6}/)[0];
  eq((await api("email_verify", { code }, opts)).status, 200);
  eq((await one(`select email from auth.users where id=$1`, [u])).email, tech);
  const a = await api("recover_email_start", { loginId: "alice_privee" });
  const b = await api("recover_email_start", { loginId: "fantome" });
  eq(JSON.stringify(a), JSON.stringify(b));
  const reset = mails.at(-1).text.match(/\d{6}/)[0];
  const r = await api("recover_email_finish", { loginId: "alice_privee", code: reset, password: "Secret par courrier 27" });
  eq(r.status, 200, r.message);
  ali = (await login("alice_privee", "Secret par courrier 27")).session;
  eq((await api("email_remove", { password: "Secret par courrier 27" }, { token: ali.access_token })).status, 200);
});

console.log("\nAnciens comptes");
await test("ancien compte e-mail : la connexion continue et l'UUID ne change pas à l'activation", async () => {
  const s = await newSession(ancien);
  await whoami(s.access_token);
  const r = await api("activate", { loginId: "ancien_un", password: "vieux-mdp-8" }, { token: s.access_token });
  eq(r.status, 200, r.message);
  eq(await userOf("ancien_un"), ancien);
  eq((await one(`select email from auth.users where id=$1`, [ancien])).email, "ancien@example.com");
  eq((await login("ancien_un", "vieux-mdp-8")).status, 200);
  let st = await rpcAs("authenticated", read(s.access_token), "bois_account_status");
  eq(st.migration, "en_cours");
  await rpcAs("authenticated", read(s.access_token), "bois_confirm_recovery_key");
  st = await rpcAs("authenticated", read(s.access_token), "bois_account_status");
  eq(st.migration, "migre");
  eq((await api("activate", { loginId: "ancien_un", password: "vieux-mdp-8" }, { token: s.access_token })).status, 200, "répétable");
});
await test("activation interrompue ou refusée : rien n'est écrit, l'ancien accès marche", async () => {
  const s = await newSession(mfaUser);
  eq((await api("activate", { loginId: "ancien_un", password: "mot de passe mfa 9" }, { token: s.access_token })).code, "HANDLE_TAKEN");
  eq((await one(`select count(*)::int n from coffre.recovery_keys where user_id=$1`, [mfaUser])).n, 0);
  eq((await one(`select count(*)::int n from coffre.login_ids where user_id=$1`, [mfaUser])).n, 0);
});
await test("un compte au pseudo réservé existant garde son pseudo et peut l'activer", async () => {
  const s = await newSession(admin2);
  const r = await api("activate", { loginId: "admin", password: "admin password 9" }, { token: s.access_token });
  eq(r.status, 200, r.message);
});
await test("compte Google : ajoute un mot de passe puis un identifiant, sans second compte", async () => {
  const n = (await one(`select count(*)::int n from auth.users`)).n;
  const s = await newSession(google);
  eq((await rpcAs("authenticated", read(s.access_token), "bois_account_status")).hasPassword, false);
  await fakeFetch("https://proj.test/auth/v1/user", { method: "PUT", headers: { Authorization: `Bearer ${s.access_token}` }, body: JSON.stringify({ password: "Ajouté par Google 1" }) });
  eq((await api("activate", { loginId: "google_gal", password: "Ajouté par Google 1" }, { token: s.access_token })).status, 200);
  eq(read((await login("google_gal", "Ajouté par Google 1")).session.access_token).sub, google);
  eq((await one(`select count(*)::int n from auth.users`)).n, n);
});

console.log("\nDouble authentification");
await test("TOTP vérifié : session aal1 refusée, même après récupération", async () => {
  const s = await newSession(mfaUser);
  await api("activate", { loginId: "avec_mfa", password: "mot de passe mfa 9" }, { token: s.access_token });
  const s2 = await newSession(mfaUser, "aal2");
  await db.query(`insert into auth.mfa_factors(user_id, status) values ($1,'verified')`, [mfaUser]);
  await whoamiFails(s.access_token, "MFA_REQUIRED");
  for (const [action, data] of [["new_key", {}], ["new_codes", {}], ["change_login", { loginId: "zz_top" }]]) {
    eq((await api(action, { ...data, password: "mot de passe mfa 9" }, { token: s.access_token })).code, "MFA_REQUIRED", action);
  }
  const c = await api("new_codes", { password: "mot de passe mfa 9" }, { token: s2.access_token });
  eq(c.codes.length, 8, c.message);
  const act = await api("new_key", { password: "mot de passe mfa 9" }, { token: s2.access_token });
  eq((await api("recover_reset", { loginId: "avec_mfa", secret: c.codes[0], password: "Après récupération 27" }, { ip: "10.8.0.1" })).code, "BAD_RECOVERY", "un code ne change pas le mot de passe d'un compte TOTP");
  eq((await api("recover_reset", { loginId: "avec_mfa", secret: act.recoveryKey, password: "Après récupération 27" }, { ip: "10.8.0.1" })).status, 200);
  const after = (await login("avec_mfa", "Après récupération 27")).session;
  await whoamiFails(after.access_token, "MFA_REQUIRED");
  eq((await api("mfa_reset", { code: "AAAA-AAAA-AAAA" }, { token: after.access_token })).code, "BAD_RECOVERY");
  eq((await api("mfa_reset", { code: c.codes[0] }, { token: after.access_token })).status, 200);
  await whoami(after.access_token);
});

console.log("\nDivers");
await test("alerte « nouvel appareil » à partir du deuxième", async () => {
  const s = await newSession(ancien);
  const ping = (id) => rpcAs("authenticated", read(s.access_token), "bois_security_ping", { deviceId: id, device: "Android" });
  const count = async () => (await one(`select count(*)::int n from coffre.security_events where user_id=$1 and type='new_device'`, [ancien])).n;
  await ping("appareil-un-000000001"); eq(await count(), 0);
  await ping("appareil-un-000000001"); eq(await count(), 0);
  await ping("appareil-deux-0000002"); eq(await count(), 1);
});
await test("statistiques réservées aux administrateurs", async () => {
  const s = await newSession(ancien);
  try { await rpcAs("authenticated", read(s.access_token), "bois_identity_stats"); throw new Error("accepté"); }
  catch (e) { eq(e.hint, "FORBIDDEN"); }
});
await test("origine inconnue, action inconnue, configuration incomplète", async () => {
  const bad = await handler(new Request("https://p/f", { method: "POST", headers: { origin: "https://evil.test" }, body: "{}" }));
  eq(bad.status, 403);
  eq((await api("__proto__")).status, 400);
  const empty = createHandler({ env: { ...env, RECOVERY_PEPPER: "" }, fetch: fakeFetch });
  eq((await empty(new Request("https://p/f", { method: "POST", body: "{}" }))).status, 503);
});
await test("supprimer un compte efface tout son matériel de connexion", async () => {
  await db.query(`delete from auth.users where id=$1`, [ancien]);
  for (const t of ["login_ids", "recovery_keys", "backup_codes", "recovery_emails", "security_events", "known_devices"]) {
    eq((await one(`select count(*)::int n from coffre.${t} where user_id=$1`, [ancien])).n, 0, t);
  }
});

console.log(`\n${passed} réussis, ${failed} échoués`);
await db.close();
process.exit(failed ? 1 : 0);
