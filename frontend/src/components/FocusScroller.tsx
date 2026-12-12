import { useEffect } from "react";
import { useLocation } from "react-router-dom";

// Ouvre une page « au bon endroit » : le lien d'une notification porte ?focus=<cible>. La cible est
// soit un élément marqué data-focus="<cible>" (un document précis…), soit « section:<id> » (un bloc
// de la page). On attend que le contenu soit chargé, on descend dessus et on le met en évidence.
export default function FocusScroller() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const target = new URLSearchParams(search).get("focus");
    if (!target) return;
    let done = false;
    let attempts = 0;

    const find = (): HTMLElement | null => {
      const exact = Array.from(document.querySelectorAll<HTMLElement>("[data-focus]")).find((el) => el.dataset.focus === target);
      if (exact) return exact;
      if (target.startsWith("section:")) return document.getElementById(target.slice("section:".length));
      return null;
    };

    const timer = window.setInterval(() => {
      attempts += 1;
      const el = find();
      if (el) {
        done = true;
        window.clearInterval(timer);
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("focus-flash");
        window.setTimeout(() => el.classList.remove("focus-flash"), 3200);
      } else if (attempts > 40) {
        window.clearInterval(timer);
      }
    }, 250);

    return () => {
      if (!done) window.clearInterval(timer);
    };
  }, [pathname, search]);

  return null;
}
