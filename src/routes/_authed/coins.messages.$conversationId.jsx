import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import ChatBox from "@/components/coins/ChatBox";
import { getConversation, respondDirect, sendDirectMessage } from "@/lib/fn/messages";

export const Route = createFileRoute("/_authed/coins/messages/$conversationId")({
  component: ConversationPage,
  head: () => ({ meta: [{ title: "Message — LE BOIS" }] }),
});

function ConversationPage() {
  const { conversationId } = Route.useParams();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["conversation", conversationId],
    queryFn: () => getConversation({ data: { conversationId } }),
    refetchInterval: 5000,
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

  const { conversation, myStatus, otherStatus, messages } = query.data;
  const pending = myStatus === "pending";
  const blocked = myStatus === "blocked";

  return (
    <div className="sm:px-2">
      <header className="flex items-center gap-3 px-4 pb-3 pt-5 sm:px-2">
        <Link to="/coins" aria-label="Retour" className="grid h-9 w-9 place-items-center rounded-lg border border-border">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading text-lg font-bold">@{conversation.title}</h1>
          <p className="text-[11px] text-muted-foreground">Message direct · identités Chill</p>
        </div>
        {!pending ? (
          <button
            type="button"
            className="text-xs text-muted-foreground underline"
            onClick={() => respond.mutate(blocked ? "unblock" : "block")}
          >
            {blocked ? "Débloquer" : "Bloquer"}
          </button>
        ) : null}
      </header>

      {pending ? (
        <div className="mx-4 mb-3 rounded-2xl border border-ember/30 bg-ember/5 p-4 sm:mx-0">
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
      ) : null}

      <div className="mx-4 sm:mx-0">
        <ChatBox
          messages={messages}
          emptyText="Aucun message. Dis bonjour."
          placeholder="Ton message…"
          label={otherStatus === "pending" ? "En attente de son acceptation" : undefined}
          disabled={pending || blocked}
          disabledText={blocked ? "Tu as bloqué cette personne." : "Accepte la demande pour répondre."}
          onSend={(body) => sendDirectMessage({ data: { conversationId, body } })}
          onSent={() => query.refetch()}
        />
      </div>
    </div>
  );
}
