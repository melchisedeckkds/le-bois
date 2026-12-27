import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import ResponsiveSheet from "@/components/ui/responsive-sheet";
import { createTribunal } from "@/lib/fn/tribunalActions";
import IdentityChoice from "@/components/publish/IdentityChoice";
import { useIdentity } from "@/lib/useIdentity";

const EMPTY = { title: "", question: "", description: "", sideA: "", sideB: "" };

export default function CreateTribunalDialog({ open, onOpenChange }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { profile } = useIdentity();
  const [chosen, setChosen] = useState(null);
  const who = chosen || profile?.identity_mode || "chill";
  const [form, setForm] = useState(EMPTY);
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const mutation = useMutation({
    mutationFn: () => createTribunal({ data: { ...form, identity: who } }),
    onSuccess: (tribunal) => {
      toast.success("Le tribunal est ouvert.");
      queryClient.invalidateQueries({ queryKey: ["tribunaux"] });
      setForm(EMPTY);
      onOpenChange(false);
      if (tribunal?.id) navigate({ to: "/tribunaux/$tribunalId", params: { tribunalId: tribunal.id } });
    },
    onError: (error) => toast.error(error?.message || "Ouverture impossible."),
  });

  const ready =
    form.title.trim().length >= 5 && form.question.trim().length >= 5 && form.sideA.trim() && form.sideB.trim();

  const field = "h-11 w-full rounded-lg border border-border bg-background px-3 text-base outline-none focus:border-ember";
  const content = (
    <div className="space-y-3">
      <label className="block text-sm text-muted-foreground">
        La question
        <input value={form.question} onChange={(event) => set("question", event.target.value.slice(0, 200))} placeholder="Les cours à 7 h : une bonne idée ?" className={`${field} mt-1 text-foreground`} />
      </label>
      <label className="block text-sm text-muted-foreground">
        Titre court
        <input value={form.title} onChange={(event) => set("title", event.target.value.slice(0, 140))} placeholder="Cours à 7 h" className={`${field} mt-1 text-foreground`} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <input aria-label="Premier camp" value={form.sideA} onChange={(event) => set("sideA", event.target.value.slice(0, 60))} placeholder="Camp 1 : Pour" className={field} />
        <input aria-label="Deuxième camp" value={form.sideB} onChange={(event) => set("sideB", event.target.value.slice(0, 60))} placeholder="Camp 2 : Contre" className={field} />
      </div>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground">Ajouter du contexte (facultatif)</summary>
        <textarea aria-label="Contexte" value={form.description} onChange={(event) => set("description", event.target.value.slice(0, 800))} rows={3} className="w-full rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember" />
      </details>
      <IdentityChoice value={who} onChange={setChosen} profile={profile} />
      <p className="text-xs text-muted-foreground">Pas de noms, pas de numéros.</p>
    </div>
  );

  const footer = (
    <button
      type="button"
      disabled={!ready || mutation.isPending}
      onClick={() => mutation.mutate()}
      className="h-11 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60"
    >
      {mutation.isPending ? "Lancement…" : "Lancer le débat"}
    </button>
  );

  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Lancer un débat (Tribunal)" footer={footer}>
      {content}
    </ResponsiveSheet>
  );
}
