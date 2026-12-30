import { useEffect, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import { IdentitySecurity } from "@/components/security/IdentitySecurity";
import { BOIS_IDENTITY, isTechnicalEmail } from "@/lib/boisAuth";

export const Route = createFileRoute("/_authed/moi/securite")({
  component: SecurityPage,
  head: () => ({ meta: [{ title: "Sécurité — LE BOIS" }] }),
});

function SecurityPage() {
  const { user } = useAuth();
  const [factor, setFactor] = useState(null); // facteur TOTP vérifié
  const [enroll, setEnroll] = useState(null); // { id, qr, secret }
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");

  const load = async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactor(data?.totp?.find((f) => f.status === "verified") || null);
  };
  useEffect(() => { load(); }, []);

  const start = async () => {
    setBusy(true);
    try {
      // nettoie d'éventuels essais non terminés
      const { data: all } = await supabase.auth.mfa.listFactors();
      for (const f of all?.all || []) if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "LE BOIS" });
      if (error) throw error;
      setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch (error) {
      toast.error(error?.message || "Activation impossible.");
    } finally { setBusy(false); }
  };

  const confirm = async () => {
    setBusy(true);
    try {
      const { data: challenge, error: cErr } = await supabase.auth.mfa.challenge({ factorId: enroll.id });
      if (cErr) throw cErr;
      const { error } = await supabase.auth.mfa.verify({ factorId: enroll.id, challengeId: challenge.id, code });
      if (error) throw error;
      toast.success("Double authentification activée.");
      setEnroll(null); setCode("");
      await load();
    } catch {
      toast.error("Code incorrect. Réessaie avec le code actuel.");
    } finally { setBusy(false); }
  };

  const disable = async () => {
    if (!window.confirm("Désactiver la double authentification ?")) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
      if (error) throw error;
      toast.success("Double authentification désactivée.");
      await load();
    } catch (error) {
      toast.error(error?.message || "Désactivation impossible.");
    } finally { setBusy(false); }
  };

  const changePassword = async () => {
    if (password.length < 10) return toast.error("10 caractères minimum.");
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPassword("");
      toast.success("Mot de passe modifié.");
    } catch (error) {
      toast.error(error?.message || "Modification impossible.");
    } finally { setBusy(false); }
  };

  return (
    <div className="sm:px-2">
      <header className="flex items-center gap-2 px-4 pb-4 pt-5 sm:px-2">
        <Link to="/moi" aria-label="Retour" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-secondary">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-muted-foreground">Moi</p>
          <h1 className="font-heading text-2xl font-bold">Sécurité du compte</h1>
        </div>
      </header>

      <div className="mx-4 space-y-3 sm:mx-2">
        {BOIS_IDENTITY && <IdentitySecurity />}
        <section className="rounded-2xl border border-border bg-card/50 p-4">
          <h2 className="flex items-center gap-2 font-heading text-sm font-semibold">
            <ShieldCheck className="h-4 w-4 text-ember" /> Double authentification (application)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {user?.email && !isTechnicalEmail(user.email) ? `Compte : ${user.email}. ` : ""}Avec la double authentification, un code de ton application (Google Authenticator,
            Aegis, 2FAS…) est demandé à chaque connexion. Elle est vérifiée par le serveur, pas seulement par l’écran.
          </p>
          {factor ? (
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-sm text-ember">Activée</span>
              <button type="button" disabled={busy} onClick={disable}
                className="h-10 rounded-xl border border-border px-4 text-sm font-medium hover:bg-secondary">Désactiver</button>
            </div>
          ) : enroll ? (
            <div className="mt-3 space-y-3">
              <img src={enroll.qr} alt="QR code à scanner" className="mx-auto h-44 w-44 rounded-lg bg-white p-2" />
              <p className="break-all text-center text-xs text-muted-foreground">Clé manuelle : {enroll.secret}</p>
              <Input inputMode="numeric" maxLength={6} placeholder="Code à 6 chiffres" value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="h-11 text-center tracking-[0.4em]" />
              <button type="button" disabled={busy || code.length < 6} onClick={confirm}
                className="h-11 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-50">
                Activer
              </button>
            </div>
          ) : (
            <button type="button" disabled={busy} onClick={start}
              className="mt-3 h-11 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground">
              Activer la double authentification
            </button>
          )}
        </section>

        {!BOIS_IDENTITY && (
        <section className="rounded-2xl border border-border bg-card/50 p-4">
          <h2 className="font-heading text-sm font-semibold">Changer le mot de passe</h2>
          <Input type="password" autoComplete="new-password" placeholder="Nouveau mot de passe (10 caractères min.)"
            value={password} onChange={(e) => setPassword(e.target.value)} className="mt-3 h-11" />
          <button type="button" disabled={busy || !password} onClick={changePassword}
            className="mt-2 h-11 w-full rounded-xl border border-border text-sm font-medium hover:bg-secondary disabled:opacity-50">
            Modifier
          </button>
        </section>
        )}
      </div>
    </div>
  );
}
