import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { PasswordInput, SecretReveal, Strength } from "@/components/auth/identity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rpc } from "@/lib/api";
import { agentName, boisAuth, passwordHint } from "@/lib/boisAuth";
import { supabase } from "@/lib/supabase";
import { useIdentity } from "@/lib/useIdentity";

const EVENTS = {
  new_device: "Nouvel appareil", password_changed: "Mot de passe modifié", login_id_changed: "Identifiant modifié",
  key_renewed: "Clé renouvelée", codes_renewed: "Codes de secours créés", email_changed: "Adresse de secours modifiée",
  recovered: "Compte récupéré", mfa_reset: "Double authentification retirée", sessions_revoked: "Sessions fermées",
};
const STATUS = { ancien: "Ancien compte (accès habituel)", en_cours: "Activé, clé à confirmer", migre: "Identité Bois activée", bois: "Compte Bois sans e-mail" };
const day = (d) => (d ? new Date(d).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "—");

function Card({ title, children }) {
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card/50 p-4">
      <h2 className="font-heading text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}
const Note = ({ children }) => <p className="text-xs leading-relaxed text-muted-foreground">{children}</p>;

/** Petit formulaire : on remplit, puis on confirme avec le mot de passe actuel. */
function Confirmed({ label, field, needsPassword = true, onRun, disabled }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const key = label.replace(/\W/g, "");
  if (!open) return <Button type="button" variant="outline" className="w-full" disabled={disabled} onClick={() => setOpen(true)}>{label}</Button>;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onRun({ value, password });
      setOpen(false); setValue(""); setPassword("");
    } catch (error) {
      toast.error(error.message);
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-border p-3">
      <p className="text-sm font-medium">{label}</p>
      {field && <Input {...field} value={value} onChange={(e) => setValue(e.target.value)} className="h-11" required />}
      {needsPassword && <PasswordInput id={`pw-${key}`} label="Mot de passe actuel" autoComplete="current-password" value={password} onChange={setPassword} required />}
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
        <Button type="submit" className="flex-1" disabled={busy}>{busy ? "Patiente…" : "Confirmer"}</Button>
      </div>
    </form>
  );
}

export function IdentitySecurity() {
  const { profile } = useIdentity();
  const status = useQuery({ queryKey: ["account-status"], queryFn: () => rpc("bois_account_status") });
  const [reveal, setReveal] = useState(null); // { title, secrets, isKey }
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);

  if (status.isPending) return <Card title="Identité Bois"><Note>Chargement…</Note></Card>;
  if (status.isError) {
    return (
      <Card title="Identité Bois">
        <Note>{status.error.message}</Note>
        <Button variant="outline" onClick={() => status.refetch()}>Réessayer</Button>
      </Card>
    );
  }
  const s = status.data;
  const reload = () => status.refetch();

  if (reveal) {
    return (
      <Card title="À sauvegarder maintenant">
        <SecretReveal title={reveal.title} secrets={reveal.secrets} doneLabel="C’est fait"
          help="Les anciennes valeurs du même type ne fonctionnent plus."
          onDone={async () => {
            if (reveal.isKey) await rpc("bois_confirm_recovery_key").catch(() => toast.error("Confirmation non enregistrée."));
            setReveal(null);
            reload();
          }} />
      </Card>
    );
  }

  // Un compte Google n'a pas encore de mot de passe : il en ajoute un, sans créer de second compte.
  const createPassword = async (e) => {
    e.preventDefault();
    const hint = passwordHint(next, profile?.chill_handle);
    if (hint) return toast.error(hint);
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: next });
    setBusy(false);
    if (error) return toast.error("Impossible de créer le mot de passe. Reconnecte-toi puis réessaie.");
    setNext("");
    toast.success("Mot de passe créé. Ta connexion Google reste active.");
    reload();
  };

  const changePassword = async (e) => {
    e.preventDefault();
    const hint = passwordHint(next, s.loginId || "");
    if (hint) return toast.error(hint);
    setBusy(true);
    try {
      await boisAuth("change_password", { current, password: next });
      setCurrent(""); setNext("");
      toast.success("Mot de passe modifié. Les autres sessions sont fermées.");
      reload();
    } catch (error) { toast.error(error.message); } finally { setBusy(false); }
  };

  const signOut = async (scope) => {
    if (!window.confirm(scope === "global" ? "Fermer toutes les sessions, y compris celle-ci ?" : "Déconnecter tous les autres appareils ?")) return;
    await rpc("bois_sessions_revoked").catch(() => {});
    const { error } = await supabase.auth.signOut({ scope });
    if (error) return toast.error("Impossible pour le moment.");
    if (scope === "global") window.location.href = "/login";
    else { toast.success("Les autres sessions sont fermées."); reload(); }
  };

  return (
    <>
      <Card title="Mon identité">
        <dl className="space-y-1 text-sm">
          <div>Pseudo Chill (public) : <strong>@{profile?.chill_handle}</strong></div>
          <div>Identifiant de connexion (privé) : <strong>{s.loginId || "pas encore activé"}</strong></div>
          <div>État : {STATUS[s.migration]}</div>
        </dl>
        {s.hasPassword === false ? (
          <form onSubmit={createPassword} className="space-y-3">
            <Note>Pour te connecter aussi avec ton pseudo, crée d’abord un mot de passe.</Note>
            <PasswordInput id="new-first" label="Nouveau mot de passe" value={next} onChange={setNext} />
            <Strength password={next} />
            <Button type="submit" className="w-full" disabled={busy || !next}>Créer le mot de passe</Button>
          </form>
        ) : !s.loginId ? (
          <>
            <Note>
              Le Bois évolue pour mieux protéger ton anonymat. Désormais, tu peux te connecter avec ton pseudo, sans utiliser
              ton adresse e-mail. Ton compte, tes publications et toutes tes conversations restent inchangés. Configure
              simplement ton nouvel accès sécurisé.
            </Note>
            <Confirmed label="Activer la connexion par pseudo"
              field={{ placeholder: `Identifiant (ex. ${profile?.chill_handle || "ton_pseudo"})`, autoCapitalize: "none", "aria-label": "Identifiant de connexion" }}
              onRun={async ({ value, password }) => {
                const r = await boisAuth("activate", { loginId: value, password });
                setReveal({ title: `Clé de récupération de « ${r.loginId} »`, secrets: [r.recoveryKey], isKey: true });
              }} />
          </>
        ) : (
          <Confirmed label="Changer mon identifiant de connexion"
            field={{ placeholder: "Nouvel identifiant", autoCapitalize: "none", "aria-label": "Nouvel identifiant" }}
            onRun={async ({ value, password }) => { await boisAuth("change_login", { loginId: value, password }); toast.success("Identifiant modifié."); reload(); }} />
        )}
      </Card>

      {s.hasPassword !== false && (
        <Card title="Mot de passe">
          <Note>Dernière modification : {s.passwordChangedAt ? day(s.passwordChangedAt) : "non enregistrée"}</Note>
          <form onSubmit={changePassword} className="space-y-3">
            <PasswordInput id="cur-pw" label="Mot de passe actuel" autoComplete="current-password" value={current} onChange={setCurrent} />
            <PasswordInput id="new-pw" label="Nouveau mot de passe" value={next} onChange={setNext} />
            <Strength password={next} loginId={s.loginId} />
            <Button type="submit" variant="outline" className="w-full" disabled={busy || !current || !next}>Modifier</Button>
          </form>
        </Card>
      )}

      {s.loginId && (
        <Card title="Récupération">
          <Note>
            Clé : {s.hasKey ? (s.keyConfirmed ? `active depuis le ${day(s.keyCreatedAt)}` : "créée mais non confirmée : renouvelle-la si tu ne l’as pas gardée") : "aucune"}
            <br />Codes de secours restants : {s.codesLeft}
            <br />Avec la double authentification, seule la clé (ou l’adresse de secours) change un mot de passe oublié ; les codes servent à retirer un téléphone perdu.
          </Note>
          <Confirmed label={s.hasKey ? "Renouveler ma clé" : "Créer ma clé"} onRun={async ({ password }) => {
            const r = await boisAuth("new_key", { password });
            setReveal({ title: "Nouvelle clé de récupération", secrets: [r.recoveryKey], isKey: true });
          }} />
          <Confirmed label="Créer 8 codes de secours" onRun={async ({ password }) => {
            const r = await boisAuth("new_codes", { password });
            setReveal({ title: "Codes de secours (usage unique)", secrets: r.codes });
          }} />
        </Card>
      )}

      <Card title="Adresse de secours (facultative)">
        <Note>Jamais publique, jamais utilisée comme pseudo ni pour de la publicité. Elle sert seulement à récupérer le compte.</Note>
        {s.email && <p className="break-all text-sm">Vérifiée : {s.email}</p>}
        {s.pendingEmail && (
          <Confirmed label={`Saisir le code envoyé à ${s.pendingEmail}`} needsPassword={false}
            field={{ inputMode: "numeric", maxLength: 6, placeholder: "Code à 6 chiffres", "aria-label": "Code" }}
            onRun={async ({ value }) => { await boisAuth("email_verify", { code: value }); toast.success("Adresse vérifiée."); reload(); }} />
        )}
        <Confirmed label={s.email ? "Changer d’adresse" : "Ajouter une adresse"} disabled={!s.loginId}
          field={{ type: "email", placeholder: "toi@exemple.com", "aria-label": "Adresse e-mail" }}
          onRun={async ({ value, password }) => { await boisAuth("email_start", { email: value, password }); toast.success("Code envoyé."); reload(); }} />
        {s.email && (
          <Confirmed label="Retirer cette adresse" onRun={async ({ password }) => { await boisAuth("email_remove", { password }); toast.success("Adresse retirée."); reload(); }} />
        )}
        {!s.loginId && <Note>Active d’abord la connexion par pseudo.</Note>}
      </Card>

      <Card title="Sessions">
        {s.sessions ? (
          <ul className="space-y-1 text-sm">
            {s.sessions.map((x, i) => (
              <li key={i}>{agentName(x.agent)} — vu le {day(x.seen)}{x.current && <strong> (cet appareil)</strong>}</li>
            ))}
          </ul>
        ) : <Note>La liste des appareils n’est pas disponible.</Note>}
        <Button variant="outline" className="w-full" onClick={() => signOut("others")}>Déconnecter les autres appareils</Button>
        <Button variant="outline" className="w-full" onClick={() => signOut("global")}>Fermer toutes les sessions</Button>
      </Card>

      <Card title="Activité de sécurité">
        {s.events.length ? (
          <ul className="space-y-1 text-sm">
            {s.events.map((x, i) => <li key={i}>{EVENTS[x.type] || x.type}{x.device ? ` (${x.device})` : ""} — {day(x.at)}</li>)}
          </ul>
        ) : <Note>Rien à signaler.</Note>}
      </Card>
    </>
  );
}
