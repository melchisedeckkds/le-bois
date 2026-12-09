import { memo, useRef } from "react";
import { format } from "date-fns";
import { Check, CheckCheck, ChevronDown, Clock, CornerUpLeft } from "lucide-react";
import PersonaAvatar from "@/components/PersonaAvatar";
import { haptic } from "@/lib/appFeel";

const labelOf = (kind, handle) => (kind === "mesquin" ? handle : `@${handle}`);

// couleur stable par pseudo (comme les noms colorés de WhatsApp)
function colorOf(handle = "") {
  let h = 0;
  for (let i = 0; i < handle.length; i++) h = (h * 31 + handle.charCodeAt(i)) % 360;
  return `hsl(${h} 65% 66%)`;
}

/** Texte du message : les @pseudo réellement tagués sont mis en valeur. */
function Body({ text, mentions = [] }) {
  if (!mentions.length) return text;
  const set = new Set(mentions.map((m) => m.toLowerCase()));
  return text.split(/(@[A-Za-z0-9_]{3,20})/g).map((part, i) =>
    part.startsWith("@") && set.has(part.slice(1).toLowerCase()) ? (
      <span key={i} className="font-semibold text-ember">{part}</span>
    ) : (
      part
    ),
  );
}

const SWIPE = 56;

function MessageRow({
  message: m,
  showName,
  showAvatar,
  isGroup,
  tickState,
  flash,
  onReply,
  onActions,
  onJumpTo,
}) {
  const bubbleRef = useRef(null);
  const iconRef = useRef(null);
  const touch = useRef(null);
  const deleted = m.deleted;

  // ── geste : glisser vers la droite = répondre ; appui long = actions
  const onTouchStart = (e) => {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY, dx: 0, locked: false, cancelled: false, long: false };
    touch.current.timer = setTimeout(() => {
      if (touch.current && !touch.current.locked && !touch.current.cancelled) {
        touch.current.long = true;
        haptic(20);
        onActions(m);
      }
    }, 480);
  };
  const onTouchMove = (e) => {
    const s = touch.current;
    if (!s || s.cancelled) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (!s.locked && (Math.abs(dy) > 10 || (dx < -10))) {
      s.cancelled = true;
      clearTimeout(s.timer);
      return;
    }
    if (Math.abs(dx) > 10) {
      s.locked = true;
      clearTimeout(s.timer);
    }
    if (s.locked && !deleted) {
      s.dx = Math.max(0, Math.min(dx, 84));
      if (bubbleRef.current) bubbleRef.current.style.transform = `translateX(${s.dx}px)`;
      if (iconRef.current) iconRef.current.style.opacity = String(Math.min(1, s.dx / SWIPE));
    }
  };
  const onTouchEnd = () => {
    const s = touch.current;
    touch.current = null;
    if (!s) return;
    clearTimeout(s.timer);
    if (bubbleRef.current) bubbleRef.current.style.transform = "";
    if (iconRef.current) iconRef.current.style.opacity = "0";
    if (s.locked && s.dx >= SWIPE && !deleted) {
      haptic(15);
      onReply(m);
    }
  };

  const who = { kind: m.author_kind, handle: m.author_handle, name: m.author_handle, avatar: m.author_avatar };
  const mine = m.mine;

  return (
    <div
      data-mid={m.id}
      data-mine={mine ? "1" : "0"}
      className={`relative flex items-end gap-2 ${mine ? "flex-row-reverse" : ""} ${showName ? "mt-2.5" : "mt-0.5"}`}
    >
      <span ref={iconRef} className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 opacity-0" aria-hidden="true">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-secondary text-muted-foreground">
          <CornerUpLeft className="h-4 w-4" />
        </span>
      </span>

      {isGroup && !mine ? (
        <span className="w-8 shrink-0 self-start">{showAvatar ? <PersonaAvatar identity={who} size="sm" /> : null}</span>
      ) : null}

      <div
        ref={bubbleRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onContextMenu={(e) => {
          e.preventDefault();
          onActions(m);
        }}
        className={`group relative min-w-0 max-w-[82%] rounded-2xl px-2.5 pb-1 pt-1.5 transition-shadow sm:max-w-[70%] ${
          mine ? "rounded-br-md bg-ember/20" : "rounded-bl-md bg-secondary/70"
        } ${flash ? "chat-flash" : ""} ${m.pending ? "opacity-70" : ""}`}
        style={{ touchAction: "pan-y" }}
      >
        {!deleted ? (
          <button
            type="button"
            aria-label="Actions du message"
            onClick={() => onActions(m)}
            className="absolute right-1 top-1 hidden h-6 w-6 place-items-center rounded-full bg-background/60 text-muted-foreground group-hover:grid"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        ) : null}

        {isGroup && !mine && showName ? (
          <p className="mb-0.5 truncate pr-5 text-xs font-semibold" style={{ color: colorOf(m.author_handle) }}>
            {labelOf(m.author_kind, m.author_handle)}
          </p>
        ) : null}

        {m.reply ? (
          <button
            type="button"
            onClick={() => onJumpTo(m.reply.id)}
            className="mb-1 block w-full rounded-lg border-l-4 bg-background/40 px-2 py-1 text-left"
            style={{ borderColor: colorOf(m.reply.author_handle) }}
          >
            <span className="block truncate text-xs font-semibold" style={{ color: colorOf(m.reply.author_handle) }}>
              {labelOf(m.reply.author_kind, m.reply.author_handle)}
            </span>
            <span className={`line-clamp-2 break-words text-xs text-muted-foreground ${m.reply.deleted ? "italic" : ""}`}>
              {m.reply.deleted ? "Ce message a été supprimé" : m.reply.body}
            </span>
          </button>
        ) : null}

        {deleted ? (
          <p className="pr-12 text-sm italic text-muted-foreground">Ce message a été supprimé</p>
        ) : (
          <p className="select-text whitespace-pre-wrap break-words pr-12 text-[15px] leading-snug">
            <Body text={m.body} mentions={m.mentions} />
          </p>
        )}

        <span className="float-right -mt-3 ml-2 flex items-center gap-1 text-[10px] leading-none text-muted-foreground">
          {format(new Date(m.created_date), "HH:mm")}
          {mine && tickState ? (
            tickState === "sending" ? (
              <Clock className="h-3 w-3" />
            ) : tickState === "read" ? (
              <CheckCheck className="h-3.5 w-3.5 text-sky-400" aria-label="Lu" />
            ) : (
              <Check className="h-3.5 w-3.5" aria-label="Envoyé" />
            )
          ) : null}
        </span>
      </div>
    </div>
  );
}

export default memo(MessageRow);
