import Flag from "@/components/espace/CountryFlag";
import { UserAvatar } from "@/components/ui/user-avatar";
import { markWelcomeSeen } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { FileText, GraduationCap, MessageSquare, Plane, UserRound } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// Première visite de l'espace étudiant : un accueil plein écran, en 3 temps
// (bienvenue + destination, l'équipe, le parcours). Montré une seule fois (enregistré côté serveur).


type Person = { name: string; role: string } | null;

export default function WelcomeExperience({
  firstName,
  country,
  advisor,
  manager,
  onDone
}: {
  firstName: string;
  country: string;
  advisor: Person;
  manager: Person;
  onDone: () => void;
}) {
  const { t } = useLanguage();
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const last = 2;

  const finish = () => {
    if (leaving) return;
    setLeaving(true);
    markWelcomeSeen().catch(() => undefined);
    window.setTimeout(onDone, reduced ? 0 : 450);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
      if (event.key === "ArrowRight" || event.key === "Enter") setStep((s) => (s < last ? s + 1 : s));
      if (event.key === "ArrowLeft") setStep((s) => Math.max(0, s - 1));
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const slide = {
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: 24, filter: "blur(6px)" },
    animate: { opacity: 1, y: 0, filter: "blur(0px)" },
    exit: reduced ? { opacity: 0 } : { opacity: 0, y: -16, filter: "blur(6px)" },
    transition: { duration: reduced ? 0.1 : 0.5, ease: [0.22, 1, 0.36, 1] as const }
  };

  const destination = country || t("l'étranger", "abroad");

  return createPortal(
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: leaving ? 0 : 1 }}
      transition={{ duration: 0.4 }}
      className="fixed inset-0 z-[10002] flex items-center justify-center overflow-hidden bg-brand-dark px-5 text-white"
    >
      <button type="button" onClick={finish} className="absolute right-5 top-5 rounded-full px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/15 hover:text-white">
        {t("Passer", "Skip")}
      </button>

      <div className="relative w-full max-w-2xl text-center">
        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.div key="hello" {...slide}>
              <h1 id="welcome-title" className="font-voyage text-5xl font-semibold leading-[1.02] tracking-[-0.025em] sm:text-7xl">
                {t("Bienvenue", "Welcome")}, {firstName} !
              </h1>
              <p className="mx-auto mt-4 max-w-lg text-base text-white/85 sm:text-lg">
                {t("Votre aventure pour étudier en", "Your journey to study in")} <strong className="text-white">{destination}</strong> {t("commence ici. Nous sommes à vos côtés jusqu'au départ.", "starts here. We are with you until departure.")}
              </p>

              {/* Tunisie → destination, avec l'avion qui traverse. */}
              <div className="relative mx-auto mt-10 flex max-w-md items-center justify-between gap-3">
                <span className="flex flex-col items-center gap-1.5">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-lg"><Flag country="Tunisie" /></span>
                  <span className="text-xs font-bold text-white/85">Tunisie</span>
                </span>
                <span className="relative h-10 flex-1">
                  <span className="absolute left-0 right-0 top-1/2 border-t-2 border-dashed border-white/40" aria-hidden />
                  <motion.span
                    className="absolute top-1/2 -translate-y-1/2"
                    initial={reduced ? { left: "calc(100% - 2.25rem)" } : { left: "0%" }}
                    animate={{ left: "calc(100% - 2.25rem)" }}
                    transition={{ duration: reduced ? 0 : 2.2, delay: 0.6, ease: [0.45, 0, 0.2, 1] }}
                    aria-hidden
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-brand shadow-[0_6px_18px_rgba(46,16,101,.45)]">
                      <Plane className="h-5 w-5 rotate-45" />
                    </span>
                  </motion.span>
                </span>
                <span className="flex flex-col items-center gap-1.5">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-lg"><Flag country={country} /></span>
                  <span className="max-w-[7rem] truncate text-xs font-bold text-white/85">{destination}</span>
                </span>
              </div>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div key="team" {...slide}>
              <h2 id="welcome-title" className="font-voyage text-4xl font-semibold tracking-[-0.02em] sm:text-6xl">{t("Votre équipe", "Your team")}</h2>
              <p className="mx-auto mt-3 max-w-lg text-white/85">{t("Deux personnes suivent votre dossier, chacune à son étape. Une question ? Écrivez-leur, elles vous répondent.", "Two people follow your file, each at their step. A question? Write to them.")}</p>
              <div className="mx-auto mt-8 grid max-w-xl gap-3 sm:grid-cols-2">
                {[
                  { person: advisor, title: t("Conseiller(ère) commercial(e)", "Advisor"), text: t("Votre inscription, vos documents et vos paiements", "Your enrolment, documents and payments"), icon: MessageSquare, pending: t("Attribué(e) très bientôt", "Assigned very soon") },
                  { person: manager, title: t("Gestionnaire de dossiers", "File manager"), text: t("Le choix des universités, les candidatures et le visa", "University choice, applications and visa"), icon: GraduationCap, pending: t("Vous sera présenté(e) à l'étape université", "Introduced at the university step") }
                ].map((card, index) => (
                  <motion.div
                    key={card.title}
                    initial={reduced ? false : { opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.15 + index * 0.15, duration: 0.45 }}
                    className="rounded-2xl bg-white/[0.07] p-5 text-left"
                  >
                    <p className="text-xs font-semibold text-violet-200">{card.title}</p>
                    <div className="mt-3 flex items-center gap-3">
                      {card.person ? <UserAvatar name={card.person.name} size="md" /> : <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/20"><UserRound className="h-6 w-6" aria-hidden /></span>}
                      <div className="min-w-0">
                        <p className="truncate font-display text-lg font-bold">{card.person?.name || card.pending}</p>
                        <p className="text-xs text-white/75">{card.text}</p>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div key="journey" {...slide}>
              <h2 id="welcome-title" className="font-voyage text-4xl font-semibold tracking-[-0.02em] sm:text-6xl">{t("Votre parcours en 3 étapes", "Your journey in 3 steps")}</h2>
              <p className="mx-auto mt-3 max-w-lg text-white/85">{t("Votre espace vous montre toujours la prochaine chose à faire. Vous suivez tout, en temps réel.", "Your space always shows the next thing to do. You follow everything in real time.")}</p>
              <ol className="mx-auto mt-8 grid max-w-2xl gap-3 sm:grid-cols-3">
                {[
                  { icon: FileText, title: t("Vos documents", "Your documents"), text: t("Vous les déposez en ligne, votre conseiller(ère) les valide.", "You upload them online, your advisor approves them.") },
                  { icon: GraduationCap, title: t("Votre université", "Your university"), text: t("Choix avec votre gestionnaire, puis dépôt de la candidature.", "Chosen with your manager, then the application is filed.") },
                  { icon: Plane, title: t("Votre visa", "Your visa"), text: t("Dossier visa préparé avec vous, jusqu'au départ.", "Visa file prepared with you, until departure.") }
                ].map((item, index) => (
                  <motion.li
                    key={item.title}
                    initial={reduced ? false : { opacity: 0, y: 18, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ delay: 0.15 + index * 0.18, duration: 0.45 }}
                    className="relative rounded-2xl bg-white/[0.07] p-5 text-left"
                  >
                    <span className="absolute right-5 top-4 font-voyage text-3xl font-semibold text-[#c4b5fd]">{index + 1}</span>
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-brand shadow"><item.icon className="h-5 w-5" aria-hidden /></span>
                    <p className="mt-3 font-display text-base font-bold">{item.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-white/80">{item.text}</p>
                  </motion.li>
                ))}
              </ol>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="mt-10 flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={() => (step < last ? setStep(step + 1) : finish())}
            className="inline-flex items-center gap-2 rounded-full bg-white px-8 py-3.5 text-base font-bold text-brand-dark transition-transform duration-150 ease-[cubic-bezier(.23,1,.32,1)] hover:bg-[#ede9fe] active:scale-[0.97]"
          >
            {step < last ? t("Suivant", "Next") : t("Commencer", "Get started")}
          </button>
          <div className="flex items-center gap-2" aria-label={t("Étapes de l'accueil", "Welcome steps")}>
            {[0, 1, 2].map((i) => (
              <button
                key={i}
                type="button"
                onClick={() => setStep(i)}
                aria-label={t(`Étape ${i + 1}`, `Step ${i + 1}`)}
                aria-current={i === step ? "step" : undefined}
                className={cn("h-2 rounded-full transition-[width,background-color] duration-300", i === step ? "w-7 bg-white" : "w-2 bg-white/30 hover:bg-white/60")}
              />
            ))}
          </div>
        </div>
      </div>
    </motion.div>,
    document.body
  );
}
