import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { Flag, Inbox, Lock, MessageSquare, Pin, Share2 } from "lucide-react";
import { toast } from "sonner";
import BoxComposer from "@/components/boxes/BoxComposer";
import BoxReportDialog from "@/components/boxes/BoxReportDialog";
import { ConcerneBadge, ErrorState, PublicShell, ReactionButton, Skeleton, ghostButton, primaryButton } from "@/components/boxes/Parts";
import ShareCardSheet from "@/components/boxes/ShareCardSheet";
import EmptyState from "@/components/EmptyState";
import PersonaAvatar from "@/components/PersonaAvatar";
import { useAuth } from "@/lib/AuthContext";
import { rememberReturnTo } from "@/lib/authFlow";
import { returnToSearch } from "@/lib/authReturnTo";
import { accessCode, asVisitor, boxUrl, categoryOf, guestToken } from "@/lib/boxes";
import { listSent, reactInBox, viewBox } from "@/lib/fn/boxes";

export const Route = createFileRoute("/b/$slug")({
  component: BoxPage,
  head: () => ({ meta: [{ title: "Boîte à bois — LE BOIS" }, { name: "robots", content: "noindex" }] }),
});

export function MessageCard({ box, message, signedIn, onReport, onChanged }) {
  const [state, setState] = useState(null);
  const total = state?.total ?? message.reaction_total;
  const mine = state ? state.mine : message.myReaction;
  const reaction = useMutation({
    mutationFn: (type) =>
      asVisitor(signedIn, reactInBox, { messageId: message.id, targetType: "message", type, code: accessCode(box.slug) }),
    onSuccess: (result) => {
      setState(result);
      onChanged?.();
    },
    onError: (error) => toast.error(error?.message || "Réaction impossible."),
  });
  const to = { to: "/b/$slug/m/$messageId", params: { slug: box.slug, messageId: message.id } };
  return (
    <article className="rounded-2xl border border-border bg-card/50 p-4">
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {message.pinned ? <Pin className="h-3.5 w-3.5 text-ember" aria-label="Épinglé" /> : null}
        <span className="font-medium text-foreground">{message.author_type === "guest" ? "Mesquin invité" : "Mesquin"}</span>
        <span className="rounded-full border border-border px-2 py-0.5">{categoryOf(message.category).label}</span>
        <span>{formatDistanceToNow(new Date(message.created_date), { addSuffix: true, locale: fr })}</span>
      </p>
      <Link {...to} className="mt-2 block">
        <p className="whitespace-pre-line break-words text-[15px] leading-relaxed">{message.body}</p>
        {message.ownerReply ? (
          <span className="mt-3 block rounded-xl border-l-4 border-ember bg-ember/10 p-3">
            <ConcerneBadge />
            <span className="mt-1 line-clamp-3 block whitespace-pre-line break-words text-sm">{message.ownerReply}</span>
          </span>
        ) : null}
      </Link>
      <footer className="mt-2 flex items-center gap-1">
        {box.allow_reactions ? (
          <ReactionButton total={total} mine={mine} disabled={reaction.isPending} onReact={reaction.mutate} />
        ) : null}
        <Link {...to} className="flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground hover:bg-secondary">
          <MessageSquare className="h-4 w-4" strokeWidth={1.75} /> {message.comment_count}
        </Link>
        <button
          type="button"
          aria-label="Signaler"
          onClick={() => onReport({ targetType: "box_message", messageId: message.id, slug: box.slug })}
          className="ml-auto grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-secondary"
        >
          <Flag className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </footer>
    </article>
  );
}

function BoxPage() {
  const { slug } = Route.useParams();
  const { isAuthenticated, isLoadingAuth } = useAuth();
  const [report, setReport] = useState(null);
  const [share, setShare] = useState(false);
  const code = accessCode(slug);

  const query = useInfiniteQuery({
    queryKey: ["box", slug, isAuthenticated],
    queryFn: ({ pageParam }) =>
      viewBox({ data: { slug, code, cursor: pageParam, guest: isAuthenticated ? undefined : guestToken() || undefined } }),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: !isLoadingAuth,
    retry: false,
  });
  const sent = useQuery({
    queryKey: ["box-sent", slug, isAuthenticated],
    queryFn: () => listSent({ data: { slug, guest: guestToken() || undefined } }),
    enabled: !isLoadingAuth && (isAuthenticated || Boolean(guestToken())),
    retry: false,
  });

  const first = query.data?.pages[0];
  const box = first?.box;
  const messages = query.data?.pages.flatMap((page) => page.messages) || [];
  const path = `/b/${slug}`;

  if (query.error) {
    return (
      <PublicShell>
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
        {!isAuthenticated && query.error.code === "NOT_FOUND" ? (
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Si tu as été invité,{" "}
            <Link to="/login" search={returnToSearch(path)} onClick={() => rememberReturnTo(path)} className="text-ember underline">
              connecte-toi
            </Link>
            .
          </p>
        ) : null}
      </PublicShell>
    );
  }
  if (!box) return <PublicShell><Skeleton /></PublicShell>;

  const owner = first.viewer.isOwner;
  const shareUrl = box.allow_sharing && box.visibility !== "private" ? boxUrl(slug) : "";

  return (
    <PublicShell>
      {box.cover_url ? <img src={box.cover_url} alt="" className="mb-4 aspect-[2/1] w-full rounded-2xl object-cover" /> : null}
      <header className="flex items-start gap-3">
        <PersonaAvatar identity={{ kind: "chill", ...box.owner }} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="break-words font-heading text-xl font-bold leading-snug">{box.title}</h1>
          <p className="text-sm text-muted-foreground">
            {box.owner.name} · @{box.owner.handle}
          </p>
        </div>
      </header>
      {box.description ? <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">{box.description}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {[box.category, ...box.categories].map((id) => (
          <span key={id} className="rounded-full border border-ember/30 bg-ember/10 px-2.5 py-1 text-[11px] text-ember">
            {categoryOf(id).label}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {shareUrl ? (
          <button type="button" onClick={() => setShare(true)} className={ghostButton}>
            <Share2 className="h-3.5 w-3.5" /> Partager la boîte
          </button>
        ) : null}
        {!owner ? (
          <button type="button" onClick={() => setReport({ targetType: "box", slug })} className={ghostButton}>
            <Flag className="h-3.5 w-3.5" /> Signaler
          </button>
        ) : null}
      </div>
      {box.welcome ? <p className="mt-4 rounded-xl bg-secondary/50 p-3 text-sm">{box.welcome}</p> : null}

      <div className="mt-4">
        {owner ? (
          <div className="rounded-2xl border border-ember/40 bg-ember/5 p-4 text-center">
            <p className="text-sm">C’est ta boîte. Les messages reçus sont dans ton espace privé.</p>
            <Link to="/moi/boites/$boxId" params={{ boxId: first.viewer.boxId }} className={`${primaryButton} mt-3`}>
              <Inbox className="h-4 w-4" /> Ouvrir ma boîte
            </Link>
          </div>
        ) : !box.accepting ? (
          <EmptyState icon={Lock} title="Boîte en pause" description="Elle ne reçoit plus de messages pour le moment." />
        ) : !first.viewer.signedIn && !box.allow_guests ? (
          <div className="rounded-2xl border border-border p-5 text-center">
            <p className="text-sm">Il faut un compte pour écrire dans cette boîte.</p>
            <Link to="/login" search={returnToSearch(path)} onClick={() => rememberReturnTo(path)} className={`${primaryButton} mt-3`}>
              Se connecter ou s’inscrire
            </Link>
          </div>
        ) : (
          <BoxComposer box={box} />
        )}
      </div>

      {sent.data?.items?.length ? (
        <section className="mt-6">
          <h2 className="font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">Tes envois ici</h2>
          <ul className="mt-2 space-y-2">
            {sent.data.items.map((item) => (
              <li key={item.id} className="rounded-xl border border-border p-3">
                <Link to="/b/$slug/m/$messageId" params={{ slug, messageId: item.id }} className="block">
                  <span className="line-clamp-2 break-words text-sm">{item.body}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {item.replied ? "Le concerné a répondu" : item.published ? "Publié" : "Privé"} · seul toi vois cette liste
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-6">
        <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">Publications</h2>
        {first.locked ? (
          <EmptyState icon={Lock} title="Réservé aux comptes" description="Connecte-toi pour lire les messages publiés." />
        ) : messages.length ? (
          <div className="space-y-3">
            {messages.map((message) => (
              <MessageCard
                key={message.id}
                box={box}
                message={message}
                signedIn={isAuthenticated}
                onReport={setReport}
              />
            ))}
            {query.hasNextPage ? (
              <button type="button" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()} className={`${ghostButton} w-full`}>
                Voir plus
              </button>
            ) : null}
          </div>
        ) : (
          <EmptyState icon={MessageSquare} title="Rien de publié pour l’instant" description="Le concerné choisit ce qu’il rend public." />
        )}
      </section>

      <BoxReportDialog target={report} onClose={() => setReport(null)} />
      <ShareCardSheet
        open={share}
        onClose={() => setShare(false)}
        url={shareUrl}
        card={{ templates: ["invitation"], category: categoryOf(box.category).label, title: box.title, message: box.welcome || box.description || "Écris-moi ce que tu n’oses pas dire en face." }}
      />
    </PublicShell>
  );
}
