import RdvPipeline from "@/components/RdvPipeline";
import StageStudentsDrawer, { type StageDrawerData } from "@/components/StageStudentsDrawer";
import { KpiTile, StudentApplicationGroups, TaskList, appDrawerItems, buildInscriptionTasks, buildVisaTasks, type OpenApplication } from "@/pages/RdvDossiersPage";
import { fetchApplicationVisaDocuments, fetchMyRdvApplications, fetchRdvPipeline, type RdvMyApplication, type RdvPipelineStudent, type VisaDocumentChecklistItem } from "@/lib/auth";
import { Banknote, ClipboardList, Clock, FileText, GraduationCap, Plane, Send, Trophy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

const t = (fr: string) => fr;
const profilePath = (id: string) => `/conseiller/etudiants/${id}`;

// Vue admin (lecture seule) du portefeuille d'un Gestionnaire de dossiers : mêmes pipelines, mêmes actions du jour
// et mêmes candidatures que dans son espace, pour savoir exactement où il en est.
export default function AdminRdvOverview({ rdvUserId }: { rdvUserId: string }) {
  const [applications, setApplications] = useState<RdvMyApplication[] | null>(null);
  const [pipeline, setPipeline] = useState<RdvPipelineStudent[]>([]);
  const [docsByApp, setDocsByApp] = useState<Record<string, VisaDocumentChecklistItem[]>>({});
  const [drawer, setDrawer] = useState<StageDrawerData | null>(null);

  useEffect(() => {
    setApplications(null);
    setDocsByApp({});
    fetchRdvPipeline(rdvUserId).then((d) => setPipeline(d.students)).catch(() => setPipeline([]));
    fetchMyRdvApplications(rdvUserId)
      .then((apps) => {
        setApplications(apps);
        apps
          .filter((a) => a.visaStatus === "PREPARATION")
          .forEach((a) => fetchApplicationVisaDocuments(a.id).then((docs) => setDocsByApp((prev) => ({ ...prev, [a.id]: docs }))).catch(() => undefined));
      })
      .catch(() => setApplications([]));
  }, [rdvUserId]);

  const board = useMemo(() => {
    const apps = applications || [];
    const open = apps.filter((a) => a.status !== "ACCEPTED" && a.status !== "CLOSED" && a.status !== "POSTPONED");
    const toApply = apps.filter((a) => a.status === "READY_TO_APPLY");
    const waiting = apps.filter((a) => ["WAITING_UNIVERSITY_RESPONSE", "INTERVIEW_REQUIRED", "INTERVIEW_SCHEDULED", "INTERVIEW_COMPLETED"].includes(a.status));
    const accepted = apps.filter((a) => a.status === "ACCEPTED");
    const visaPrep = accepted.filter((a) => a.visaStatus === "PREPARATION");
    const visaSubmitted = accepted.filter((a) => a.visaStatus === "SUBMITTED");
    const visaDone = accepted.filter((a) => a.visaStatus === "ACCEPTED");
    const blocked = [...accepted.filter((a) => !a.visaStatus), ...visaPrep.filter((a) => a.visaPaymentDue)];
    const tasks = [...buildInscriptionTasks(apps, pipeline, t), ...buildVisaTasks(apps, docsByApp, t)].sort((x, y) => y.weight - x.weight);
    return { open, toApply, waiting, accepted, visaPrep, visaSubmitted, visaDone, blocked, tasks };
  }, [applications, pipeline, docsByApp]);

  if (!applications) return null;

  const tile = (icon: typeof Clock, label: string, hint: string, tone: string, list: RdvMyApplication[]) => (
    <KpiTile icon={icon} label={label} value={new Set(list.map((a) => a.studentId)).size} hint={hint} tone={tone}
      onClick={() => setDrawer({ title: label, hint, tone, icon, items: appDrawerItems(list), profilePath })} />
  );

  return (
    <>
      <section className="mt-6 rounded-[24px] border border-line bg-white p-5 shadow-sm sm:p-6">
        <h2 className="font-display text-lg font-bold text-dark">Son portefeuille</h2>
        <p className="mt-0.5 text-xs text-muted">Vue en lecture seule, identique à son espace. Cliquez sur un chiffre pour voir les étudiants.</p>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tile(ClipboardList, "Candidatures en cours", "étudiants suivis", "bg-violet-100 text-brand", board.open)}
          {tile(GraduationCap, "À déposer", "candidatures prêtes", "bg-amber-100 text-amber-600", board.toApply)}
          {tile(Clock, "Réponses attendues", "des universités", "bg-sky-100 text-sky-600", board.waiting)}
          {tile(Plane, "Acceptées", "passent au visa", "bg-emerald-100 text-emerald-600", board.accepted)}
          {tile(FileText, "Visa en préparation", "dossiers en cours", "bg-sky-100 text-sky-600", board.visaPrep)}
          {tile(Send, "Visas déposés", "décision attendue", "bg-violet-100 text-brand", board.visaSubmitted)}
          {tile(Trophy, "Visas obtenus", "dossiers terminés", "bg-emerald-100 text-emerald-600", board.visaDone)}
          {tile(Banknote, "Bloqués", "paiement non réglé", "bg-red-100 text-red-600", board.blocked)}
        </div>
        <StageStudentsDrawer data={drawer} onClose={() => setDrawer(null)} />
      </section>

      <div className="mt-6">
        <TaskList tasks={board.tasks} title="Ses actions du jour" readOnly />
      </div>

      <RdvPipeline students={pipeline} mode="university" profilePath={profilePath} />
      <RdvPipeline students={pipeline} mode="visa" profilePath={profilePath} />

      {board.open.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-bold text-dark">
            <ClipboardList className="h-5 w-5 text-brand" aria-hidden /> Ses candidatures universitaires
          </h2>
          <StudentApplicationGroups applications={board.open as OpenApplication[]} onChanged={() => undefined} readOnly profilePath={profilePath} />
        </section>
      )}
    </>
  );
}
