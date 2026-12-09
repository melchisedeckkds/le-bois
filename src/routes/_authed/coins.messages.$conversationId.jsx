import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import ChatBox from "@/components/coins/ChatBox";
import { useIdentity } from "@/lib/useIdentity";
import { getConversation, respondDirect, sendDirectMessage } from "@/lib/fn/messages";

export const Route = createFileRoute("/_authed/coins/messages/$conversationId")({
  component: ConversationPage,
  head: () => ({ meta: [{ title: "Message — LE BOIS" }] }),
});

function ConversationPage() {
  const { conversationId } = Route.useParams();
  const queryClient = useQueryClient();
  const { profile } = useIdentity();
  const query = useQuery({
    queryKey: ["conversation", conversationId],
    queryFn: () => getConversation({ data: { conversationId, noMessages: true } }),
    refetchInterval: 15000,
  });

  const respond = useMutation({
    mutationFn: (action) => respondDirect({ data: { conversationId, action } }),
    onSuccess: () => {
      query.refetch();
      queryClient.invalidateQueries({ queryKey: ["coins"] });
    },
    onError: (error) => toast.error(error?.message || "Action impossible."),
  });

  if (query.isLoading) return <div className="m-4 h-40 animate-pulse rounded-2xl bg-card/40" />;
  if (query.isError) {
    return (
      <div className="p-6 text-center text-sm text-muted-foreground">
        {query.error?.message || "Conversation introuvable."}{" "}
        <Link to="/coins" className="underline">Retour</Link>
      </div>
    );
  }

  const { conversation, myStatus, otherStatus } = query.data;
  const pending = myStatus === "pending";
  const blocked = myStatus === "blocked";
  const me = { kind: "chill", handle: profile?.chill_handle || "", avatar: profile?.avatar_url || "" };

  const banner = pending ? (
    <div className="mx-3 mt-2 rounded-2xl border border-ember/30 bg-ember/5 p-4">
      <p className="text-sm">@{conversation.title} veut t’écrire. Accepte pour répondre.</p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => respond.mutate("accept")}
          className="h-9 rounded-lg bg-ember px-4 text-sm font-semibold text-primary-foreground">Accepter</button>
        <button type="button" onClick={() => respond.mutate("decline")}
          className="h-9 rounded-lg border border-border px-4 text-sm">Refuser</button>
        <button type="button" onClick={() => respond.mutate("block")}
          className="h-9 rounded-lg border border-border px-4 text-sm text-destructive">Bloquer</button>
      </div>
    </div>
  ) : null;

  return (
    <ChatBox
      conversationId={conversationId}
      kind="direct"
      me={me}
      title={`@${conversation.title}`}
      subtitle="Message direct · identités Chill"
      menuItems={pending ? [] : [{ label: blocked ? "Débloquer" : "Bloquer", danger: !blocked, onClick: () => respond.mutate(blocked ? "unblock" : "block") }]}
      banner={banner}
      emptyText="Aucun message. Dis bonjour."
      placeholder="Message"
      label={otherStatus === "pending" ? "En attente de son acceptation" : undefined}
      disabled={pending || blocked}
      disabledText={blocked ? "Tu as bloqué cette personne." : "Accepte la demande pour répondre."}
      onSend={({ body, replyTo }) => sendDirectMessage({ data: { conversationId, body, replyTo } })}
    />
  );
}
