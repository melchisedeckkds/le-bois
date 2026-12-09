import ChatBox from "@/components/coins/ChatBox";
import { sendGroupMessage } from "@/lib/fn/messages";

/** Discussion d'un coin (membre actif). */
export default function GroupChat({ group, conversationId, members = [], identity, onOpenInfo, menuItems }) {
  return (
    <ChatBox
      conversationId={conversationId}
      kind="group"
      me={identity}
      title={group.name}
      subtitle={`${group.member_count || 1} membre${(group.member_count || 1) === 1 ? "" : "s"} · touche pour les infos`}
      onTitleClick={onOpenInfo}
      menuItems={menuItems}
      members={members}
      emptyText="Personne n’a encore parlé. Ouvre le coin."
      placeholder="Un mot pour le coin…"
      label={`Tu écris en ${identity.kind === "mesquin" ? `Mesquin · ${identity.handle}` : `Chill · @${identity.handle}`}`}
      onSend={({ body, replyTo }) => sendGroupMessage({ data: { groupId: group.id, body, replyTo, identity: identity.kind } })}
    />
  );
}
