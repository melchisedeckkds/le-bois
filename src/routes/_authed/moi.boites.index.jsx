import { useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Compass, Mailbox, Plus, Share2 } from "lucide-react";
import BoxFormSheet from "@/components/boxes/BoxFormSheet";
import Hint from "@/components/Hint";
import { ChillGate, ErrorState, Skeleton, ghostButton, primaryButton } from "@/components/boxes/Parts";
import ShareCardSheet from "@/components/boxes/ShareCardSheet";
import { boxUrl, categoryOf, guestToken } from "@/lib/boxes";
import { listMyBoxes, listSent } from "@/lib/fn/boxes";

export const Route = createFileRoute("/_authed/moi/boites/")({
  component: () => (
    <div className="px-4 py-5 sm:px-2">
      <p className="text-xs uppercase tracking-[0.22em] text-muted-foreground">Moi</p>
      <h1 className="mb-4 mt-1 font-heading text-2xl font-bold">Ma boîte à bois</h1>
      <Hint id="boite" className="mb-4">Partage ton lien : les messages arrivent ici et tu es le seul à les lire.</Hint>
      <ChillGate><MyBoxes /></ChillGate>
      <SentMessages />
    </div>
  ),
  head: () => ({ meta: [{ title: "Ma boîte à bois — LE BOIS" }] }),
});

export const STATUS_LABELS = { active: "Active", suspended: "Suspendue", closed: "Fermée" };

function MyBoxes() {
  const [creating, setCreating] = useState(false);
  const [sharing, setSharing] = useState(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["box", "mine"], queryFn: () => listMyBoxes(), refetchInterval: 45000 });
  const boxes = query.data?.items || [];

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        {boxes.length ? (
          <button type="button" onClick={() => setCreating(true)} className={primaryButton}>
            <Plus className="h-4 w-4" /> Créer une autre boîte
          </button>
        ) : null}
        <Link to="/boites" className={`${ghostButton} h-11`}>
          <Compass className="h-4 w-4" /> Explorer les boîtes
        </Link>
      </div>
      {query.isPending ? (
        <Skeleton />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : boxes.length ? (
        <ul className="space-y-3">
          {boxes.map((box) => (
            <li key={box.id} className="rounded-2xl bg-card p-4">
              <Link to="/moi/boites/$boxId" params={{ boxId: box.id }} className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-heading text-base font-semibold">{box.title}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {categoryOf(box.category).label} · {STATUS_LABELS[box.status]}
                    {box.status === "active" && !box.accepting ? " · en pause" : ""}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {box.message_count} reçu(s) · {box.view_count} vue(s) · {box.published_count} publié(s)
                  </span>
                </span>
                {box.unread ? (
                  <span className="grid h-6 min-w-6 place-items-center rounded-full bg-ember px-1.5 text-xs font-semibold text-primary-foreground" aria-label={`${box.unread} non lus`}>
                    {box.unread}
                  </span>
                ) : null}
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </Link>
              {box.status === "active" ? (
                <button type="button" onClick={() => setSharing(box)} className={`${primaryButton} mt-3 w-full`}>
                  <Share2 className="h-4 w-4" /> Partager ma boîte
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-2xl bg-card p-5 text-center">
          <Mailbox className="mx-auto h-8 w-8 text-ember" strokeWidth={1.5} />
          <h2 className="mt-3 font-heading text-lg font-semibold">Reçois des messages anonymes !</h2>
          <p className="mt-2 rounded-xl bg-secondary p-3 text-sm">
            <span className="mr-2 text-xs uppercase tracking-wider text-muted-foreground">Exemple</span>« Tu expliques super bien, merci. »
          </p>
          <p className="mt-2 text-sm text-muted-foreground">Partage ton lien. Toi seul lis, puis tu choisis quoi publier.</p>
          <button type="button" onClick={() => setCreating(true)} className={`${primaryButton} mt-4 w-full`}>Créer ma boîte</button>
        </div>
      )}
      <ShareCardSheet
        open={Boolean(sharing)}
        onClose={() => setSharing(null)}
        url={sharing ? boxUrl(sharing.slug, { code: sharing.visibility === "private" ? sharing.invite_code : undefined }) : ""}
        card={{ templates: ["invitation"], category: categoryOf(sharing?.category).label, title: sharing?.title || "", message: sharing?.welcome || sharing?.description || "Écris-moi ce que tu n’oses pas dire en face." }}
      />
      <BoxFormSheet
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(result) => {
          setCreating(false);
          queryClient.invalidateQueries({ queryKey: ["box"] });
          navigate({ to: "/moi/boites/$boxId", params: { boxId: result.id } });
        }}
      />
    </>
  );
}

function SentMessages() {
  const query = useQuery({ queryKey: ["box-sent", "all"], queryFn: () => listSent({ data: { guest: guestToken() || undefined } }) });
  const items = query.data?.items || [];
  if (!items.length) return null;
  return (
    <section className="mt-8">
      <h2 className="font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">Mes messages envoyés (visibles de toi seul)</h2>
      <ul className="mt-2 space-y-2">
        {items.map((item) => (
          <li key={item.id}>
            <Link to="/b/$slug/m/$messageId" params={{ slug: item.slug, messageId: item.id }} className="block rounded-xl border border-border p-3">
              <span className="line-clamp-2 break-words text-sm">{item.body}</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {item.box_title}{item.replied ? " · Le concerné a répondu" : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
