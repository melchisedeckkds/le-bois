import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { Bookmark, Flame, MessageSquare, MoreHorizontal, Repeat2, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { BucheBadge, BucheronBadge, renderWithMentions } from "@/components/Mentions";
import MediaGrid from "@/components/MediaGrid";
import PersonaAvatar from "@/components/PersonaAvatar";
import PollBlock from "@/components/PollBlock";
import ReportDialog from "@/components/ReportDialog";
import BoxReportDialog from "@/components/boxes/BoxReportDialog";
import ShareDialog from "@/components/ShareDialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { KIND_LABELS, KIND_STYLES, REACTIONS } from "@/lib/constants";
import { deletePost, react, toggleFavorite as toggleFavoriteFn, toggleFollow, untagMe } from "@/lib/fn/posts";
import ShareLinkButton from "@/components/ShareLinkButton";
import { haptic } from "@/lib/appFeel";
import { useIdentity } from "@/lib/useIdentity";
import { useQueryClient } from "@tanstack/react-query";

export default function PostCard(props) {
  return props.post.kind === "boite" ? <BoxPostCard {...props} /> : <StandardPostCard {...props} />;
}

function BoxPostCard({ post, mine = false }) {
  const box = post.shared_from || {};
  const [report, setReport] = useState(null);
  return (
    <article className="border-b border-border px-4 py-4 sm:rounded-2xl sm:border sm:bg-card/50">
      <header className="flex items-center gap-3">
        <PersonaAvatar identity={{ kind: "chill", name: post.author_name, handle: post.author_handle, avatar: post.author_avatar }} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading text-sm font-semibold">{post.author_name || post.author_handle}</p>
          <p className="truncate text-xs text-muted-foreground">
            @{post.author_handle} · {formatDistanceToNow(new Date(post.created_date), { addSuffix: true, locale: fr })}
          </p>
        </div>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider ${KIND_STYLES.boite}`}>{KIND_LABELS.boite}</span>
      </header>
      <Link to="/b/$slug/m/$messageId" params={{ slug: box.slug, messageId: box.message_id }} className="mt-3 block rounded-xl border border-border bg-secondary/30 p-3">
        <span className="block text-xs text-muted-foreground">
          {box.box_title} · reçu de {box.author_type === "guest" ? "Mesquin invité" : "Mesquin"}
        </span>
        <span className="mt-1 block whitespace-pre-line break-words text-[15px] leading-relaxed">{box.excerpt}</span>
        <span className="mt-2 block text-xs font-semibold text-ember">Voir la discussion</span>
      </Link>
      {!mine ? (
        <button type="button" onClick={() => setReport({ targetType: "box_message", messageId: box.message_id, slug: box.slug })} className="mt-2 h-8 rounded-lg px-2 text-xs text-muted-foreground hover:bg-secondary">
          Signaler
        </button>
      ) : null}
      <BoxReportDialog target={report} onClose={() => setReport(null)} />
    </article>
  );
}

function StandardPostCard({ post, myReaction = null, myVote = null, mine = false, onChanged }) {
  const queryClient = useQueryClient();
  const [reaction, setReaction] = useState(myReaction);
  const [total, setTotal] = useState(post.reaction_total || 0);
  const [reactOpen, setReactOpen] = useState(false);
  // La réaction affichée est toujours celle du COMPTE (même après un changement de masque Mesquin ou un rechargement)
  useEffect(() => setReaction(myReaction), [myReaction]);
  useEffect(() => setTotal(post.reaction_total || 0), [post.reaction_total]);
  const [reportOpen, setReportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [untagged, setUntagged] = useState(false);
  const { profile } = useIdentity();
  const me = profile?.chill_handle;
  const mentions = (post.mentions || []).filter((handle) => !(untagged && handle === me));
  const taggedMe = Boolean(me) && mentions.includes(me);

  const untag = async () => {
    try {
      await untagMe({ data: { postId: post.id } });
      setUntagged(true);
      queryClient.invalidateQueries({ queryKey: ["tagged"] });
      queryClient.invalidateQueries({ queryKey: ["counts"] });
      toast.success("Tu n’es plus tagué dans ce bois.");
    } catch (error) {
      toast.error(error?.message || "Action impossible.");
    }
  };

  const identity = {
    kind: post.author_kind,
    handle: post.author_handle,
    name: post.author_name || post.author_handle,
    avatar: post.author_avatar,
  };

  const reactionMutation = useMutation({
    mutationFn: (type) => react({ data: { targetType: "post", targetId: post.id, type } }),
    onSuccess: (result) => {
      haptic();
      setTotal(result.total);
      setReaction(result.mine);
      onChanged?.();
    },
    onError: (error) => toast.error(error?.message || "Réaction impossible."),
  });

  const toggleFavorite = async () => {
    try {
      const result = await toggleFavoriteFn({ data: { targetType: "post", targetId: post.id } });
      queryClient.invalidateQueries({ queryKey: ["counts"] });
      queryClient.invalidateQueries({ queryKey: ["favorites"] });
      toast.success(result.favorite ? "Gardé dans tes favoris." : "Retiré des favoris.");
    } catch (error) {
      toast.error(error?.message || "Favori impossible pour le moment.");
    }
  };

  const follow = async () => {
    try {
      const result = await toggleFollow({ data: { handle: post.author_handle } });
      queryClient.invalidateQueries({ queryKey: ["counts"] });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      toast.success(result.following ? `Tu suis @${post.author_handle}.` : `Tu ne suis plus @${post.author_handle}.`);
    } catch (error) {
      toast.error(error?.message || "Abonnement impossible.");
    }
  };

  const remove = async () => {
    if (!window.confirm("Supprimer cette publication définitivement ?")) return;
    try {
      await deletePost({ data: { postId: post.id } });
      toast.success("Publication supprimée.");
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      queryClient.invalidateQueries({ queryKey: ["mine"] });
      onChanged?.();
    } catch (error) {
      toast.error(error?.message || "Suppression impossible.");
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/p/${post.id}`);
      toast.success("Lien copié.");
    } catch {
      toast.error("Copie impossible.");
    }
  };

  const timeAgo = formatDistanceToNow(new Date(post.created_date), { addSuffix: true, locale: fr });

  return (
    <article className="border-b border-border px-4 py-4 sm:rounded-2xl sm:border sm:bg-card/50">
      <header className="flex items-start gap-3">
        <PersonaAvatar identity={identity} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {mentions.length ? <BucheronBadge /> : null}
            <span className="truncate font-heading text-sm font-semibold">{identity.name}</span>
            <span className="truncate text-xs text-muted-foreground">
              {post.author_kind === "mesquin" ? post.author_handle : `@${post.author_handle}`}
            </span>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider ${KIND_STYLES[post.kind] || KIND_STYLES.discussion}`}>
              {KIND_LABELS[post.kind] || post.kind}
            </span>
            {post.kind === "ragot" ? (
              <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-amber-300">
                non vérifié
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {timeAgo}
            {post.community ? ` · ${post.community}` : ""}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Options" className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-secondary">
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={toggleFavorite}>
              <Bookmark className="mr-2 h-4 w-4" /> Favori
            </DropdownMenuItem>
            {post.author_kind === "chill" && !mine ? (
              <DropdownMenuItem onClick={follow}>
                <UserPlus className="mr-2 h-4 w-4" /> Suivre / ne plus suivre
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onClick={copyLink}>Copier le lien</DropdownMenuItem>
            {mine ? (
              <DropdownMenuItem onClick={remove} className="text-destructive">
                <Trash2 className="mr-2 h-4 w-4" /> Supprimer
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={() => setReportOpen(true)}>Signaler</DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <Link to="/p/$postId" params={{ postId: post.id }} className="mt-3 block">
        {post.body ? (
          <p className="whitespace-pre-line text-[15px] leading-relaxed">{renderWithMentions(post.body, mentions)}</p>
        ) : null}
        {post.shared_from ? (
          <div className="mt-3 rounded-xl border border-border bg-secondary/30 p-3">
            <p className="text-xs text-muted-foreground">
              {post.shared_from.author_kind === "mesquin"
                ? post.shared_from.author_handle
                : `@${post.shared_from.author_handle}`}{" "}
              · {KIND_LABELS[post.shared_from.kind] || "publication"}
            </p>
            <p className="mt-1 line-clamp-4 text-sm text-muted-foreground">{post.shared_from.body || "(média)"}</p>
          </div>
        ) : null}
      </Link>

      {mentions.length ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {mentions.map((handle) => (
            <span key={handle} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <BucheBadge /> <span className="font-medium text-foreground">@{handle}</span>
            </span>
          ))}
        </div>
      ) : null}

      {taggedMe && !mine ? (
        <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-400/5 p-3">
          <p className="text-sm">Tu es la <strong>Bûche</strong> de ce bois. Tu as le droit de réponse.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link
              to="/p/$postId"
              params={{ postId: post.id }}
              className="inline-flex h-8 items-center rounded-lg bg-ember px-3 text-xs font-semibold text-primary-foreground"
            >
              Répondre
            </Link>
            <button type="button" onClick={untag} className="h-8 rounded-lg border border-border px-3 text-xs">
              Me retirer
            </button>
            <button type="button" onClick={() => setReportOpen(true)} className="h-8 rounded-lg border border-border px-3 text-xs">
              Signaler
            </button>
          </div>
        </div>
      ) : null}

      <MediaGrid uris={post.media_uris} />

      {post.kind === "poll" ? <PollBlock post={post} myVote={myVote} onVoted={onChanged} /> : null}

      <footer className="mt-3 flex items-center gap-1">
        <Popover open={reactOpen} onOpenChange={setReactOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={`flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm transition-colors hover:bg-secondary ${
                reaction ? "text-ember" : "text-muted-foreground"
              }`}
            >
              <Flame className="h-4 w-4" strokeWidth={1.75} />
              {total > 0 ? total : "Réagir"}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-56 p-1.5" align="start">
            <div className="grid grid-cols-2 gap-1">
              {REACTIONS.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  disabled={reactionMutation.isPending}
                  onClick={() => {
                    if (reactionMutation.isPending) return;
                    setReactOpen(false);
                    reactionMutation.mutate(item.type);
                  }}
                  className={`rounded-md px-2 py-1.5 text-left text-xs hover:bg-secondary ${
                    reaction === item.type ? "bg-secondary text-ember" : "text-muted-foreground"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 border-t border-border px-2 pt-1.5 text-[10px] leading-snug text-muted-foreground">
              Une seule réaction par compte, quel que soit ton masque. Touche la même pour la retirer.
            </p>
          </PopoverContent>
        </Popover>

        <Link
          to="/p/$postId"
          params={{ postId: post.id }}
          className="flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground hover:bg-secondary"
        >
          <MessageSquare className="h-4 w-4" strokeWidth={1.75} />
          {post.comment_count || 0}
        </Link>

        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground hover:bg-secondary"
        >
          <Repeat2 className="h-4 w-4" strokeWidth={1.75} />
          {post.share_count || 0}
        </button>
        <ShareLinkButton type="post" id={post.id} kind={post.kind} label="" className="ml-auto border-0 px-2" />
      </footer>

      <ReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        targetType="post"
        targetId={post.id}
        label={(post.body || "").slice(0, 200)}
        handle={post.author_handle}
      />
      <ShareDialog open={shareOpen} onOpenChange={setShareOpen} post={post} onShared={onChanged} />
    </article>
  );
}
