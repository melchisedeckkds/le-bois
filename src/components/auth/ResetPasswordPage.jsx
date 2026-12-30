import { Link } from "@tanstack/react-router";
import { AlertTriangle, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, SubmitButton } from "@/components/auth/parts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authMessage } from "@/lib/authFlow";
import { supabase } from "@/lib/supabase";

// Le lien reçu par e-mail ouvre cette page avec une session de récupération (PASSWORD_RECOVERY).
export function ResetPasswordPage() {
  const [ready, setReady] = useState(null); // null = on vérifie
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && alive) setReady(true);
      if (event === "SIGNED_IN" && session && alive) setReady(true);
    });
    supabase.auth.getSession().then(({ data: s }) => {
      if (alive) setReady((prev) => (prev === true ? true : Boolean(s?.session)));
    });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (password.length < 10) return setError("Le mot de passe doit faire au moins 10 caractères.");
    if (password !== confirm) return setError("Les deux mots de passe ne sont pas identiques.");
    setBusy(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) throw err;
      await supabase.auth.signOut();
      window.location.href = "/login";
    } catch (err) {
      setError(authMessage(err, "Réinitialisation impossible pour le moment."));
      setBusy(false);
    }
  }

  if (ready === false) {
    return (
      <AuthLayout icon={AlertTriangle} title="Lien invalide" subtitle="Ce lien est incomplet ou expiré"
        footer={<Link to="/forgot-password" className="font-medium text-primary hover:underline">Demander un nouveau lien</Link>}>
        <p className="text-center text-sm text-foreground">Demande un nouvel e-mail de réinitialisation.</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout icon={Lock} title="Nouveau mot de passe" subtitle="Choisis un mot de passe solide">
      <AuthError>{error}</AuthError>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="new-password">Nouveau mot de passe</Label>
          <Input id="new-password" type="password" autoComplete="new-password" autoFocus value={password}
            onChange={(e) => setPassword(e.target.value)} className="h-12" placeholder="10 caractères minimum" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="new-confirm">Confirme le mot de passe</Label>
          <Input id="new-confirm" type="password" autoComplete="new-password" value={confirm}
            onChange={(e) => setConfirm(e.target.value)} className="h-12" />
        </div>
        <SubmitButton busy={busy || ready === null} busyLabel={ready === null ? "Vérification du lien…" : "Enregistrement…"}>
          Enregistrer
        </SubmitButton>
      </form>
    </AuthLayout>
  );
}
