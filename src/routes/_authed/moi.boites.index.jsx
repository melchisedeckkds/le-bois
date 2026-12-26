import { useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Compass, Mailbox, Plus } from "lucide-react";
import BoxFormSheet from "@/components/boxes/BoxFormSheet";
import { ChillGate, ErrorState, Skeleton, ghostButton, primaryButton } from "@/components/boxes/Parts";
import EmptyState from "@/components/EmptyState";
import { categoryOf, guestToken } from "@/lib/boxes";
import { listMyBoxes, listSent } from "@/lib/fn/boxes";

export const Route = createFileRoute("/_authed/moi/boites/")({
  component: () => (
    <div className="px-4 py-5 sm:px-2">
      <p className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">Moi</p>
      <h1 className="mb-4 mt-1 font-heading text-2xl font-bold">Ma boîte à bois</h1>
      <ChillGate><MyBoxes /></ChillGate>
      <SentMessages />
    </div>
  ),
  head: () => ({ meta: [{ title: "Ma boîte à bois — LE BOIS" }] }),
});

export const STATUS_LABELS = { active: "Active", suspended: "Suspendue", closed: "Fermée" };

function MyBoxes() {
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["box", "mine"], queryFn: () => listMyBoxes(), refetchInterval: 45000 });
  const boxes = query.data?.items || [];

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => setCreating(true)} className={primaryButton}>
          <Plus className="h-4 w-4" /> Nouvelle boîte
        </button>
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
            <li key={box.id}>
              <Link to="/moi/boites/$boxId" params={{ boxId: box.id }} className="flex items-center gap-3 rounded-2xl border border-border bg-card/50 p-4">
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
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Mailbox} title="Aucune boîte pour l’instant" description="Crée ta boîte, partage son lien et reçois des messages sous masque." />
      )}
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
