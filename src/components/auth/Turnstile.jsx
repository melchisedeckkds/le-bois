import { useEffect, useRef, useState } from "react";
import { TURNSTILE_SITE_KEY } from "@/lib/boisAuth";

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading;
function load() {
  if (window.turnstile) return Promise.resolve();
  loading ||= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.onload = resolve;
    s.onerror = () => { loading = null; s.remove(); reject(new Error("turnstile")); };
    document.head.appendChild(s);
  });
  return loading;
}

/**
 * Vérification anti-robot discrète. Un jeton ne sert qu'une fois : changer `resetKey` après chaque envoi.
 * Si le script ne se charge pas, on propose de réessayer. Le mode de secours serveur (limites strictes, sans jeton)
 * ne s'active que si la vérification Cloudflare échoue côté serveur, ou avec le secret CAPTCHA_MODE=degraded.
 */
export function Turnstile({ action, onToken, resetKey = 0 }) {
  const box = useRef(null);
  const [problem, setProblem] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return undefined;
    let widget;
    let alive = true;
    onToken("");
    setProblem("");
    load().then(() => {
      if (!alive || !box.current) return;
      widget = window.turnstile.render(box.current, {
        sitekey: TURNSTILE_SITE_KEY,
        action,
        appearance: "always",
        size: "flexible",
        language: "fr",
        theme: "auto",
        callback: (token) => { setProblem(""); onToken(token); },
        "expired-callback": () => { onToken(""); setProblem("La vérification a expiré, elle se relance."); },
        "error-callback": () => { onToken(""); setProblem("La vérification anti-robot ne répond pas."); },
      });
    }).catch(() => alive && setProblem("La vérification anti-robot ne se charge pas (réseau ou bloqueur de publicité)."));
    return () => {
      alive = false;
      if (widget !== undefined) window.turnstile?.remove(widget);
    };
  }, [action, resetKey, onToken, retry]);

  if (!TURNSTILE_SITE_KEY) return null;
  return (
    <div>
      <div ref={box} />
      {problem && (
        <p role="status" className="text-xs text-muted-foreground">
          {problem}{" "}
          <button type="button" className="underline" onClick={() => setRetry((n) => n + 1)}>Réessayer</button>
        </p>
      )}
    </div>
  );
}
