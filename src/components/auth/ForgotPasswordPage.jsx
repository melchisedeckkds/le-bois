import { Mail, KeyRound, CheckCircle2 } from "lucide-react";
import { useCallback, useState } from "react";
import { Turnstile } from "@/components/auth/Turnstile";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, AuthLink, SubmitButton } from "@/components/auth/parts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { safeReturnTo } from "@/lib/authReturnTo";
import { authMessage } from "@/lib/authFlow";
import { supabase } from "@/lib/supabase";

export function ForgotPasswordPage() {
  const returnTo = safeReturnTo();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [captcha, setCaptcha] = useState("");
  const [round, setRound] = useState(0);
  const onToken = useCallback((t) => setCaptcha(t), []);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
        ...(captcha ? { captchaToken: captcha } : {}),
      });
      if (err) throw err;
      setSent(true);
    } catch (err) {
      setError(authMessage(err, "Envoi impossible pour le moment."));
    } finally {
      setBusy(false);
      setRound((n) => n + 1);
    }
  }

  if (sent) {
    return (
      <AuthLayout icon={CheckCircle2} title="Regarde ta boîte mail" subtitle="Le lien est en route">
        <p className="mb-4 text-sm text-muted-foreground">
          Si un compte existe pour <span className="font-medium text-foreground">{email}</span>, un lien de
          réinitialisation vient d’être envoyé. Pense à vérifier tes spams.
        </p>
        <AuthLink to="/login" returnTo={returnTo}>Retour à la connexion</AuthLink>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout icon={KeyRound} title="Mot de passe oublié" subtitle="On t’envoie un lien pour le changer">
      <AuthError>{error}</AuthError>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="forgot-email">Adresse e-mail</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="forgot-email" type="email" autoComplete="email" autoFocus required placeholder="toi@exemple.com"
              value={email} onChange={(e) => setEmail(e.target.value)} className="h-12 pl-10" />
          </div>
        </div>
        <Turnstile action="recover" onToken={onToken} resetKey={round} />
        <SubmitButton busy={busy} busyLabel="Envoi…">Envoyer le lien</SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        <AuthLink to="/login" returnTo={returnTo}>Retour à la connexion</AuthLink>
      </p>
    </AuthLayout>
  );
}
