import { useEffect } from "react";

let locks = 0;
let savedY = 0;

/**
 * Fige la page derrière une fenêtre ouverte (iPhone compris). Sans cela, faire défiler le contenu d'une fenêtre
 * fait aussi glisser la page dessous, et la fenêtre « bouge » : on fixe le corps de la page à sa position et on la
 * restitue à la fermeture. Compteur : plusieurs fenêtres empilées ne se gênent pas.
 */
export function useScrollLock(active) {
  useEffect(() => {
    if (!active || typeof document === "undefined") return undefined;
    const body = document.body;
    if (locks === 0) {
      savedY = window.scrollY;
      body.style.position = "fixed";
      body.style.top = `-${savedY}px`;
      body.style.left = "0";
      body.style.right = "0";
      body.style.width = "100%";
      body.style.overflow = "hidden";
    }
    locks += 1;
    return () => {
      locks -= 1;
      if (locks === 0) {
        body.style.position = "";
        body.style.top = "";
        body.style.left = "";
        body.style.right = "";
        body.style.width = "";
        body.style.overflow = "";
        window.scrollTo(0, savedY);
      }
    };
  }, [active]);
}
