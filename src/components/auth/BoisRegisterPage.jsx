import { useCallback, useEffect, useState } from "react";
import { TreePine } from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, AuthLink, GoogleButton, OrDivider, SubmitButton } from "@/components/auth/parts";
import { PasswordInput, SecretReveal, Strength } from "@/components/auth/identity";
import { Turnstile } from "@/components/auth/Turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { boisAuth, passwordHint, TURNSTILE_SITE_KEY } from "@/lib/boisAuth";
import { safeReturnTo } from "@/lib/authReturnTo";
import { sessionMarker } from "@/lib/session";
import { supabase } from "@/lib/supabase";

const ID_RE = /^[a-z0-9_]{3,20}$/;

export function BoisRegisterPage() {
  const returnTo = safeReturnTo();
  const destination = returnTo === "/" ? "/bois" : returnTo;
  const [step, setStep] = useState("welcome");
  const [pseudo, setPseudo] = useState("");
  const [check, setCheck] = useState({ state: "idle", suggestions: [] });
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [captcha, setCaptcha] = useState("");
  const [round, setRound] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const onToken = useCallback((t) => setCaptcha(t), []);

  // disponibilité du pseudo, après une courte pause de frappe
  useEffect(() => {
    if (step !== "pseudo") return undefined;
    if (!ID_RE.test(pseudo)) { setCheck({ state: pseudo ? "format" : "idle", suggestions: [] }); return undefined; }
    setCheck({ state: "loading", suggestions: [] });
    let alive = true;
    const t = setTimeout(() => {
      boisAuth("check_pseudo", { pseudo })
        .then((r) => alive && setCheck({ state: r.available ? "free" : "taken", suggestions: r.suggestions || [] }))
        .catch((e) => alive && setCheck({ state: "error", message: e.message, suggestions: [] }));
    }, 450);
    return () => { alive = false; clearTimeout(t); };
  }, [pseudo, step]);

  const go = (next) => { setError(""); setStep(next); };

  async function create(e) {
    e.preventDefault();
    setError("");
    const year = Number(birthYear);
    if (!year || year < 1900) return setError("Indique ton année de naissance.");
    if (new Date().getUTCFullYear() - year < 18) return setError("Le Bois est réservé aux 18 ans et plus. Rien n’est conservé.");
    if (!accepted) return setError("Accepte les conditions pour continuer.");
    setBusy(true);
    try {
      const r = await boisAuth("signup", { pseudo, password, birthYear: year, accepted, captcha, marker: sessionMarker() });
      setResult(r);
      setPassword("");
      setConfirm("");
      if (r.recoveryKey) setStep("key");
      else await enter(r, false);
    } catch (err) {
      setError(err.message);
      setRound((n) => n + 1);
      if (err.code === "HANDLE_TAKEN") { setCheck({ state: "taken", suggestions: err.suggestions }); setStep("pseudo"); }
      if (err.code === "WEAK_PASSWORD") setStep("password");
    } finally {
      setBusy(false);
    }
  }

  // la session n'est ouverte qu'après la sauvegarde de la clé
  async function enter(r = result, confirmed = true) {
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.setSession(r.session);
      if (err) throw err;
      if (confirmed) await supabase.rpc("bois_confirm_recovery_key");
      window.location.href = destination;
    } catch {
      window.location.href = "/login";
    }
  }

  const footer = (
    <>Déjà un compte ? <AuthLink to="/login" returnTo={destination}>Se connecter</AuthLink></>
  );

  return (
    <AuthLayout icon={TreePine} title={step === "welcome" ? "Bienvenue dans Le Bois 🌳" : "Créer un compte"}
      footer={step === "key" ? null : footer}>
      <AuthError>{error}</AuthError>

      {step === "welcome" && (
        <div className="space-y-4">
          <p className="text-center text-sm leading-relaxed text-muted-foreground">
            Ici, tu n’as pas besoin de donner ton identité pour entrer. Choisis simplement comment on t’appellera.
          </p>
          <Button className="h-12 w-full" onClick={() => go("pseudo")}>Créer mon compte</Button>
          <OrDivider />
          <GoogleButton returnTo={destination} onError={setError} />
          <p className="text-center text-xs">
            <a href="/identite" className="text-muted-foreground underline">Ce que Le Bois sait de toi</a>
          </p>
        </div>
      )}

      {step === "pseudo" && (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (check.state === "free" || check.state === "error") go("password"); }}>
          <div className="space-y-2">
            <Label htmlFor="bois-pseudo">Ton pseudo</Label>
            <Input id="bois-pseudo" autoFocus autoComplete="username" autoCapitalize="none" spellCheck="false" maxLength={20}
              value={pseudo} placeholder="ton_pseudo" className="h-12"
              onChange={(e) => setPseudo(e.target.value.toLowerCase().replace(/[\s@]/g, ""))} />
            <p aria-live="polite" className={`text-xs ${check.state === "free" ? "text-ember" : "text-muted-foreground"}`}>
              {{ idle: "3 à 20 lettres, chiffres ou tirets bas. Il sera public.", format: "3 à 20 lettres sans accent, chiffres ou tirets bas.",
                 loading: "Vérification…", free: "Disponible.", taken: "Ce pseudo n’est pas disponible.", error: check.message }[check.state]}
            </p>
            {check.suggestions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {check.suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => setPseudo(s)} className="rounded-full border border-border px-3 py-1.5 text-sm">{s}</button>
                ))}
              </div>
            )}
          </div>
          <SubmitButton disabled={!(check.state === "free" || check.state === "error")}>Continuer</SubmitButton>
        </form>
      )}

      {step === "password" && (
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const hint = passwordHint(password, pseudo);
          if (hint) return setError(hint);
          if (password !== confirm) return setError("Les deux mots de passe ne sont pas identiques.");
          go("protect");
        }}>
          <input type="hidden" autoComplete="username" value={pseudo} readOnly />
          <PasswordInput id="bois-pw" label="Mot de passe" value={password} onChange={setPassword} autoFocus />
          <Strength password={password} loginId={pseudo} />
          <PasswordInput id="bois-pw2" label="Confirme le mot de passe" value={confirm} onChange={setConfirm} />
          <SubmitButton>Continuer</SubmitButton>
          <button type="button" onClick={() => go("pseudo")} className="w-full text-sm text-muted-foreground">Retour</button>
        </form>
      )}

      {step === "protect" && (
        <div className="space-y-4">
          <h2 className="font-heading text-lg font-semibold">Protège ton compte</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Sans e-mail ni numéro, personne ne peut te renvoyer un mot de passe. Juste après, tu recevras une
            <strong className="text-foreground"> clé de récupération</strong> : garde-la précieusement. Si tu perds à la fois
            le mot de passe et tous tes moyens de récupération, le compte sera perdu.
          </p>
          <Button className="h-12 w-full" onClick={() => go("age")}>J’ai compris</Button>
          <button type="button" onClick={() => go("password")} className="w-full text-sm text-muted-foreground">Retour</button>
        </div>
      )}

      {step === "age" && (
        <form className="space-y-4" onSubmit={create}>
          <div className="space-y-2">
            <Label htmlFor="bois-year">Année de naissance</Label>
            <Input id="bois-year" type="number" inputMode="numeric" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} placeholder="2003" className="h-12" />
            <p className="text-xs text-muted-foreground">Le Bois est réservé aux 18 ans et plus. On ne garde que l’année.</p>
          </div>
          <label className="flex items-start gap-3 text-sm leading-relaxed text-muted-foreground">
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[hsl(var(--ember))]" />
            <span>J’ai 18 ans ou plus et j’accepte les conditions d’utilisation et la politique de confidentialité (version 1). Je comprends que l’anonymat n’est jamais absolu.</span>
          </label>
          <Turnstile action="signup" onToken={onToken} resetKey={round} />
          <SubmitButton busy={busy} busyLabel="Création du compte…" disabled={busy || (Boolean(TURNSTILE_SITE_KEY) && !captcha)}>Entrer dans le bois</SubmitButton>
          <button type="button" onClick={() => go("password")} className="w-full text-sm text-muted-foreground">Retour</button>
        </form>
      )}

      {step === "key" && (
        <SecretReveal title="Ta clé de récupération" secrets={[result.recoveryKey]} busy={busy} doneLabel="Entrer dans le bois" onDone={() => enter()}
          help={`Avec ton pseudo (${pseudo}), elle permet de choisir un nouveau mot de passe si tu l’oublies. Ne la donne à personne.`} />
      )}
    </AuthLayout>
  );
}
