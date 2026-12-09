import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Compass, MessageCircle, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import CreateGroupDialog from "@/components/CreateGroupDialog";
import EmptyState from "@/components/EmptyState";
import GroupCard from "@/components/coins/GroupCard";
import { listCoins } from "@/lib/fn/coins";
import { joinGroup } from "@/lib/fn/groups";
import { startDirect } from "@/lib/fn/messages";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";
import { shortTime, UnreadPill } from "@/components/coins/GroupCard";

export const Route = createFileRoute("/_authed/coins/")({
  component: CoinsPage,
  head: () => ({ meta: [{ title: "Les Coins — LE BOIS" }] }),
});

function CoinsPage() {
  const queryClient = useQueryClient();
  const { profile } = useIdentity();
  const identity = activeIdentity(profile);
  const [createOpen, setCreateOpen] = useState(false);
  const [dmHandle, setDmHandle] = useState("");
  const navigate = useNavigate();

  const dm = useMutation({
    mutationFn: () => startDirect({ data: { handle: dmHandle } }),
    onSuccess: (result) => {
      setDmHandle("");
      queryClient.invalidateQueries({ queryKey: ["coins"] });
      navigate({ to: "/coins/messages/$conversationId", params: { conversationId: result.conversationId } });
    },
    onError: (error) => toast.error(error?.message || "Impossible d’écrire à cette personne."),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["coins"],
    queryFn: () => listCoins({ data: {} }),
    refetchInterval: 30000,
  });

  const join = useMutation({
    mutationFn: (group) => joinGroup({ data: { groupId: group.id, identity: identity.kind } }),
    onSuccess: (result) => {
      toast.success(result?.status === "active" ? "Tu es dans le coin." : "Demande envoyée à l’admin du coin.");
      queryClient.invalidateQueries({ queryKey: ["coins"] });
    },
    onError: (error) => toast.error(error?.message || "Impossible de rejoindre ce coin."),
  });

  const myGroups = data?.myGroups || [];
  const discover = data?.discover || [];
  const conversations = data?.conversations || [];

  return (
    <div className="sm:px-2">
      <header className="px-4 pb-4 pt-5 sm:px-2">
        <p className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">Les Coins</p>
        <h1 className="mt-1 font-heading text-2xl font-bold">Les coins du bois</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Des groupes par campus, ville ou passion. Ce qui se dit dans un coin reste dans le coin.
        </p>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="mt-4 flex h-10 items-center gap-2 rounded-xl bg-ember px-4 font-heading text-sm font-semibold text-primary-foreground"
        >
          <Plus className="h-4 w-4" strokeWidth={2} /> Ouvrir un coin
        </button>
      </header>

      {isLoading ? (
        <div className="space-y-3 px-4 sm:px-2">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-28 animate-pulse rounded-2xl border border-border bg-card/40" />
          ))}
        </div>
      ) : (
        <div className="space-y-6 px-4 pb-6 sm:px-2">
          <section>
            <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Messages
            </h2>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (dmHandle.trim()) dm.mutate();
              }}
              className="mb-3 flex gap-2"
            >
              <input
                value={dmHandle}
                onChange={(event) => setDmHandle(event.target.value)}
                placeholder="Écrire à un Chill : @pseudo"
                className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-ember"
              />
              <button
                type="submit"
                disabled={!dmHandle.trim() || dm.isPending}
                className="h-10 rounded-lg bg-ember px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                Écrire
              </button>
            </form>
            {conversations.length ? (
              <ul className="space-y-2">
                {conversations.map((c) => (
                  <li key={c.id}>
                    <Link
                      to="/coins/messages/$conversationId"
                      params={{ conversationId: c.id }}
                      className="flex items-center gap-3 rounded-xl border border-border bg-card/40 p-3"
                    >
                      <MessageCircle className="h-5 w-5 shrink-0 text-ember" strokeWidth={1.75} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={`truncate text-sm ${c.unread ? "font-bold" : "font-semibold"}`}>@{c.title}</span>
                          <span className={`shrink-0 text-[11px] ${c.unread ? "text-ember" : "text-muted-foreground"}`}>
                            {c.last_at && c.last_preview ? shortTime(c.last_at) : ""}
                          </span>
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {c.incoming ? "Demande de conversation" : c.last_preview || "Aucun message"}
                        </span>
                      </span>
                      {c.unread ? <UnreadPill count={c.unread} muted={c.muted} /> : c.incoming ? <span className="h-2.5 w-2.5 rounded-full bg-ember" /> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                Les messages directs se font entre identités Chill uniquement ; le destinataire doit accepter.
              </p>
            )}
          </section>

          <section>
            <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Mes coins
            </h2>
            {myGroups.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {myGroups.map((group) => (
                  <GroupCard key={group.id} group={group} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Users}
                title="Aucun coin pour l’instant"
                description="Rejoins un coin de ton campus ou ouvre le tien."
              />
            )}
          </section>

          <section>
            <h2 className="mb-2 font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              À découvrir
            </h2>
            {discover.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {discover.map((group) => (
                  <GroupCard
                    key={group.id}
                    group={group}
                    onJoin={(item) => join.mutate(item)}
                    joining={join.isPending}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Compass}
                title="Le bois est déjà bien occupé"
                description="Tu es membre de tous les coins publics. Ouvre le tien pour lancer autre chose."
              />
            )}
          </section>
        </div>
      )}

      <CreateGroupDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
