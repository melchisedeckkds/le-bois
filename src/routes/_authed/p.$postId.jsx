import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, X } from "lucide-react";
import { toast } from "sonner";
import CommentThread from "@/components/CommentThread";
import PostCard from "@/components/PostCard";
import ReportDialog from "@/components/ReportDialog";
import { addComment, getPost, listComments } from "@/lib/fn/posts";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

export const Route = createFileRoute("/_authed/p/$postId")({
  component: PostPage,
  head: () => ({ meta: [{ title: "Publication — LE BOIS" }] }),
});

function PostPage() {
  const { postId } = Route.useParams();
  const { profile } = useIdentity();
  const identity = activeIdentity(profile);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);

  const postQuery = useQuery({
    queryKey: ["post", postId],
    queryFn: () => getPost({ data: { id: postId } }),
  });
  const commentsQuery = useQuery({
    queryKey: ["comments", postId],
    queryFn: () => listComments({ data: { postId } }),
  });

  const mutation = useMutation({
    mutationFn: () =>
      addComment({ data: { postId, parentId: replyTo?.id || "", body, identity: identity.kind } }),
    onSuccess: () => {
      setBody("");
      setReplyTo(null);
      toast.success("Commentaire publié.");
      commentsQuery.refetch();
      postQuery.refetch();
    },
    onError: (error) => toast.error(error?.message || "Commentaire impossible."),
  });

  if (postQuery.isLoading) {
    return <div className="mx-4 mt-6 h-64 animate-pulse rounded-2xl border border-border bg-card/40" />;
  }

  if (postQuery.isError || !postQuery.data?.post) {
    return (
      <div className="px-4 py-10 text-center">
        <p className="font-heading text-lg">Cette publication n’est plus disponible.</p>
        <Link to="/bois" className="mt-4 inline-flex text-sm text-ember">
          Retour au fil
        </Link>
      </div>
    );
  }

  const { post, myReaction, myVote, mine } = postQuery.data;
  const comments = commentsQuery.data?.items || [];

  return (
    <div className="pb-6 sm:px-2">
      <div className="flex items-center gap-2 px-4 pb-2 pt-4 sm:px-0">
        <Link to="/bois" aria-label="Retour" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-secondary">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="font-heading text-lg font-semibold">La discussion</h1>
      </div>

      <PostCard post={post} myReaction={myReaction} myVote={myVote} mine={mine} onChanged={() => postQuery.refetch()} />

      {/* une publication « boîte » se discute dans la boîte, pas ici */}
      {post.kind === "boite" ? null : (
      <section className="px-4 pt-4 sm:px-0">
        <h2 className="font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          {comments.length} commentaire{comments.length === 1 ? "" : "s"}
        </h2>

        <div className="mt-3 rounded-xl border border-border bg-card/50 p-3">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            Tu commentes en {identity.kind === "mesquin" ? `Mesquin · ${identity.handle}` : `Chill · @${identity.handle}`}
          </p>
          {replyTo ? (
            <div className="mt-2 flex items-center justify-between rounded-lg bg-secondary px-2 py-1 text-xs">
              <span className="truncate text-muted-foreground">Réponse à {replyTo.author_handle}</span>
              <button type="button" onClick={() => setReplyTo(null)} aria-label="Annuler la réponse">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value.slice(0, 1000))}
            rows={3}
            placeholder="Ajoute ta voix."
            className="mt-2 w-full resize-none rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-ember"
          />
          <button
            type="button"
            disabled={!body.trim() || mutation.isPending}
            onClick={() => mutation.mutate()}
            className="mt-2 h-10 w-full rounded-lg bg-ember font-heading text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {mutation.isPending ? "Envoi…" : "Commenter"}
          </button>
        </div>

        <div className="mt-5">
          <CommentThread comments={comments} onReply={setReplyTo} onReport={setReportTarget} mentions={post.mentions || []} />
        </div>
      </section>
      )}

      <ReportDialog
        open={!!reportTarget}
        onOpenChange={(open) => !open && setReportTarget(null)}
        targetType="comment"
        targetId={reportTarget?.id}
        label={reportTarget?.body}
        handle={reportTarget?.author_handle}
      />
    </div>
  );
}
