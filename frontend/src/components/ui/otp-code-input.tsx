import { cn } from "@/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Fragment, useEffect, useRef, useState } from "react";

// Saisie d'un code à N chiffres en cases (vérification de l'email), sur le modèle de la vidéo de référence :
// la case active s'allume, chaque chiffre arrive avec un petit rebond ; code bon : les chiffres se changent
// en coches une case après l'autre et une onde verte part du centre ; code faux : cases rouges et secousse.
// Une seule vraie saisie invisible gère clavier, collage et remplissage automatique (one-time-code).

export type OtpStatus = "idle" | "checking" | "ok" | "error";

type Props = {
  length?: number;
  group?: number;
  value: string;
  status: OtpStatus;
  onChange: (value: string) => void;
  label: string;
  describedBy?: string;
};

const GREEN = "#16a34a";
const RED = "#dc2626";

export default function OtpCodeInput({ length = 8, group = 4, value, status, onChange, label, describedBy }: Props) {
  const reduced = Boolean(useReducedMotion());
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);

  useEffect(() => {
    if (status === "error") setShakeKey((k) => k + 1);
  }, [status]);

  const locked = status === "checking" || status === "ok";

  const handleChange = (raw: string) => {
    if (locked) return;
    let digits = raw.replace(/\D/g, "");
    // Après un code faux, la saisie suivante repart de zéro avec le chiffre tapé.
    if (status === "error" && digits.length > value.length && digits.startsWith(value)) digits = digits.slice(value.length);
    onChange(digits.slice(0, length));
  };

  return (
    <div className="relative">
      {/* Onde verte qui part du centre quand le code est bon. */}
      <AnimatePresence>
        {status === "ok" && !reduced && (
          <motion.span
            key="wave"
            className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
            style={{ borderColor: "rgba(22,163,74,.35)" }}
            initial={{ scale: 0.4, opacity: 0.9 }}
            animate={{ scale: 4.2, opacity: 0 }}
            transition={{ duration: 1.1, ease: [0.23, 1, 0.32, 1], delay: 0.15 }}
            aria-hidden
          />
        )}
      </AnimatePresence>

      <motion.div
        key={shakeKey}
        className="relative flex items-center justify-center gap-1.5 sm:gap-2"
        animate={status === "error" && !reduced ? { x: [0, -8, 8, -5, 5, -2, 0] } : { x: 0 }}
        transition={{ duration: 0.42, ease: "easeOut" }}
        onClick={() => inputRef.current?.focus()}
      >
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          readOnly={locked}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={length + 4}
          aria-label={label}
          aria-describedby={describedBy}
          aria-invalid={status === "error" || undefined}
          className="absolute inset-0 z-10 h-full w-full cursor-text bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
        />
        {Array.from({ length }, (_, i) => {
          const ch = value[i];
          const active = focused && !locked && status !== "error" && i === Math.min(value.length, length - 1) && (value.length < length || i === length - 1);
          const delay = i * 0.07;
          return (
            <Fragment key={i}>
              {i > 0 && i % group === 0 && <span className="mx-0.5 h-0.5 w-2.5 rounded-full bg-[#d4d4d8] sm:mx-1 sm:w-3" aria-hidden />}
              <motion.span
                className={cn(
                  "relative flex h-12 w-9 items-center justify-center overflow-hidden rounded-xl border bg-white sm:h-14 sm:w-11",
                  "transition-[border-color,box-shadow,background-color] duration-200",
                  status === "error" ? "border-[#fca5a5] bg-[#fef2f2]" : active ? "border-brand shadow-[0_0_0_3px_rgba(109,40,217,.14)]" : ch ? "border-[#d4d4d8]" : "border-[#e4e4e7]"
                )}
                // Code bon : chaque case passe au vert à son tour, de gauche à droite.
                animate={status === "ok" ? { borderColor: GREEN, backgroundColor: "#f0fdf4" } : {}}
                transition={{ delay: reduced ? 0 : delay, duration: 0.25 }}
                aria-hidden
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  {status === "ok" ? (
                    <motion.svg
                      key="check"
                      viewBox="0 0 24 24"
                      width="20"
                      height="20"
                      initial={reduced ? { opacity: 0 } : { rotateX: -90, opacity: 0 }}
                      animate={{ rotateX: 0, opacity: 1 }}
                      transition={{ delay: reduced ? 0 : delay + 0.08, duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
                    >
                      <motion.path
                        d="M5.5 12.5l4 4L18.5 8"
                        fill="none"
                        stroke={GREEN}
                        strokeWidth={2.6}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: reduced ? 1 : 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ delay: reduced ? 0 : delay + 0.16, duration: 0.24 }}
                      />
                    </motion.svg>
                  ) : ch ? (
                    <motion.span
                      key={`d-${i}-${ch}`}
                      className={cn("font-display text-xl font-semibold tabular-nums sm:text-2xl", status === "error" ? "text-[#dc2626]" : "text-dark")}
                      style={status === "error" ? { color: RED } : undefined}
                      initial={reduced ? { opacity: 0 } : { y: 8, scale: 0.85, opacity: 0 }}
                      animate={{ y: 0, scale: 1, opacity: 1 }}
                      exit={reduced ? { opacity: 0 } : { rotateX: 90, opacity: 0, transition: { delay, duration: 0.16 } }}
                      transition={{ type: "spring", stiffness: 520, damping: 30 }}
                    >
                      {ch}
                    </motion.span>
                  ) : null}
                </AnimatePresence>
                {active && !ch && <span className="h-6 w-[2px] animate-[otp-caret_1s_steps(1)_infinite] rounded-full bg-brand" />}
              </motion.span>
            </Fragment>
          );
        })}
      </motion.div>
    </div>
  );
}
