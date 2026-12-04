// Réglages « application native » : zoom bloqué, hauteur réelle du clavier, haptique.

export function initAppFeel() {
  if (typeof window === "undefined") return;

  // Safari iOS ignore user-scalable=no : on bloque le pincement et le double-tap pour zoomer.
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  }
  document.addEventListener(
    "touchmove",
    (event) => {
      if (event.touches.length > 1) event.preventDefault();
    },
    { passive: false },
  );
  let lastTouchEnd = 0;
  document.addEventListener(
    "touchend",
    (event) => {
      const now = Date.now();
      if (now - lastTouchEnd < 350 && event.target instanceof Element && !event.target.closest("input, textarea")) {
        event.preventDefault();
      }
      lastTouchEnd = now;
    },
    { passive: false },
  );
  // Ctrl + molette (zoom du navigateur sur ordinateur)
  window.addEventListener("wheel", (event) => event.ctrlKey && event.preventDefault(), { passive: false });
  // Pas de menu « enregistrer l'image » au appui long sur une image
  document.addEventListener("contextmenu", (event) => {
    if (event.target instanceof HTMLImageElement) event.preventDefault();
  });

  // Hauteur et position réelles de la zone visible (clavier ouvert) : les fenêtres de saisie s'y calent.
  const vv = window.visualViewport;
  const root = document.documentElement;
  const sync = () => {
    root.style.setProperty("--vvh", `${vv ? vv.height : window.innerHeight}px`);
    root.style.setProperty("--vvt", `${vv ? vv.offsetTop : 0}px`);
  };
  sync();
  vv?.addEventListener("resize", sync);
  vv?.addEventListener("scroll", sync);
  window.addEventListener("orientationchange", sync);
}

/** Petite vibration (Android) pour les gestes : réaction, vote, publication. */
export function haptic(ms = 12) {
  try {
    navigator.vibrate?.(ms);
  } catch { /* non supporté */ }
}
