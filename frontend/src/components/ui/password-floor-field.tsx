import { cn } from "@/lib/utils";
import { Lock } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Champs « Mot de passe » de la connexion et de l'inscription. Le champ reste exactement le même (classes
// as-input-field, icône, saisie native) ; seule une animation s'ajoute par-dessus, sur le modèle de la vidéo :
//  - mot de passe refusé (faux, trop court, ou confirmation différente) : la ligne du bas (le « sol ») plie, casse et devient une pente ;
//    les points tombent dessus, roulent jusqu'au bout et chutent ; le sol revient en place et le champ se vide ;
//  - bon mot de passe : le sol se trace en vert et les points se rassemblent en une coche verte.

// Une lecture de l'animation : un nouvel id rejoue la scène, même deux refus de suite.
export type FloorPlay = { kind: "fail" | "success"; id: number; focus?: boolean } | null;

type Scene = {
  id: number;
  kind: "success" | "fail";
  w: number; // largeur du champ (bordure comprise)
  h: number; // hauteur du champ
  y: number; // centre vertical du texte
  cx: number; // centre horizontal de la zone de saisie
  dots: number[]; // centre horizontal de chaque point, aux positions des puces natives
  bg: string; // couleur de fond du champ (pour effacer la bordure du bas sous le sol animé)
  focus: boolean; // remettre le curseur dans ce champ à la fin
};

const RED = "#ef4444";
const GREEN = "#22c55e";
const DOT = 4; // diamètre d'un point = taille des puces natives du champ
const THETA = (8 * Math.PI) / 180; // pente du sol cassé (douce : elle ne traverse pas le bouton)
const G = 2600; // gravité (px/s²)
const SNAP_AT = 0.22; // s : le sol plie, puis casse à cet instant
const FALL_DEPTH = 120; // chute sous le champ avant le rebond

// Trajectoire d'un point : chute sur la pente, roulement jusqu'au bout, chute libre, un rebond, disparition.
function fallFrames(x0: number, y0: number, s: Scene) {
  const R = s.h / 2;
  const yb = s.h - 0.5;
  const L = s.w - 2 * R + 18;
  const endX = R + L * Math.cos(THETA);
  const lift = DOT / 2 + 1; // le point repose SUR la ligne
  const rampY = (x: number) => yb + (x - R) * Math.tan(THETA) - lift;
  const a = G * Math.sin(THETA);

  const yr = rampY(x0);
  const tA = Math.sqrt((2 * Math.max(1, yr - y0)) / G);
  const v0 = G * tA * Math.sin(THETA); // vitesse gardée le long de la pente à l'arrivée
  const dist = Math.max(0, (endX - x0) / Math.cos(THETA));
  const tB = (-v0 + Math.sqrt(v0 * v0 + 2 * a * dist)) / a;
  const v1 = v0 + a * tB;
  const xe = endX;
  const ye = rampY(endX);
  const vx = v1 * Math.cos(THETA);
  const vy = v1 * Math.sin(THETA);
  const ground = s.h + FALL_DEPTH;
  const tC = (-vy + Math.sqrt(vy * vy + 2 * G * (ground - ye))) / G;
  const vImpact = vy + G * tC;
  const vb = -0.32 * vImpact;
  const tD = (2 * -vb) / G;
  const xg = xe + vx * tC;

  const total = tA + tB + tC + tD;
  const pos = (t: number): [number, number, number] => {
    if (t <= tA) return [x0, y0 + 0.5 * G * t * t, 1];
    t -= tA;
    if (t <= tB) {
      const d = v0 * t + 0.5 * a * t * t;
      return [x0 + d * Math.cos(THETA), yr + d * Math.sin(THETA), 1];
    }
    t -= tB;
    if (t <= tC) return [xe + vx * t, ye + vy * t + 0.5 * G * t * t, 1];
    t -= tC;
    return [xg + vx * 0.7 * t, ground + vb * t + 0.5 * G * t * t, Math.max(0, 1 - t / tD)];
  };
  const frames: Keyframe[] = [];
  const steps = Math.max(2, Math.ceil(total * 60));
  for (let i = 0; i <= steps; i++) {
    const t = (total * i) / steps;
    const [x, y, o] = pos(t);
    frames.push({ transform: `translate(${(x - DOT / 2).toFixed(2)}px, ${(y - DOT / 2).toFixed(2)}px)`, opacity: o, offset: i / steps });
  }
  return { frames, duration: total * 1000, leaveRamp: (tA + tB) * 1000 };
}

type Props = {
  play: FloorPlay;
  name: string;
  placeholder: string;
  autoComplete: string;
  minLength?: number;
};

export default function PasswordFloorField({ play, name, placeholder, autoComplete, minLength }: Props) {
  const reduced = Boolean(useReducedMotion());
  const fieldRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dotRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [scene, setScene] = useState<Scene | null>(null);
  const [floor, setFloor] = useState<"bend" | "ramp" | "flat">("bend");
  const [mark, setMark] = useState<"fail" | "ok" | null>(null); // bordure rouge/verte jusqu'à la prochaine saisie

  // Instantané au moment du résultat : on mesure où sont les puces natives pour poser nos points dessus.
  useLayoutEffect(() => {
    if (!play) return;
    const anim = play.kind;
    const field = fieldRef.current;
    const input = inputRef.current;
    if (!field || !input) return;
    const fr = field.getBoundingClientRect();
    const ir = input.getBoundingClientRect();
    const cs = getComputedStyle(input);
    const ctx = document.createElement("canvas").getContext("2d");
    let bullet = parseFloat(cs.fontSize) * 0.6;
    if (ctx) {
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      bullet = ctx.measureText("•").width || bullet;
    }
    const start = ir.left - fr.left + parseFloat(cs.paddingLeft || "0") - input.scrollLeft;
    const minX = ir.left - fr.left;
    const maxX = ir.right - fr.left;
    const dots: number[] = [];
    for (let i = 0; i < input.value.length; i++) {
      const x = start + (i + 0.5) * bullet;
      if (x >= minX && x <= maxX) dots.push(x);
    }
    setScene({
      id: play.id,
      focus: play.focus !== false,
      kind: anim,
      w: field.offsetWidth,
      h: field.offsetHeight,
      y: ir.top - fr.top + ir.height / 2,
      cx: ir.left - fr.left + ir.width / 2,
      dots,
      bg: getComputedStyle(field).backgroundColor
    });
    setFloor("bend");
    setMark(anim === "fail" ? "fail" : "ok");
    // Mauvais mot de passe : le champ se vide à l'instant où nos points prennent le relais des puces.
    if (anim === "fail") input.value = "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play?.id]);

  // Déroulé de la scène.
  useEffect(() => {
    if (!scene) return;
    const timers: number[] = [];
    const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    const anims: Animation[] = [];

    if (scene.kind === "fail") {
      let leave = 0;
      let end = 0;
      scene.dots.forEach((x, i) => {
        const el = dotRefs.current[i];
        if (!el) return;
        if (reduced) {
          anims.push(el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "forwards" }));
          return;
        }
        const { frames, duration, leaveRamp } = fallFrames(x, scene.y, scene);
        anims.push(el.animate(frames, { duration, delay: SNAP_AT * 1000, fill: "both", easing: "linear" }));
        leave = Math.max(leave, SNAP_AT * 1000 + leaveRamp);
        end = Math.max(end, SNAP_AT * 1000 + duration);
      });
      if (reduced) {
        setFloor("flat");
        later(700, () => setScene(null));
      } else {
        later(SNAP_AT * 1000, () => setFloor("ramp"));
        const back = Math.max(leave + 60, 650);
        later(back, () => setFloor("flat"));
        later(Math.max(back + 650, end + 50), () => {
          setScene(null);
          if (scene.focus) inputRef.current?.focus();
        });
      }
    } else {
      // Bon mot de passe : les points se rassemblent au centre puis se fondent dans la pastille verte.
      scene.dots.forEach((x, i) => {
        const el = dotRefs.current[i];
        if (!el) return;
        const from = `translate(${x - DOT / 2}px, ${scene.y - DOT / 2}px)`;
        const to = `translate(${scene.cx - DOT / 2}px, ${scene.y - DOT / 2}px)`;
        anims.push(
          el.animate(
            reduced
              ? [{ transform: from, opacity: 1 }, { transform: from, opacity: 0 }]
              : [
                  { transform: from, opacity: 1, offset: 0 },
                  { transform: to, opacity: 1, offset: 0.82 },
                  { transform: `${to} scale(0.4)`, opacity: 0, offset: 1 }
                ],
            { duration: reduced ? 200 : 380, fill: "forwards", easing: "cubic-bezier(0.65, 0, 0.35, 1)" }
          )
        );
      });
    }
    return () => {
      timers.forEach(window.clearTimeout);
      anims.forEach((a) => a.cancel());
    };
  }, [scene, reduced]);

  const masked = scene !== null;
  const s = scene;
  const R = s ? s.h / 2 : 0;
  const yb = s ? s.h - 0.5 : 0;
  const ex = s ? s.w - R : 0;
  const mid = (R + ex) / 2;
  const L = s ? s.w - 2 * R + 18 : 0;
  const rx = R + L * Math.cos(THETA);
  const ry = yb + L * Math.sin(THETA);
  // Même structure de chemin dans les trois états, pour que la forme se transforme en continu.
  const floorD = {
    flat: `M ${R} ${yb} Q ${mid} ${yb} ${ex} ${yb}`,
    bend: `M ${R} ${yb} Q ${mid} ${yb + 16} ${ex} ${yb}`,
    ramp: `M ${R} ${yb} Q ${(R + rx) / 2} ${(yb + ry) / 2} ${rx} ${ry}`
  };
  const floorTransition =
    floor === "bend"
      ? { duration: 0.2, ease: [0.23, 1, 0.32, 1] as const }
      : floor === "ramp"
        ? { type: "spring" as const, stiffness: 700, damping: 16 } // casse sèche, petit à-coup
        : { type: "spring" as const, stiffness: 420, damping: 19 }; // retour souple, sans remonter dans le champ

  return (
    <div ref={fieldRef} className={cn("as-input-field", mark === "fail" && "as-pw-fail", mark === "ok" && "as-pw-ok")}>
      <span className="as-icon"><Lock size={18} /></span>
      <input
        ref={inputRef}
        name={name}
        type="password"
        placeholder={placeholder}
        required
        minLength={minLength}
        autoComplete={autoComplete}
        className={cn(masked && "as-pw-masked")}
        onInput={() => setMark(null)}
      />

      {s && (
        <div className="as-pw-scene" aria-hidden key={s.id}>
          <svg className="as-pw-svg" width={s.w} height={s.h}>
            {s.kind === "fail" ? (
              <>
                {/* Efface le bas de la bordure : le sol animé le remplace. */}
                <line x1={R} y1={yb} x2={ex} y2={yb} stroke={s.bg} strokeWidth={3} />
                <motion.path
                  fill="none"
                  stroke={RED}
                  strokeWidth={2}
                  strokeLinecap="round"
                  initial={{ d: floorD.flat }}
                  animate={{ d: reduced ? floorD.flat : floorD[floor] }}
                  transition={floorTransition}
                />
              </>
            ) : (
              <>
                {/* Le sol se trace en vert depuis le centre vers les deux bords. */}
                {[ex, R].map((x2) => (
                  <motion.line
                    key={x2}
                    x1={mid}
                    y1={yb}
                    x2={x2}
                    y2={yb}
                    stroke={GREEN}
                    strokeWidth={2}
                    strokeLinecap="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: reduced ? 0 : 0.36, ease: [0.23, 1, 0.32, 1] }}
                  />
                ))}
              </>
            )}
          </svg>

          {s.dots.map((x, i) => (
            <span
              key={i}
              ref={(el) => {
                dotRefs.current[i] = el;
              }}
              className="as-pw-dot"
              style={{ transform: `translate(${x - DOT / 2}px, ${s.y - DOT / 2}px)` }}
            />
          ))}

          {s.kind === "success" && (
            <motion.span
              className="as-pw-ok-badge"
              style={{ left: s.cx - 11, top: s.y - 11 }}
              initial={{ scale: reduced ? 1 : 0.25, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={reduced ? { duration: 0.2 } : { type: "spring", duration: 0.45, bounce: 0.4, delay: 0.3 }}
            >
              <svg viewBox="0 0 22 22" width="22" height="22">
                <motion.path
                  d="M6.5 11.4 L9.6 14.4 L15.6 8"
                  fill="none"
                  stroke="#fff"
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: reduced ? 1 : 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1], delay: reduced ? 0 : 0.46 }}
                />
              </svg>
            </motion.span>
          )}
        </div>
      )}
    </div>
  );
}
