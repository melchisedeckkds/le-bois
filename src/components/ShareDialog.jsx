import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import ExternalShare from "@/components/ExternalShare";
import { sharePost } from "@/lib/fn/posts";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

export default function ShareDialog({ open, onOpenChange, post, onShared }) {
  const { profile } = useIdentity();
  const identity = activeIdentity(profile);
  const [comment, setComment] = useState("");

  const mutation = useMutation({
    mutationFn: () => sharePost({ data: { postId: post.id, identity: identity.kind, comment } }),
    onSuccess: () => {
      toast.success("Fait tourner le bois.");
      setComment("");
      onOpenChange(false);
      onShared?.();
    },
    onError: (error) => toast.error(error?.message || "Partage impossible."),
  });

  if (!post) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg">Faire tourner le bois</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Tu partages avec l’identité <span className="font-medium text-foreground">{identity.kind === "mesquin" ? "Mesquin" : "Chill"}</span>.
          L’auteur d’origine reste affiché.
        </p>
        <div className="mt-3 rounded-xl border border-border bg-secondary/40 p-3">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{post.author_handle}</p>
          <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{post.body || "(média)"}</p>
        </div>
        <textarea
          value={comment}
          onChange={(event) => setComment(event.target.value.slice(0, 400))}
          rows={3}
          placeholder="Ajoute un mot (facultatif)."
          className="mt-3 w-full rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember"
        />
        <button
          type="button"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate()}
          className="mt-4 h-11 w-full rounded-xl bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {mutation.isPending ? "Partage…" : "Partager"}
        </button>
        <div className="mt-5 border-t border-border pt-4">
          <ExternalShare type="post" id={post.id} kind={post.kind} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
