import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, Copy, UserMinus, X } from "lucide-react";
import { toast } from "sonner";
import PersonaAvatar from "@/components/PersonaAvatar";
import { groupModerate, groupUpdate } from "@/lib/fn/groups";

/** Outils des responsables d'un coin : demandes d'accès, membres, règles, archive, invitation. */
export default function GroupAdminPanel({ group, role, pending = [], members = [], inviteCode, onChanged }) {
  const [rules, setRules] = useState(group.rules || "");
  const [description, setDescription] = useState(group.description || "");
  const [archive, setArchive] = useState(group.archive_policy || "full");
  const isAdmin = role === "admin";

  const moderate = useMutation({
    mutationFn: ({ handle, action }) => groupModerate({ data: { groupId: group.id, handle, action } }),
    onSuccess: () => onChanged?.(),
    onError: (error) => toast.error(error?.message || "Action impossible."),
  });

  const save = useMutation({
    mutationFn: () =>
      groupUpdate({ data: { groupId: group.id, description, rules, archivePolicy: archive } }),
    onSuccess: () => {
      toast.success("Coin mis à jour.");
      onChanged?.();
    },
    onError: (error) => toast.error(error?.message || "Enregistrement impossible."),
  });

  const link = inviteCode ? `${window.location.origin}/coins/${group.id}?code=${inviteCode}` : "";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Lien d’invitation copié.");
    } catch {
      toast.error("Copie impossible.");
    }
  };

  const others = members.filter((m) => m.role !== "admin");

  return (
    <section className="mx-4 mt-4 space-y-4 rounded-2xl border border-ember/30 bg-ember/5 p-4 sm:mx-0">
      <h2 className="font-heading text-sm font-semibold uppercase tracking-wider text-ember">Gestion du coin</h2>

      {pending.length ? (
        <div>
          <p className="mb-2 text-xs font-semibold text-muted-foreground">Demandes d’accès ({pending.length})</p>
          <ul className="space-y-2">
            {pending.map((m) => (
              <li key={m.handle} className="flex items-center gap-2 rounded-xl border border-border bg-background/60 p-2">
                <PersonaAvatar identity={{ kind: m.persona_kind, handle: m.handle, name: m.handle, avatar: m.avatar }} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm">{m.handle}</span>
                <button type="button" aria-label="Accepter" disabled={moderate.isPending}
                  onClick={() => moderate.mutate({ handle: m.handle, action: "approve" })}
                  className="grid h-9 w-9 place-items-center rounded-lg bg-ember text-primary-foreground">
                  <Check className="h-4 w-4" />
                </button>
                <button type="button" aria-label="Refuser" disabled={moderate.isPending}
                  onClick={() => moderate.mutate({ handle: m.handle, action: "reject" })}
                  className="grid h-9 w-9 place-items-center rounded-lg border border-border">
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Aucune demande en attente.</p>
      )}

      {inviteCode ? (
        <div>
          <p className="mb-1 text-xs font-semibold text-muted-foreground">Lien d’invitation</p>
          <button type="button" onClick={copy}
            className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-left text-xs">
            <span className="truncate">{link}</span>
            <Copy className="h-4 w-4 shrink-0" />
          </button>
          <p className="mt-1 text-[11px] text-muted-foreground">Quiconque a ce lien peut entrer, même dans un coin privé.</p>
        </div>
      ) : null}

      {others.length ? (
        <div>
          <p className="mb-2 text-xs font-semibold text-muted-foreground">Membres</p>
          <ul className="space-y-1.5">
            {others.map((m) => (
              <li key={m.handle} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{m.handle}{m.role === "moderator" ? " · modérateur" : ""}</span>
                {isAdmin ? (
                  <button type="button" className="text-[11px] text-muted-foreground underline"
                    onClick={() => moderate.mutate({ handle: m.handle, action: m.role === "moderator" ? "demote" : "promote" })}>
                    {m.role === "moderator" ? "Retirer modérateur" : "Nommer modérateur"}
                  </button>
                ) : null}
                <button type="button" aria-label={`Exclure ${m.handle}`}
                  onClick={() => window.confirm(`Exclure ${m.handle} ?`) && moderate.mutate({ handle: m.handle, action: "kick" })}
                  className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-secondary">
                  <UserMinus className="h-4 w-4" />
                </button>
                <button type="button" className="text-[11px] text-destructive underline"
                  onClick={() => window.confirm(`Bannir ${m.handle} définitivement ?`) && moderate.mutate({ handle: m.handle, action: "ban" })}>
                  Bannir
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {isAdmin ? (
        <div className="space-y-2">
          <textarea value={description} onChange={(e) => setDescription(e.target.value.slice(0, 400))} rows={2}
            placeholder="Description" className="w-full resize-none rounded-lg border border-border bg-background p-2 text-sm outline-none focus:border-ember" />
          <textarea value={rules} onChange={(e) => setRules(e.target.value.slice(0, 600))} rows={3}
            placeholder="Règles du coin" className="w-full resize-none rounded-lg border border-border bg-background p-2 text-sm outline-none focus:border-ember" />
          <label className="block text-xs text-muted-foreground">
            Historique visible par les nouveaux membres
            <select value={archive} onChange={(e) => setArchive(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground">
              <option value="full">Tout l’historique</option>
              <option value="since_join">Seulement depuis leur arrivée</option>
            </select>
          </label>
          <button type="button" disabled={save.isPending} onClick={() => save.mutate()}
            className="h-10 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-50">
            Enregistrer
          </button>
        </div>
      ) : null}
    </section>
  );
}
