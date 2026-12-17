import StudentsPipelineBoard from "@/components/admin/StudentsPipelineBoard";
import { fetchRdvPipeline, type PipelineStageKey, type RdvPipelineStudent } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";

// Étapes de la partie « inscriptions universitaires » puis de la partie « visa ».
const UNIVERSITY_STAGES: PipelineStageKey[] = ["orientation", "no_application", "in_translation", "registration_blocked", "ready_to_apply", "applied", "waiting_response", "interview", "accepted", "rejected", "postponed", "on_hold"];
const VISA_STAGES: PipelineStageKey[] = ["accepted", "visa_payment_blocked", "visa_preparation", "visa_submitted", "completed", "visa_rejected", "visa_postponed", "on_hold"];

// « En attente » : côté visa si l'étudiant est déjà accepté par une université, sinon côté inscriptions.
function inMode(student: RdvPipelineStudent, mode: "university" | "visa") {
  if (student.stage !== "on_hold") return true;
  const accepted = student.applications.some((a) => a.status === "ACCEPTED");
  return mode === "visa" ? accepted : !accepted;
}

export function useRdvPipeline() {
  const [students, setStudents] = useState<RdvPipelineStudent[]>([]);
  useEffect(() => {
    fetchRdvPipeline().then((data) => setStudents(data.students)).catch(() => setStudents([]));
  }, []);
  return students;
}

// Pipeline des étudiants du Gestionnaire de dossiers : où en est chacun dans le parcours.
export default function RdvPipeline({ students, mode, profilePath = (id: string) => `/rdv/etudiants/${id}` }: { students: RdvPipelineStudent[]; mode: "university" | "visa"; profilePath?: (studentId: string) => string }) {
  const { t } = useLanguage();
  const stages = mode === "visa" ? VISA_STAGES : UNIVERSITY_STAGES;
  const visible = students.filter((student) => stages.includes(student.stage) && inMode(student, mode));
  const blockedStage: PipelineStageKey = mode === "visa" ? "visa_payment_blocked" : "registration_blocked";
  const blockedCount = students.filter((student) => student.stage === blockedStage).length;
  const labels: Partial<Record<PipelineStageKey, string>> =
    mode === "visa"
      ? { accepted: t("Accepté · visa à démarrer", "Accepted · visa to start"), visa_payment_blocked: t("Bloqué · paiement non réglé · tranche 2", "Blocked · tranche 2 payment due") }
      : {
          orientation: t("Entretien d'orientation", "Orientation interview"),
          no_application: t("Documents de l'université", "University documents"),
          accepted: t("Accepté par l'université", "Accepted by the university"),
          registration_blocked: t("Bloqué · paiement non réglé · tranche 1", "Blocked · tranche 1 payment due")
        };

  return (
    <section className="mt-6 rounded-[24px] border border-line bg-white p-5 shadow-sm sm:p-6" aria-label={t("Pipeline des étudiants", "Student pipeline")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-dark">
          {mode === "visa" ? t("Pipeline des étudiants · Visas", "Student pipeline · Visas") : t("Pipeline des étudiants · Inscriptions universitaires", "Student pipeline · University applications")}
        </h2>
        <span className="text-xs text-muted">{t(`${visible.length} étudiant${visible.length > 1 ? "s" : ""}`, `${visible.length} student(s)`)}</span>
      </div>
      {blockedCount > 0 && (
        <p className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="status">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          {mode === "visa"
            ? t(
                `${blockedCount} étudiant${blockedCount > 1 ? "s" : ""} bloqué${blockedCount > 1 ? "s" : ""} : tranche visa non réglée. Le dossier visa s'ouvre dès qu'un paiement (total ou partiel avec date limite) est enregistré.`,
                `${blockedCount} student(s) blocked: visa instalment unpaid. The visa file opens once a payment (full, or partial with a deadline) is recorded.`
              )
            : t(
                `${blockedCount} étudiant${blockedCount > 1 ? "s" : ""} bloqué${blockedCount > 1 ? "s" : ""} : tranche inscription non réglée. La candidature ne peut pas être déposée tant que la tranche 1 n'est pas soldée.`,
                `${blockedCount} student(s) blocked: registration instalment unpaid. The application cannot be filed until instalment 1 is fully paid.`
              )}
        </p>
      )}
      <p className="mt-1 mb-3 text-xs text-muted">{t("Passez la souris sur un étudiant pour voir où il en est, puis ouvrez sa fiche.", "Hover a student to see where they stand, then open their file.")}</p>
      <StudentsPipelineBoard students={visible} stages={stages} labels={labels} viewAll={false} profilePath={profilePath} />
    </section>
  );
}
