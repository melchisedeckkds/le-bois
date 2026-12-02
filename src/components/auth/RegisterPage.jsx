import { Lock, Mail, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { authMessage } from "@/lib/authFlow";
import { supabase } from "@/lib/supabase";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, AuthLink, GoogleButton, OrDivider, SubmitButton } from "@/components/auth/parts";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { safeReturnTo } from "@/lib/authReturnTo";

export function RegisterPage() {
  const returnTo = safeReturnTo();
  // Opened directly (no destination): go inside the app, never back to the public landing page.
  const destination = returnTo === "/" ? "/bois" : returnTo;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [step, setStep] = useState("form");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function register(e) {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Les deux mots de passe ne sont pas identiques.");
      return;
    }
    if (password.length < 8) {
      setError("Le mot de passe doit faire au moins 8 caractères.");
      return;
    }
    setBusy(true);
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({ email: email.trim(), password });
      if (signUpError) throw signUpError;
      // Supabase ne signale pas une adresse déjà inscrite : l'utilisateur renvoyé n'a aucune identité.
      if (data.user && data.user.identities?.length === 0) {
        setError("Cette adresse a déjà un compte. Connecte-toi.");
        return;
      }
      if (data.session) {
        window.location.href = destination; // confirmation e-mail désactivée côté Supabase
        return;
      }
      setStep("otp");
    } catch (err) {
      setError(authMessage(err, "Inscription impossible pour le moment."));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { error: otpError } = await supabase.auth.verifyOtp({ email: email.trim(), token: otpCode, type: "signup" });
      if (otpError) throw otpError;
      window.location.href = destination;
    } catch (err) {
      setError(authMessage(err, "Code invalide ou expiré."));
      setBusy(false);
    }
  }

  async function resend() {
    setError("");
    try {
      const { error: resendError } = await supabase.auth.resend({ type: "signup", email: email.trim() });
      if (resendError) throw resendError;
      toast("Code renvoyé", { description: "Regarde ta boîte mail (et tes spams)." });
    } catch (err) {
      setError(authMessage(err, "Impossible de renvoyer le code."));
    }
  }

  if (step === "otp") {
    return (
      <AuthLayout icon={UserPlus} title="Vérifie ton adresse" subtitle="Une dernière étape avant le bois">
        <form onSubmit={verify}>
          <p className="mb-4 text-sm text-muted-foreground">
            Nous avons envoyé un code à 6 chiffres à{" "}
            <span className="font-medium text-foreground">{email}</span>. Il expire au bout de 10 minutes.
          </p>
          <AuthError>{error}</AuthError>
          <div className="mb-6 flex justify-center">
            <InputOTP maxLength={6} value={otpCode} onChange={setOtpCode} autoFocus autoComplete="one-time-code">
              <InputOTPGroup>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <InputOTPSlot key={i} index={i} />
                ))}
              </InputOTPGroup>
            </InputOTP>
          </div>
          <SubmitButton busy={busy} busyLabel="Vérification…" disabled={busy || otpCode.length < 6}>
            Vérifier
          </SubmitButton>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Rien reçu ? Regarde tes spams, puis{" "}
            <button type="button" onClick={resend} className="font-medium text-primary hover:underline">
              renvoie le code
            </button>
            .
          </p>
          <p className="mt-3 text-center text-sm text-muted-foreground">
            Déjà un compte ?{" "}
            <AuthLink to="/login" returnTo={destination}>
              Se connecter
            </AuthLink>
          </p>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout icon={UserPlus} title="Créer un compte" subtitle="Rejoins le réseau des étudiants">
      <GoogleButton returnTo={destination} onError={setError} />
      <OrDivider />
      <AuthError>{error}</AuthError>
      <form onSubmit={register} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="register-email">Adresse e-mail</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="register-email" type="email" autoComplete="email" autoFocus placeholder="toi@exemple.com" value={email} onChange={(e) => setEmail(e.target.value)} className="h-12 pl-10" disabled={busy} required />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="register-password">Mot de passe</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="register-password" type="password" autoComplete="new-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 pl-10" disabled={busy} required />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="register-confirm">Confirme le mot de passe</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="register-confirm" type="password" autoComplete="new-password" placeholder="••••••••" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-12 pl-10" disabled={busy} required />
          </div>
        </div>
        <SubmitButton busy={busy} busyLabel="Création du compte…">
          Créer mon compte
        </SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Déjà un compte ?{" "}
        <AuthLink to="/login" returnTo={destination}>
          Se connecter
        </AuthLink>
      </p>
    </AuthLayout>
  );
}
