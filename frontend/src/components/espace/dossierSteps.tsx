import { formatMoney, type PaymentPlan, type StudentInterview, type UniversityApplication } from "@/lib/auth";
import { AlertTriangle, Calendar, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";

export type StepState = "done" | "current" | "upcoming" | "rejected";

export type TimelineStep = {
  key: string;
  label: string;
  state: StepState;
  detail?: ReactNode;
};

type T = (fr: string, en: string) => string;

export type StepsResult = {
  steps: TimelineStep[];
  headline: string;
  tone: "progress" | "success" | "danger";
  doneCount: number;
};

// Étapes du parcours, des documents jusqu'à la décision du visa. L'action
// « J'ai passé mon entretien » est fournie par l'appelant (elle a son état).
export function buildSteps({
  dossierStage,
  application,
  t,
  interviewAction,
  plans = [],
  interview = null
}: {
  dossierStage: string;
  application: UniversityApplication | null;
  t: T;
  interviewAction?: ReactNode;
  /** Plans de paiement de l'étudiant : la tranche inscription non réglée bloque le dépôt. */
  plans?: PaymentPlan[];
  /** Entretien d'orientation avec le Gestionnaire de dossiers (choix de l'université). */
  interview?: StudentInterview | null;
}): StepsResult {
  const documentsDone = dossierStage !== "DOCUMENTS";
  const readyDone = Boolean(application);
  const appliedDone = Boolean(application?.appliedAt);
  const inTranslation = application?.status === "READY_TO_APPLY" && !application.translationDoneAt;
  const unpaidPlan = application?.status === "READY_TO_APPLY" ? plans.find((p) => p.countryId === application.countryId && !p.tranche1.complete) : undefined;
  const isAccepted = application?.status === "ACCEPTED";
  const isRejected = application?.status === "REJECTED" || application?.status === "CLOSED";
  const visaStatus = application?.visaStatus;

  const steps: TimelineStep[] = [
    { key: "documents", label: t("Dépôt des documents", "Document submission"), state: documentsDone ? "done" : "current" },
    {
      key: "orientation",
      label: t("Entretien d'orientation · choix de l'université", "Orientation interview · university choice"),
      state: readyDone ? "done" : documentsDone ? "current" : "upcoming",
      detail:
        !readyDone && documentsDone ? (
          <p className="mt-0.5 text-xs text-mid">
            {interview?.status === "SCHEDULED" && interview.scheduledAt
              ? t(`Entretien prévu le ${new Date(interview.scheduledAt).toLocaleString("fr-FR")} avec ${interview.rdvName || "votre Gestionnaire de dossiers"}.`, `Interview on ${new Date(interview.scheduledAt).toLocaleString("fr-FR")} with your file manager.`)
              : interview?.confirmedAt
                ? t(`${interview.rdvName || "Votre Gestionnaire de dossiers"} va vous contacter pour choisir ensemble votre université.`, `${interview.rdvName || "Your file manager"} will contact you to choose your university together.`)
                : t("Votre conseiller(ère) désigne le Gestionnaire de dossiers qui prendra votre dossier.", "Your advisor is appointing the file manager who will take your file.")}
          </p>
        ) : undefined
    },
    { key: "ready", label: t("Dossier prêt à postuler", "File ready to apply"), state: readyDone ? "done" : "upcoming" }
  ];

  if (application) {
    steps.push({
      key: "translation",
      label: t("Traduction des documents", "Document translation"),
      state: inTranslation ? "current" : "done",
      detail: inTranslation ? (
        <p className="mt-0.5 text-xs text-mid">{t("Vos documents sont en cours de traduction par l'agence.", "The agency is translating your documents.")}</p>
      ) : undefined
    });
    steps.push({
      key: "applied",
      label: t("Candidature déposée", "Application submitted"),
      state: appliedDone ? "done" : inTranslation ? "upcoming" : "current",
      detail: (
        <>
          <p className="mt-0.5 text-xs font-semibold text-mid">
            {application.universityName}
            {application.fieldOfStudy ? ` · ${application.fieldOfStudy}` : ""} · {application.countryName}
          </p>
          {unpaidPlan && (
            <div className="mt-1.5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                <strong>{t("Candidature bloquée : paiement non réglé.", "Application on hold: payment not settled.")}</strong>{" "}
                {t(
                  `Il reste ${formatMoney(unpaidPlan.tranche1.remaining, unpaidPlan.currency)} à payer (tranche inscription). Votre candidature sera déposée dès le règlement auprès de votre conseiller(ère) commercial(e).`,
                  `${formatMoney(unpaidPlan.tranche1.remaining, unpaidPlan.currency)} left to pay (registration instalment). Your application will be submitted once you pay your advisor.`
                )}
              </span>
            </div>
          )}
        </>
      )
    });

    if (application.interviewDate) {
      steps.push({
        key: "interview",
        label: t("Entretien université", "University interview"),
        state: application.status === "INTERVIEW_SCHEDULED" ? "current" : "done",
        detail: (
          <div className="mt-1.5 rounded-xl bg-violet-50 px-3 py-2 text-xs text-violet-700">
            <p className="flex items-center gap-1.5 font-semibold">
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              {new Date(application.interviewDate).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
            </p>
            {application.interviewLink && (
              <a href={application.interviewLink} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-1 underline">
                <ExternalLink className="h-3 w-3" /> {t("Rejoindre", "Join")}
              </a>
            )}
            {application.interviewInstructions && <p className="mt-1">{application.interviewInstructions}</p>}
            {application.status === "INTERVIEW_SCHEDULED" && interviewAction}
          </div>
        )
      });
    }

    steps.push({
      key: "decision",
      label: isAccepted ? t("Candidature acceptée", "Application accepted") : isRejected ? t("Candidature refusée", "Application rejected") : t("Décision de l'université", "University decision"),
      state: isAccepted ? "done" : isRejected ? "rejected" : appliedDone ? "current" : "upcoming",
      detail: isRejected && application.decisionReason ? (
        <p className="mt-0.5 text-xs text-red-500">{t("Motif", "Reason")} : {application.decisionReason}</p>
      ) : undefined
    });

    if (isAccepted) {
      steps.push({ key: "visa-prep", label: t("Préparation du dossier visa", "Visa file preparation"), state: visaStatus ? "done" : "current" });
      steps.push({
        key: "visa-submitted",
        label: t("Dossier visa déposé", "Visa file submitted"),
        state: visaStatus && ["SUBMITTED", "ACCEPTED", "REJECTED"].includes(visaStatus) ? "done" : visaStatus === "PREPARATION" ? "current" : "upcoming"
      });
      steps.push({
        key: "visa-decision",
        label: visaStatus === "ACCEPTED" ? t("Visa accepté 🎉", "Visa accepted 🎉") : visaStatus === "REJECTED" ? t("Visa refusé", "Visa rejected") : t("Décision du visa", "Visa decision"),
        state: visaStatus === "ACCEPTED" ? "done" : visaStatus === "REJECTED" ? "rejected" : visaStatus === "SUBMITTED" ? "current" : "upcoming",
        detail:
          visaStatus === "REJECTED" && application.visaDecisionReason ? (
            <p className="mt-0.5 text-xs text-red-500">{t("Motif", "Reason")} : {application.visaDecisionReason}</p>
          ) : application.visaPrepMeetingAt || application.visaEmbassyAppointmentAt ? (
            <div className="mt-1 space-y-1">
              {application.visaPrepMeetingAt && (
                <p className="text-xs text-violet-600">
                  {t("Réunion de préparation", "Prep meeting")} : {new Date(application.visaPrepMeetingAt).toLocaleString("fr-FR")}
                  {application.visaPrepMeetingLocation && application.visaPrepMeetingType === "ONLINE" && (
                    <> · <a href={application.visaPrepMeetingLocation} target="_blank" rel="noreferrer" className="underline">{t("lien", "link")}</a></>
                  )}
                  {application.visaPrepMeetingLocation && application.visaPrepMeetingType === "IN_PERSON" && <> · {application.visaPrepMeetingLocation}</>}
                </p>
              )}
              {application.visaEmbassyAppointmentAt && (
                <p className="text-xs text-amber-600">
                  {t("Rendez-vous ambassade", "Embassy appointment")} : {new Date(application.visaEmbassyAppointmentAt).toLocaleString("fr-FR")}
                </p>
              )}
            </div>
          ) : undefined
      });
    }
  }

  const current = steps.find((s) => s.state === "current");
  const rejected = [...steps].reverse().find((s) => s.state === "rejected");
  const finished = steps.find((s) => s.key === "visa-decision" && s.state === "done");
  const blocked = Boolean(unpaidPlan) && !rejected;
  return {
    steps,
    headline: finished
      ? t("Parcours terminé — visa obtenu", "Journey complete — visa obtained")
      : rejected
        ? rejected.label
        : blocked
          ? t("Candidature bloquée : paiement à régler", "Application on hold: payment due")
          : current
            ? current.label
            : t("Dossier en cours", "File in progress"),
    tone: finished ? "success" : rejected || blocked ? "danger" : "progress",
    doneCount: steps.filter((s) => s.state === "done").length
  };
}
