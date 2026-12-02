import ChatBox from "@/components/coins/ChatBox";
import { sendGroupMessage } from "@/lib/fn/messages";

export default function GroupChat({ groupId, messages = [], identity, onSent }) {
  return (
    <ChatBox
      messages={messages}
      emptyText="Personne n’a encore parlé. Ouvre le coin."
      placeholder="Un mot pour le coin…"
      label={`Tu écris en ${identity.kind === "mesquin" ? `Mesquin · ${identity.handle}` : `Chill · @${identity.handle}`}`}
      onSend={(body) => sendGroupMessage({ data: { groupId, body, identity: identity.kind } })}
      onSent={onSent}
    />
  );
}
