import ShareLinkButton from "@/components/ShareLinkButton";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, LogOut, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import GroupAdminPanel from "@/components/coins/GroupAdminPanel";
import GroupChat from "@/components/coins/GroupChat";
import ResponsiveSheet from "@/components/ui/responsive-sheet";
import PersonaAvatar from "@/components/PersonaAvatar";
import { getGroupRoom, joinGroup, leaveGroup } from "@/lib/fn/groups";
import { activeIdentity } from "@/lib/session";
import { useIdentity } from "@/lib/useIdentity";

export const Route = createFileRoute("/_authed/coins/$groupId")({
  component: GroupRoomPage,
  head: () => ({ meta: [{ title: "Coin — LE BOIS" }] }),
});

const ACCESS_LABEL = { public: "Public", restricted: "Sur demande", private: "Privé", channel: "Canal" };

function GroupRoomPage() {
  const { groupId } = Route.useParams();
  const [infoOpen, setInfoOpen] = useState(false);
  const { profile } = useIdentity();
  const identity = activeIdentity(profile);

  const urlCode = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("code") || "";
  const [code, setCode] = useState(urlCode);

  const roomQuery = useQuery({
    queryKey: ["coin", groupId],
    queryFn: () => getGroupRoom({ data: { groupId, noMessages: true } }),
    refetchInterval: 15000,
  });

  const join = useMutation({
    mutationFn: () => joinGroup({ data: { groupId, identity: identity.kind, code } }),
    onSuccess: (result) => {
      toast.success(result?.status === "active" ? "Tu es dans le coin." : "Demande envoyée.");
      roomQuery.refetch();
    },
    onError: (error) => toast.error(error?.message || "Impossible de rejoindre."),
  });

  const leave = useMutation({
    mutationFn: () => leaveGroup({ data: { groupId } }),
    onSuccess: () => {
      toast.success("Tu as quitté le coin.");
      roomQuery.refetch();
    },
    onError: (error) => toast.error(error?.message || "Impossible de quitter."),
  });

  if (roomQuery.isLoading) {
    return <div className="mx-4 mt-6 h-64 animate-pulse rounded-2xl border border-border bg-card/40" />;
  }

  if (roomQuery.isError || !roomQuery.data?.group) {
    return (
      <div className="px-4 py-10 text-center">
        <p className="font-heading text-lg">Ce coin ne t’est pas ouvert.</p>
        <p className="mt-1 text-sm text-muted-foreground">Il est privé ou il n’existe plus.</p>
        <Link to="/coins" className="mt-4 inline-flex text-sm text-ember">
          Retour aux coins
        </Link>
      </div>
    );
  }

  const { group, membership, members, locked, role, pending, inviteCode, canModerate, conversationId } = roomQuery.data;
  const active = membership === "active";

  const info = (
    <>
      <div className="rounded-2xl border border-border bg-card/50 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{group.category || "Campus"}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{group.description || "Pas de description."}</p>
          </div>
          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
            {ACCESS_LABEL[group.access] || group.access}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" strokeWidth={1.75} /> {group.member_count || 1} membre
            {(group.member_count || 1) === 1 ? "" : "s"}
          </span>
          {members?.length ? (
            <span className="flex items-center gap-1">
              {members.slice(0, 6).map((member, index) => (
                <PersonaAvatar
                  key={`${member.handle}-${index}`}
                  identity={{ kind: member.persona_kind, handle: member.handle, name: member.handle, avatar: member.avatar }}
                  size="sm"
                  className="-ml-2 first:ml-0"
                />
              ))}
            </span>
          ) : null}
        </div>

        {group.rules ? (
          <div className="mt-3 rounded-xl border border-border bg-secondary/30 p-3">
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} /> Règles du coin
            </p>
            <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{group.rules}</p>
          </div>
        ) : null}

        <div className="mt-3 flex items-center gap-2">
          {active ? (
            <button
              type="button"
              disabled={leave.isPending}
              onClick={() => leave.mutate()}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold text-muted-foreground disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} /> Quitter
            </button>
          ) : membership === "pending" ? (
            <span className="text-xs text-amber-300">Demande en attente de l’admin du coin.</span>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {locked || group.access === "private" ? (
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value.trim())}
                  placeholder="Code d’invitation"
                  className="h-9 w-40 rounded-lg border border-border bg-background px-2 text-xs outline-none focus:border-ember"
                />
              ) : null}
              <button
                type="button"
                disabled={join.isPending}
                onClick={() => join.mutate()}
                className="h-9 rounded-lg bg-ember px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              >
                {group.access === "public" ? "Rejoindre le coin" : group.access === "private" ? "Entrer" : "Demander à rejoindre"}
              </button>
            </div>
          )}
        </div>
      </div>

      {canModerate ? (
        <GroupAdminPanel
          group={group}
          role={role}
          pending={pending}
          members={members}
          inviteCode={inviteCode}
          onChanged={() => roomQuery.refetch()}
        />
      ) : null}
    </>
  );

  // Membre : discussion plein écran façon WhatsApp ; les infos du coin s'ouvrent en touchant le titre.
  if (active && conversationId) {
    return (
      <>
        <GroupChat
          group={group}
          conversationId={conversationId}
          members={members || []}
          identity={identity}
          onOpenInfo={() => setInfoOpen(true)}
          menuItems={[{ label: "Infos du coin", onClick: () => setInfoOpen(true) }]}
        />
        <ResponsiveSheet open={infoOpen} onOpenChange={setInfoOpen} title={group.name} className="max-w-lg">
          <div className="space-y-4">
            {info}
            <div className="flex justify-end">
              <ShareLinkButton type="group" id={groupId} />
            </div>
          </div>
        </ResponsiveSheet>
      </>
    );
  }

  return (
    <div className="pb-6 sm:px-2">
      <div className="flex items-center gap-2 px-4 pb-3 pt-4 sm:px-0">
        <Link to="/coins" aria-label="Retour" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-secondary">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-heading text-lg font-semibold">{group.name}</h1>
        <ShareLinkButton type="group" id={groupId} />
      </div>
      <div className="mx-4 space-y-4 sm:mx-0">
        {info}
        <div className="rounded-2xl border border-dashed border-border bg-card/40 px-6 py-10 text-center">
          <p className="font-heading text-sm font-semibold">La conversation est réservée aux membres</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {membership === "pending"
              ? "Ton accès sera ouvert dès que l’admin du coin valide."
              : locked
                ? "Ce coin est privé : entre le code d’invitation reçu pour le rejoindre."
                : "Rejoins le coin pour lire et écrire."}
          </p>
        </div>
      </div>
    </div>
  );
}
