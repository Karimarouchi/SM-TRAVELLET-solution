import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { getSession, logout } from "@/lib/auth";

// Déconnexion automatique après 30 minutes sans aucune activité (souris, clavier, défilement, toucher),
// tous onglets confondus : l'activité est partagée par le navigateur. Retour à la page de connexion.
const IDLE_MS = 30 * 60 * 1000;
const KEY = "sm_last_activity";

function lastActivity(): number {
  const raw = Number(localStorage.getItem(KEY));
  return Number.isFinite(raw) && raw > 0 ? raw : Date.now();
}

export default function IdleLogout() {
  const navigate = useNavigate();

  useEffect(() => {
    let lastWrite = 0;
    const touch = () => {
      const now = Date.now();
      if (now - lastWrite < 5000) return; // inutile d'écrire à chaque mouvement de souris
      lastWrite = now;
      localStorage.setItem(KEY, String(now));
    };

    const check = async () => {
      if (!getSession()?.token) return;
      if (Date.now() - lastActivity() < IDLE_MS) return;
      localStorage.removeItem(KEY);
      await logout();
      navigate("/login", { replace: true });
    };

    // Session restée ouverte pendant que le navigateur était fermé : vérifiée dès le chargement.
    check().then(() => touch());
    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "wheel", "click"] as const;
    events.forEach((name) => window.addEventListener(name, touch, { passive: true }));
    const timer = window.setInterval(check, 15000);
    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      events.forEach((name) => window.removeEventListener(name, touch));
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [navigate]);

  return null;
}
