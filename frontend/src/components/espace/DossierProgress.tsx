import { completeApplicationInterview, type PaymentPlan, type StudentInterview, type UniversityApplication } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Check, ChevronDown, Plane, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { buildSteps, type StepState, type TimelineStep } from "./dossierSteps";

// « Votre parcours » : un carnet de voyage en 3 chapitres (documents, université, visa), les mêmes escales
// que l'itinéraire de l'en-tête. Le chapitre en cours est ouvert ; les chapitres terminés se replient.

type ChapterState = "done" | "current" | "rejected" | "upcoming";

const CHAPTERS: { key: string; fr: string; en: string; steps: string[]; laterFr: string; laterEn: string }[] = [
  { key: "docs", fr: "Vos documents", en: "Your documents", steps: ["documents", "orientation", "ready", "translation"], laterFr: "", laterEn: "" },
  { key: "uni", fr: "Votre université", en: "Your university", steps: ["applied", "interview", "decision"], laterFr: "Commence quand votre dossier est prêt et traduit.", laterEn: "Starts once your file is ready and translated." },
  { key: "visa", fr: "Votre visa", en: "Your visa", steps: ["visa-prep", "visa-submitted", "visa-decision"], laterFr: "Commence dès que l'université vous accepte.", laterEn: "Starts as soon as the university accepts you." }
];

function chapterState(steps: TimelineStep[]): ChapterState {
  if (!steps.length) return "upcoming";
  if (steps.some((s) => s.state === "rejected")) return "rejected";
  if (steps.every((s) => s.state === "done")) return "done";
  if (steps.some((s) => s.state === "current" || s.state === "done")) return "current";
  return "upcoming";
}

const STEP_ICON: Record<StepState, string> = {
  done: "bg-brand text-white",
  current: "bg-brand text-white",
  rejected: "bg-red-600 text-white",
  upcoming: "border border-line bg-white text-transparent"
};

export default function DossierProgress({
  dossierStage,
  applications,
  plans,
  interview,
  selectedId,
  onSelect,
  onRefresh
}: {
  dossierStage: string;
  applications: UniversityApplication[];
  plans?: PaymentPlan[];
  interview?: StudentInterview | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRefresh: () => void;
}) {
  const { t } = useLanguage();
  const reduced = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const application = applications.find((a) => a.id === selectedId) || applications[0] || null;

  const interviewAction = application ? (
    <div className="mt-2">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await completeApplicationInterview(application.id);
            onRefresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : t("Erreur.", "Error."));
          } finally {
            setBusy(false);
          }
        }}
        className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white transition-transform duration-150 active:scale-[0.97] disabled:opacity-60"
      >
        <Check className="h-3.5 w-3.5" aria-hidden /> {t("J'ai passé mon entretien", "I've had my interview")}
      </button>
      {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
    </div>
  ) : null;

  const { steps, headline, tone } = buildSteps({ dossierStage, application, t, interviewAction, plans, interview });
  const several = applications.length > 1;
  const chapters = CHAPTERS.map((chapter) => {
    const own = chapter.steps.map((key) => steps.find((s) => s.key === key)).filter((s): s is TimelineStep => Boolean(s));
    return { ...chapter, own, state: chapterState(own) };
  });
  const isOpen = (key: string, state: ChapterState) => opened[key] ?? (state === "current" || state === "rejected");
  const STATE_LABEL: Record<ChapterState, string> = {
    done: t("Terminé", "Done"),
    current: t("En cours", "In progress"),
    rejected: t("À revoir", "Needs attention"),
    upcoming: t("À venir", "Coming up")
  };

  return (
    <section className="rounded-2xl border border-line bg-white" aria-labelledby="journey-title">
      <div className="px-5 pt-5 sm:px-6">
        <h2 id="journey-title" className="font-voyage text-2xl font-semibold tracking-[-0.01em] text-dark">{t("Votre parcours", "Your journey")}</h2>
        <p className={cn("mt-1 text-sm font-semibold", tone === "danger" ? "text-red-600" : tone === "success" ? "text-emerald-700" : "text-brand")}>
          {several && application ? `${application.universityName} : ` : ""}{headline}
        </p>
      </div>

      {several && (
        <div className="mt-4 flex gap-2 overflow-x-auto px-5 pb-1 sm:px-6" role="tablist" aria-label={t("Choisir l'université à suivre", "Choose the university to follow")}>
          {applications.map((item) => {
            const selected = item.id === application?.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onSelect(item.id)}
                className={cn(
                  "shrink-0 rounded-xl border px-3.5 py-2 text-left transition-colors",
                  selected ? "border-brand-dark bg-brand-dark text-white" : "border-line bg-white text-dark hover:border-brand/50"
                )}
              >
                <span className="block max-w-[14rem] truncate text-sm font-bold">{item.universityName}</span>
                <span className={cn("block max-w-[14rem] truncate text-xs", selected ? "text-violet-200" : "text-muted")}>
                  {buildSteps({ dossierStage, application: item, t, plans }).headline}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <ol className="px-5 py-5 sm:px-6">
        {chapters.map((chapter, index) => {
          const last = index === chapters.length - 1;
          const open = isOpen(chapter.key, chapter.state);
          const canToggle = chapter.own.length > 0;
          return (
            <li key={chapter.key} className="relative flex gap-4">
              {/* Le fil du voyage : plein pour les chapitres terminés, en pointillés pour la suite. */}
              <div className="flex flex-col items-center">
                <span
                  className={cn(
                    "relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                    chapter.state === "done" && "bg-[#ede9fe] text-brand",
                    chapter.state === "current" && "bg-brand-dark text-white",
                    chapter.state === "rejected" && "bg-red-600 text-white",
                    chapter.state === "upcoming" && "border-2 border-dashed border-line bg-white font-voyage text-base font-semibold text-muted"
                  )}
                >
                  {chapter.state === "done" ? <Check className="h-5 w-5" aria-hidden /> : chapter.state === "current" ? <Plane className="h-[18px] w-[18px] rotate-45" aria-hidden /> : chapter.state === "rejected" ? <X className="h-5 w-5" aria-hidden /> : index + 1}
                </span>
                {!last && <span className={cn("my-1 flex-1", chapter.state === "done" ? "w-[3px] rounded-full bg-[#c4b5fd]" : "border-l-2 border-dashed border-line")} style={{ minHeight: "1.75rem" }} aria-hidden />}
              </div>

              <div className={cn("min-w-0 flex-1", last ? "" : "pb-6")}>
                <button
                  type="button"
                  onClick={() => canToggle && setOpened((prev) => ({ ...prev, [chapter.key]: !open }))}
                  aria-expanded={canToggle ? open : undefined}
                  disabled={!canToggle}
                  className="group flex w-full items-center gap-3 pt-1.5 text-left disabled:cursor-default"
                >
                  <span className="min-w-0 flex-1">
                    <span className={cn("block font-voyage text-lg font-semibold leading-tight", chapter.state === "upcoming" ? "text-muted" : "text-dark")}>
                      {t(chapter.fr, chapter.en)}
                    </span>
                    <span className={cn(
                      "mt-0.5 block text-xs font-semibold",
                      chapter.state === "done" ? "text-emerald-700" : chapter.state === "current" ? "text-brand" : chapter.state === "rejected" ? "text-red-600" : "text-muted"
                    )}>
                      {STATE_LABEL[chapter.state]}
                      {chapter.state === "done" && chapter.own.length > 0 && t(`, ${chapter.own.length} étapes`, `, ${chapter.own.length} steps`)}
                      {chapter.state === "upcoming" && !chapter.own.length && (chapter.laterFr ? ` : ${t(chapter.laterFr, chapter.laterEn).toLowerCase()}` : "")}
                    </span>
                  </span>
                  {canToggle && <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} aria-hidden />}
                </button>

                <AnimatePresence initial={false}>
                  {open && canToggle && (
                    <motion.div
                      key="steps"
                      initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                      animate={reduced ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                      exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                      className="overflow-hidden"
                    >
                      <ul className="mt-3 space-y-1.5">
                        {chapter.own.map((step) => (
                          <li
                            key={step.key}
                            className={cn(
                              "flex gap-3 rounded-xl px-3 py-2.5",
                              step.state === "current" && "bg-[#f5f3ff] ring-1 ring-[#ede9fe]",
                              step.state === "rejected" && "bg-red-50"
                            )}
                          >
                            <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full", STEP_ICON[step.state])}>
                              {step.state === "done" ? <Check className="h-3 w-3" aria-hidden /> : step.state === "rejected" ? <X className="h-3 w-3" aria-hidden /> : step.state === "current" ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : null}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className={cn("text-sm", step.state === "upcoming" ? "text-muted" : "font-semibold text-dark")}>
                                {step.label}
                                {step.state === "current" && <span className="ml-2 text-xs font-semibold text-brand">{t("vous êtes ici", "you are here")}</span>}
                              </p>
                              {step.detail}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
