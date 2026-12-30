import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, SubmitButton } from "@/components/auth/parts";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { BOIS_IDENTITY, boisAuth } from "@/lib/boisAuth";
import { supabase } from "@/lib/supabase";

/** Seconde étape de connexion : code de l'application d'authentification (TOTP). */
export function MfaChallenge({ returnTo = "/bois" }) {
  const [code, setCode] = useState("");
  const [factorId, setFactorId] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.mfa.listFactors().then(({ data, error: err }) => {
      if (err) return setError("Impossible de lire ta configuration de sécurité.");
      const totp = data?.totp?.find((f) => f.status === "verified");
      if (!totp) setError("Aucune application d’authentification n’est associée à ce compte.");
      else setFactorId(totp.id);
    });
  }, []);

  // téléphone perdu : un code de secours retire le TOTP (il faut déjà être passé par le mot de passe)
  async function lostPhone() {
    const backup = window.prompt("Entre un de tes codes de secours. La double authentification sera retirée ; réactive-la ensuite.");
    if (!backup) return;
    try {
      await boisAuth("mfa_reset", { code: backup });
      await supabase.auth.refreshSession();
      window.location.href = "/moi/securite";
    } catch (err) {
      setError(err.message);
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (!factorId) return;
    setError("");
    setBusy(true);
    try {
      const { data: challenge, error: cErr } = await supabase.auth.mfa.challenge({ factorId });
      if (cErr) throw cErr;
      const { error: vErr } = await supabase.auth.mfa.verify({ factorId, challengeId: challenge.id, code });
      if (vErr) throw vErr;
      window.location.href = returnTo;
    } catch {
      setError("Code incorrect ou expiré. Réessaie avec le code actuel de ton application.");
      setBusy(false);
      setCode("");
    }
  }

  return (
    <AuthLayout icon={ShieldCheck} title="Double authentification" subtitle="Entre le code de ton application">
      <form onSubmit={submit}>
        <AuthError>{error}</AuthError>
        <p className="mb-4 text-sm text-muted-foreground">
          Ouvre ton application d’authentification (Google Authenticator, Aegis, 2FAS…) et saisis le code à 6 chiffres.
        </p>
        <div className="mb-6 flex justify-center">
          <InputOTP maxLength={6} value={code} onChange={setCode} autoFocus autoComplete="one-time-code">
            <InputOTPGroup>
              {[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} />)}
            </InputOTPGroup>
          </InputOTP>
        </div>
        <SubmitButton busy={busy} busyLabel="Vérification…" disabled={busy || code.length < 6 || !factorId}>
          Vérifier mon code
        </SubmitButton>
        {BOIS_IDENTITY && (
          <button type="button" onClick={lostPhone} className="mt-4 w-full text-center text-sm text-muted-foreground underline">
            Téléphone perdu ? Utiliser un code de secours
          </button>
        )}
        <button
          type="button"
          onClick={async () => { await supabase.auth.signOut(); window.location.href = "/login"; }}
          className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-foreground"
        >
          Utiliser un autre compte
        </button>
      </form>
    </AuthLayout>
  );
}
