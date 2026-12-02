import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { postArgument } from "@/lib/fn/tribunalActions";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

export default function ArgumentComposer({ tribunal, onPosted }) {
  const { profile } = useIdentity();
  const identity = activeIdentity(profile);
  const [side, setSide] = useState("A");
  const [body, setBody] = useState("");

  const mutation = useMutation({
    mutationFn: () =>
      postArgument({ data: { tribunalId: tribunal.id, side, body, identity: identity.kind } }),
    onSuccess: () => {
      setBody("");
      toast.success("Plaidoirie déposée.");
      onPosted?.();
    },
    onError: (error) => toast.error(error?.message || "Plaidoirie impossible."),
  });

  return (
    <div className="rounded-2xl border border-border bg-card/50 p-4">
      <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
        Tu plaides en {identity.kind === "mesquin" ? `Mesquin · ${identity.handle}` : `Chill · @${identity.handle}`}
      </p>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {[
          { id: "A", label: tribunal.side_a },
          { id: "B", label: tribunal.side_b },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSide(item.id)}
            className={`h-10 truncate rounded-lg border px-3 text-xs font-semibold transition-colors ${
              side === item.id
                ? item.id === "A"
                  ? "border-sky-400/60 bg-sky-400/10 text-sky-300"
                  : "border-pink-400/60 bg-pink-400/10 text-pink-300"
                : "border-border text-muted-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value.slice(0, 1500))}
        rows={3}
        placeholder="Ton argument, sans insulte et sans nom."
        className="mt-3 w-full resize-none rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember"
      />

      <button
        type="button"
        disabled={body.trim().length < 3 || mutation.isPending}
        onClick={() => mutation.mutate()}
        className="mt-2 h-10 w-full rounded-lg bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {mutation.isPending ? "Dépôt…" : "Plaider"}
      </button>
    </div>
  );
}
