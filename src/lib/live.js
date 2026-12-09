import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

// Mises à jour en direct : le serveur envoie un signal SANS contenu (type + identifiant) à chaque changement ;
// on recharge alors uniquement les écrans concernés. Si le temps réel est indisponible, un rafraîchissement
// périodique, au retour sur l'application et à la reconnexion prend le relais.

// Fil d'actualité : si la personne a fait défiler vers le bas, on ne recharge pas sous ses doigts (la page sauterait) ;
// on signale « nouveaux bois » et elle choisit de remonter.
export const feedGate = { frozen: false, pending: false, listeners: new Set() };
const notify = () => feedGate.listeners.forEach((fn) => fn(feedGate.pending));
export function setFeedFrozen(frozen) {
  feedGate.frozen = frozen;
  if (!frozen && feedGate.pending) {
    feedGate.pending = false;
    notify();
  }
}
export function clearFeedPending() {
  feedGate.pending = false;
  notify();
}

const DEBOUNCE_MS = 500;
const FALLBACK_MS = 45_000;

function keysFor(signal) {
  const { t, id, pid } = signal || {};
  const keys = [["counts"], ["notifications"]];
  if (t === "post") keys.push(["feed"], ["post", id], ["mine"], ["tagged"], ["favorites"]);
  if (t === "comment") keys.push(["comments", pid], ["post", pid], ["feed"]);
  if (t === "message") keys.push(["chat", pid], ["conversation", pid], ["coin"], ["coins"], ["unread-messages"]);
  if (t === "tribunal") keys.push(["tribunaux"], ["tribunal", id]);
  if (t === "argument") keys.push(["tribunal", pid], ["tribunaux"]);
  return keys;
}

export function useLiveUpdates(enabled) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return undefined;
    const pending = new Map();
    let timer = null;
    const flush = () => {
      timer = null;
      for (const key of pending.values()) {
        if (key[0] === "feed" && feedGate.frozen) {
          feedGate.pending = true;
          notify();
          continue;
        }
        queryClient.invalidateQueries({ queryKey: key });
      }
      pending.clear();
    };
    const queue = (keys) => {
      for (const key of keys) pending.set(JSON.stringify(key), key);
      if (!timer) timer = setTimeout(flush, DEBOUNCE_MS);
    };

    const channel = supabase
      .channel("bois:live")
      .on("broadcast", { event: "change" }, ({ payload }) => queue(keysFor(payload)))
      .subscribe();

    const everything = () => queue([["feed"], ["post"], ["comments"], ["conversation"], ["coin"], ["coins"], ["chat"], ["unread-messages"], ["tribunal"], ["tribunaux"], ["counts"], ["notifications"]]);
    const onVisible = () => document.visibilityState === "visible" && everything();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", everything);
    window.addEventListener("focus", everything);
    const poll = setInterval(() => document.visibilityState === "visible" && everything(), FALLBACK_MS);

    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", everything);
      window.removeEventListener("focus", everything);
      supabase.removeChannel(channel);
    };
  }, [enabled, queryClient]);
}
