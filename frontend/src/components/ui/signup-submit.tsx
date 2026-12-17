import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Mail } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";

// Bouton « S'inscrire » de l'inscription, avec l'animation de la vidéo de référence :
//  1. envoi : le bouton se rétracte en cercle, un anneau tourne pendant la création du compte ;
//  2. compte créé : une enveloppe jaillit du cercle et file vers le champ Email (le code part) ;
//  3. le cercle devient vert avec une coche, « Code envoyé à … », puis la page de vérification s'ouvre.
// Erreur : le cercle redevient le bouton et le message d'erreur habituel s'affiche.

export type SignupPhase = "idle" | "loading" | "sent";

const SPARKS = Array.from({ length: 9 }, (_, i) => {
  const angle = (i / 9) * Math.PI * 2 + 0.4;
  const dist = 26 + (i % 3) * 9;
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, size: 3 + (i % 2) };
});

export default function SignupSubmit({ phase, email }: { phase: SignupPhase; email: string }) {
  const { t } = useLanguage();
  const reduced = Boolean(useReducedMotion());
  const wrapRef = useRef<HTMLDivElement>(null);
  const [flight, setFlight] = useState({ x: 120, y: -260 });

  // Cible de l'enveloppe : le bout droit du champ Email du formulaire.
  useLayoutEffect(() => {
    if (phase !== "sent") return;
    const wrap = wrapRef.current;
    const emailInput = wrap?.closest("form")?.querySelector<HTMLInputElement>('input[name="email"]');
    const field = emailInput?.closest(".as-input-field") as HTMLElement | null;
    if (!wrap || !field) return;
    const w = wrap.getBoundingClientRect();
    const f = field.getBoundingClientRect();
    setFlight({ x: f.right - 34 - (w.left + w.width / 2), y: f.top + f.height / 2 - (w.top + w.height / 2) });
  }, [phase]);

  const morph = phase !== "idle";

  return (
    <div ref={wrapRef} className="as-submit-wrap">
      <button type="submit" className={cn("as-btn", morph && "as-btn-morph", phase === "sent" && "as-btn-sent")} disabled={morph} aria-busy={phase === "loading"}>
        <span className="as-btn-text">{t("S'inscrire", "Sign up")}</span>
        {/* Anneau de chargement, dans le cercle. */}
        {phase === "loading" && (
          <motion.span className="as-btn-spinner" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25, duration: 0.2 }} aria-hidden />
        )}
      </button>

      <AnimatePresence>
        {phase === "sent" && (
          <>
            {/* Pastille verte + coche, à la place du cercle. */}
            <motion.span
              key="done"
              className="as-submit-done"
              initial={{ scale: reduced ? 1 : 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={reduced ? { duration: 0.2 } : { type: "spring", duration: 0.5, bounce: 0.35, delay: 0.62 }}
              aria-hidden
            >
              <svg viewBox="0 0 24 24" width="22" height="22">
                <motion.path
                  d="M6 12.5l4 4L18 8.5"
                  fill="none"
                  stroke="#fff"
                  strokeWidth={2.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: reduced ? 1 : 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1], delay: reduced ? 0 : 0.8 }}
                />
              </svg>
            </motion.span>

            {!reduced && (
              <>
                {/* L'enveloppe : jaillit du cercle, marque un temps, puis file vers le champ Email. */}
                <motion.span
                  key="letter"
                  className="as-submit-letter"
                  initial={{ x: 0, y: 0, scale: 0.4, opacity: 0, rotate: 0 }}
                  animate={{
                    x: [0, 0, flight.x * 0.55, flight.x],
                    y: [0, -34, flight.y * 0.7 - 20, flight.y],
                    scale: [0.4, 1.15, 0.8, 0.35],
                    opacity: [0, 1, 1, 0],
                    rotate: [0, -8, 6, 12]
                  }}
                  transition={{ duration: 1.05, times: [0, 0.28, 0.72, 1], ease: [0.45, 0, 0.2, 1] }}
                  aria-hidden
                >
                  <Mail size={18} strokeWidth={2.2} />
                </motion.span>
                {/* Étincelles autour du cercle au moment où l'enveloppe sort. */}
                {SPARKS.map((s, i) => (
                  <motion.span
                    key={`spark-${i}`}
                    className="as-submit-spark"
                    style={{ width: s.size, height: s.size }}
                    initial={{ x: 0, y: -20, opacity: 0 }}
                    animate={{ x: s.x, y: s.y - 30, opacity: [0, 1, 0] }}
                    transition={{ duration: 0.6, delay: 0.12 + (i % 3) * 0.03, ease: [0.23, 1, 0.32, 1] }}
                    aria-hidden
                  />
                ))}
              </>
            )}
          </>
        )}
      </AnimatePresence>

      <p className="as-submit-note" role="status" aria-live="polite">
        <AnimatePresence>
          {phase === "sent" && (
            <motion.span key="note" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduced ? 0 : 0.9, duration: 0.3 }}>
              {t(`Code envoyé à ${email}`, `Code sent to ${email}`)}
            </motion.span>
          )}
        </AnimatePresence>
      </p>
    </div>
  );
}
