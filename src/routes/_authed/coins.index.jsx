import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Compass, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import CreateGroupDialog from "@/components/CreateGroupDialog";
import EmptyState from "@/components/EmptyState";
import GroupCard from "@/components/coins/GroupCard";
import { listCoins } from "@/lib/fn/coins";
import { joinGroup } from "@/lib/fn/groups";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

export const Route = createFileRoute("/_authed/coins/")({
  component: CoinsPage,
  head: () => ({ meta: [{ title: "Les Coins — LE BOIS" }] }),
});

function CoinsPage() {
  const queryClient = useQueryClient();
  const { profile } = useIdentity();
  const identity = activeIdentity(profile);
  const [createOpen, setCreateOpen] = useState(false);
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

  return (
    <div className="sm:px-2">
      <header className="px-4 pb-4 pt-5 sm:px-2">
        <h1 className="font-heading text-2xl font-bold">Les Coins</h1>
        <p className="mt-1 text-sm text-muted-foreground">Communautés : rejoins un groupe pour discuter.</p>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="mt-4 flex h-11 items-center gap-2 rounded-xl bg-ember px-4 font-heading text-sm font-semibold text-primary-foreground"
        >
          <Plus className="h-4 w-4" strokeWidth={2} /> Créer mon Coin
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
                description="Rejoins un groupe qui t’intéresse, ci-dessous."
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
