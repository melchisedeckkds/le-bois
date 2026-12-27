import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { ArrowLeft, Flag, Send, Share2 } from "lucide-react";
import { toast } from "sonner";
import BoxReportDialog from "@/components/boxes/BoxReportDialog";
import { Author, ChillGate, ErrorState, PublicShell, ReactionButton, Skeleton, ghostButton, inputClass, primaryButton } from "@/components/boxes/Parts";
import ShareCardSheet from "@/components/boxes/ShareCardSheet";
import { useAuth } from "@/lib/AuthContext";
import { BODY_MAX, accessCode, asVisitor, boxUrl, categoryOf, guestToken } from "@/lib/boxes";
import { boxBlocks, commentInBox, reactInBox, viewThread } from "@/lib/fn/boxes";
import { useIdentity } from "@/lib/useIdentity";

export const Route = createFileRoute("/b/$slug_/m/$messageId")({
  component: ThreadPage,
  head: () => ({ meta: [{ title: "Discussion — LE BOIS" }, { name: "robots", content: "noindex" }] }),
});

function CommentForm({ slug, messageId, parentId, signedIn, onDone, placeholder }) {
  const [body, setBody] = useState("");
  const mutation = useMutation({
    mutationFn: () =>
      asVisitor(signedIn, commentInBox, { messageId, parentId, body: body.trim(), code: accessCode(slug) }, { pow: true }),
    onSuccess: () => {
      setBody("");
      onDone();
    },
  });
  return (
    <form
      className="mt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (body.trim() && !mutation.isPending) mutation.mutate();
      }}
    >
      <textarea
        aria-label={placeholder}
        rows={2}
        value={body}
        onChange={(e) => setBody(e.target.value.slice(0, BODY_MAX))}
        placeholder={placeholder}
        className={inputClass}
      />
      {mutation.error ? <p role="alert" className="mt-1 text-sm text-destructive">{mutation.error.message}</p> : null}
      <div className="mt-2 flex justify-end">
        <button type="submit" disabled={mutation.isPending || !body.trim()} className={`${primaryButton} h-9`}>
          <Send className="h-4 w-4" /> {mutation.isPending ? "Envoi…" : "Publier"}
        </button>
      </div>
    </form>
  );
}

function ThreadPage() {
  const { slug, messageId } = Route.useParams();
  const { isAuthenticated, isLoadingAuth } = useAuth();
  const { profile } = useIdentity({ enabled: isAuthenticated });
  const [replyTo, setReplyTo] = useState(null);
  const [report, setReport] = useState(null);
  const [share, setShare] = useState(false);

  const query = useQuery({
    queryKey: ["box", "thread", messageId, isAuthenticated],
    queryFn: () =>
      viewThread({ data: { messageId, code: accessCode(slug), guest: isAuthenticated ? undefined : guestToken() || undefined } }),
    enabled: !isLoadingAuth,
    refetchInterval: 30000,
    retry: false,
  });

  const react = useMutation({
    mutationFn: ({ targetType, commentId, type }) =>
      asVisitor(isAuthenticated, reactInBox, { messageId, targetType, commentId, type, code: accessCode(slug) }),
    onSuccess: () => query.refetch(),
    onError: (error) => toast.error(error?.message || "Réaction impossible."),
  });
  const moderate = useMutation({
    mutationFn: (data) => boxBlocks({ data }),
    onSuccess: () => query.refetch(),
    onError: (error) => toast.error(error?.message || "Action impossible."),
  });

  if (query.error) return <PublicShell><ErrorState error={query.error} onRetry={() => query.refetch()} /></PublicShell>;
  if (!query.data) return <PublicShell><Skeleton /></PublicShell>;

  const { box, message, comments, viewer } = query.data;
  const canComment = viewer.isOwner || (message.published && box.allow_comments && box.status === "active" && (viewer.signedIn || box.allow_guests));
  const children = (id) => comments.filter((c) => (c.parent_id || null) === id);
  const shareUrl = box.allow_sharing && box.visibility !== "private" ? boxUrl(slug, { messageId }) : "";
  const canShare = message.published && (box.allow_sharing || viewer.isOwner);

  const templates = [
    ...(message.ownerReply ? ["reponse"] : []),
    ...(message.category === "question" ? ["question"] : []),
    ...(["confession", "secret"].includes(message.category) ? ["confession"] : []),
    "discussion",
  ];
  if (!templates.some((t) => t === "question" || t === "confession")) templates.push("confession", "question");

  const form = (parentId, placeholder) => {
    const element = (
      <CommentForm
        slug={slug}
        messageId={messageId}
        parentId={parentId}
        signedIn={isAuthenticated}
        placeholder={placeholder}
        onDone={() => {
          setReplyTo(null);
          query.refetch();
        }}
      />
    );
    // Le concerné répond toujours sous son nom Chill
    if (viewer.isOwner && profile?.identity_mode === "mesquin") return <ChillGate>{element}</ChillGate>;
    return element;
  };

  const renderComment = (c) => (
    <li key={c.id}>
      <div className={`rounded-xl border p-3 ${c.author_type === "owner" && !c.removed ? "border-ember bg-ember/10" : "border-border bg-card/40"}`}>
        {c.removed ? (
          <p className="text-sm italic text-muted-foreground">Commentaire retiré.</p>
        ) : (
          <>
            <Author comment={c} />
            <p className="mt-2 whitespace-pre-line break-words text-sm">{c.body}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {box.allow_reactions ? (
                <ReactionButton
                  total={c.reaction_total}
                  mine={c.myReaction}
                  disabled={react.isPending}
                  onReact={(type) => react.mutate({ targetType: "comment", commentId: c.id, type })}
                />
              ) : null}
              {canComment && c.depth < 2 ? (
                <button type="button" onClick={() => setReplyTo(replyTo === c.id ? null : c.id)} className="h-9 rounded-lg px-2 text-xs text-muted-foreground hover:bg-secondary">
                  Répondre
                </button>
              ) : null}
              <span className="ml-auto text-xs text-muted-foreground">
                {formatDistanceToNow(new Date(c.created_date), { addSuffix: true, locale: fr })}
              </span>
              {viewer.isOwner ? (
                <>
                  <button type="button" onClick={() => window.confirm("Retirer ce commentaire ?") && moderate.mutate({ action: "remove_comment", commentId: c.id })} className="h-9 rounded-lg px-2 text-xs text-destructive">
                    Retirer
                  </button>
                  {c.author_type !== "owner" ? (
                    <button type="button" onClick={() => window.confirm("Bloquer cet auteur anonyme pour toutes tes boîtes ?") && moderate.mutate({ action: "block_comment", commentId: c.id })} className="h-9 rounded-lg px-2 text-xs text-destructive">
                      Bloquer
                    </button>
                  ) : null}
                </>
              ) : null}
              {!c.mine ? (
                <button type="button" aria-label="Signaler ce commentaire" onClick={() => setReport({ targetType: "box_comment", messageId, commentId: c.id, slug })} className="grid h-11 w-11 place-items-center rounded-lg text-muted-foreground hover:bg-secondary">
                  <Flag className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </>
        )}
      </div>
      {replyTo === c.id ? <div className="ml-4">{form(c.id, "Ta réponse…")}</div> : null}
      {children(c.id).length ? <ul className="ml-3 mt-2 space-y-2 border-l border-border pl-3">{children(c.id).map(renderComment)}</ul> : null}
    </li>
  );

  return (
    <PublicShell>
      <Link to="/b/$slug" params={{ slug }} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <ArrowLeft className="h-4 w-4" /> {box.title}
      </Link>
      <article className="mt-3 rounded-2xl border border-border bg-card/60 p-4">
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{message.author_type === "guest" ? "Mesquin invité" : "Mesquin"}</span>
          <span className="rounded-full border border-border px-2 py-0.5">{categoryOf(message.category).label}</span>
          {!message.published ? <span className="rounded-full bg-secondary px-2 py-0.5">Privé</span> : null}
        </p>
        <p className="mt-2 whitespace-pre-line break-words text-base leading-relaxed">{message.body}</p>
        <div className="mt-2 flex items-center gap-1">
          {box.allow_reactions && message.published ? (
            <ReactionButton
              total={message.reaction_total}
              mine={message.myReaction}
              disabled={react.isPending}
              onReact={(type) => react.mutate({ targetType: "message", type })}
            />
          ) : null}
          {canShare ? (
            <button type="button" onClick={() => setShare(true)} className={ghostButton}>
              <Share2 className="h-3.5 w-3.5" /> Partager
            </button>
          ) : null}
          {!viewer.isSender ? (
            <button type="button" aria-label="Signaler ce message" onClick={() => setReport({ targetType: "box_message", messageId, slug })} className="ml-auto grid h-11 w-11 place-items-center rounded-lg text-muted-foreground hover:bg-secondary">
              <Flag className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </article>

      <section className="mt-4">
        {canComment ? (
          form(undefined, viewer.isOwner ? "Réponds en tant que concerné…" : "Ton commentaire (sous masque)…")
        ) : (
          <p className="text-sm text-muted-foreground">
            {!message.published ? "Ce message est privé : seul le concerné peut y répondre." : "Les commentaires sont fermés."}
          </p>
        )}
        {comments.length ? (
          <ul className="mt-4 space-y-3">{children(null).map(renderComment)}</ul>
        ) : (
          <p className="mt-4 text-center text-sm text-muted-foreground">Aucun commentaire pour l’instant.</p>
        )}
      </section>

      <BoxReportDialog target={report} onClose={() => setReport(null)} />
      <ShareCardSheet
        open={share}
        onClose={() => setShare(false)}
        url={shareUrl}
        card={{
          templates,
          category: categoryOf(message.category).label,
          message: message.body,
          reply: message.ownerReply || "",
          stats: `${message.comment_count} commentaire(s) · ${message.reaction_total} réaction(s)`,
        }}
      />
    </PublicShell>
  );
}
