import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { chatMessages, chatOpen, chatRead } from "@/lib/fn/messages";

const time = (m) => new Date(m.created_date).getTime();
const sortItems = (list) =>
  list.sort((a, b) => time(a) - time(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** Fusionne des messages du serveur dans la liste locale (par identifiant), sans rien perdre des pages déjà chargées. */
function mergeServer(items, incoming, { replaceRange }) {
  const map = new Map(items.map((m) => [m.id, m]));
  if (replaceRange && incoming.length) {
    // un message présent localement dans l'intervalle de la fenêtre reçue mais absent du serveur n'existe plus
    const floor = time(incoming[0]);
    const keep = new Set(incoming.map((m) => m.id));
    for (const [id, m] of map) {
      if (!String(id).startsWith("tmp-") && time(m) >= floor && !keep.has(id)) map.delete(id);
    }
  }
  for (const m of incoming) map.set(m.id, m);
  // un message « en cours d'envoi » déjà revenu du serveur n'est plus affiché en double
  const real = [...map.values()].filter((m) => !String(m.id).startsWith("tmp-"));
  const out = [...map.values()].filter(
    (m) => !String(m.id).startsWith("tmp-") || !real.some((r) => r.mine && r.body === m.body && Math.abs(time(r) - time(m)) < 15000),
  );
  return sortItems(out);
}

/**
 * État d'une discussion (coin ou message direct) :
 *  - ouverture sur le dernier message lu (premier non lu), conservé pendant toute la visite ;
 *  - rafraîchissement par signal en direct + toutes les 8 s ;
 *  - pages de messages plus anciens ;
 *  - envoi instantané (le message apparaît tout de suite, puis est confirmé).
 */
export function useChat({ conversationId, enabled = true }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState({
    ready: false,
    error: null,
    items: [],
    hasMore: false,
    initialUnread: { id: null, count: 0 },
    otherReadAt: null,
    muted: false,
  });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingRef = useRef(false);

  // ── ouverture
  useEffect(() => {
    if (!enabled || !conversationId) return undefined;
    let alive = true;
    setState((s) => ({ ...s, ready: false, error: null, items: [] }));
    chatOpen({ data: { conversationId } })
      .then((r) => {
        if (!alive) return;
        setState({
          ready: true,
          error: null,
          items: sortItems([...(r.messages || [])]),
          hasMore: Boolean(r.hasMore),
          initialUnread: { id: r.firstUnreadId || null, count: r.unreadCount || 0 },
          otherReadAt: r.otherReadAt || null,
          muted: Boolean(r.muted),
        });
      })
      .catch((error) => alive && setState((s) => ({ ...s, ready: true, error })));
    return () => {
      alive = false;
    };
  }, [conversationId, enabled]);

  // ── rafraîchissement (signal en direct → invalidation de ["chat", id])
  const latest = useQuery({
    queryKey: ["chat", conversationId, "latest"],
    queryFn: () => chatMessages({ data: { conversationId, limit: 60 } }),
    enabled: enabled && state.ready && !state.error && Boolean(conversationId),
    refetchInterval: 8000,
    staleTime: 0,
  });
  useEffect(() => {
    const data = latest.data;
    if (!data) return;
    setState((s) => ({
      ...s,
      items: mergeServer(s.items, data.messages || [], { replaceRange: true }),
      otherReadAt: data.otherReadAt || s.otherReadAt,
    }));
  }, [latest.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── messages plus anciens
  const loadOlder = useCallback(async () => {
    if (loadingRef.current) return null;
    const oldest = state.items.find((m) => !String(m.id).startsWith("tmp-"));
    if (!oldest || !state.hasMore) return null;
    loadingRef.current = true;
    setLoadingOlder(true);
    try {
      const page = await chatMessages({
        data: { conversationId, before: oldest.created_date, beforeId: oldest.id },
      });
      setState((s) => ({
        ...s,
        items: mergeServer(s.items, page.messages || [], { replaceRange: false }),
        hasMore: Boolean(page.hasMore),
      }));
      return page;
    } finally {
      loadingRef.current = false;
      setLoadingOlder(false);
    }
  }, [conversationId, state.items, state.hasMore]);

  // ── lecture : « j'ai lu jusqu'à ce message » (jamais en arrière, au plus une requête toutes les 600 ms)
  const marked = useRef(0);
  const timer = useRef(null);
  const markRead = useCallback(
    (message) => {
      if (!message || String(message.id).startsWith("tmp-")) return;
      const ts = time(message);
      if (ts <= marked.current) return;
      marked.current = ts;
      clearTimeout(timer.current);
      timer.current = setTimeout(async () => {
        if (document.visibilityState !== "visible") return;
        try {
          await chatRead({ data: { conversationId, messageId: message.id } });
          queryClient.invalidateQueries({ queryKey: ["coins"] });
          queryClient.invalidateQueries({ queryKey: ["unread-messages"] });
        } catch { /* sera réessayé au prochain défilement */ marked.current = 0; }
      }, 600);
    },
    [conversationId, queryClient],
  );
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    marked.current = 0;
  }, [conversationId]);

  // ── envoi instantané
  const send = useCallback(
    async ({ body, replyTo, me, request }) => {
      const tmpId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const temp = {
        id: tmpId,
        conversation_id: conversationId,
        body,
        kind: "text",
        author_kind: me.kind,
        author_handle: me.handle,
        author_avatar: me.avatar || "",
        created_date: new Date().toISOString(),
        deleted: false,
        mentions: [],
        mine: true,
        pending: true,
        reply: replyTo
          ? { id: replyTo.id, author_kind: replyTo.author_kind, author_handle: replyTo.author_handle, body: (replyTo.body || "").slice(0, 140), deleted: replyTo.deleted }
          : null,
      };
      setState((s) => ({ ...s, items: sortItems([...s.items, temp]) }));
      try {
        const saved = await request();
        setState((s) => ({
          ...s,
          items: mergeServer(s.items.filter((m) => m.id !== tmpId), [saved], { replaceRange: false }),
        }));
        queryClient.invalidateQueries({ queryKey: ["coins"] });
        queryClient.invalidateQueries({ queryKey: ["unread-messages"] });
        return saved;
      } catch (error) {
        setState((s) => ({ ...s, items: s.items.filter((m) => m.id !== tmpId) }));
        throw error;
      }
    },
    [conversationId, queryClient],
  );

  const patchItem = useCallback((id, patch) => {
    setState((s) => ({ ...s, items: s.items.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
  }, []);
  const setMuted = useCallback((muted) => setState((s) => ({ ...s, muted })), []);

  return { ...state, loadingOlder, loadOlder, markRead, send, patchItem, setMuted };
}
