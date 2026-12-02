import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { createTribunal } from "@/lib/fn/tribunalActions";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

const EMPTY = { title: "", question: "", description: "", sideA: "", sideB: "" };

export default function CreateTribunalDialog({ open, onOpenChange }) {
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { profile } = useIdentity();
  const identity = activeIdentity(profile);
  const [form, setForm] = useState(EMPTY);
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const mutation = useMutation({
    mutationFn: () => createTribunal({ data: { ...form, identity: identity.kind } }),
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

  const content = (
    <div className="space-y-3">
      <input
        value={form.title}
        onChange={(event) => set("title", event.target.value.slice(0, 140))}
        placeholder="Titre du débat"
        className="h-11 w-full rounded-lg border border-border bg-background px-3 text-base outline-none focus:border-ember"
      />
      <textarea
        value={form.question}
        onChange={(event) => set("question", event.target.value.slice(0, 200))}
        rows={2}
        placeholder="La question posée au bois"
        className="w-full rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember"
      />
      <div className="grid grid-cols-2 gap-2">
        <input
          value={form.sideA}
          onChange={(event) => set("sideA", event.target.value.slice(0, 60))}
          placeholder="Camp A"
          className="h-11 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-ember"
        />
        <input
          value={form.sideB}
          onChange={(event) => set("sideB", event.target.value.slice(0, 60))}
          placeholder="Camp B"
          className="h-11 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-ember"
        />
      </div>
      <textarea
        value={form.description}
        onChange={(event) => set("description", event.target.value.slice(0, 800))}
        rows={3}
        placeholder="Contexte (facultatif)"
        className="w-full rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember"
      />
      <p className="text-xs text-muted-foreground">
        Tu ouvres ce tribunal en {identity.kind === "mesquin" ? `Mesquin (${identity.handle})` : `Chill (@${identity.handle})`}.
        Pas de noms, pas de numéros.
      </p>
      <button
        type="button"
        disabled={!ready || mutation.isPending}
        onClick={() => mutation.mutate()}
        className="h-11 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {mutation.isPending ? "Ouverture…" : "Ouvrir le tribunal"}
      </button>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="max-h-[92svh] overflow-y-auto px-4 pb-6">
          <DrawerHeader className="px-0 text-left">
            <DrawerTitle className="font-heading text-lg">Ouvrir un tribunal</DrawerTitle>
          </DrawerHeader>
          {content}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg">Ouvrir un tribunal</DialogTitle>
        </DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  );
}
