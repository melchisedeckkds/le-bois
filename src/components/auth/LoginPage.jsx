import { Lock, LogIn, Mail } from "lucide-react";
import { useCallback, useState } from "react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, AuthLink, GoogleButton, OrDivider, SubmitButton } from "@/components/auth/parts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MfaChallenge } from "@/components/auth/MfaChallenge";
import { ApiError } from "@/lib/api";
import { authMessage } from "@/lib/authFlow";
import { supabase } from "@/lib/supabase";
import { safeReturnTo } from "@/lib/authReturnTo";
import { Turnstile } from "@/components/auth/Turnstile";
import { BOIS_IDENTITY, boisAuth } from "@/lib/boisAuth";

// The /login page. ?returnTo= (or the platform's ?from_url=) is where the visitor
// goes after signing in — the login gate and the MCP consent page send people here with it.
export function LoginPage() {
  const returnTo = safeReturnTo();
  // Opened directly (no destination): go inside the app, never back to the public landing page.
  const destination = returnTo === "/" ? "/bois" : returnTo;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState(null);

  const [captcha, setCaptcha] = useState("");
  const [round, setRound] = useState(0);
  const onToken = useCallback((t) => setCaptcha(t), []);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const id = email.trim();
      if (!BOIS_IDENTITY || /^[^@\s]+@[^@\s]+$/.test(id)) {
        // chemin historique des comptes avec e-mail : inchangé, il ne dépend pas de la fonction bois-auth
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: id, password, ...(captcha ? { options: { captchaToken: captcha } } : {}),
        });
        if (signInError) throw signInError;
      } else {
        const r = await boisAuth("login", { loginId: id, password, captcha });
        const { error: sessionError } = await supabase.auth.setSession(r.session);
        if (sessionError) throw sessionError;
      }
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
        setMfaChallenge(true);
        return;
      }
      // Rechargement complet : l'application repart avec la nouvelle session.
      window.location.href = destination;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : authMessage(err, "Connexion impossible pour le moment."));
      setRound((n) => n + 1);
      setBusy(false);
    }
  }

  // La seconde étape (application d’authentification) remplace la page.
  if (mfaChallenge) return <MfaChallenge returnTo={destination} />;

  return (
    <AuthLayout icon={LogIn} title="Content de te revoir" subtitle="Connecte-toi à ton compte">
      <GoogleButton returnTo={destination} onError={setError} />
      <OrDivider />
      <AuthError>{error}</AuthError>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="login-email">{BOIS_IDENTITY ? "Pseudo ou identifiant" : "Adresse e-mail"}</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="login-email" type={BOIS_IDENTITY ? "text" : "email"} autoComplete={BOIS_IDENTITY ? "username" : "email"} autoCapitalize="none" spellCheck="false" autoFocus placeholder={BOIS_IDENTITY ? "ton_pseudo" : "toi@exemple.com"} value={email} onChange={(e) => setEmail(e.target.value)} className="h-12 pl-10" required />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="login-password">Mot de passe</Label>
            <AuthLink to="/forgot-password" returnTo={destination} className="text-xs text-primary hover:underline">
              Mot de passe oublié ?
            </AuthLink>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="login-password" type="password" autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 pl-10" required />
          </div>
        </div>
        {BOIS_IDENTITY && (
          <p className="text-xs text-muted-foreground">Ancien compte ? Ton adresse e-mail fonctionne toujours ici.</p>
        )}
        <Turnstile action="login" onToken={onToken} resetKey={round} />
        <SubmitButton busy={busy} busyLabel="Connexion…">
          Se connecter
        </SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Pas encore de compte ?{" "}
        <AuthLink to="/register" returnTo={destination}>
          Créer un compte
        </AuthLink>
      </p>
    </AuthLayout>
  );
}
