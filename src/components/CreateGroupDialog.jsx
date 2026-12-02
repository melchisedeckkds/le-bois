import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { createGroup } from "@/lib/fn/groups";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

const CATEGORIES = ["Campus", "Faculté", "Ville", "Quartier", "Entraide", "Passion"];
const ACCESS = [
  { id: "public", label: "Public", hint: "Tout le monde lit et rejoint" },
  { id: "restricted", label: "Sur demande", hint: "Un admin valide" },
  { id: "private", label: "Privé", hint: "Invitation seulement" },
];

export default function CreateGroupDialog({ open, onOpenChange }) {
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { profile } = useIdentity();
  const identity = activeIdentity(profile);
  const [form, setForm] = useState({ name: "", description: "", category: CATEGORIES[0], access: "public", rules: "" });
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const mutation = useMutation({
    mutationFn: () =>
      createGroup({
        data: { ...form, identity: identity.kind },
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
      <textarea
        value={form.rules}
        onChange={(event) => set("rules", event.target.value.slice(0, 600))}
        rows={2}
        placeholder="Règles du coin (facultatif)"
        className="w-full rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember"
      />
      <p className="text-xs text-muted-foreground">
        Tu ouvres ce coin en {identity.kind === "mesquin" ? `Mesquin (${identity.handle})` : `Chill (@${identity.handle})`}.
      </p>
      <button
        type="button"
        disabled={mutation.isPending || form.name.trim().length < 3}
        onClick={() => mutation.mutate()}
        className="h-11 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {mutation.isPending ? "Ouverture…" : "Ouvrir le coin"}
      </button>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="max-h-[92svh] overflow-y-auto px-4 pb-6">
          <DrawerHeader className="px-0 text-left">
            <DrawerTitle className="font-heading text-lg">Ouvrir un coin</DrawerTitle>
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
          <DialogTitle className="font-heading text-lg">Ouvrir un coin</DialogTitle>
        </DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  );
}
