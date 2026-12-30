// Logique de la fonction « bois-auth » (Identité Bois), séparée de Deno pour pouvoir être testée.
// Toutes les entrées/sorties passent par `fetch` : Supabase Auth, les fonctions SQL authsvc_*, Turnstile,
// Have I Been Pwned et le service d'e-mail facultatif.
// RÈGLE ABSOLUE : aucun mot de passe, clé, code, jeton ou adresse n'est écrit dans les journaux.

const ID_RE = /^[a-z0-9_]{3,20}$/;
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32 signes : tirage uniforme
const NOBODY = "00000000-0000-0000-0000-000000000000";
const BAD_LOGIN = "Identifiant ou mot de passe incorrect.";
const BAD_RECOVERY = "Identifiant ou code incorrect.";
const COMMON = new Set([
  "1234567890", "12345678910", "0123456789", "123456789a", "azertyuiop", "qwertyuiop", "motdepasse", "motdepasse1",
  "password123", "passw0rd123", "1q2w3e4r5t", "azerty1234", "azerty12345", "qwerty1234", "iloveyou12", "jetaime123",
  "cameroun123", "cameroon123", "yaounde1234", "douala12345", "liberte1234", "football123", "chouchou123", "loulou12345",
]);

export class Fail extends Error {
  constructor(code, message, status = 400, extra = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

export function passwordProblem(password, loginId = "") {
  if (typeof password !== "string" || password.length < 10) return "Le mot de passe doit faire au moins 10 caractères.";
  if (new TextEncoder().encode(password).length > 72) return "Mot de passe trop long (72 caractères maximum).";
  const low = password.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(password) || new Set(password).size < 4) return "Ce mot de passe est trop courant.";
  if (loginId && low.includes(loginId)) return "Le mot de passe ne doit pas contenir ton identifiant.";
  return null;
}

const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const randomText = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => ALPHABET[b % 32]).join("");
const group = (s) => s.match(/.{1,4}/g).join("-");
export const newRecoveryKey = () => `BOIS-${group(randomText(20))}`;
export const newBackupCode = () => group(randomText(12));
export function normalizeSecret(value) {
  let s = String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.startsWith("BOIS") && s.length === 24) s = s.slice(4);
  return s.slice(0, 64);
}
// Journal structuré (une ligne JSON). On n'y met jamais le corps de la requête ; les messages techniques sont expurgés.
const redact = (v) => String(v ?? "")
  .replace(/[^\s"'=]+@[^\s"']+/g, "[adresse]")
  .replace(/"[^"]{24,}"|[A-Za-z0-9_\-.+/=]{32,}/g, "[masqué]")
  .replace(/=\([^)]*\)/g, "=([masqué])")
  .slice(0, 300);
function log(level, ctx, operation, data = {}) {
  console[level](JSON.stringify({ fn: "bois-auth", requestId: ctx?.requestId, action: ctx?.action, operation, ...data }));
}
const cleanId = (v) => String(v ?? "").trim().toLowerCase().replace(/^@+/, "").slice(0, 40);

function claims(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")));
  } catch {
    return {};
  }
}

export function createHandler({ env, fetch: http = fetch, background = (p) => p, now = () => Date.now() }) {
  const url = (env.SUPABASE_URL || "").replace(/\/$/, "");
  let secretKey = env.SUPABASE_SERVICE_ROLE_KEY || "";
  let publicKey = env.SUPABASE_ANON_KEY || "";
  try { secretKey = JSON.parse(env.SUPABASE_SECRET_KEYS || "{}").default || secretKey; } catch { /* ancienne clé */ }
  try { publicKey = JSON.parse(env.SUPABASE_PUBLISHABLE_KEYS || "{}").default || publicKey; } catch { /* ancienne clé */ }
  const pepper = env.RECOVERY_PEPPER || "";
  const captchaMode = env.TURNSTILE_SECRET_KEY ? env.CAPTCHA_MODE || "enforce" : "off";
  const origins = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
  const hostnames = (env.TURNSTILE_HOSTNAMES || "").split(",").map((s) => s.trim()).filter(Boolean);
  const emailOn = Boolean((env.BREVO_API_KEY || env.RESEND_API_KEY) && env.EMAIL_FROM);

  let hmacKey;
  async function mac(text) {
    hmacKey ||= await crypto.subtle.importKey("raw", new TextEncoder().encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return hex(await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(text)));
  }
  const secretHash = (userId, secret) => mac(`secret:${userId}:${normalizeSecret(secret)}`);

  // ───────────── Appels Supabase ─────────────
  const serverHeaders = (extra = {}) => ({
    apikey: secretKey,
    // les anciennes clés service_role sont des JWT ; les nouvelles (sb_secret_…) ne vont QUE dans « apikey »
    ...(secretKey.startsWith("eyJ") ? { Authorization: `Bearer ${secretKey}` } : {}),
    "Content-Type": "application/json",
    ...extra,
  });
  const userHeaders = (token) => ({ apikey: publicKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

  async function call(path, { method = "POST", headers = serverHeaders(), body } = {}) {
    const res = await http(`${url}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000),
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* réponse vide */ }
    return { ok: res.ok, status: res.status, json };
  }

  async function rpc(ctx, name, p, headers) {
    let r;
    try {
      r = await call(`/rest/v1/rpc/${name}`, { headers, body: p === undefined ? {} : { p } });
    } catch (error) {
      log("error", ctx, "rpc", { rpc: name, cause: error?.name || "réseau" });
      throw new Fail("SERVER", "Le service est momentanément indisponible. Réessaie.", 503);
    }
    if (r.ok) return r.json;
    if (r.json?.code === "P0001" && r.json?.hint) throw new Fail(r.json.hint, r.json.message, r.json.hint === "UNAUTHORIZED" ? 401 : 400);
    log("error", ctx, "rpc", { rpc: name, status: r.status, code: r.json?.code, cause: redact(r.json?.message), hint: redact(r.json?.hint) });
    throw new Fail("SERVER", "Le service est momentanément indisponible. Réessaie.", 503);
  }

  const forwarded = (ctx) => ({
    ...(ctx.ip && secretKey.startsWith("sb_secret_") ? { "Sb-Forwarded-For": ctx.ip } : {}),
    // Supabase répond 401 à une clé sb_secret_ accompagnée d’un User-Agent de navigateur : on ne le relaie pas
    ...(ctx.agent && !secretKey.startsWith("sb_secret_") ? { "User-Agent": ctx.agent } : {}),
  });

  async function passwordGrant(email, password, ctx) {
    const r = await call("/auth/v1/token?grant_type=password", { headers: serverHeaders(forwarded(ctx)), body: { email, password } });
    if (r.ok && r.json?.access_token) return r.json;
    if (r.status === 429) throw new Fail("RATE_LIMITED", "Trop de tentatives. Patiente quelques minutes.", 429);
    const wrongPassword = r.status === 400 && (r.json?.error_code === "invalid_credentials" || r.json?.error === "invalid_grant");
    if (!wrongPassword) {
      // tout autre refus est une panne de configuration (fournisseur E-mail coupé, clé refusée, CAPTCHA Auth…)
      log("error", ctx, "password_grant", { status: r.status, code: r.json?.error_code, cause: redact(r.json?.msg || r.json?.error_description) });
      throw new Fail("SERVER", "Le service est momentanément indisponible. Réessaie.", 503);
    }
    return null;
  }
  const closeSession = (token) =>
    call("/auth/v1/logout?scope=local", { headers: userHeaders(token) }).catch(() => null);

  const adminUser = async (id) => (await call(`/auth/v1/admin/users/${id}`, { method: "GET" })).json;
  const adminUpdate = (id, body) => call(`/auth/v1/admin/users/${id}`, { method: "PUT", body });
  async function adminDelete(ctx, id) {
    let status;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await call(`/auth/v1/admin/users/${id}`, { method: "DELETE" });
        if (r.ok || r.status === 404) return;
        status = r.status;
      } catch (error) {
        status = error?.name;
      }
    }
    log("error", ctx, "signup_cleanup", { status, userId: id, cause: "compte possiblement orphelin" });
  }

  // ───────────── Protections ─────────────
  async function limit(ctx, rules) {
    const named = [];
    for (const [name, value, win, max] of rules) named.push({ k: `${name}:${(await mac(`rl:${value}`)).slice(0, 32)}`, win, max });
    const counts = await rpc(ctx, "authsvc_hit", { rules: named.map(({ k, win }) => ({ k, win })) });
    return { keys: named.map((n) => n.k), counts: named.map((n) => counts[n.k]), over: named.some((n) => counts[n.k] > n.max) };
  }
  const minFailMs = Number(env.MIN_FAIL_MS ?? 900);
  const failFloor = (started) => new Promise((r) => setTimeout(r, Math.max(0, minFailMs - (now() - started))));
  const tooMany = () => new Fail("RATE_LIMITED", "Trop de tentatives. Patiente un moment avant de réessayer.", 429);

  /** Renvoie "ok", "off" ou "degraded" (Cloudflare en panne) ; lève une erreur si le jeton est refusé. */
  async function captcha(ctx, token, action) {
    if (captchaMode === "off") return "off";
    if (captchaMode === "degraded") return "degraded";          // interrupteur de secours, documenté
    if (!token || String(token).length > 2048) throw new Fail("CAPTCHA_REQUIRED", "Confirme que tu n’es pas un robot.");
    let result;
    try {
      const res = await http("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: env.TURNSTILE_SECRET_KEY, response: token, ...(ctx.ip ? { remoteip: ctx.ip } : {}) }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.status >= 500) return "degraded";
      result = await res.json();
    } catch {
      return "degraded";
    }
    const codes = result?.["error-codes"] || [];
    if (!result?.success) {
      if (codes.includes("internal-error")) return "degraded";
      if (codes.includes("timeout-or-duplicate")) throw new Fail("CAPTCHA_EXPIRED", "La vérification a expiré. Recommence-la.");
      throw new Fail("CAPTCHA_FAILED", "La vérification anti-robot a échoué. Réessaie.");
    }
    if (result.action && result.action !== action) throw new Fail("CAPTCHA_FAILED", "La vérification anti-robot a échoué. Réessaie.");
    if (hostnames.length && !hostnames.includes(result.hostname)) throw new Fail("CAPTCHA_FAILED", "La vérification anti-robot a échoué. Réessaie.");
    const { fresh } = await rpc(ctx, "authsvc_captcha_claim", { hash: await mac(`captcha:${token}`) });
    if (!fresh) throw new Fail("CAPTCHA_EXPIRED", "La vérification a expiré. Recommence-la.");
    return "ok";
  }

  /** Mot de passe présent dans des fuites connues ? Seuls 5 caractères de son empreinte sortent (k-anonymat). */
  async function leaked(password) {
    try {
      const h = hex(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password))).toUpperCase();
      const res = await http(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, {
        headers: { "Add-Padding": "true" }, signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) return false;
      return (await res.text()).split("\n").some((l) => {
        const [suffix, count] = l.trim().split(":");
        return suffix === h.slice(5) && Number(count) > 0;
      });
    } catch {
      return false; // service indisponible : les autres règles restent appliquées
    }
  }
  async function checkNewPassword(password, loginId) {
    const problem = passwordProblem(password, loginId);
    if (problem) throw new Fail("WEAK_PASSWORD", problem);
    if (await leaked(password)) {
      throw new Fail("WEAK_PASSWORD", "Ce mot de passe apparaît dans des fuites connues. Choisis-en un autre.");
    }
  }

  async function sendMail(to, subject, text) {
    const brevo = Boolean(env.BREVO_API_KEY);
    const res = await http(brevo ? "https://api.brevo.com/v3/smtp/email" : "https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(brevo ? { "api-key": env.BREVO_API_KEY } : { Authorization: `Bearer ${env.RESEND_API_KEY}` }),
      },
      body: JSON.stringify(brevo
        ? { sender: { email: env.EMAIL_FROM, name: "LE BOIS" }, to: [{ email: to }], subject, textContent: text }
        : { from: env.EMAIL_FROM, to: [to], subject, text }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("bois-auth mail", res.status);
    return res.ok;
  }
  const sixDigits = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");

  async function suggestions(ctx, base) {
    const root = base.replace(/[^a-z0-9_]/g, "").slice(0, 15) || "bois";
    const candidates = [`${root}_${Math.floor(10 + Math.random() * 89)}`, `${root}237`, `le_${root}`.slice(0, 20), `${root}_${randomText(3).toLowerCase()}`];
    const free = [];
    for (const c of candidates) {
      if (free.length === 3) break;
      if (ID_RE.test(c) && (await rpc(ctx, "authsvc_available", { loginId: c })).available) free.push(c);
    }
    return free;
  }

  async function keyFor(userId) {
    const key = newRecoveryKey();
    return { key, hash: await secretHash(userId, key) };
  }
  const session = (s) => ({ access_token: s.access_token, refresh_token: s.refresh_token });

  // ───────────── Actions sans session ─────────────
  const open = {
    async check_pseudo(ctx, body) {
      const loginId = cleanId(body.pseudo);
      if (!ID_RE.test(loginId)) return { available: false, reason: "format", suggestions: [] };
      if ((await limit(ctx, [["chk", ctx.ip, 600, 90]])).over) throw tooMany();
      const { available } = await rpc(ctx, "authsvc_available", { loginId });
      return { available, reason: available ? null : "taken", suggestions: available ? [] : await suggestions(ctx, loginId) };
    },

    async signup(ctx, body) {
      const loginId = cleanId(body.pseudo);
      if (!ID_RE.test(loginId)) throw new Fail("BAD_PSEUDO", "Pseudo invalide : 3 à 20 lettres, chiffres ou tirets bas.");
      const year = Number(body.birthYear);
      const thisYear = new Date(now()).getUTCFullYear();
      if (!Number.isInteger(year) || year < 1900 || year > thisYear) throw new Fail("BAD_REQUEST", "Année de naissance invalide.");
      if (thisYear - year < 18) throw new Fail("MINOR", "Il faut avoir 18 ans ou plus pour entrer dans le bois.");
      if (body.accepted !== true) throw new Fail("BAD_REQUEST", "Accepte les conditions pour continuer.");
      const problem = passwordProblem(body.password, loginId);
      if (problem) throw new Fail("WEAK_PASSWORD", problem);

      // limites larges : un campus entier ou un opérateur mobile peut partager la même adresse
      const mode = await captcha(ctx, body.captcha, "signup");
      const rules = mode === "ok"
        ? [["su-h", ctx.ip, 3600, 30], ["su-d", ctx.ip, 86400, 120]]
        : [["su-h", ctx.ip, 3600, 3], ["su-all", "global", 3600, 40]];
      if ((await limit(ctx, rules)).over) throw tooMany();

      if (!(await rpc(ctx, "authsvc_available", { loginId })).available) {
        throw new Fail("HANDLE_TAKEN", "Ce pseudo n’est pas disponible.", 409, { suggestions: await suggestions(ctx, loginId) });
      }
      await checkNewPassword(body.password, loginId);

      // identifiant technique opaque : sans lien avec le pseudo, domaine réservé qui ne reçoit jamais de courrier
      const alias = `${hex(crypto.getRandomValues(new Uint8Array(16)))}@id.lebois.invalid`;
      // UUID choisi ici : si la réponse de création se perd, on sait quel compte retirer
      const newId = crypto.randomUUID();
      let created;
      try {
        created = await call("/auth/v1/admin/users", {
          body: { id: newId, email: alias, password: body.password, email_confirm: true, app_metadata: { bois_identity: true } },
        });
      } catch (error) {
        log("error", ctx, "create_user", { cause: error?.name });
        await adminDelete(ctx, newId);
        throw new Fail("SERVER", "Inscription impossible pour le moment. Réessaie.", 503);
      }
      const userId = created.json?.id || created.json?.user?.id;
      if (!created.ok || !userId) {
        log("error", ctx, "create_user", { status: created.status, code: created.json?.error_code, cause: redact(created.json?.msg) });
        if (created.json?.error_code === "weak_password") throw new Fail("WEAK_PASSWORD", "Ce mot de passe est trop faible. Choisis-en un autre.");
        if (created.ok || created.status >= 500) await adminDelete(ctx, newId);
        throw new Fail("SERVER", "Inscription impossible pour le moment. Réessaie.", 503);
      }
      let s;
      try {
        await rpc(ctx, "authsvc_set_login", { userId, loginId, origin: "bois" });
        s = await passwordGrant(alias, body.password, ctx);
        if (!s) throw new Fail("SERVER", "Inscription impossible pour le moment. Réessaie.", 503);
        // le profil Chill et le masque Mesquin sont créés par la fonction EXISTANTE, avec la session du nouveau compte
        await rpc(ctx, "bois_onboarding", {
          marker: String(body.marker || "").slice(0, 80), handle: loginId, displayName: loginId, birthYear: year,
        }, userHeaders(s.access_token));
      } catch (error) {
        await adminDelete(ctx, userId); // tout ou rien : pas de compte à moitié créé
        throw error;
      }
      let recoveryKey = null;
      try {
        const k = await keyFor(userId);
        await rpc(ctx, "authsvc_set_key", { userId, keyHash: k.hash, silent: true });
        recoveryKey = k.key;
      } catch {
        log("error", ctx, "signup_recovery_key", { cause: "clé non créée" });
      }
      return { session: session(s), recoveryKey };
    },

    async login(ctx, body) {
      const loginId = cleanId(body.loginId);
      const password = String(body.password ?? "").slice(0, 200);
      if (!loginId || !password) throw new Fail("BAD_LOGIN", BAD_LOGIN, 401);
      const started = now();
      // Seuls le couple identifiant + adresse et l'adresse BLOQUENT. Le compteur par identifiant ne fait qu'exiger
      // le CAPTCHA : un tiers ne peut donc pas verrouiller le compte de quelqu'un en tapant son pseudo.
      const gate = await limit(ctx, [["li-pair", `${loginId}|${ctx.ip}`, 900, 8], ["li-id", loginId, 3600, Infinity], ["li-ip", ctx.ip, 900, 200]]);
      if (gate.over) throw tooMany();
      const [pair, byId, byIp] = gate.counts;
      if (pair > 3 || byId > 5 || byIp > 40) {
        const mode = await captcha(ctx, body.captcha, "login");
        if (mode !== "ok" && byId > 60) throw tooMany(); // sans CAPTCHA disponible, on retombe sur un plafond
      }
      const { userId } = await rpc(ctx, "authsvc_lookup", { loginId });
      const user = await adminUser(userId || NOBODY); // appel fait dans les deux cas
      // identifiant inconnu : même réponse ; la durée est égalisée par failFloor (GoTrue répond plus vite sans compte)
      const s = await passwordGrant((userId && user?.email) || `${randomText(24).toLowerCase()}@id.lebois.invalid`, password, ctx);
      if (!s || !userId) { await failFloor(started); throw new Fail("BAD_LOGIN", BAD_LOGIN, 401); }
      await rpc(ctx, "authsvc_forget", { clear: [gate.keys[0], gate.keys[1]], undo: [gate.keys[2]] });
      return { session: session(s) };
    },

    async recover_reset(ctx, body) {
      const loginId = cleanId(body.loginId);
      const problem = passwordProblem(body.password, loginId);
      if (problem) throw new Fail("WEAK_PASSWORD", problem);
      const mode = await captcha(ctx, body.captcha, "recover");
      // avec CAPTCHA, aucun plafond par identifiant seul (la clé fait ≈ 100 bits) : un tiers ne peut pas
      // empêcher quelqu'un de récupérer son compte
      const rules = mode === "ok"
        ? [["rc-pair", `${loginId}|${ctx.ip}`, 3600, 6], ["rc-ip", ctx.ip, 3600, 30]]
        : [["rc-pair", `${loginId}|${ctx.ip}`, 3600, 3], ["rc-id", loginId, 3600, 10], ["rc-ip", ctx.ip, 3600, 8]];
      if ((await limit(ctx, rules)).over) throw tooMany();
      await checkNewPassword(body.password, loginId);
      const { userId } = await rpc(ctx, "authsvc_lookup", { loginId });
      const hash = await secretHash(userId || NOBODY, body.secret);
      const used = await rpc(ctx, "authsvc_consume", { userId: userId || NOBODY, hash });
      if (!used.kind) throw new Fail("BAD_RECOVERY", BAD_RECOVERY, 401);
      const updated = await adminUpdate(userId, { password: body.password }).catch(() => ({ ok: false })); // ferme toutes les sessions
      if (!updated.ok) {
        await rpc(ctx, "authsvc_release", { userId, hash, ...used });
        throw new Fail("SERVER", "Récupération impossible pour le moment. Ton code reste valable.", 503);
      }
      let recoveryKey = null;
      if (used.kind === "key") { // la clé utilisée est morte : on en donne une nouvelle, affichée une fois
        try {
          const k = await keyFor(userId);
          await rpc(ctx, "authsvc_set_key", { userId, keyHash: k.hash, silent: true });
          recoveryKey = k.key;
        } catch {
          console.error("bois-auth nouvelle clé non créée après récupération");
        }
      }
      await rpc(ctx, "authsvc_event", { userId, type: "recovered" });
      return { ok: true, recoveryKey, used: used.kind };
    },

    async recover_email_start(ctx, body) {
      if (!emailOn) throw new Fail("EMAIL_OFF", "La récupération par e-mail n’est pas activée.");
      const loginId = cleanId(body.loginId);
      const mode = await captcha(ctx, body.captcha, "recover");
      const rules = [["em-id", loginId, 3600, 3], ["em-ip", ctx.ip, 3600, mode === "ok" ? 10 : 4]];
      if ((await limit(ctx, rules)).over) throw tooMany();
      // envoi après la réponse : ni le contenu ni la durée ne disent si le compte ou l'adresse existe
      await background((async () => {
        const { userId } = await rpc(ctx, "authsvc_lookup", { loginId });
        if (!userId) return;
        const code = sixDigits();
        const { email } = await rpc(ctx, "authsvc_email", { op: "reset_start", userId, hash: await mac(`reset:${userId}:${code}`) });
        if (email) await sendMail(email, "LE BOIS — code de récupération", `Ton code : ${code}\nValable 15 minutes. Si tu n’as rien demandé, ignore ce message.`);
      })().catch(() => console.error("bois-auth envoi de récupération")));
      return { ok: true };
    },

    async recover_email_finish(ctx, body) {
      const loginId = cleanId(body.loginId);
      const problem = passwordProblem(body.password, loginId);
      if (problem) throw new Fail("WEAK_PASSWORD", problem);
      if ((await limit(ctx, [["emf-pair", `${loginId}|${ctx.ip}`, 3600, 10], ["emf-ip", ctx.ip, 3600, 40]])).over) throw tooMany();
      await checkNewPassword(body.password, loginId);
      const { userId } = await rpc(ctx, "authsvc_lookup", { loginId });
      const code = String(body.code ?? "").replace(/\D/g, "").slice(0, 6);
      const ok = userId && (await rpc(ctx, "authsvc_email", { op: "reset_verify", userId, hash: await mac(`reset:${userId}:${code}`) })).ok;
      if (!ok) throw new Fail("BAD_RECOVERY", BAD_RECOVERY, 401);
      const updated = await adminUpdate(userId, { password: body.password });
      if (!updated.ok) throw new Fail("SERVER", "Récupération impossible pour le moment. Demande un nouveau code.", 503);
      await rpc(ctx, "authsvc_event", { userId, type: "recovered" });
      return { ok: true };
    },
  };

  // ───────────── Actions avec session ─────────────
  async function whoIs(ctx, { allowAal1 = false } = {}) {
    if (!ctx.token) throw new Fail("UNAUTHORIZED", "Connexion requise.", 401);
    const r = await call("/auth/v1/user", { method: "GET", headers: userHeaders(ctx.token) }); // signature et expiration
    if (!r.ok || !r.json?.id) throw new Fail("UNAUTHORIZED", "Ta session a expiré. Reconnecte-toi.", 401);
    const c = claims(ctx.token);
    const state = await rpc(ctx, "authsvc_state", { userId: r.json.id, sessionId: c.session_id || "" });
    if (!state.sessionOk) throw new Fail("UNAUTHORIZED", "Ta session a expiré. Reconnecte-toi.", 401);
    if (!allowAal1) await rpc(ctx, "bois_whoami", undefined, userHeaders(ctx.token)); // applique la règle TOTP (aal2) existante
    if ((await limit(ctx, [["sec", r.json.id, 3600, 60]])).over) throw tooMany();
    return { user: r.json, state, claims: c };
  }

  /** « Authentification récente » : on redemande le mot de passe et on referme aussitôt la session de contrôle. */
  async function reauth(ctx, me, password) {
    const gate = await limit(ctx, [["pw", me.user.id, 900, 6]]);
    if (gate.over) throw tooMany();
    const s = password ? await passwordGrant(me.user.email, String(password).slice(0, 200), ctx) : null;
    if (!s) throw new Fail("BAD_PASSWORD", "Mot de passe actuel incorrect.", 403);
    await rpc(ctx, "authsvc_forget", { clear: gate.keys }); // seuls les ÉCHECS consécutifs comptent
    await closeSession(s.access_token);
  }

  function wantId(raw) {
    const loginId = cleanId(raw);
    if (!ID_RE.test(loginId)) throw new Fail("BAD_PSEUDO", "Identifiant invalide : 3 à 20 lettres, chiffres ou tirets bas.");
    return loginId;
  }

  const signed = {
    /** Ancien compte (e-mail ou Google) : active l'identifiant et crée la clé, d'un seul bloc. auth.users n'est pas touché. */
    async activate(ctx, body) {
      const me = await whoIs(ctx);
      const loginId = wantId(body.loginId);
      await reauth(ctx, me, body.password);
      const k = await keyFor(me.user.id);
      await rpc(ctx, "authsvc_set_login", { userId: me.user.id, loginId, origin: "migre", keyHash: k.hash });
      return { loginId, recoveryKey: k.key };
    },
    async change_login(ctx, body) {
      const me = await whoIs(ctx);
      const loginId = wantId(body.loginId);
      if (!me.state.loginId) throw new Fail("BAD_REQUEST", "Active d’abord ton identifiant Bois.");
      await reauth(ctx, me, body.password);
      await rpc(ctx, "authsvc_set_login", { userId: me.user.id, loginId });
      return { loginId };
    },
    async new_key(ctx, body) {
      const me = await whoIs(ctx);
      await reauth(ctx, me, body.password);
      const k = await keyFor(me.user.id);
      await rpc(ctx, "authsvc_set_key", { userId: me.user.id, keyHash: k.hash });
      return { recoveryKey: k.key };
    },
    async new_codes(ctx, body) {
      const me = await whoIs(ctx);
      await reauth(ctx, me, body.password);
      const codes = Array.from({ length: 8 }, newBackupCode);
      const hashes = await Promise.all(codes.map((c) => secretHash(me.user.id, c)));
      await rpc(ctx, "authsvc_set_codes", { userId: me.user.id, hashes });
      return { codes };
    },
    async change_password(ctx, body) {
      const me = await whoIs(ctx);
      await checkNewPassword(body.password, me.state.loginId || "");
      await reauth(ctx, me, body.current);
      // avec la session de la personne : Supabase garde celle-ci et ferme toutes les autres
      const r = await call("/auth/v1/user", {
        method: "PUT", headers: userHeaders(ctx.token), body: { password: body.password, current_password: body.current },
      });
      if (!r.ok) {
        throw new Fail("REFUSED", r.json?.error_code === "same_password" ? "Choisis un mot de passe différent de l’actuel." : "Modification refusée. Reconnecte-toi puis réessaie.");
      }
      return { ok: true };
    },
    async email_start(ctx, body) {
      const me = await whoIs(ctx);
      if (!emailOn) throw new Fail("EMAIL_OFF", "L’ajout d’une adresse n’est pas encore activé.");
      const email = String(body.email ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email) || email.length > 200 || email.endsWith(".invalid")) {
        throw new Fail("BAD_REQUEST", "Adresse e-mail invalide.");
      }
      await reauth(ctx, me, body.password);
      if ((await limit(ctx, [["ems", me.user.id, 3600, 4]])).over) throw tooMany();
      const code = sixDigits();
      await rpc(ctx, "authsvc_email", { op: "start", userId: me.user.id, email, hash: await mac(`verify:${me.user.id}:${code}`) });
      if (!(await sendMail(email, "LE BOIS — confirme ton adresse de secours", `Ton code : ${code}\nValable 15 minutes. Si tu n’as rien demandé, ignore ce message.`))) {
        throw new Fail("SERVER", "L’e-mail n’a pas pu être envoyé. Réessaie plus tard.", 503);
      }
      return { ok: true };
    },
    async email_verify(ctx, body) {
      const me = await whoIs(ctx);
      const code = String(body.code ?? "").replace(/\D/g, "").slice(0, 6);
      const r = await rpc(ctx, "authsvc_email", { op: "verify", userId: me.user.id, hash: await mac(`verify:${me.user.id}:${code}`) });
      if (!r.ok) throw new Fail("BAD_CODE", "Code incorrect ou expiré.");
      if (r.previous && emailOn) await background(sendMail(r.previous, "LE BOIS — adresse de secours modifiée", "L’adresse de secours de ton compte vient d’être remplacée.").catch(() => null));
      return { ok: true };
    },
    async email_remove(ctx, body) {
      const me = await whoIs(ctx);
      await reauth(ctx, me, body.password);
      const r = await rpc(ctx, "authsvc_email", { op: "remove", userId: me.user.id });
      if (r.previous && emailOn) await background(sendMail(r.previous, "LE BOIS — adresse de secours retirée", "Cette adresse ne permet plus de récupérer le compte.").catch(() => null));
      return { ok: true };
    },
    /** Téléphone TOTP perdu : mot de passe (session ouverte) + un code de SECOURS. La clé de récupération ne suffit pas. */
    async mfa_reset(ctx, body) {
      const me = await whoIs(ctx, { allowAal1: true });
      if ((await limit(ctx, [["mfa", me.user.id, 3600, 5]])).over) throw tooMany();
      const hash = await secretHash(me.user.id, body.code);
      const used = await rpc(ctx, "authsvc_consume", { userId: me.user.id, hash, codesOnly: true });
      if (!used.kind) throw new Fail("BAD_RECOVERY", "Code de secours incorrect ou déjà utilisé.", 401);
      const list = await call(`/auth/v1/admin/users/${me.user.id}/factors`, { method: "GET" });
      const factors = Array.isArray(list.json) ? list.json : list.json?.factors || [];
      let failed = !list.ok;
      for (const f of factors) {
        const r = await call(`/auth/v1/admin/users/${me.user.id}/factors/${f.id}`, { method: "DELETE" });
        failed ||= !r.ok;
      }
      if (failed) {
        await rpc(ctx, "authsvc_release", { userId: me.user.id, hash, ...used });
        throw new Fail("SERVER", "Impossible pour le moment. Ton code reste valable.", 503);
      }
      await rpc(ctx, "authsvc_event", { userId: me.user.id, type: "mfa_reset" });
      return { ok: true };
    },
  };

  return async function handle(request) {
    const origin = request.headers.get("origin") || "";
    const allowed = !origins.length || origins.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": origins.length ? (allowed ? origin : origins[0]) : "*",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      Vary: "Origin",
    };
    const ctx = { requestId: crypto.randomUUID() };
    const reply = (status, body) => new Response(JSON.stringify(status >= 400 ? { ...body, requestId: ctx.requestId } : body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return reply(405, { code: "METHOD", message: "Méthode refusée." });
    if (origin && !allowed) return reply(403, { code: "ORIGIN", message: "Origine refusée." });
    if (!url || !secretKey || pepper.length < 32) {
      log("error", ctx, "config", { hasUrl: Boolean(url), hasServerKey: Boolean(secretKey), pepperOk: pepper.length >= 32 });
      return reply(503, { code: "SERVER", message: "Le service n’est pas encore configuré." });
    }
    let body;
    try {
      const text = await request.text();
      if (text.length > 8000) throw new Error("trop long");
      body = JSON.parse(text);
    } catch {
      return reply(400, { code: "BAD_REQUEST", message: "Requête invalide." });
    }
    const auth = request.headers.get("authorization") || "";
    const token = auth.startsWith("Bearer ") && auth.split(".").length === 3 ? auth.slice(7) : "";
    Object.assign(ctx, {
      // même source que coffre.box_ip_hash : posée par l'infrastructure, pas par le navigateur
      ip: request.headers.get("cf-connecting-ip") || (request.headers.get("x-forwarded-for") || "").split(",").pop().trim(),
      agent: (request.headers.get("user-agent") || "").slice(0, 200),
      token,
    });
    const action = String(body?.action || "");
    const fn = Object.hasOwn(open, action) ? open[action] : Object.hasOwn(signed, action) ? signed[action] : null;
    ctx.action = fn ? action : "inconnue";
    if (!fn) return reply(400, { code: "BAD_REQUEST", message: "Action inconnue." });
    try {
      return reply(200, await fn(ctx, body));
    } catch (error) {
      if (error instanceof Fail) log("warn", ctx, "rejected", { status: error.status, code: error.code });
      if (error instanceof Fail) return reply(error.status, { code: error.code, message: error.message, ...error.extra });
      log("error", ctx, "unhandled", { cause: error?.name, detail: redact(error?.message) }); // jamais le contenu de la requête
      return reply(500, { code: "SERVER", message: "Une erreur est survenue. Réessaie." });
    }
  };
}
