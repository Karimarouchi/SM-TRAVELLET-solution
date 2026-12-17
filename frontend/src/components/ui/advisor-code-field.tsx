import { API_URL } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

// Champ « Code du conseiller(ère) commercial(e) » de l'inscription : SM- + 2 groupes de 3 caractères,
// animé comme la vidéo de référence (écran de code de vérification) :
//  1. chaque caractère tombe dans sa case ; un groupe complet se remplit d'encre ;
//  2. à 6 caractères les deux groupes fusionnent en UNE barre (point blanc au milieu) et le code est vérifié ;
//  3. bon code : la barre se plie en V autour d'une pointe verte, s'amincit et devient la coche, qui passe au vert ;
//  4. code faux : la barre se coupe au « ! » rouge, l'encre se retire vers les bords, les caractères tombent.
// Le formulaire reçoit toujours « salesCode » = SM-XXXXXX.

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INK = "#4c1d95";
const GREEN = "#16a34a";
const spring = { type: "spring", stiffness: 520, damping: 30, mass: 0.7 } as const;
const easeOut = [0.23, 1, 0.32, 1] as const;
const easeInOut = [0.77, 0, 0.175, 1] as const;

// Géométrie de la coche (en pixels de la barre avant réduction) : angles des deux bras et longueurs finales.
const LEFT_DEG = 38;
const RIGHT_DEG = -52;
const BAR = 36; // hauteur d'une case = épaisseur de la barre
const FINAL = { left: 27, right: 54, stroke: 8.5 };
const RING_R = 47;
// Enchaînement pliure -> coche sans arrêt : la pliure accélère et finit lancée, la coche reprend cette vitesse
// et décélère jusqu'au repos (un seul geste continu, pas deux animations collées).
const foldEase = [0.5, 0, 0.75, 0.4] as const;
const arrive = [0.33, 1, 0.68, 1] as const; // décélération douce : on voit la barre s'affiner
const FOLD_MS = 380;
const MORPH_MS = 520; // la coche finit de se poser pendant que l'anneau se dessine
const rad = (d: number) => (d * Math.PI) / 180;
const DIR_L = { x: -Math.cos(rad(LEFT_DEG)), y: -Math.sin(rad(LEFT_DEG)) }; // bras gauche : vers le haut à gauche
const DIR_R = { x: Math.cos(rad(RIGHT_DEG)), y: Math.sin(rad(RIGHT_DEG)) }; // bras droit : vers le haut à droite

type Phase = "typing" | "checking" | "fold" | "morph" | "done" | "reject";
type CheckResponse = { valid?: boolean; advisorFirstName?: string | null; message?: string; attemptsLeft?: number; reason?: string };

function sanitize(raw: string) {
  return raw
    .toUpperCase()
    .replace(/^\s*SM\s*-?\s*/, "")
    .split("")
    .filter((c) => ALPHABET.includes(c))
    .join("")
    .slice(0, 6);
}

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

// Une seule requête par code saisi : si le même code est redemandé dans la foulée (double montage de React
// en développement, lien pré-rempli), on réutilise la réponse au lieu de compter un 2e essai côté serveur.
type CheckResult = { status: number; data: CheckResponse } | null;
let lastCheck: { code: string; at: number; promise: Promise<CheckResult> } | null = null;
function checkSalesCode(code: string): Promise<CheckResult> {
  if (lastCheck && lastCheck.code === code && Date.now() - lastCheck.at < 3000) return lastCheck.promise;
  const promise = fetch(`${API_URL}/api/public/sales-codes/${encodeURIComponent(code)}/check`)
    .then(async (res) => ({ status: res.status, data: (await res.json().catch(() => ({}))) as CheckResponse }))
    .catch(() => null);
  lastCheck = { code, at: Date.now(), promise };
  return promise;
}

export default function AdvisorCodeField({ initialCode = "" }: { initialCode?: string }) {
  const { t } = useLanguage();
  const reduced = Boolean(useReducedMotion());
  const inputRef = useRef<HTMLInputElement>(null);
  const leftArmRef = useRef<HTMLSpanElement>(null);
  const runRef = useRef(0);
  const [chars, setChars] = useState(() => sanitize(initialCode));
  const [focused, setFocused] = useState(false);
  const [phase, setPhase] = useState<Phase>("typing");
  const [falling, setFalling] = useState(false);
  const [bang, setBang] = useState(false); // le « ! » reste jusqu'à la prochaine saisie
  const [message, setMessage] = useState("");
  const [rejected, setRejected] = useState<string | null>(null);
  const [advisor, setAdvisor] = useState<string | null>(null);
  const [armLength, setArmLength] = useState(110);

  // 6 caractères : vérification, puis la suite de l'animation selon la réponse.
  useEffect(() => {
    if (chars.length !== 6) return;
    const run = ++runRef.current;
    const alive = () => runRef.current === run;
    const code = `SM-${chars}`;
    (async () => {
      setPhase("checking");
      setMessage("");
      setBang(false);
      const started = Date.now();
      const result = await checkSalesCode(code);
      const data: CheckResponse = result?.data ?? {};
      // La barre « vérifie » au moins un instant, comme dans la vidéo (reflet qui balaie la barre).
      await wait(Math.max(0, (reduced ? 150 : 900) - (Date.now() - started)));
      if (!alive()) return;

      if (!result) {
        setPhase("typing");
        setMessage(t("Vérification impossible pour le moment : le code sera vérifié à l'inscription.", "Cannot check right now: the code will be checked on sign up."));
        return;
      }

      if (result.status === 200 && data.valid) {
        setAdvisor(data.advisorFirstName || null);
        if (reduced) {
          setPhase("done");
          return;
        }
        setArmLength((leftArmRef.current?.offsetWidth || 106) + 4);
        setPhase("fold"); // la barre se plie autour de la pointe verte
        await wait(FOLD_MS);
        if (!alive()) return;
        setPhase("morph"); // la barre s'amincit et devient la coche
        await wait(MORPH_MS);
        if (!alive()) return;
        setPhase("done"); // la coche passe au vert, l'anneau apparaît
        return;
      }

      // Code refusé (faux, utilisé, expiré) ou trop d'essais : même animation que la vidéo.
      const limited = result.status === 429 || data.reason === "limit";
      const left = typeof data.attemptsLeft === "number" ? data.attemptsLeft : null;
      const attempts =
        left === null
          ? ""
          : left === 0
            ? t(" · plus d'essai avant 15 minutes", " · no attempt left for 15 minutes")
            : t(` · ${left} essai${left > 1 ? "s" : ""} restant${left > 1 ? "s" : ""}`, ` · ${left} attempt(s) left`);
      const unknown = !limited && (data.reason === "unknown" || !data.reason);
      setPhase("reject");
      setBang(true);
      setMessage(
        limited
          ? data.message || t("Trop d'essais. Réessayez dans 15 minutes.", "Too many attempts. Try again in 15 minutes.")
          : unknown
            ? t("Code incorrect", "Incorrect code") + attempts
            : (data.message || "") + attempts
      );
      await wait(reduced ? 500 : 1300);
      if (!alive()) return;
      setFalling(true);
      await wait(reduced ? 200 : 520);
      if (!alive()) return;
      // Bloqué (trop d'essais) : le code n'a pas été vérifié, on ne l'affiche donc pas barré comme s'il était faux.
      setRejected(limited ? null : `SM-${chars.slice(0, 3)}-${chars.slice(3)}`);
      if (unknown) setMessage(t("ne correspond pas", "did not match") + attempts);
      setChars("");
      setFalling(false);
      setPhase("typing");
      inputRef.current?.focus();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chars]);

  const busy = phase === "checking" || phase === "fold" || phase === "morph" || phase === "done";

  const onChange = (raw: string) => {
    if (busy || phase === "reject") return;
    setChars(sanitize(raw));
    setBang(false);
    setMessage("");
    setRejected(null);
  };

  const edit = () => {
    runRef.current++;
    setChars("");
    setPhase("typing");
    setAdvisor(null);
    setMessage("");
    setRejected(null);
    setBang(false);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const joined = phase === "checking" || phase === "fold";
  const folded = phase === "fold" || phase === "morph" || phase === "done";
  const armsHidden = phase === "morph" || phase === "done";
  const inked = (g: 0 | 1) => {
    if (phase === "reject" || falling) return false;
    if (phase !== "typing") return true;
    return g === 0 ? chars.length >= 3 : chars.length === 6;
  };
  // Encre prolongée sous la jonction : les deux groupes forment une seule barre continue.
  const ext = phase === "checking" ? 22 : phase === "fold" ? 4 : 0;

  const slot = (index: number) => {
    const ch = chars[index];
    const active = focused && index === chars.length && phase === "typing";
    const white = inked(index < 3 ? 0 : 1);
    return (
      <span key={index} className="relative flex h-9 w-7 items-center justify-center sm:w-8">
        {active && (
          <motion.span layoutId={reduced ? undefined : "code-caret"} transition={spring} className="absolute inset-y-0.5 inset-x-0 rounded-full bg-white shadow-[0_2px_8px_rgba(76,29,149,.18)]">
            <span className="absolute left-1/2 top-1/2 h-4 w-[2px] -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full bg-[#4c1d95]" />
          </motion.span>
        )}
        <AnimatePresence mode="popLayout">
          {ch ? (
            <motion.span
              key={`${index}-${ch}`}
              initial={reduced ? { opacity: 0 } : { y: -14, opacity: 0, rotateX: 70 }}
              animate={falling ? (reduced ? { opacity: 0 } : { y: 26, opacity: 0, rotate: index % 2 ? 12 : -10 }) : { y: 0, opacity: 1, rotateX: 0, rotate: 0 }}
              exit={{ opacity: 0 }}
              // Les caractères tombent du milieu vers les bords.
              transition={falling ? { duration: 0.42, delay: Math.abs(index - 2.5) * 0.05, ease: [0.4, 0, 1, 1] } : spring}
              className={cn("relative z-10 font-display text-[17px] font-bold tabular-nums transition-colors duration-300", white ? "text-white" : "text-dark")}
            >
              {ch}
            </motion.span>
          ) : (
            !active && <span className="relative z-10 h-1 w-1 rounded-full bg-slate-300" aria-hidden />
          )}
        </AnimatePresence>
      </span>
    );
  };

  const arm = (g: 0 | 1) => {
    const isInked = inked(g);
    return (
      <motion.span
        ref={g === 0 ? leftArmRef : undefined}
        className="relative flex items-center rounded-full px-1"
        // Pivot = la pointe de la coche (centre de la jonction).
        style={{ transformOrigin: g === 0 ? "calc(100% + 4px) 50%" : "-4px 50%", backgroundColor: folded ? "rgba(241,245,249,0)" : "#f1f5f9" }}
        animate={
          folded && !reduced
            ? { rotate: g === 0 ? LEFT_DEG : RIGHT_DEG, x: 0, opacity: armsHidden ? 0 : 1 }
            : phase === "reject" && !reduced
              ? { rotate: 0, x: [0, g === 0 ? -5 : 5, g === 0 ? 3 : -3, 0], opacity: 1 }
              : { rotate: 0, x: 0, opacity: 1 }
        }
        transition={
          armsHidden
            ? { opacity: { duration: 0.09, ease: "linear" } }
            : folded
              ? { duration: FOLD_MS / 1000, ease: foldEase }
              : { duration: 0.38, ease: easeOut }
        }
      >
        {/* L'encre : s'étale depuis le dernier caractère tapé ; se retire vers le bord extérieur quand le code est refusé. */}
        <motion.span
          className="absolute inset-y-0 rounded-full"
          style={{ backgroundColor: INK, transformOrigin: isInked ? "100% 50%" : g === 0 ? "0% 50%" : "100% 50%" }}
          initial={false}
          animate={{ left: g === 0 ? 0 : -ext, right: g === 0 ? -ext : 0, scaleX: isInked ? 1 : 0, opacity: isInked ? 1 : 0 }}
          transition={
            isInked
              ? { ...spring, opacity: { duration: 0.1 }, left: { duration: 0.25, ease: easeOut }, right: { duration: 0.25, ease: easeOut } }
              : { duration: 0.5, ease: easeOut, opacity: { duration: 0.12, delay: 0.4 } }
          }
          aria-hidden
        />
        {/* Vérification : un reflet balaie la barre. */}
        {phase === "checking" && !reduced && (
          <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-full" aria-hidden>
            <motion.span
              className="absolute inset-y-0 w-12 bg-gradient-to-r from-transparent via-white/30 to-transparent"
              initial={{ x: g === 0 ? "-140%" : "-260%" }}
              animate={{ x: "300%" }}
              transition={{ duration: 0.85, repeat: Infinity, ease: "linear" }}
            />
          </span>
        )}
        {[0, 1, 2].map((i) => slot(g * 3 + i))}
      </motion.span>
    );
  };

  // La coche : UN seul tracé (jointure arrondie à la pointe) qui part exactement de la barre pliée
  // (mêmes angles, même épaisseur), puis s'amincit et se raccourcit d'un seul mouvement qui décélère,
  // en passant du violet au vert. L'anneau se dessine ensuite autour, centré sur la coche.
  const far = armLength - BAR / 2;
  const pt = (dir: { x: number; y: number }, len: number) => `${(dir.x * len).toFixed(2)} ${(dir.y * len).toFixed(2)}`;
  const startD = `M ${pt(DIR_L, far)} L 0 0 L ${pt(DIR_R, far)}`;
  const endD = `M ${pt(DIR_L, FINAL.left)} L 0 0 L ${pt(DIR_R, FINAL.right)}`;
  // Centre de l'anneau : milieu des deux extrémités, à égale distance des extrémités et de la pointe.
  const ringCx = (DIR_L.x * FINAL.left + DIR_R.x * FINAL.right) / 2;
  const ringCy = (DIR_L.y * FINAL.left + DIR_R.y * FINAL.right) / 2;
  const checkLines = (
    <motion.svg
      className="pointer-events-none absolute left-1/2 top-1/2 overflow-visible"
      width="1"
      height="1"
      aria-hidden
      // Relais avec la barre : bref fondu enchaîné légèrement flouté, l'œil voit un seul objet qui se transforme.
      initial={{ opacity: 0, filter: "blur(2px)" }}
      animate={{ opacity: 1, filter: "blur(0px)" }}
      transition={{ duration: 0.09, ease: "linear" }}
    >
      {phase === "done" && (
        <>
          <motion.circle cx={ringCx} cy={ringCy} r={RING_R} fill="#22c55e" initial={{ opacity: 0 }} animate={{ opacity: 0.09 }} transition={{ duration: 0.5, ease: easeOut }} />
          <motion.circle
            cx={ringCx}
            cy={ringCy}
            r={RING_R}
            fill="none"
            stroke="#4ade80"
            strokeWidth={3.2}
            strokeLinecap="round"
            // L'anneau se trace depuis le haut, dans le sens de la coche.
            transform={`rotate(-90 ${ringCx} ${ringCy})`}
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ pathLength: { duration: 0.6, ease: [0.65, 0, 0.35, 1], delay: 0.14 }, opacity: { duration: 0.12, delay: 0.14 } }}
          />
        </>
      )}
      <motion.g
        initial={false}
        animate={phase === "done" ? { scale: [1, 1.06, 1] } : { scale: 1 }}
        transition={{ duration: 0.4, ease: easeOut, delay: 0.34 }}
      >
        <motion.path
          fill="none"
          stroke={INK}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ d: startD, strokeWidth: BAR }}
          animate={{ d: endD, strokeWidth: FINAL.stroke }}
          transition={{ duration: 0.6, ease: arrive }}
        />
        {/* Le vert repasse la coche comme un trait de stylo, de la petite branche vers la grande
            (pas de fondu violet -> vert, qui passerait par un gris terne). */}
        {phase === "done" && (
          <motion.path
            d={endD}
            fill="none"
            stroke={GREEN}
            strokeWidth={FINAL.stroke + 0.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.34, ease: easeInOut, delay: 0.04 }}
          />
        )}
      </motion.g>
    </motion.svg>
  );

  const codeLabel = `SM-${chars.slice(0, 3)}-${chars.slice(3)}`;

  return (
    <div className="w-full max-w-[380px]" style={{ margin: "7px 0" }}>
      {/* Valeur envoyée par le formulaire d'inscription (inchangée). */}
      <input type="hidden" name="salesCode" value={chars.length ? `SM-${chars}` : ""} />
      <div
        className={cn(
          "relative flex min-h-[62px] items-center justify-center rounded-[30px] border px-3 py-2 transition-[background-color,border-color,box-shadow] duration-300",
          phase === "reject" || bang ? "border-red-300 bg-red-50/40" : phase === "done" ? "border-emerald-200 bg-emerald-50/40" : focused || busy ? "border-[#6d28d9] bg-white shadow-[0_0_0_4px_rgba(109,40,217,.14)]" : "border-[#e2e8f0] bg-[#f8fafc]"
        )}
        onClick={() => !busy && inputRef.current?.focus()}
      >
        {/* Saisie réelle (clavier, collage, remplissage automatique), invisible au-dessus des cases. */}
        <input
          ref={inputRef}
          value={chars}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          readOnly={busy || phase === "reject"}
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-label={t("Code d'inscription reçu de votre conseiller(ère) commercial(e), 6 caractères après SM-", "Registration code from your advisor, 6 characters after SM-")}
          aria-invalid={phase === "reject" || undefined}
          aria-describedby="advisor-code-status"
          className="absolute inset-0 z-20 h-full w-full cursor-text rounded-[30px] bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
        />

        <motion.span className="absolute left-4 font-display text-[15px] font-bold text-[#6d28d9]" animate={{ opacity: folded ? 0 : 1 }} transition={{ duration: 0.2 }} aria-hidden>
          SM
        </motion.span>

        {/* La barre : les deux groupes et leur jonction. Réduite pendant la pliure pour que la coche tienne dans le champ. */}
        <motion.div
          className="relative flex items-center pl-7"
          animate={folded && !reduced ? { scale: 0.56, y: 15, x: -16 } : { scale: 1, y: 0, x: 0 }}
          // La barre rétrécit d'un seul mouvement pendant toute la pliure et la coche (retour rapide sur « Modifier »).
          transition={folded ? { duration: 0.6, ease: easeOut } : { duration: 0.3, ease: easeOut }}
        >
          {arm(0)}
          {/* Jonction : tiret, point blanc quand la barre est fusionnée, pointe verte à la pliure, « ! » rouge si refusé. */}
          <motion.span className="relative z-10 flex h-9 items-center justify-center" animate={{ width: joined || folded ? 8 : 12 }} transition={spring} aria-hidden>
            {bang ? (
              <motion.span initial={reduced ? false : { scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring} className="flex h-9 items-center font-display text-lg font-extrabold leading-none text-red-600">
                !
              </motion.span>
            ) : armsHidden ? null : (
              <motion.span
                className="rounded-full"
                animate={
                  phase === "fold"
                    ? { width: 8, height: 8, backgroundColor: "#22c55e" }
                    : joined
                      ? { width: 6, height: 6, backgroundColor: "#ffffff" }
                      : { width: 10, height: 2, backgroundColor: "#cbd5e1" }
                }
                transition={spring}
              />
            )}
            {armsHidden && !reduced && checkLines}
          </motion.span>
          {arm(1)}
        </motion.div>

        {/* Mouvement réduit : la coche apparaît simplement. */}
        {phase === "done" && reduced && (
          <svg viewBox="0 0 24 24" className="absolute h-8 w-8" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke={GREEN} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}

        <AnimatePresence>
          {phase === "done" && (
            <motion.span key="code" className="absolute left-4 font-display text-[13px] font-bold tracking-wide text-dark" initial={{ opacity: 0, x: -6, filter: "blur(3px)" }} animate={{ opacity: 1, x: 0, filter: "blur(0px)" }} transition={{ duration: 0.35, ease: easeOut, delay: 0.22 }}>
              {codeLabel}
            </motion.span>
          )}
          {phase === "done" && (
            <motion.button
              key="edit"
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                edit();
              }}
              className="absolute right-3 z-30 rounded-full px-2.5 py-1 text-xs font-semibold text-[#6d28d9] hover:bg-[#ede9fe]"
              initial={{ opacity: 0, x: 6, filter: "blur(3px)" }}
              animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.35, ease: easeOut, delay: 0.28 }}
              whileTap={{ scale: 0.97 }}
            >
              {t("Modifier", "Change")}
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <p id="advisor-code-status" role="status" aria-live="polite" className="mt-1.5 min-h-[1.1rem] px-3 text-center text-xs">
        {phase === "checking" ? (
          <span className="text-muted">{t("Vérification du code…", "Checking the code…")}</span>
        ) : folded ? (
          <motion.span className="font-semibold text-emerald-700" initial={{ opacity: 0 }} animate={{ opacity: phase === "done" ? 1 : 0 }}>
            {advisor ? t(`Code valide : votre conseiller(ère) ${advisor} vous accompagne.`, `Valid code: your advisor ${advisor} will guide you.`) : t("Code valide.", "Valid code.")}
          </motion.span>
        ) : message ? (
          <span className="font-semibold text-red-600">
            {rejected && <span className="mr-1 font-normal line-through decoration-red-400">{rejected}</span>}
            {message}
          </span>
        ) : (
          <span className="text-muted">{t("Le code reçu de votre conseiller(ère) commercial(e).", "The code sent by your advisor.")}</span>
        )}
      </p>
    </div>
  );
}
