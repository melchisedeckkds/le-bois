import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, isToday, isYesterday } from "date-fns";
import { fr } from "date-fns/locale";
import { ArrowDown, ArrowLeft, Bell, BellOff, CornerUpLeft, MoreVertical, Send, X } from "lucide-react";
import { toast } from "sonner";
import MessageActions from "@/components/coins/MessageActions";
import MessageRow from "@/components/coins/MessageRow";
import { useChat } from "@/components/coins/useChat";
import ReportDialog from "@/components/ReportDialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useScrollLock } from "@/hooks/use-scroll-lock";
import { haptic } from "@/lib/appFeel";
import { chatMute, deleteMessage } from "@/lib/fn/messages";

const dayLabel = (d) => {
  const date = new Date(d);
  if (isToday(date)) return "Aujourd’hui";
  if (isYesterday(date)) return "Hier";
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return format(date, sameYear ? "EEEE d MMMM" : "d MMMM yyyy", { locale: fr });
};
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

/**
 * Discussion façon WhatsApp, partagée par les coins et les messages directs :
 * ouverture au premier message non lu, séparateur « N messages non lus », bouton ↓ avec le nombre de nouveaux
 * messages, lecture automatique de ce qui est réellement vu, réponse par glissement, tags @pseudo, coches (direct).
 */
export default function ChatBox({
  conversationId,
  kind = "group",
  me,
  title,
  subtitle,
  backTo = "/coins",
  onTitleClick,
  menuItems = [],
  members = [],
  banner,
  onSend,
  label,
  placeholder = "Message",
  emptyText = "Aucun message pour l’instant.",
  disabled = false,
  disabledText = "",
}) {
  const queryClient = useQueryClient();
  const chat = useChat({ conversationId });
  const { items, ready, error, hasMore, loadingOlder, initialUnread, otherReadAt, muted } = chat;
  const isGroup = kind === "group";

  useScrollLock(true);
  useEffect(() => {
    document.documentElement.classList.add("chat-open");
    return () => document.documentElement.classList.remove("chat-open");
  }, []);

  const listRef = useRef(null);
  const atBottom = useRef(true);
  const anchor = useRef(null);
  const firstPaint = useRef(true);
  const lastId = useRef(null);
  const [fab, setFab] = useState({ show: false, count: 0 });
  const [replyTo, setReplyTo] = useState(null);
  const [actions, setActions] = useState(null);
  const [reporting, setReporting] = useState(null);
  const [flash, setFlash] = useState(null);

  // ── visibilité : ce qui est vu est lu ; ce qui est sous l'écran alimente le compteur du bouton ↓
  const refresh = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    atBottom.current = dist < 70;
    const bottom = el.scrollTop + el.clientHeight;
    let seen = null;
    let unseen = 0;
    el.querySelectorAll("[data-mid]").forEach((node) => {
      const visible = node.offsetTop + node.offsetHeight * 0.5 <= bottom;
      if (visible) seen = node.dataset.mid;
      else if (node.dataset.mine !== "1") unseen += 1;
    });
    setFab((prev) => (prev.show === dist >= 140 && prev.count === unseen ? prev : { show: dist >= 140, count: unseen }));
    if (seen && document.visibilityState === "visible") {
      const msg = chat.items.find((m) => m.id === seen);
      if (msg && !msg.mine) chat.markRead(msg);
      else if (msg) chat.markRead(msg);
    }
  }, [chat]);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  // ── premier affichage : sur le premier non lu, sinon en bas
  useLayoutEffect(() => {
    if (!ready || !firstPaint.current) return;
    firstPaint.current = false;
    const el = listRef.current;
    if (!el) return;
    const divider = el.querySelector("[data-divider]");
    if (divider) el.scrollTop = Math.max(0, divider.offsetTop - 12);
    else el.scrollTop = el.scrollHeight;
    lastId.current = items[items.length - 1]?.id || null;
    requestAnimationFrame(refresh);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── changements de la liste : pages anciennes (position conservée) ou nouveaux messages
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || firstPaint.current) return;
    if (anchor.current) {
      el.scrollTop = el.scrollHeight - anchor.current.h + anchor.current.t;
      anchor.current = null;
    } else {
      const last = items[items.length - 1];
      if (last && last.id !== lastId.current) {
        if (last.mine || atBottom.current) scrollToBottom(!last.mine);
        lastId.current = last.id;
      }
    }
    requestAnimationFrame(refresh);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    refresh();
    if (el.scrollTop < 140 && hasMore && !loadingOlder) {
      anchor.current = { h: el.scrollHeight, t: el.scrollTop };
      chat.loadOlder().then((page) => {
        if (!page) anchor.current = null;
      });
    }
  };

  // ── retrouver un message cité (charge des pages plus anciennes si besoin)
  const jumpTo = useCallback(
    async (id) => {
      const find = () => listRef.current?.querySelector(`[data-mid="${id}"]`);
      let node = find();
      for (let i = 0; !node && i < 4; i++) {
        const el = listRef.current;
        if (!el) return;
        anchor.current = { h: el.scrollHeight, t: el.scrollTop };
        const page = await chat.loadOlder();
        if (!page) break;
        await new Promise((r) => setTimeout(r, 60));
        node = find();
      }
      if (!node) {
        toast("Ce message est trop ancien pour être affiché ici.");
        return;
      }
      node.scrollIntoView({ block: "center", behavior: "smooth" });
      setFlash(id);
      setTimeout(() => setFlash(null), 1400);
    },
    [chat],
  );

  // ── actions
  const doReply = useCallback((m) => setReplyTo(m), []);
  const doActions = useCallback((m) => setActions(m), []);
  const remove = useMutation({
    mutationFn: (m) => deleteMessage({ data: { messageId: m.id } }),
    onSuccess: (_, m) => {
      chat.patchItem(m.id, { deleted: true, body: "", mentions: [] });
      queryClient.invalidateQueries({ queryKey: ["coins"] });
    },
    onError: (e) => toast.error(e?.message || "Suppression impossible."),
  });
  const mute = useMutation({
    mutationFn: () => chatMute({ data: { conversationId, muted: !muted } }),
    onSuccess: (r) => {
      chat.setMuted(r.muted);
      queryClient.invalidateQueries({ queryKey: ["coins"] });
      queryClient.invalidateQueries({ queryKey: ["unread-messages"] });
      toast.success(r.muted ? "Notifications coupées pour cette discussion." : "Notifications réactivées.");
    },
    onError: (e) => toast.error(e?.message || "Action impossible."),
  });

  // ── lignes (séparateurs de jour, « N messages non lus », regroupement par auteur)
  const rows = useMemo(() => {
    const out = [];
    let prev = null;
    for (const m of items) {
      const newDay = !prev || !sameDay(prev.created_date, m.created_date);
      if (newDay) out.push({ type: "day", key: `d-${m.id}`, text: dayLabel(m.created_date) });
      const divider = initialUnread.id && m.id === initialUnread.id;
      if (divider) {
        out.push({ type: "unread", key: "unread", count: initialUnread.count });
      }
      const sameAuthor = prev && prev.author_handle === m.author_handle && prev.author_kind === m.author_kind;
      const close = prev && new Date(m.created_date) - new Date(prev.created_date) < 5 * 60 * 1000;
      const grouped = !newDay && !divider && sameAuthor && close && !prev.deleted === !m.deleted;
      out.push({ type: "msg", key: m.id, m, first: !grouped });
      prev = m;
    }
    return out;
  }, [items, initialUnread]);

  const tickFor = (m) => {
    if (isGroup || !m.mine) return null;
    if (m.pending) return "sending";
    if (otherReadAt && new Date(otherReadAt) >= new Date(m.created_date)) return "read";
    return "sent";
  };

  return (
    <div className="chat-screen">
      {/* ── en-tête */}
      <header className="flex shrink-0 items-center gap-1 border-b border-border bg-background/95 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))]">
        <Link to={backTo} aria-label="Retour" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-secondary">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <button
          type="button"
          onClick={onTitleClick}
          disabled={!onTitleClick}
          className="min-w-0 flex-1 rounded-lg px-1 py-1 text-left disabled:cursor-default"
        >
          <span className="block truncate font-heading text-base font-semibold">{title}</span>
          {subtitle ? <span className="block truncate text-[11px] text-muted-foreground">{subtitle}</span> : null}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Options" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-secondary">
              {muted ? <BellOff className="h-5 w-5 text-muted-foreground" /> : <MoreVertical className="h-5 w-5" />}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => mute.mutate()}>
              {muted ? <Bell className="mr-2 h-4 w-4" /> : <BellOff className="mr-2 h-4 w-4" />}
              {muted ? "Réactiver les notifications" : "Couper les notifications"}
            </DropdownMenuItem>
            {menuItems.map((it) => (
              <DropdownMenuItem key={it.label} onClick={it.onClick} className={it.danger ? "text-destructive" : ""}>
                {it.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {banner}

      {/* ── messages */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={listRef}
          onScroll={onScroll}
          className="chat-list absolute inset-0 overflow-y-auto overscroll-contain px-3 pb-2 pt-2 [-webkit-overflow-scrolling:touch]"
        >
          {!ready ? (
            <div className="space-y-3 pt-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={`h-10 w-2/3 animate-pulse rounded-2xl bg-secondary/40 ${i % 2 ? "ml-auto" : ""}`} />
              ))}
            </div>
          ) : error ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{error.message || "Conversation indisponible."}</p>
          ) : (
            <>
              {hasMore ? (
                <p className="py-2 text-center text-[11px] text-muted-foreground">
                  {loadingOlder ? "Chargement…" : "Messages plus anciens ↑"}
                </p>
              ) : null}
              {!items.length ? <p className="py-10 text-center text-sm text-muted-foreground">{emptyText}</p> : null}
              {rows.map((row) =>
                row.type === "day" ? (
                  <div key={row.key} className="my-3 flex justify-center">
                    <span className="rounded-full bg-secondary/90 px-3 py-1 text-[11px] capitalize text-muted-foreground shadow-sm">
                      {row.text}
                    </span>
                  </div>
                ) : row.type === "unread" ? (
                  <div key={row.key} data-divider className="my-3 flex justify-center">
                    <span className="rounded-full bg-ember/15 px-3 py-1 text-[11px] font-semibold text-ember">
                      {row.count > 99 ? "99+" : row.count} message{row.count > 1 ? "s" : ""} non lu{row.count > 1 ? "s" : ""}
                    </span>
                  </div>
                ) : (
                  <MessageRow
                    key={row.key}
                    message={row.m}
                    showName={row.first}
                    showAvatar={row.first}
                    isGroup={isGroup}
                    tickState={tickFor(row.m)}
                    flash={flash === row.m.id}
                    onReply={doReply}
                    onActions={doActions}
                    onJumpTo={jumpTo}
                  />
                ),
              )}
            </>
          )}
        </div>

        {fab.show ? (
          <button
            type="button"
            aria-label="Aller aux derniers messages"
            onClick={() => {
              haptic();
              scrollToBottom(true);
            }}
            className="absolute bottom-3 right-3 grid h-11 w-11 place-items-center rounded-full border border-border bg-card shadow-lg"
          >
            <ArrowDown className="h-5 w-5" />
            {fab.count > 0 ? (
              <span className="absolute -top-2 right-0 grid h-5 min-w-5 place-items-center rounded-full bg-ember px-1 text-[11px] font-semibold text-primary-foreground">
                {fab.count > 99 ? "99+" : fab.count}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>

      {/* ── saisie */}
      <div className="shrink-0 border-t border-border bg-background" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
        {disabled ? (
          <p className="px-4 py-4 text-center text-sm text-muted-foreground">{disabledText}</p>
        ) : (
          <Composer
            key={conversationId}
            isGroup={isGroup}
            members={members}
            me={me}
            label={label}
            placeholder={placeholder}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            onSend={async (body) => {
              const reply = replyTo;
              setReplyTo(null);
              try {
                await chat.send({
                  body,
                  replyTo: reply,
                  me,
                  request: () => onSend({ body, replyTo: reply?.id }),
                });
              } catch (e) {
                toast.error(e?.message || "Message impossible.");
                setReplyTo(reply);
                return false;
              }
              return true;
            }}
          />
        )}
      </div>

      <MessageActions
        message={actions}
        onClose={() => setActions(null)}
        onReply={doReply}
        onCopy={async (m) => {
          try {
            await navigator.clipboard.writeText(m.body);
            toast.success("Message copié.");
          } catch {
            toast.error("Copie impossible.");
          }
        }}
        onReport={(m) => setReporting(m)}
        onDelete={(m) => {
          if (window.confirm("Supprimer ce message pour tout le monde ?")) remove.mutate(m);
        }}
      />
      {reporting ? (
        <ReportDialog
          open
          onOpenChange={(v) => !v && setReporting(null)}
          targetType="message"
          targetId={reporting.id}
          label={(reporting.body || "").slice(0, 200)}
          handle={reporting.author_handle}
        />
      ) : null}
    </div>
  );
}

/** Zone de saisie : citation, tags @pseudo (coins), champ qui grandit, Entrée = envoyer sur ordinateur. */
function Composer({ isGroup, members, me, label, placeholder, replyTo, onCancelReply, onSend }) {
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (replyTo) ref.current?.focus();
  }, [replyTo]);

  const grow = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  };

  const token = isGroup ? /(?:^|\s)@([A-Za-z0-9_]{0,20})$/.exec(text.slice(0, caret)) : null;
  const suggestions = useMemo(() => {
    if (!token) return [];
    const q = token[1].toLowerCase();
    return members
      .filter((m) => m.handle !== me?.handle && m.handle.toLowerCase().startsWith(q))
      .slice(0, 5);
  }, [token?.[1], members, me?.handle]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (member) => {
    const start = caret - token[1].length - 1;
    const next = `${text.slice(0, start)}@${member.handle} ${text.slice(caret)}`;
    setText(next.slice(0, 1000));
    const pos = start + member.handle.length + 2;
    setCaret(pos);
    setTimeout(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(pos, pos);
    }, 0);
  };

  const submit = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setText("");
    requestAnimationFrame(grow);
    const ok = await onSend(body);
    if (!ok) setText(body);
    setBusy(false);
    ref.current?.focus();
  };

  return (
    <div>
      {suggestions.length ? (
        <ul className="mx-2 mt-2 overflow-hidden rounded-xl border border-border bg-card">
          {suggestions.map((m) => (
            <li key={m.handle}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(m)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-secondary">
                <span className="font-semibold">{m.persona_kind === "mesquin" ? m.handle : `@${m.handle}`}</span>
                <span className="text-[11px] text-muted-foreground">{m.persona_kind === "mesquin" ? "Mesquin" : "Chill"}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {replyTo ? (
        <div className="mx-2 mt-2 flex items-start gap-2 rounded-xl border-l-4 border-ember bg-secondary/60 px-3 py-2">
          <CornerUpLeft className="mt-0.5 h-4 w-4 shrink-0 text-ember" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-ember">
              {replyTo.author_kind === "mesquin" ? replyTo.author_handle : `@${replyTo.author_handle}`}
            </p>
            <p className="line-clamp-1 break-words text-xs text-muted-foreground">{replyTo.deleted ? "Message supprimé" : replyTo.body}</p>
          </div>
          <button type="button" aria-label="Annuler la réponse" onClick={onCancelReply} className="grid h-6 w-6 place-items-center rounded-full hover:bg-background">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {label ? <p className="px-4 pt-2 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</p> : null}
      <div className="flex items-end gap-2 p-2">
        <textarea
          ref={ref}
          value={text}
          rows={1}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value.slice(0, 1000));
            setCaret(e.target.selectionStart ?? e.target.value.length);
            grow();
          }}
          onSelect={(e) => setCaret(e.target.selectionStart ?? 0)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width: 1024px)").matches) {
              e.preventDefault();
              submit();
            }
          }}
          className="max-h-36 min-h-11 flex-1 resize-none rounded-3xl border border-border bg-card px-4 py-2.5 text-base leading-snug outline-none focus:border-ember"
        />
        <button
          type="button"
          disabled={!text.trim() || busy}
          onMouseDown={(e) => e.preventDefault()}
          onClick={submit}
          aria-label="Envoyer"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ember text-primary-foreground disabled:opacity-50"
        >
          <Send className="h-5 w-5" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
