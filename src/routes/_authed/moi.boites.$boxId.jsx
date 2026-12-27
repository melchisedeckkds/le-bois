import { useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { ArrowLeft, ExternalLink, Inbox, MessageSquare, Pin, Settings, Share2, Users } from "lucide-react";
import { toast } from "sonner";
import BoxFormSheet from "@/components/boxes/BoxFormSheet";
import BoxReportDialog from "@/components/boxes/BoxReportDialog";
import { ChillGate, ConcerneBadge, ErrorState, Skeleton, ghostButton, inputClass, primaryButton } from "@/components/boxes/Parts";
import ShareCardSheet from "@/components/boxes/ShareCardSheet";
import EmptyState from "@/components/EmptyState";
import ResponsiveSheet from "@/components/ui/responsive-sheet";
import { boxUrl, categoryOf, copyText } from "@/lib/boxes";
import { boxAccess, boxBlocks, boxMessageAction, listBoxInbox, listMyBoxes, setBoxState } from "@/lib/fn/boxes";

export const Route = createFileRoute("/_authed/moi/boites/$boxId")({
  component: () => (
    <div className="px-4 py-5 sm:px-2">
      <Link to="/moi/boites" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <ArrowLeft className="h-4 w-4" /> Mes boîtes
      </Link>
      <ChillGate><ManageBox /></ChillGate>
    </div>
  ),
  head: () => ({ meta: [{ title: "Gérer ma boîte — LE BOIS" }] }),
});

const TABS = [
  ["all", "Tous"],
  ["unread", "Non lus"],
  ["published", "Publiés"],
  ["archived", "Archivés"],
  ["flagged", "Signalés / en attente"],
];

function ManageBox() {
  const { boxId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("all");
  const [panel, setPanel] = useState(null); // "settings" | "share" | "access"
  const [report, setReport] = useState(null);

  const boxes = useQuery({ queryKey: ["box", "mine"], queryFn: () => listMyBoxes() });
  const box = boxes.data?.items.find((b) => b.id === boxId);
  const inbox = useInfiniteQuery({
    queryKey: ["box", "inbox", boxId, tab],
    queryFn: ({ pageParam }) => listBoxInbox({ data: { id: boxId, tab, cursor: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: 45000,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["box"] });

  const action = useMutation({
    mutationFn: (data) => boxMessageAction({ data }),
    onSuccess: () => refresh(),
    onError: (error) => toast.error(error?.message || "Action impossible."),
  });
  const state = useMutation({
    mutationFn: (name) => setBoxState({ data: { id: boxId, action: name } }),
    onSuccess: (_, name) => {
      refresh();
      if (name === "delete") {
        toast.success("Boîte supprimée.");
        navigate({ to: "/moi/boites" });
      }
    },
    onError: (error) => toast.error(error?.message || "Action impossible."),
  });

  if (boxes.isPending) return <Skeleton />;
  if (boxes.error) return <ErrorState error={boxes.error} onRetry={() => boxes.refetch()} />;
  if (!box) return <ErrorState error={{ message: "Boîte introuvable." }} />;

  const messages = inbox.data?.pages.flatMap((page) => page.items) || [];
  const counts = inbox.data?.pages[0]?.counts || {};
  const code = box.visibility === "private" ? box.invite_code : undefined;
  const link = boxUrl(box.slug, { code });
  const feedAllowed = box.visibility === "public" && box.read_policy === "all";

  return (
    <>
      <h1 className="break-words font-heading text-2xl font-bold">{box.title}</h1>
      <p className="mt-1 text-xs text-muted-foreground">
        {box.status === "active" ? (box.accepting ? "Active" : "En pause") : box.status === "suspended" ? "Suspendue" : "Fermée"}
        {box.moderated ? " (modération)" : ""} · {box.message_count} reçu(s) · {box.view_count} vue(s)
      </p>

      <button type="button" onClick={() => setPanel("share")} className={`${primaryButton} mt-3 w-full`}>
        <Share2 className="h-4 w-4" /> Partager ma boîte
      </button>
      <details className="mt-2 rounded-xl bg-card px-3 pb-1">
        <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium">Gérer la boîte : lien, réglages, accès</summary>
        <p className="break-all text-xs text-muted-foreground">{link}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={async () => ((await copyText(link)) ? toast.success("Lien copié.") : toast.message(link))} className={ghostButton}>
            Copier le lien
          </button>
          <button type="button" onClick={() => setPanel("share")} className={ghostButton}>
            <Share2 className="h-3.5 w-3.5" /> Carte et QR code
          </button>
          <Link to="/b/$slug" params={{ slug: box.slug }} className={ghostButton}>
            <ExternalLink className="h-3.5 w-3.5" /> Voir la page
          </Link>
          <button type="button" onClick={() => setPanel("settings")} disabled={box.status === "closed"} className={ghostButton}>
            <Settings className="h-3.5 w-3.5" /> Réglages
          </button>
          <button type="button" onClick={() => setPanel("access")} className={ghostButton}>
            <Users className="h-3.5 w-3.5" /> Accès et blocages
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {box.status === "active" ? (
            <>
              <button type="button" disabled={state.isPending} onClick={() => state.mutate(box.accepting ? "pause" : "resume")} className={ghostButton}>
                {box.accepting ? "Désactiver la réception" : "Réactiver la réception"}
              </button>
              <button type="button" disabled={state.isPending} onClick={() => state.mutate("suspend")} className={ghostButton}>Suspendre</button>
            </>
          ) : null}
          {box.status === "suspended" && !box.moderated ? (
            <button type="button" disabled={state.isPending} onClick={() => state.mutate("reactivate")} className={ghostButton}>Réactiver la boîte</button>
          ) : null}
          {box.status !== "closed" && !box.moderated ? (
            <button type="button" disabled={state.isPending} onClick={() => window.confirm("Fermer définitivement ? Aucun retour en arrière possible.") && state.mutate("close")} className={ghostButton}>
              Fermer définitivement
            </button>
          ) : null}
          <button type="button" disabled={state.isPending} onClick={() => window.confirm("Supprimer cette boîte et ses messages ?") && state.mutate("delete")} className={`${ghostButton} text-destructive`}>
            Supprimer
          </button>
        </div>
      </details>

      <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`shrink-0 rounded-full border px-3 py-2 text-xs ${tab === id ? "border-ember bg-ember/15 text-ember" : "border-border text-muted-foreground"}`}
          >
            {label} {counts[id] ? `(${counts[id]})` : ""}
          </button>
        ))}
      </div>

      <div className="mt-3 space-y-3">
        {inbox.isPending ? (
          <Skeleton />
        ) : inbox.error ? (
          <ErrorState error={inbox.error} onRetry={() => inbox.refetch()} />
        ) : messages.length ? (
          messages.map((m) => (
            <MessageRow
              key={m.id}
              box={box}
              message={m}
              feedAllowed={feedAllowed}
              busy={action.isPending}
              onAction={(name, extra = {}) => action.mutate({ messageId: m.id, action: name, ...extra })}
              onReport={() => setReport({ targetType: "box_message", messageId: m.id, slug: box.slug })}
            />
          ))
        ) : (
          <EmptyState icon={Inbox} title="Rien ici" description="Partage ton lien pour recevoir des messages. Ils arrivent en privé." />
        )}
        {inbox.hasNextPage ? (
          <button type="button" onClick={() => inbox.fetchNextPage()} disabled={inbox.isFetchingNextPage} className={`${ghostButton} w-full`}>
            Voir plus
          </button>
        ) : null}
      </div>

      <BoxFormSheet open={panel === "settings"} box={box} onClose={() => setPanel(null)} onSaved={() => { setPanel(null); refresh(); }} />
      <ShareCardSheet
        open={panel === "share"}
        onClose={() => setPanel(null)}
        url={link}
        card={{ templates: ["invitation"], category: categoryOf(box.category).label, title: box.title, message: box.welcome || box.description || "Écris-moi ce que tu n’oses pas dire en face." }}
      />
      <AccessSheet open={panel === "access"} box={box} onClose={() => setPanel(null)} onChanged={refresh} />
      <BoxReportDialog target={report} onClose={() => setReport(null)} />
    </>
  );
}

function MessageRow({ box, message: m, feedAllowed, busy, onAction, onReport }) {
  const [open, setOpen] = useState(false);
  const [toFeed, setToFeed] = useState(false);
  const act = (label, name, { confirm, destructive, extra } = {}) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => (!confirm || window.confirm(confirm)) && onAction(name, extra)}
      className={`${ghostButton} ${destructive ? "text-destructive" : ""}`}
    >
      {label}
    </button>
  );
  const status = m.moderation === "auto_hidden" ? "Masqué (signalé)" : m.moderation === "held" ? "En attente de vérification" : m.published ? "Publié" : m.state === "archived" ? "Archivé" : "Privé";
  return (
    <article className={`rounded-2xl border p-4 ${m.read ? "border-border bg-card/40" : "border-ember/50 bg-ember/5"}`}>
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {m.pinned ? <Pin className="h-3.5 w-3.5 text-ember" aria-label="Épinglé" /> : null}
        <span className="font-medium text-foreground">{m.author_type === "guest" ? "Mesquin invité" : "Mesquin"}</span>
        <span className="rounded-full border border-border px-2 py-0.5">{categoryOf(m.category).label}</span>
        <span className="rounded-full bg-secondary px-2 py-0.5">{status}</span>
        {!m.read ? <span className="font-semibold text-ember">Non lu</span> : null}
        <span>{formatDistanceToNow(new Date(m.created_date), { addSuffix: true, locale: fr })}</span>
      </p>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!m.read) onAction("read");
        }}
        className="mt-2 block w-full text-left"
      >
        <span className={`block whitespace-pre-line break-words text-[15px] ${open ? "" : "line-clamp-3"}`}>{m.body}</span>
        <span className="mt-1 block text-xs text-ember">{open ? "Réduire" : "Voir"}</span>
      </button>
      {m.ownerReply ? (
        <div className="mt-2 rounded-xl bg-ember/10 p-3">
          <ConcerneBadge />
          <p className="mt-1 line-clamp-2 text-sm">{m.ownerReply}</p>
        </div>
      ) : null}
      <p className="mt-2 text-xs text-muted-foreground">
        {m.reaction_total} réaction(s) · {m.comment_count} commentaire(s)
      </p>
      {open ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link to="/b/$slug/m/$messageId" params={{ slug: box.slug, messageId: m.id }} className={ghostButton}>
            <MessageSquare className="h-3.5 w-3.5" /> Répondre
          </Link>
          {m.moderation === "held" ? act("C’est acceptable", "approve") : null}
          {m.published ? (
            <>
              {act("Dépublier", "unpublish")}
              {act(m.pinned ? "Désépingler" : "Épingler", m.pinned ? "unpin" : "pin")}
              {feedAllowed && !m.in_feed ? act("Ajouter au fil", "publish", { extra: { toFeed: true }, confirm: "Ajouter ce message au fil du Bois ?" }) : null}
            </>
          ) : m.moderation === "ok" && box.status === "active" ? (
            <>
              {act("Publier", "publish", { extra: { toFeed }, confirm: "Ce message deviendra visible sur la page de ta boîte. Publier ?" })}
              {feedAllowed ? (
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input type="checkbox" checked={toFeed} onChange={(e) => setToFeed(e.target.checked)} /> aussi dans le fil
                </label>
              ) : null}
            </>
          ) : null}
          {m.state === "archived" ? act("Désarchiver", "unarchive") : act("Archiver", "archive")}
          {m.blocked ? <span className="text-xs text-muted-foreground">Auteur bloqué</span> : act("Bloquer l’auteur", "block", { confirm: "Bloquer cet auteur anonyme ? Tu ne sauras pas qui c’est.", destructive: true })}
          <button type="button" onClick={onReport} className={ghostButton}>Signaler</button>
          {act("Supprimer", "delete", { confirm: "Supprimer ce message définitivement ?", destructive: true })}
        </div>
      ) : null}
    </article>
  );
}

function AccessSheet({ open, box, onClose, onChanged }) {
  const [handle, setHandle] = useState("");
  const access = useQuery({ queryKey: ["box", "access", box.id], queryFn: () => boxAccess({ data: { id: box.id } }), enabled: open });
  const blocks = useQuery({ queryKey: ["box", "blocks"], queryFn: () => boxBlocks({ data: { action: "list" } }), enabled: open });
  const mutation = useMutation({
    mutationFn: ({ fn, data }) => fn({ data }),
    onSuccess: () => {
      setHandle("");
      access.refetch();
      blocks.refetch();
      onChanged();
    },
    onError: (error) => toast.error(error?.message || "Action impossible."),
  });
  const run = (data, fn = boxAccess) => mutation.mutate({ fn, data: { id: box.id, ...data } });
  const title = "mt-4 font-heading text-sm font-semibold";

  return (
    <ResponsiveSheet open={open} onOpenChange={(v) => !v && onClose()} title="Accès et blocages">
      <h3 className={title}>Personnes invitées {box.visibility !== "private" ? "(utile si la boîte est privée)" : ""}</h3>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (handle.trim()) run({ action: "add", handle });
        }}
      >
        <input aria-label="Pseudo Chill à inviter" value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="Pseudo Chill" className={inputClass} />
        <button type="submit" disabled={mutation.isPending} className={primaryButton}>Inviter</button>
      </form>
      <ul className="mt-2 space-y-1">
        {(access.data?.members || []).map((member) => (
          <li key={member.handle} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
            @{member.handle}
            <button type="button" onClick={() => run({ action: "remove", handle: member.handle })} className="text-xs text-destructive">Retirer</button>
          </li>
        ))}
      </ul>
      <button type="button" disabled={mutation.isPending} onClick={() => window.confirm("Changer le lien secret ? L’ancien ne marchera plus et les invités entrés par lien perdront l’accès.") && run({ action: "rotate", revokeAll: true })} className={`${ghostButton} mt-3`}>
        Renouveler le lien secret et retirer tous les accès
      </button>

      <h3 className={title}>Auteurs bloqués</h3>
      <ul className="mt-2 space-y-1">
        {(blocks.data?.items || []).map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
            <span className="truncate text-muted-foreground">« {item.note} »</span>
            <button type="button" onClick={() => run({ action: "unblock", id: item.id }, boxBlocks)} className="shrink-0 text-xs">Débloquer</button>
          </li>
        ))}
      </ul>
      {!blocks.data?.items?.length ? <p className="mt-2 text-xs text-muted-foreground">Personne n’est bloqué.</p> : null}
    </ResponsiveSheet>
  );
}
