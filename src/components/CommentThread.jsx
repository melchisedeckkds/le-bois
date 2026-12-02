import { Flag } from "lucide-react";
import { BucheBadge } from "@/components/Mentions";
import PersonaAvatar from "@/components/PersonaAvatar";

function CommentNode({ comment, depth, all, onReply, onReport, mentions }) {
  const identity = {
    kind: comment.author_kind,
    handle: comment.author_handle,
    name: comment.author_name || comment.author_handle,
    avatar: comment.author_avatar,
  };
  const replies = all.filter((row) => row.parent_id === comment.id);

  return (
    <li className={depth > 0 ? "ml-4 border-l border-border pl-3 sm:ml-6" : ""}>
      <div className="flex items-start gap-2.5">
        <PersonaAvatar identity={identity} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {comment.author_kind === "chill" && mentions.includes(comment.author_handle) ? <BucheBadge title="Personne taguée : droit de réponse" /> : null}
            <span className="truncate text-xs font-semibold">{identity.name}</span>
            <span className="truncate text-[11px] text-muted-foreground">
              {comment.author_kind === "mesquin" ? comment.author_handle : `@${comment.author_handle}`}
            </span>
          </div>
          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed">{comment.body}</p>
          <div className="mt-1 flex items-center gap-3 text-[11px] text-muted-foreground">
            {depth < 3 ? (
              <button type="button" onClick={() => onReply(comment)} className="hover:text-foreground">
                Répondre
              </button>
            ) : null}
            <button type="button" onClick={() => onReport(comment)} className="hover:text-foreground">
              <Flag className="mr-1 inline h-3 w-3" /> Signaler
            </button>
          </div>
        </div>
      </div>
      {replies.length ? (
        <ul className="mt-3 space-y-3">
          {replies.map((reply) => (
            <CommentNode
              key={reply.id}
              comment={reply}
              depth={depth + 1}
              all={all}
              onReply={onReply}
              onReport={onReport}
              mentions={mentions}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export default function CommentThread({ comments = [], onReply, onReport, mentions = [] }) {
  const roots = comments.filter((row) => !row.parent_id);
  if (!roots.length) {
    return <p className="py-4 text-sm text-muted-foreground">Aucun commentaire. Ouvre la discussion.</p>;
  }
  return (
    <ul className="space-y-4">
      {roots.map((comment) => (
        <CommentNode
          key={comment.id}
          comment={comment}
          depth={0}
          all={comments}
          onReply={onReply}
          onReport={onReport}
          mentions={mentions}
        />
      ))}
    </ul>
  );
}
