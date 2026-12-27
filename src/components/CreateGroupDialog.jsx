import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import ResponsiveSheet from "@/components/ui/responsive-sheet";
import { createGroup } from "@/lib/fn/groups";
import IdentityChoice from "@/components/publish/IdentityChoice";
import { useIdentity } from "@/lib/useIdentity";

const CATEGORIES = ["Campus", "Faculté", "Ville", "Quartier", "Entraide", "Passion"];
const ACCESS = [
  { id: "public", label: "Public", hint: "Tout le monde lit et rejoint" },
  { id: "restricted", label: "Sur demande", hint: "Un admin valide" },
  { id: "private", label: "Privé", hint: "Invitation seulement" },
];

export default function CreateGroupDialog({ open, onOpenChange }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { profile } = useIdentity();
  const [chosen, setChosen] = useState(null);
  const who = chosen || profile?.identity_mode || "chill";
  const [form, setForm] = useState({ name: "", description: "", category: CATEGORIES[0], access: "public", rules: "" });
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const mutation = useMutation({
    mutationFn: () =>
      createGroup({
        data: { ...form, identity: who },
      }),
    onSuccess: (result) => {
      toast.success("Ton coin est ouvert.");
      queryClient.invalidateQueries({ queryKey: ["coins"] });
      onOpenChange(false);
      setForm({ name: "", description: "", category: CATEGORIES[0], access: "public", rules: "" });
      if (result?.groupId) navigate({ to: "/coins/$groupId", params: { groupId: result.groupId } });
    },
    onError: (error) => toast.error(error?.message || "Création impossible."),
  });

  const content = (
    <div className="space-y-3">
      <input
        value={form.name}
        onChange={(event) => set("name", event.target.value.slice(0, 50))}
        placeholder="Nom du coin"
        className="h-11 w-full rounded-lg border border-border bg-background px-3 text-base outline-none focus:border-ember"
      />
      <textarea
        value={form.description}
        onChange={(event) => set("description", event.target.value.slice(0, 400))}
        rows={3}
        placeholder="À quoi sert ce coin ?"
        className="w-full rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember"
      />
      <div className="grid grid-cols-2 gap-2">
        <select
          value={form.category}
          onChange={(event) => set("category", event.target.value)}
          className="h-11 rounded-lg border border-border bg-background px-2 text-sm outline-none"
        >
          {CATEGORIES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select
          value={form.access}
          onChange={(event) => set("access", event.target.value)}
          className="h-11 rounded-lg border border-border bg-background px-2 text-sm outline-none"
        >
          {ACCESS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground">{ACCESS.find((item) => item.id === form.access)?.hint}</p>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground">Ajouter des règles (facultatif)</summary>
        <textarea
          aria-label="Règles du Coin"
          value={form.rules}
          onChange={(event) => set("rules", event.target.value.slice(0, 600))}
          rows={2}
          className="w-full rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember"
        />
      </details>
      <IdentityChoice value={who} onChange={setChosen} profile={profile} />
    </div>
  );

  const footer = (
    <button
      type="button"
      disabled={mutation.isPending || form.name.trim().length < 3}
      onClick={() => mutation.mutate()}
      className="h-11 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60"
    >
      {mutation.isPending ? "Création…" : "Créer mon Coin"}
    </button>
  );

  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Créer un Coin" footer={footer}>
      {content}
    </ResponsiveSheet>
  );
}
