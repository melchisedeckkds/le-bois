import { useCallback, useState } from "react";
import { CheckCircle2, KeyRound } from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { ForgotPasswordPage } from "@/components/auth/ForgotPasswordPage";
import { PasswordInput, SecretReveal, Strength } from "@/components/auth/identity";
import { AuthError, AuthLink, SubmitButton } from "@/components/auth/parts";
import { Turnstile } from "@/components/auth/Turnstile";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { boisAuth, passwordHint } from "@/lib/boisAuth";
import { safeReturnTo } from "@/lib/authReturnTo";

/** « Mot de passe oublié ? » : clé ou code de secours, adresse de secours, ou ancien lien par e-mail. */
export function RecoverPage() {
  const returnTo = safeReturnTo();
  const [mode, setMode] = useState("key"); // key | backup-email | account-email
  const [loginId, setLoginId] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [round, setRound] = useState(0);
  const [done, setDone] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const onToken = useCallback((t) => setCaptcha(t), []);
  const id = loginId.trim().toLowerCase().replace(/^@+/, "");

  const change = (m) => { setMode(m); setError(""); setCodeSent(false); };

  async function run(fn) {
    setError("");
    setBusy(true);
    try { await fn(); } catch (err) { setError(err.message); }
    finally { setBusy(false); setRound((n) => n + 1); }
  }

  function submit(e) {
    e.preventDefault();
    if (mode === "backup-email" && !codeSent) {
      return run(async () => { await boisAuth("recover_email_start", { loginId: id, captcha }); setCodeSent(true); });
    }
    const hint = passwordHint(password, id);
    if (hint) return setError(hint);
    if (password !== confirm) return setError("Les deux mots de passe ne sont pas identiques.");
    return run(async () => {
      const r = mode === "key"
        ? await boisAuth("recover_reset", { loginId: id, secret, password, captcha })
        : await boisAuth("recover_email_finish", { loginId: id, code, password });
      setPassword(""); setConfirm(""); setSecret("");
      setDone(r);
    });
  }

  if (mode === "account-email") {
    return (
      <>
        <ForgotPasswordPage />
        <p className="pb-6 text-center text-sm">
          <button type="button" onClick={() => change("key")} className="text-muted-foreground underline">Récupérer avec ma clé Bois</button>
        </p>
      </>
    );
  }

  if (done) {
    return (
      <AuthLayout icon={CheckCircle2} title="Mot de passe changé" subtitle="Les autres sessions sont fermées">
        {done.recoveryKey ? (
          <SecretReveal title="Ta nouvelle clé" secrets={[done.recoveryKey]} doneLabel="Me connecter"
            help="L’ancienne clé ne fonctionne plus. Sauvegarde celle-ci." onDone={() => { window.location.href = "/login"; }} />
        ) : (
          <p className="text-center text-sm"><AuthLink to="/login" returnTo={returnTo}>Me connecter</AuthLink></p>
        )}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout icon={KeyRound} title="Mot de passe oublié"
      subtitle={mode === "key" ? "Avec ta clé ou un code de secours" : "Avec ton adresse de secours"}
      footer={<AuthLink to="/login" returnTo={returnTo}>Retour à la connexion</AuthLink>}>
      <AuthError>{error}</AuthError>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="rec-id">Pseudo ou identifiant</Label>
          <Input id="rec-id" autoComplete="username" autoCapitalize="none" spellCheck="false" required value={loginId}
            onChange={(e) => setLoginId(e.target.value)} className="h-12" />
        </div>
        {mode === "key" && (
          <div className="space-y-2">
            <Label htmlFor="rec-secret">Clé de récupération ou code de secours</Label>
            <Input id="rec-secret" autoComplete="off" autoCapitalize="characters" spellCheck="false" required value={secret}
              onChange={(e) => setSecret(e.target.value)} className="h-12 font-mono" placeholder="BOIS-XXXX-XXXX-…" />
          </div>
        )}
        {mode === "backup-email" && codeSent && (
          <>
            <p className="text-sm text-muted-foreground">Si une adresse de secours vérifiée existe, un code vient d’y être envoyé.</p>
            <div className="space-y-2">
              <Label htmlFor="rec-code">Code reçu</Label>
              <Input id="rec-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="h-12 text-center tracking-[0.4em]" />
            </div>
          </>
        )}
        {(mode === "key" || codeSent) && (
          <>
            <PasswordInput id="rec-pw" label="Nouveau mot de passe" value={password} onChange={setPassword} />
            <Strength password={password} loginId={id} />
            <PasswordInput id="rec-pw2" label="Confirme" value={confirm} onChange={setConfirm} />
          </>
        )}
        {!(mode === "backup-email" && codeSent) && <Turnstile action="recover" onToken={onToken} resetKey={round} />}
        <SubmitButton busy={busy} busyLabel="Vérification…">
          {mode === "backup-email" && !codeSent ? "Recevoir un code" : "Changer mon mot de passe"}
        </SubmitButton>
      </form>
      <div className="mt-5 space-y-2 text-center text-sm">
        <button type="button" className="block w-full text-muted-foreground underline" onClick={() => change(mode === "key" ? "backup-email" : "key")}>
          {mode === "key" ? "J’ai ajouté une adresse de secours" : "J’ai ma clé ou un code"}
        </button>
        <button type="button" className="block w-full text-muted-foreground underline" onClick={() => change("account-email")}>
          J’ai un ancien compte avec adresse e-mail
        </button>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        Sans clé, sans code et sans adresse, le compte ne peut pas être récupéré. Personne, pas même l’équipe, ne peut
        le rouvrir sur simple demande.
      </p>
    </AuthLayout>
  );
}
