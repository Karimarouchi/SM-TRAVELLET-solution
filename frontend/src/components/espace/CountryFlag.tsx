import { cn } from "@/lib/utils";
import { Globe2 } from "lucide-react";

// Drapeaux dessinés en bandes de couleur (les drapeaux-emoji ne s'affichent pas sous Windows).
// v = bandes verticales, h = horizontales. Pays inconnu : icône globe.
const FLAGS: Record<string, { dir: "v" | "h"; colors: string[] }> = {
  italie: { dir: "v", colors: ["#009246", "#ffffff", "#ce2b37"] },
  hongrie: { dir: "h", colors: ["#ce2939", "#ffffff", "#477050"] },
  allemagne: { dir: "h", colors: ["#000000", "#dd0000", "#ffce00"] },
  lituanie: { dir: "h", colors: ["#fdb913", "#006a44", "#c1272d"] },
  malte: { dir: "v", colors: ["#ffffff", "#cf142b"] },
  pologne: { dir: "h", colors: ["#ffffff", "#dc143c"] },
  roumanie: { dir: "v", colors: ["#002b7f", "#fcd116", "#ce1126"] },
  slovaquie: { dir: "h", colors: ["#ffffff", "#0b4ea2", "#ee1c25"] },
  france: { dir: "v", colors: ["#0055a4", "#ffffff", "#ef4135"] },
  belgique: { dir: "v", colors: ["#000000", "#fdda24", "#ef3340"] },
  lettonie: { dir: "h", colors: ["#9e3039", "#ffffff", "#9e3039"] },
  bulgarie: { dir: "h", colors: ["#ffffff", "#00966e", "#d62612"] },
  autriche: { dir: "h", colors: ["#ed2939", "#ffffff", "#ed2939"] },
  irlande: { dir: "v", colors: ["#169b62", "#ffffff", "#ff883e"] },
  estonie: { dir: "h", colors: ["#0072ce", "#000000", "#ffffff"] }
};
const keyOf = (country: string) => country.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export default function Flag({ country }: { country: string }) {
  // Tunisie : fond rouge, disque blanc avec un croissant simplifié.
  if (keyOf(country) === "tunisie") {
    return (
      <span className="relative block h-8 w-11 overflow-hidden rounded-md bg-[#e70013]" aria-hidden>
        <span className="absolute left-1/2 top-1/2 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white">
          <span className="h-3.5 w-3.5 rounded-full border-[2.5px] border-[#e70013] border-r-transparent" />
        </span>
      </span>
    );
  }
  const flag = FLAGS[keyOf(country)];
  if (!flag) return <Globe2 className="h-7 w-7 text-brand" aria-hidden />;
  return (
    <span className={cn("flex h-8 w-11 overflow-hidden rounded-md ring-1 ring-black/10", flag.dir === "h" ? "flex-col" : "flex-row")} aria-hidden>
      {flag.colors.map((color, index) => <span key={index} className="flex-1" style={{ backgroundColor: color }} />)}
    </span>
  );
}

