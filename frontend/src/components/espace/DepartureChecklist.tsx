import { fetchMyDeparture, setMyDepartureDate, setMyDepartureItem, type DepartureState } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";

// Après le visa : « Préparer votre départ ». Un compte à rebours jusqu'à la date choisie par l'étudiant,
// et une liste fixe de tâches qu'il coche (enregistrée côté serveur).

const ITEMS: Record<string, { fr: string; en: string; hintFr: string; hintEn: string }> = {
  ticket: { fr: "Réserver votre billet d'avion", en: "Book your plane ticket", hintFr: "Vérifiez la date d'arrivée demandée par l'université.", hintEn: "Check the arrival date the university asks for." },
  housing: { fr: "Trouver votre logement", en: "Find your housing", hintFr: "Résidence universitaire ou location : réservez avant de partir.", hintEn: "University residence or rental: book before you leave." },
  insurance: { fr: "Souscrire une assurance santé et voyage", en: "Get health and travel insurance", hintFr: "Souvent demandée pour l'inscription sur place.", hintEn: "Often required to enrol on site." },
  money: { fr: "Prévoir l'argent des premières semaines", en: "Plan money for the first weeks", hintFr: "Et une carte bancaire utilisable à l'étranger.", hintEn: "And a bank card that works abroad." },
  originals: { fr: "Rassembler les originaux à emporter", en: "Gather the originals to take", hintFr: "Passeport, visa, lettre d'admission, diplômes et traductions.", hintEn: "Passport, visa, admission letter, diplomas and translations." },
  copies: { fr: "Garder une copie numérique de vos documents", en: "Keep a digital copy of your documents", hintFr: "Sur votre téléphone ou dans un espace en ligne.", hintEn: "On your phone or in online storage." },
  arrival: { fr: "Prévoir le trajet de l'aéroport au logement", en: "Plan the trip from the airport to your housing", hintFr: "Notez l'adresse exacte et le moyen de transport.", hintEn: "Note the exact address and the transport." },
  enrolment: { fr: "Noter la date d'inscription sur place", en: "Note the on-site enrolment date", hintFr: "L'université l'indique dans votre lettre d'admission.", hintEn: "The university gives it in your admission letter." }
};

export default function DepartureChecklist({ country }: { country: string }) {
  const { t } = useLanguage();
  const [state, setState] = useState<DepartureState | null>(null);
  const [error, setError] = useState("");
  const [editingDate, setEditingDate] = useState(false);

  useEffect(() => {
    fetchMyDeparture().then(setState).catch(() => setState(null));
  }, []);

  if (!state) return null;
  const doneCount = state.items.filter((i) => i.done).length;

  const toggle = async (key: string, done: boolean) => {
    setError("");
    setState((prev) => prev && { ...prev, items: prev.items.map((i) => (i.key === key ? { ...i, done } : i)) });
    try {
      setState(await setMyDepartureItem(key, done));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Enregistrement impossible.", "Unable to save."));
      setState((prev) => prev && { ...prev, items: prev.items.map((i) => (i.key === key ? { ...i, done: !done } : i)) });
    }
  };

  const saveDate = async (value: string) => {
    setError("");
    try {
      setState(await setMyDepartureDate(value || null));
      setEditingDate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Enregistrement impossible.", "Unable to save."));
    }
  };

  const daysLeft = state.departureOn
    ? Math.round((new Date(`${state.departureOn}T12:00:00`).getTime() - new Date(new Date().toDateString() + " 12:00:00").getTime()) / 86400000)
    : null;
  const dateLabel = state.departureOn ? new Date(`${state.departureOn}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "";

  return (
    <section aria-labelledby="departure-title" className="overflow-hidden rounded-2xl border border-line bg-white">
      {/* Le compte à rebours, sur le violet de la marque. */}
      <div className="flex flex-wrap items-end justify-between gap-4 bg-brand-dark px-5 py-5 text-white sm:px-6">
        <div className="min-w-0">
          <h2 id="departure-title" className="font-voyage text-2xl font-semibold tracking-[-0.01em]">{t("Préparer votre départ", "Getting ready to leave")}</h2>
          <p className="mt-1 text-sm text-violet-100/85">
            {state.departureOn
              ? t(`Départ pour ${country || "votre destination"} le ${dateLabel}.`, `Leaving for ${country || "your destination"} on ${dateLabel}.`)
              : t("Indiquez votre date de départ pour suivre le compte à rebours.", "Add your departure date to follow the countdown.")}
          </p>
        </div>
        {state.departureOn && daysLeft !== null && !editingDate ? (
          <div className="text-right">
            <p className="font-voyage text-5xl font-semibold leading-none tabular-nums">{daysLeft > 0 ? daysLeft : 0}</p>
            <p className="mt-1 text-xs font-semibold text-[#c4b5fd]">{daysLeft > 1 ? t("jours avant le départ", "days to go") : daysLeft === 1 ? t("jour avant le départ", "day to go") : t("c'est le jour du départ", "it's departure day")}</p>
            <button type="button" onClick={() => setEditingDate(true)} className="mt-1 text-xs font-semibold text-white/80 underline underline-offset-2 hover:text-white">{t("Changer la date", "Change the date")}</button>
          </div>
        ) : (
          <label className="flex items-center gap-2 text-sm">
            <span className="sr-only">{t("Date de départ", "Departure date")}</span>
            <input
              type="date"
              defaultValue={state.departureOn || ""}
              min={new Date().toISOString().slice(0, 10)}
              onChange={(e) => e.target.value && saveDate(e.target.value)}
              className="rounded-xl border border-white/20 bg-white px-3 py-2 text-sm text-dark outline-none focus:ring-2 focus:ring-[#c4b5fd]"
            />
          </label>
        )}
      </div>

      <div className="px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-brand transition-[width] duration-300 ease-out" style={{ width: `${(doneCount / state.items.length) * 100}%` }} />
          </div>
          <span className="text-sm font-semibold tabular-nums text-mid">{t(`${doneCount} sur ${state.items.length}`, `${doneCount} of ${state.items.length}`)}</span>
        </div>
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        <ul className="mt-3 space-y-1">
          {state.items.map((item) => {
            const meta = ITEMS[item.key];
            if (!meta) return null;
            return (
              <li key={item.key}>
                <label className={cn("flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-[#f5f3ff]", item.done && "opacity-70")}>
                  <input type="checkbox" checked={item.done} onChange={(e) => toggle(item.key, e.target.checked)} className="peer sr-only" />
                  <span
                    className={cn(
                      "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40",
                      item.done ? "border-brand bg-brand text-white" : "border-[#c4b5fd] bg-white text-transparent"
                    )}
                    aria-hidden
                  >
                    <Check className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0">
                    <span className={cn("block text-sm font-semibold text-dark", item.done && "line-through decoration-[#c4b5fd] decoration-2")}>{t(meta.fr, meta.en)}</span>
                    <span className="block text-xs text-muted">{t(meta.hintFr, meta.hintEn)}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
