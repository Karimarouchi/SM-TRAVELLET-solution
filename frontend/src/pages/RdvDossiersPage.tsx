import {
  acceptVisa,
  fetchApplicationVisaDocuments,
  fetchMyRdvApplications,
  formatMoney,
  getSession,
  rejectVisa,
  reviewApplicationVisaDocument,
  scheduleVisaEmbassyAppointment,
  launchVisaExplainMeet,
  openProtectedFile,
  scheduleVisaPrepMeeting,
  submitVisaFile,
  type RdvMyApplication,
  type VisaDocumentChecklistItem
} from "@/lib/auth";
import SeeAllButton from "@/components/ui/see-all-button";
import { fetchRdvInterviews, type RdvPipelineStudent, type StudentInterview } from "@/lib/auth";
import { InterviewCard } from "@/components/RdvInterviewsSection";
import { SkeletonPage } from "@/components/ui/skeleton";
import StaffVisaUploadButton from "@/components/StaffVisaUploadButton";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { MeetLinkButton } from "@/components/MeetLinkButton";
import { confirmDialog } from "@/components/ui/dialog-host";
import { FancySelect } from "@/components/ui/fancy-select";
import { AlertTriangle, ArrowDownUp, ArrowRight, Banknote, Calendar, CalendarClock, CheckCircle2, ChevronDown, ClipboardList, Clock, FileText, GraduationCap, Landmark, ListChecks, Plane, Search, Send, ThumbsDown, ThumbsUp, Video, XCircle } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import ApplicationTimeline, { PostponeModal } from "@/components/admin/ApplicationTimeline";
import MyCommissionsCard, { RDV_INSCRIPTION_STAGES, RDV_VISA_STAGES } from "@/components/MyCommissionsCard";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import RdvPriorityActions from "@/components/RdvPriorityActions";
import RdvStudentSearch from "@/components/RdvStudentSearch";
import RdvPipeline, { useRdvPipeline } from "@/components/RdvPipeline";
import { studentProfilePath } from "@/lib/utils";
import { actionIconClass, rdvTaskCategory } from "@/lib/actionStyles";
import StageStudentsDrawer, { type StageDrawerData, type StageDrawerItem } from "@/components/StageStudentsDrawer";

function docStatusMeta(t: (fr: string, en: string) => string): Record<VisaDocumentChecklistItem["status"], { label: string; color: string; icon: typeof Clock }> {
  return {
    PENDING: { label: t("À déposer", "To upload"), color: "bg-slate-100 text-slate-600 border-slate-200", icon: Clock },
    SUBMITTED: { label: t("Envoyé · à valider", "Sent · to review"), color: "bg-amber-50 text-amber-700 border-amber-200", icon: Clock },
    VALIDATED: { label: t("Validé", "Approved"), color: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: CheckCircle2 },
    REJECTED: { label: t("Refusé", "Rejected"), color: "bg-red-50 text-red-600 border-red-200", icon: XCircle }
  };
}

function VisaDocumentReviewRow({
  applicationId,
  doc,
  onReviewed,
  allowRejectValidated = false
}: {
  applicationId: string;
  doc: VisaDocumentChecklistItem;
  onReviewed: (d: VisaDocumentChecklistItem) => void;
  /** Refus d'un document déjà validé par le conseiller(ère) commercial(e). Pas de dépôt, pas de validation. */
  allowRejectValidated?: boolean;
}) {
  const { t } = useLanguage();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const meta = docStatusMeta(t)[doc.status];
  const StatusIcon = meta.icon;
  const canReject = allowRejectValidated && (doc.status === "VALIDATED" || doc.status === "SUBMITTED");
  const canValidate = allowRejectValidated && (doc.status === "SUBMITTED" || doc.status === "REJECTED") && Boolean(doc.fileUrl);

  const handleValidate = async () => {
    setBusy(true);
    setError("");
    try {
      onReviewed(await reviewApplicationVisaDocument(applicationId, doc.requirementId, "VALIDATED"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Erreur.", "Error."));
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    setBusy(true);
    setError("");
    try {
      onReviewed(await reviewApplicationVisaDocument(applicationId, doc.requirementId, "REJECTED", reason.trim()));
      setRejecting(false);
      setReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Erreur.", "Error."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-focus={`visadoc:${doc.requirementId}`} className="rounded-xl border border-line bg-slate-50/60 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
          <div>
            <p className="text-xs font-semibold text-dark">
              {doc.name}
              {doc.required && <span className="ml-1 text-red-500">*</span>}
            </p>
            {doc.originalFilename && (
              doc.fileUrl && allowRejectValidated ? (
                <button type="button" onClick={() => openProtectedFile(doc.fileUrl!).catch((err) => setError(err instanceof Error ? err.message : t("Impossible d'ouvrir ce document.", "Unable to open this document.")))} className="mt-0.5 text-left text-[11px] text-brand underline">{doc.originalFilename}</button>
              ) : (
                <p className="mt-0.5 text-[11px] text-muted">{doc.originalFilename}</p>
              )
            )}
          </div>
        </div>
        <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold", meta.color)}>
          <StatusIcon className="h-2.5 w-2.5" /> {meta.label}
        </span>
      </div>

      {doc.status === "REJECTED" && doc.rejectionReason && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] text-red-600">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> {doc.rejectionReason}
        </div>
      )}

      {doc.status === "REJECTED" && (
        <p className="mt-2 text-[11px] text-muted">{t("L'étudiant, le conseiller(ère) commercial(e) ou vous pouvez déposer le nouveau fichier. Le dossier reste ici.", "The student, the advisor or you can upload the new file. The file stays here.")}</p>
      )}

      {allowRejectValidated && doc.status !== "VALIDATED" && (
        <StaffVisaUploadButton applicationId={applicationId} doc={doc} onUploaded={onReviewed} />
      )}
      {canValidate && (
        <button type="button" disabled={busy} onClick={handleValidate} className="mr-2 mt-2 inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-60">
          <CheckCircle2 className="h-3 w-3" /> {t("Valider", "Approve")}
        </button>
      )}
      {canReject && (
        <div className="mt-2">
          {rejecting ? (
            <div className="space-y-1.5">
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("Motif du refus (obligatoire)", "Rejection reason (required)")}
                rows={2}
                className="w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px]"
              />
              <div className="flex gap-1.5">
                <button type="button" disabled={busy || !reason.trim()} onClick={handleReject} className="rounded-lg bg-red-500 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-60">
                  {t("Confirmer le refus", "Confirm rejection")}
                </button>
                <button type="button" onClick={() => { setRejecting(false); setReason(""); }} className="rounded-lg border border-line px-2.5 py-1 text-[11px] font-semibold text-muted">
                  {t("Annuler", "Cancel")}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" disabled={busy} onClick={() => setRejecting(true)} className="inline-flex items-center gap-1 rounded-lg bg-red-500 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-60">
              <ThumbsDown className="h-3 w-3" /> {t("Refuser", "Reject")}
            </button>
          )}
        </div>
      )}
      {error && <p className="mt-1.5 text-[11px] text-red-500">{error}</p>}
    </div>
  );
}

const VISA_STEP_META: Record<string, { label: string; color: string }> = {
  PREPARATION: { label: "Préparation", color: "bg-amber-50 text-amber-700 border-amber-200" },
  SUBMITTED: { label: "Dossier déposé", color: "bg-blue-50 text-blue-700 border-blue-200" },
  ACCEPTED: { label: "Visa accepté", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  REJECTED: { label: "Visa refusé", color: "bg-red-50 text-red-600 border-red-200" }
};

function RejectModal({ onClose, onConfirm }: { onClose: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!reason.trim()) {
      setError("Un motif est obligatoire.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onConfirm(reason.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <h3 className="font-display text-lg font-semibold text-dark">Refuser le visa</h3>
        <p className="mt-1 text-xs text-muted">Cette décision est définitive. L'étudiant pourra ouvrir une nouvelle candidature s'il le souhaite.</p>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Motif du refus (obligatoire)"
          rows={3}
          className="mt-3 w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm"
        />
        {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-xs font-semibold text-muted">Annuler</button>
          <button type="button" disabled={saving} onClick={submit} className="rounded-lg bg-red-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">Confirmer le refus</button>
        </div>
      </div>
    </div>
  );
}

function toDatetimeLocalValue(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function PrepMeetingModal({
  app,
  onClose,
  onConfirm
}: {
  app: RdvMyApplication;
  onClose: () => void;
  onConfirm: (payload: { date: string; type: "ONLINE" | "IN_PERSON"; location: string; instructions?: string }) => Promise<void>;
}) {
  const [date, setDate] = useState(toDatetimeLocalValue(app.visaPrepMeetingAt));
  const [type, setType] = useState<"ONLINE" | "IN_PERSON">(app.visaPrepMeetingType || "ONLINE");
  const [location, setLocation] = useState(app.visaPrepMeetingLocation || "");
  const [instructions, setInstructions] = useState(app.visaPrepMeetingInstructions || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!date) { setError("La date et l'heure sont obligatoires."); return; }
    if (!location.trim()) { setError(type === "ONLINE" ? "Le lien de la réunion (Meet) est obligatoire." : "L'adresse est obligatoire."); return; }
    setSaving(true);
    setError("");
    try {
      await onConfirm({ date: new Date(date).toISOString(), type, location: location.trim(), instructions: instructions.trim() || undefined });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <h3 className="font-display text-lg font-semibold text-dark">Réunion de préparation à l'entretien visa</h3>
        <p className="mt-1 text-xs text-muted">L'étudiant sera notifié par email de la date choisie.</p>

        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => setType("ONLINE")} className={cn("flex-1 rounded-lg border px-3 py-2 text-xs font-semibold", type === "ONLINE" ? "border-brand bg-brand/10 text-brand" : "border-line text-muted")}>
            <Video className="mx-auto mb-1 h-4 w-4" /> Meet (en ligne)
          </button>
          <button type="button" onClick={() => setType("IN_PERSON")} className={cn("flex-1 rounded-lg border px-3 py-2 text-xs font-semibold", type === "IN_PERSON" ? "border-brand bg-brand/10 text-brand" : "border-line text-muted")}>
            <Landmark className="mx-auto mb-1 h-4 w-4" /> Présentiel
          </button>
        </div>

        <label className="mt-3 block text-xs font-medium text-mid">Date et heure</label>
        <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm" />

        <label className="mt-3 block text-xs font-medium text-mid">{type === "ONLINE" ? "Lien de la réunion (Meet)" : "Adresse"}</label>
        <input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder={type === "ONLINE" ? "https://meet.google.com/..." : "Adresse du rendez-vous"}
          className="mt-1 w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm"
        />
        {type === "ONLINE" && <MeetLinkButton applicationId={app.id} kind="visaPrep" date={date} onCreated={setLocation} />}

        <label className="mt-3 block text-xs font-medium text-mid">Instructions (optionnel)</label>
        <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm" />

        {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-xs font-semibold text-muted">Annuler</button>
          <button type="button" disabled={saving} onClick={submit} className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">Enregistrer</button>
        </div>
      </div>
    </div>
  );
}

function EmbassyAppointmentModal({
  app,
  onClose,
  onConfirm
}: {
  app: RdvMyApplication;
  onClose: () => void;
  onConfirm: (date: string) => Promise<void>;
}) {
  const [date, setDate] = useState(toDatetimeLocalValue(app.visaEmbassyAppointmentAt));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!date) { setError("La date et l'heure sont obligatoires."); return; }
    setSaving(true);
    setError("");
    try {
      await onConfirm(new Date(date).toISOString());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <h3 className="font-display text-lg font-semibold text-dark">Rendez-vous à l'ambassade</h3>
        <p className="mt-1 text-xs text-muted">Date obtenue auprès de l'ambassade/du consulat pour l'entretien visa. L'étudiant sera notifié par email.</p>

        <label className="mt-3 block text-xs font-medium text-mid">Date et heure</label>
        <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm" />

        {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-xs font-semibold text-muted">Annuler</button>
          <button type="button" disabled={saving} onClick={submit} className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">Enregistrer</button>
        </div>
      </div>
    </div>
  );
}

type VisaFilter = "all" | "preparation" | "submitted" | "done";
type TaskTone = "danger" | "warning" | "info" | "success";
export type Task = { key: string; tone: TaskTone; icon: typeof Clock; title: string; text: string; weight: number; target: string; cta: string; href?: string; profileOf?: string };


// Tuile calme (audit unslop) : icône violette pour toutes, libellé en casse normale.
export function KpiTile({ icon: Icon, label, value, hint, onClick }: { icon: typeof Clock; label: string; value: ReactNode; hint: string; tone?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="min-w-0 rounded-2xl border border-line bg-white p-4 text-left transition-colors hover:border-brand/40">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-light text-brand"><Icon className="h-[18px] w-[18px]" aria-hidden /></span>
        <p className="min-w-0 truncate text-sm font-medium text-mid">{label}</p>
      </div>
      <p className="mt-3 font-display text-3xl font-semibold leading-none tabular-nums text-dark">{value}</p>
      <p className="mt-1 text-[11px] text-muted">{hint}</p>
    </button>
  );
}

export function appDrawerItems(apps: RdvMyApplication[], detail?: (a: RdvMyApplication) => Partial<StageDrawerItem>): StageDrawerItem[] {
  return apps.map((a) => ({
    key: a.id,
    studentId: a.studentId,
    name: a.studentName,
    line: a.universityName || "",
    country: a.countryName || undefined,
    ...(detail ? detail(a) : {})
  }));
}

type GroupSort = "priority" | "az" | "za" | "recent" | "count";
type GroupFilter = "all" | "action" | "ready" | "waiting" | "interview" | "rejected";
const GROUP_FILTER_STATUSES: Record<Exclude<GroupFilter, "all" | "action">, string[]> = {
  ready: ["READY_TO_APPLY"],
  waiting: ["APPLIED", "WAITING_UNIVERSITY_RESPONSE"],
  interview: ["INTERVIEW_REQUIRED", "INTERVIEW_SCHEDULED", "INTERVIEW_COMPLETED"],
  rejected: ["REJECTED"]
};
const normText = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export type OpenApplication =Parameters<typeof ApplicationTimeline>[0]["applications"][number] & { studentId: string; studentName: string };

// Une ligne par étudiant : on l'ouvre pour voir toutes les universités où il a postulé.
export function StudentApplicationGroups({ applications, onChanged, readOnly = false, profilePath = (id: string) => studentProfilePath("RDV", id) }: { applications: OpenApplication[]; onChanged: () => void; readOnly?: boolean; profilePath?: (studentId: string) => string }) {
  const { t } = useLanguage();
  // Ordre : 1) dossiers avec une action à faire, 2) réponse d'université attendue dont la date
  // d'étude (jour J) est arrivée, 3) le reste par ordre alphabétique.
  const groups = useMemo(() => {
    const now = Date.now();
    const needsAction = (a: OpenApplication) =>
      (a.status === "READY_TO_APPLY" && !a.registrationPaymentDue && !(a as { translationsPending?: unknown[] }).translationsPending?.length && !!a.translationDoneAt) ||
      a.status === "INTERVIEW_REQUIRED" ||
      a.status === "INTERVIEW_COMPLETED" ||
      a.status === "REJECTED" ||
      (a.status === "INTERVIEW_SCHEDULED" && !!a.interviewDate && new Date(a.interviewDate).getTime() < now - 2 * 3600 * 1000) ||
      (a.status === "WAITING_UNIVERSITY_RESPONSE" && !!a.appliedAt && now - new Date(a.appliedAt).getTime() > 10 * DAY);
    const dayJReached = (a: OpenApplication) =>
      ["WAITING_UNIVERSITY_RESPONSE", "INTERVIEW_REQUIRED", "INTERVIEW_SCHEDULED", "INTERVIEW_COMPLETED"].includes(a.status) &&
      !!a.studyDate && new Date(`${String(a.studyDate).slice(0, 10)}T00:00:00`).getTime() <= now;
    const map = new Map<string, { studentId: string; name: string; apps: OpenApplication[]; rank: number; updated: number }>();
    for (const app of applications) {
      const group = map.get(app.studentId) ?? { studentId: app.studentId, name: app.studentName, apps: [], rank: 2, updated: 0 };
      group.apps.push(app);
      group.rank = Math.min(group.rank, needsAction(app) ? 0 : dayJReached(app) ? 1 : 2);
      group.updated = Math.max(group.updated, app.updatedAt ? new Date(app.updatedAt).getTime() : 0);
      map.set(app.studentId, group);
    }
    return [...map.values()];
  }, [applications]);

  // Recherche (nom, université, pays), tri et filtre par étape.
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<GroupSort>("priority");
  const [stageFilter, setStageFilter] = useState<GroupFilter>("all");
  const sorted = useMemo(() => {
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "fr");
    const compare: Record<GroupSort, (a: (typeof groups)[number], b: (typeof groups)[number]) => number> = {
      priority: (a, b) => a.rank - b.rank || byName(a, b),
      az: byName,
      za: (a, b) => byName(b, a),
      recent: (a, b) => b.updated - a.updated || byName(a, b),
      count: (a, b) => b.apps.length - a.apps.length || byName(a, b)
    };
    return [...groups].sort(compare[sort]);
  }, [groups, sort]);
  const matchesStage = (group: (typeof groups)[number], filter: GroupFilter) =>
    filter === "all" || (filter === "action" ? group.rank === 0 : group.apps.some((a) => GROUP_FILTER_STATUSES[filter].includes(a.status)));
  const q = normText(query.trim());
  const filtered = sorted.filter((group) =>
    matchesStage(group, stageFilter) &&
    (!q || normText(`${group.name} ${group.apps.map((a) => `${a.universityName} ${a.countryName}`).join(" ")}`).includes(q))
  );

  const [opened, setOpened] = useState<Set<string>>(new Set());
  const PAGE_SIZE = 10;
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  useEffect(() => {
    const onOpenApp = (event: Event) => {
      const appId = String((event as CustomEvent).detail);
      const owner = applications.find((a) => String(a.id) === appId);
      if (owner) {
        // Lien depuis une action : on enlève recherche et filtre pour être sûr de montrer l'étudiant.
        setQuery("");
        setStageFilter("all");
        setOpened((prev) => new Set(prev).add(owner.studentId));
        const index = sorted.findIndex((g) => g.studentId === owner.studentId);
        if (index >= 0) setPage(Math.floor(index / PAGE_SIZE));
      }
    };
    window.addEventListener("rdv-open-app", onOpenApp);
    return () => window.removeEventListener("rdv-open-app", onOpenApp);
  }, [applications, sorted]);

  const toggle = (id: string) => setOpened((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const sortOptions = [
    { value: "priority", label: t("Priorité (actions d'abord)", "Priority (actions first)") },
    { value: "az", label: t("Nom A → Z", "Name A → Z") },
    { value: "za", label: t("Nom Z → A", "Name Z → A") },
    { value: "recent", label: t("Dernière mise à jour", "Last updated") },
    { value: "count", label: t("Nombre d'universités", "Number of universities") }
  ];
  const filterLabels: Record<GroupFilter, string> = {
    all: t("Toutes", "All"),
    action: t("Action à faire", "Action needed"),
    ready: t("Prête à postuler", "Ready to apply"),
    waiting: t("En attente de l'université", "Awaiting the university"),
    interview: t("Entretien", "Interview"),
    rejected: t("Refusée", "Rejected")
  };

  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-2xl border border-line bg-white p-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(0); }}
              placeholder={t("Rechercher un étudiant, une université ou un pays", "Search a student, university or country")}
              className="w-full rounded-xl border border-line bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-dark outline-none focus:border-brand"
            />
          </div>
          <div className="flex items-center gap-2 sm:w-64">
            <ArrowDownUp className="h-4 w-4 shrink-0 text-muted" aria-hidden />
            <FancySelect value={sort} onChange={(v) => { setSort(v as GroupSort); setPage(0); }} options={sortOptions} className="w-full" />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Filtrer par étape", "Filter by stage")}>
          {(Object.keys(filterLabels) as GroupFilter[]).map((key) => {
            const count = key === "all" ? groups.length : groups.filter((g) => matchesStage(g, key)).length;
            if (key !== "all" && !count) return null;
            return (
              <button key={key} type="button" onClick={() => { setStageFilter(key); setPage(0); }} aria-pressed={stageFilter === key}
                className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition", stageFilter === key ? "border-brand bg-brand text-white" : "border-line bg-white text-mid hover:border-brand hover:text-brand")}>
                {filterLabels[key]} <span className={cn("rounded-full px-1.5 text-[10px]", stageFilter === key ? "bg-white/20" : "bg-slate-100")}>{count}</span>
              </button>
            );
          })}
        </div>
      </div>
      {filtered.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line bg-white p-6 text-center text-sm text-muted">
          {t("Aucun étudiant ne correspond à cette recherche.", "No student matches this search.")}{" "}
          <button type="button" onClick={() => { setQuery(""); setStageFilter("all"); setPage(0); }} className="font-semibold text-brand hover:underline">{t("Tout afficher", "Show all")}</button>
        </p>
      )}
      {visible.map((group) => {
        const open = opened.has(group.studentId);
        const universities = [...new Set(group.apps.map((a) => a.universityName))];
        return (
          <div key={group.studentId} className="rounded-2xl border border-line bg-white">
            <div role="button" tabIndex={0} aria-expanded={open} onClick={() => toggle(group.studentId)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(group.studentId); } }}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl p-4 outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-sm font-semibold text-brand">{group.name.trim().charAt(0).toUpperCase()}</span>
                <div className="min-w-0">
                  <Link to={profilePath(group.studentId)} onClick={(e) => e.stopPropagation()} className="block truncate font-semibold text-dark hover:text-brand hover:underline">{group.name}</Link>
                  <p className="truncate text-xs text-muted">{universities.join(" · ")}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {group.rank === 0 && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-700">{t("Action à faire", "Action needed")}</span>}
                {group.rank === 1 && <span className="rounded-full bg-brand-light px-2.5 py-1 text-xs font-semibold text-brand">{t("Jour J atteint", "Day J reached")}</span>}
                <span className="text-xs text-muted">
                  {group.apps.length} {t(group.apps.length > 1 ? "universités" : "université", group.apps.length > 1 ? "universities" : "university")}
                </span>
                <ChevronDown className={cn("h-4 w-4 text-muted transition-transform", open && "rotate-180")} aria-hidden />
              </div>
            </div>
            <AnimatePresence initial={false}>
              {open && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden">
                  <div className="border-t border-line p-4">
                    <ApplicationTimeline applications={group.apps} canAct={!readOnly} collapsible hideStudentName onChanged={onChanged} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
      {pageCount > 1 && (
        <nav className="flex flex-wrap items-center justify-between gap-2 pt-1" aria-label={t("Pagination", "Pagination")}>
          <p className="text-xs text-muted">
            {safePage * PAGE_SIZE + 1}–{Math.min(filtered.length, (safePage + 1) * PAGE_SIZE)} {t("sur", "of")} {filtered.length}
          </p>
          <div className="flex items-center gap-1.5">
            <button type="button" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-mid transition hover:border-brand hover:text-brand disabled:opacity-40">{t("Précédent", "Previous")}</button>
            {Array.from({ length: pageCount }, (_, i) => (
              <button key={i} type="button" onClick={() => setPage(i)} aria-current={i === safePage ? "page" : undefined} className={cn("h-8 min-w-8 rounded-lg border px-2 text-xs font-semibold transition", i === safePage ? "border-brand bg-brand text-white" : "border-line bg-white text-mid hover:border-brand hover:text-brand")}>{i + 1}</button>
            ))}
            <button type="button" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)} className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-mid transition hover:border-brand hover:text-brand disabled:opacity-40">{t("Suivant", "Next")}</button>
          </div>
        </nav>
      )}
    </div>
  );
}

function scrollToId(id: string, retry = true) {
  const el = document.getElementById(id);
  if (!el) {
    // La candidature est dans la fiche d'un étudiant fermée : on l'ouvre puis on réessaie.
    if (retry && id.startsWith("app-")) {
      window.dispatchEvent(new CustomEvent("rdv-open-app", { detail: id.slice(4) }));
      window.setTimeout(() => scrollToId(id, false), 350);
    }
    return;
  }
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  // Une carte précise est mise en évidence un instant pour qu'on la repère.
  if (id.startsWith("app-")) {
    const ring = ["ring-2", "ring-brand", "ring-offset-2"];
    el.classList.add(...ring);
    window.setTimeout(() => el.classList.remove(...ring), 1800);
  }
}

// Un dossier reporté reste visible 24 h, puis passe aux archives ; il revient ici
// un mois avant sa date de nouvelle tentative.
function postponedVisible(app: { postponedAt?: string | null; retryOn?: string | null }) {
  const recent = app.postponedAt ? Date.now() - new Date(app.postponedAt).getTime() < 24 * 3600 * 1000 : false;
  const limit = new Date();
  limit.setMonth(limit.getMonth() + 1);
  const soon = app.retryOn ? app.retryOn <= limit.toISOString().slice(0, 10) : true;
  return recent || soon;
}

const DAY = 24 * 3600 * 1000;

// Données communes aux deux pages du RDV : ses dossiers et les documents visa.
function useRdvData() {
  const [applications, setApplications] = useState<RdvMyApplication[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [docsByApp, setDocsByApp] = useState<Record<string, VisaDocumentChecklistItem[]>>({});

  const loadDocs = (apps: RdvMyApplication[]) => {
    apps
      .filter((app) => app.visaStatus === "PREPARATION")
      .forEach((app) => {
        fetchApplicationVisaDocuments(app.id)
          .then((docs) => setDocsByApp((prev) => ({ ...prev, [app.id]: docs })))
          .catch(() => undefined);
      });
  };

  const load = () => {
    fetchMyRdvApplications()
      .then((apps) => {
        setApplications(apps);
        loadDocs(apps);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Impossible de charger les dossiers."))
      .finally(() => setLoaded(true));
  };

  useEffect(() => { load(); }, []);

  const run = async (id: string, action: () => Promise<unknown>) => {
    setBusyId(id);
    setError("");
    try {
      await action();
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
      // Le message (ex. paiement de l'étudiant non réglé) est affiché en haut de page.
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusyId(null);
    }
  };

  return { applications, loaded, error, busyId, docsByApp, setDocsByApp, load, run };
}

function ErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="mt-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {message}
    </div>
  );
}

// Actions du jour côté Inscriptions : même logique pour l'espace du Gestionnaire et la vue admin.
export function buildInscriptionTasks(allApplications: RdvMyApplication[], pipeline: RdvPipelineStudent[], t: (fr: string, en: string) => string): Task[] {
    // Étudiant en attente (pause complète) : aucune tâche jusqu'à la date de reprise.
    const applications = allApplications.filter((a) => !a.studentHoldUntil);
    const toApply = applications.filter((a) => a.status === "READY_TO_APPLY");
    const waiting = applications.filter((a) => ["WAITING_UNIVERSITY_RESPONSE", "INTERVIEW_REQUIRED", "INTERVIEW_SCHEDULED", "INTERVIEW_COMPLETED"].includes(a.status));
    const postponed = applications.filter((a) => a.status === "POSTPONED" && a.postponedKind !== "VISA" && postponedVisible(a));
    const tasks: Task[] = [];
    for (const a of toApply.filter((x) => !x.registrationPaymentDue && !x.translationsPending?.length && x.translationDoneAt)) {
      tasks.push({ key: `apply-${a.id}`, tone: "warning", icon: GraduationCap, weight: 80, title: t("Déposer la candidature", "Submit the application"), text: `${a.studentName} · ${a.universityName}${a.fieldOfStudy ? ` · ${a.fieldOfStudy}` : ""}`, target: `app-${a.id}`, cta: t("Ouvrir", "Open") });
    }
    for (const a of applications.filter((x) => x.status === "INTERVIEW_REQUIRED")) {
      tasks.push({ key: `planint-${a.id}`, tone: "warning", icon: CalendarClock, weight: 88, title: t("Planifier l'entretien université", "Schedule the university interview"), text: `${a.studentName} · ${a.universityName}`, target: `app-${a.id}`, cta: t("Planifier", "Schedule"), profileOf: a.studentId });
    }
    for (const a of applications.filter((x) => x.status === "INTERVIEW_COMPLETED" || (x.status === "INTERVIEW_SCHEDULED" && x.interviewDate && new Date(x.interviewDate).getTime() < Date.now() - 2 * 3600 * 1000))) {
      tasks.push({ key: `intdone-${a.id}`, tone: "warning", icon: CalendarClock, weight: 92, title: t("Saisir la réponse de l'université", "Record the university's answer"), text: `${a.studentName} · ${a.universityName} · ${t("entretien passé", "interview done")}`, target: `app-${a.id}`, cta: t("Saisir", "Record"), profileOf: a.studentId });
    }
    for (const a of waiting.filter((x) => x.status === "WAITING_UNIVERSITY_RESPONSE" && x.appliedAt && Date.now() - new Date(x.appliedAt).getTime() > 10 * DAY)) {
      const days = Math.floor((Date.now() - new Date(a.appliedAt!).getTime()) / DAY);
      tasks.push({ key: `wait-${a.id}`, tone: "info", icon: Clock, weight: 60, title: t("Vérifier le traitement du dossier", "Check the application's progress"), text: `${a.studentName} · ${a.universityName} · ${t(`sans réponse depuis ${days} jours`, `no answer for ${days} days`)}`, target: `app-${a.id}`, cta: t("Voir", "View"), profileOf: a.studentId });
    }
    for (const a of applications.filter((x) => x.status === "REJECTED")) {
      tasks.push({ key: `rej-${a.id}`, tone: "warning", icon: ThumbsDown, weight: 75, title: t("Candidature refusée à retraiter", "Rejected application to follow up"), text: `${a.studentName} · ${a.universityName} · ${t("proposer une autre université", "suggest another university")}`, target: `app-${a.id}`, cta: t("Voir", "View"), profileOf: a.studentId });
    }
    for (const a of postponed.filter((x) => x.retryOn && new Date(x.retryOn).getTime() <= Date.now() + 30 * DAY)) {
      tasks.push({ key: `retry-${a.id}`, tone: "info", icon: Clock, weight: 65, title: t("Dossier reporté à reprendre", "Postponed file to resume"), text: `${a.studentName} · ${a.universityName} · ${t("nouvelle tentative le", "retry on")} ${new Date(a.retryOn!).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}`, target: `app-${a.id}`, cta: t("Voir", "View"), profileOf: a.studentId });
    }
    // Étudiants dont les documents sont validés : l'entretien d'orientation (et le choix des universités) reste à faire.
    for (const s of pipeline.filter((x) => x.stage === "orientation")) {
      // Réunion passée sans université saisie : l'action change et passe en tête.
      const meetingPassed = Boolean(s.interview?.scheduledAt && new Date(s.interview.scheduledAt).getTime() < Date.now());
      tasks.push(meetingPassed
        ? { key: `orient-${s.id}`, tone: "danger", icon: GraduationCap, weight: 96, title: t("Saisir les universités choisies", "Enter the chosen universities"), text: `${s.prenom} ${s.nom}${s.interview ? ` · ${s.interview.countryName}` : ""} · ${t("réunion passée", "meeting done")}`, target: "", cta: t("Saisir", "Enter"), profileOf: s.id }
        : { key: `orient-${s.id}`, tone: "warning", icon: GraduationCap, weight: 90, title: s.interview?.scheduledAt ? t("Réunion d'orientation prévue", "Orientation meeting scheduled") : t("Planifier la réunion d'orientation", "Schedule the orientation meeting"), text: `${s.prenom} ${s.nom}${s.interview ? ` · ${s.interview.countryName}` : ""}${s.interview?.scheduledAt ? ` · ${new Date(s.interview.scheduledAt).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}`, target: "", cta: t("Ouvrir la fiche", "Open file"), profileOf: s.id });
    }
    tasks.sort((x, y) => y.weight - x.weight);
    return tasks;
}

// Actions du jour côté Visas : même logique pour l'espace du Gestionnaire et la vue admin.
export function buildVisaTasks(allApplications: RdvMyApplication[], docsByApp: Record<string, VisaDocumentChecklistItem[]>, t: (fr: string, en: string) => string): Task[] {
    // Étudiant en attente (pause complète) : aucune tâche jusqu'à la date de reprise.
    const applications = allApplications.filter((a) => !a.studentHoldUntil);
    const visaPrep = applications.filter((a) => a.status === "ACCEPTED" && a.visaStatus === "PREPARATION");
    const visaSubmitted = applications.filter((a) => a.status === "ACCEPTED" && a.visaStatus === "SUBMITTED");
    const readyToFile = visaPrep.filter((a) => {
      const docs = docsByApp[a.id];
      return Boolean(a.visaDocsValidatedAt) && !a.visaPaymentDue && docs && docs.filter((d) => d.required).every((d) => d.status === "VALIDATED");
    });
    const tasks: Task[] = [];
    const now = Date.now();
    const sameDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();
    const hour = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    for (const a of visaPrep.filter((x) => !x.visaPaymentDue)) {
      const toReview = (docsByApp[a.id] || []).filter((d) => d.status === "SUBMITTED");
      if (toReview.length) {
        tasks.push({ key: `docs-${a.id}`, tone: "warning", icon: FileText, weight: 95, title: t("Documents visa à valider", "Visa documents to review"), text: `${a.studentName} · ${toReview.length} ${t(toReview.length > 1 ? "documents en attente" : "document en attente", toReview.length > 1 ? "documents waiting" : "document waiting")}`, target: `app-${a.id}`, cta: t("Examiner", "Review"), profileOf: a.studentId });
      }
      if (a.visaPrepMeetingAt && sameDay(a.visaPrepMeetingAt) && new Date(a.visaPrepMeetingAt).getTime() > now - 2 * 3600 * 1000) {
        tasks.push({ key: `meet-${a.id}`, tone: "info", icon: Video, weight: 92, title: t("Réunion de préparation aujourd'hui", "Preparation meeting today"), text: `${a.studentName} · ${hour(a.visaPrepMeetingAt)}`, target: `app-${a.id}`, cta: a.visaPrepMeetingType === "ONLINE" && a.visaPrepMeetingLocation ? t("Rejoindre", "Join") : t("Voir", "View"), href: a.visaPrepMeetingType === "ONLINE" && a.visaPrepMeetingLocation ? a.visaPrepMeetingLocation : undefined, profileOf: a.studentId });
      } else if (!a.visaPrepMeetingAt) {
        tasks.push({ key: `plan-${a.id}`, tone: "warning", icon: CalendarClock, weight: 80, title: t("Planifier la réunion de préparation", "Schedule the preparation meeting"), text: `${a.studentName} · ${t("paiement réglé, aucune réunion prévue", "payment settled, no meeting planned")}`, target: `app-${a.id}`, cta: t("Planifier", "Schedule"), profileOf: a.studentId });
      }
    }
    for (const a of [...visaPrep, ...visaSubmitted].filter((x) => !x.visaEmbassyAppointmentAt && !x.visaPaymentDue)) {
      tasks.push({ key: `embdate-${a.id}`, tone: "info", icon: Landmark, weight: 70, title: t("Fixer le rendez-vous ambassade", "Set the embassy appointment"), text: `${a.studentName} · ${t("aucune date enregistrée", "no date recorded")}`, target: `app-${a.id}`, cta: t("Saisir la date", "Set date"), profileOf: a.studentId });
    }
    for (const a of readyToFile) {
      tasks.push({ key: `file-${a.id}`, tone: "success", icon: Send, weight: 85, title: t("Prêt à déposer le visa", "Ready to file the visa"), text: `${a.studentName} · ${t("documents validés et paiement réglé", "documents approved and payment settled")}`, target: `app-${a.id}`, cta: t("Déposer", "File") });
    }
    for (const a of visaSubmitted.filter((x) => x.visaEmbassyAppointmentAt && new Date(x.visaEmbassyAppointmentAt).getTime() <= now)) {
      tasks.push({ key: `dec-${a.id}`, tone: "warning", icon: Plane, weight: 90, title: t("Saisir la décision du visa", "Record the visa decision"), text: `${a.studentName} · ${t("rendez-vous ambassade passé", "embassy appointment done")}`, target: `app-${a.id}`, cta: t("Saisir", "Record"), profileOf: a.studentId });
    }
    tasks.sort((x, y) => y.weight - x.weight);
    return tasks;
}

// Au-delà de 6 actions, la liste se replie : le bouton « Voir les N actions » (qui clignote) la déplie.
const TASKS_SHOWN = 6;

export function TaskList({ tasks, title, readOnly = false }: { tasks: Task[]; title: string; readOnly?: boolean }) {
  const { t } = useLanguage();
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? tasks : tasks.slice(0, TASKS_SHOWN);
  return (
    <section aria-labelledby="todo-title" className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="todo-title" className="flex items-center gap-2 font-display text-lg font-semibold text-dark">
          <ListChecks className="h-5 w-5 text-brand" aria-hidden /> {title}
        </h2>
        {tasks.length > TASKS_SHOWN && <SeeAllButton total={tasks.length} expanded={showAll} onToggle={() => setShowAll((v) => !v)} />}
      </div>
      {tasks.length === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-white px-5 py-4">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
          <div>
            <p className="text-sm font-semibold text-dark">{t("Rien d'urgent", "Nothing urgent")}</p>
            <p className="text-xs text-muted">{t("Aucune action à mener pour l'instant.", "No action needed right now.")}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
          {shown.map((task) => {
            const iconTone = actionIconClass(rdvTaskCategory(task.key));
            const Icon = task.icon;
            const className = "inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover active:scale-[0.97]";
            return (
              <div key={task.key} className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:flex-nowrap">
                <span className={cn("flex w-5 shrink-0 justify-center self-start pt-0.5", iconTone)}><Icon className="h-5 w-5" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-dark">{task.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-mid">{task.text}</p>
                </div>
                {readOnly ? null : task.href ? (
                  <a href={task.href} target="_blank" rel="noreferrer" className={className}>{task.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden /></a>
                ) : task.profileOf ? (
                  <Link to={studentProfilePath("RDV", task.profileOf)} className={className}>{task.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
                ) : (
                  <button type="button" onClick={() => scrollToId(task.target)} className={className}>{task.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden /></button>
                )}
              </div>
            );
          })}
          </div>
          {tasks.length > TASKS_SHOWN && (
            <div className="flex justify-center pt-1">
              <SeeAllButton total={tasks.length} expanded={showAll} onToggle={() => setShowAll((v) => !v)} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// En-tête : violet uni, le nom de la page en titre (audit unslop, comme /conseiller).
function PageHero({ eyebrow, title, text }: { eyebrow: string; title: string; text: string }) {
  return (
    <section className="rounded-[28px] bg-brand-dark p-6 text-white sm:p-8">
      <p className="text-sm text-violet-200/80">{eyebrow}</p>
      <h1 className="mt-1 font-voyage text-3xl font-medium tracking-[-0.01em] sm:text-4xl">{title}</h1>
      <p className="mt-2 max-w-xl text-sm text-violet-100/85">{text}</p>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Page 1 — Inscriptions universitaires : dépôt des candidatures, entretiens,
// réponses des universités. Commissions « inscription » uniquement.
// ─────────────────────────────────────────────────────────────────────────────
export default function RdvDossiersPage() {
  const { t } = useLanguage();
  const session = getSession();
  const { applications, loaded, error, load } = useRdvData();
  const pipeline = useRdvPipeline();
  const [drawer, setDrawer] = useState<StageDrawerData | null>(null);
  // Réunions d'orientation encore ouvertes : affichées en tête de la liste, avec « Programmer » sur place.
  const [orientations, setOrientations] = useState<StudentInterview[]>([]);
  const loadOrientations = () => fetchRdvInterviews().then((list) => setOrientations(list.filter((i) => i.status !== "COMPLETED"))).catch(() => undefined);
  useEffect(() => { loadOrientations(); }, []);

  const board = useMemo(() => {
    const toApply = applications.filter((a) => a.status === "READY_TO_APPLY");
    const waiting = applications.filter((a) => ["WAITING_UNIVERSITY_RESPONSE", "INTERVIEW_REQUIRED", "INTERVIEW_SCHEDULED", "INTERVIEW_COMPLETED"].includes(a.status));
    const interviews = applications
      .filter((a) => a.status === "INTERVIEW_SCHEDULED" && a.interviewDate && new Date(a.interviewDate).getTime() > Date.now() - 2 * 3600 * 1000)
      .sort((a, b) => new Date(a.interviewDate!).getTime() - new Date(b.interviewDate!).getTime());
    const accepted = applications.filter((a) => a.status === "ACCEPTED");
    const open = applications.filter((a) => a.status !== "ACCEPTED" && a.status !== "CLOSED" && a.status !== "POSTPONED");
    const postponed = applications.filter((a) => a.status === "POSTPONED" && a.postponedKind !== "VISA" && postponedVisible(a));

    const tasks = buildInscriptionTasks(applications, pipeline, t);
    return { toApply, waiting, interviews, accepted, open, postponed, tasks };
  }, [applications, pipeline, t]);

  if (!session?.user) return null;

  if (!loaded) return <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6"><SkeletonPage /></main>;

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <PageHero
        eyebrow={`${session.user.prenom} ${session.user.nom} · ${t("gestionnaire de dossiers", "file manager")}`}
        title={t("Inscriptions universitaires", "University applications")}
        text={
          board.open.length === 0
            ? t("Aucune candidature universitaire en cours pour l'instant.", "No university application in progress right now.")
            : board.tasks.length
              ? t(`${board.open.length} candidature${board.open.length > 1 ? "s" : ""} en cours · ${board.tasks.length} action${board.tasks.length > 1 ? "s" : ""} à mener aujourd'hui.`, `${board.open.length} application(s) in progress · ${board.tasks.length} action(s) to take today.`)
              : t(`${board.open.length} candidature${board.open.length > 1 ? "s" : ""} en cours · tout est à jour.`, `${board.open.length} application(s) in progress · all up to date.`)
        }
      />

      <ErrorBanner message={error} />

      <RdvPipeline students={pipeline} mode="university" />

      <RdvStudentSearch applications={applications} pipeline={pipeline} />

      <RdvPriorityActions />

      <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t("Indicateurs", "Indicators")}>
        <KpiTile icon={GraduationCap} label={t("À déposer", "To submit")} value={board.toApply.length} hint={t("candidatures prêtes", "applications ready")} tone="bg-brand-light text-brand"
          onClick={() => setDrawer({ title: t("À déposer", "To submit"), hint: t("candidatures prêtes", "applications ready"), tone: "bg-brand-light text-brand", icon: GraduationCap, items: appDrawerItems(board.toApply), profilePath: (id) => studentProfilePath("RDV", id) })} />
        <KpiTile icon={CalendarClock} label={t("Entretiens", "Interviews")} value={board.interviews.length} hint={t("à venir", "upcoming")} tone="bg-violet-100 text-brand"
          onClick={() => setDrawer({ title: t("Entretiens", "Interviews"), hint: t("à venir", "upcoming"), tone: "bg-violet-100 text-brand", icon: CalendarClock, items: appDrawerItems(board.interviews, (a) => ({ detail: a.interviewDate ? new Date(a.interviewDate!).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : undefined })), profilePath: (id) => studentProfilePath("RDV", id) })} />
        <KpiTile icon={Clock} label={t("Réponses", "Replies")} value={board.waiting.length} hint={t("en attente des universités", "awaiting universities")} tone="bg-brand-light text-brand"
          onClick={() => setDrawer({ title: t("Réponses", "Replies"), hint: t("en attente des universités", "awaiting universities"), tone: "bg-brand-light text-brand", icon: Clock, items: appDrawerItems(board.waiting), profilePath: (id) => studentProfilePath("RDV", id) })} />
        <KpiTile icon={Plane} label={t("Acceptées", "Accepted")} value={board.accepted.length} hint={t("passent au visa", "moving on to visa")} tone="bg-brand-light text-brand"
          onClick={() => setDrawer({ title: t("Acceptées", "Accepted"), hint: t("passent au visa", "moving on to visa"), tone: "bg-brand-light text-brand", icon: Plane, items: appDrawerItems(board.accepted), profilePath: (id) => studentProfilePath("RDV", id) })} />
        <StageStudentsDrawer data={drawer} onClose={() => setDrawer(null)} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <TaskList tasks={board.tasks} title={t("À faire aujourd'hui", "To do today")} />
        <aside className="min-w-0">
          <MyCommissionsCard title={t("Commissions · inscriptions", "Commissions · applications")} stages={RDV_INSCRIPTION_STAGES} />
        </aside>
      </div>

      {orientations.length > 0 && (
        <section id="orientations" className="mt-8 scroll-mt-24">
          <h2 className="mb-1 flex items-center gap-2 font-display text-lg font-semibold text-dark">
            <GraduationCap className="h-5 w-5 text-brand" aria-hidden /> {t("Réunions d'orientation", "Orientation meetings")}
            <span className="text-sm font-normal tabular-nums text-muted">{orientations.length}</span>
          </h2>
          <p className="mb-3 text-xs text-muted">{t("Première étape avec chaque nouvel étudiant : programmez la réunion, puis saisissez avec lui les universités (l'université de sa fiche est proposée, vous la validez, la changez ou en ajoutez).", "First step with every new student: schedule the meeting, then enter the universities with them (the university from their file is suggested; you confirm, change or add).")}</p>
          <div className="space-y-3">
            {orientations.map((interview) => (
              <InterviewCard key={interview.id} interview={interview} onChanged={() => { loadOrientations(); load(); }} />
            ))}
          </div>
        </section>
      )}

      {board.open.length > 0 ? (
        <section id="candidatures" className="mt-8 scroll-mt-24">
          <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-semibold text-dark">
            <ClipboardList className="h-5 w-5 text-brand" aria-hidden /> {t("Candidatures universitaires", "University applications")}
            <span className="text-sm font-normal tabular-nums text-muted">{new Set(board.open.map((a) => a.studentId)).size}</span>
          </h2>
          <StudentApplicationGroups applications={board.open} onChanged={load} />
        </section>
      ) : orientations.length > 0 ? null : (
        <p className="mt-8 rounded-[20px] border border-dashed border-line bg-white p-8 text-sm text-muted">
          {t("Aucune candidature universitaire à traiter pour l'instant.", "No university application to handle right now.")}
        </p>
      )}

      {board.postponed.length > 0 && (
        <section id="a-retenter" className="mt-8 scroll-mt-24">
          <h2 className="mb-1 flex items-center gap-2 font-display text-lg font-semibold text-dark">
            <CalendarClock className="h-5 w-5 text-orange-500" aria-hidden /> {t("À retenter plus tard", "To retry later")}
          </h2>
          <p className="mb-3 text-xs text-muted">{t("Refus reportés à une prochaine session : visibles 24 h, puis archivés ; ils reviennent ici un mois avant la date.", "Refusals postponed to a later intake: visible for 24 h, then archived; they come back here one month before the date.")}</p>
          <ApplicationTimeline applications={board.postponed} canAct onChanged={load} />
        </section>
      )}

      {board.accepted.length > 0 && (
        <Link to="/rdv/visas" className="mt-6 flex items-center justify-between gap-3 rounded-[20px] border border-line bg-white p-5 transition-colors hover:border-brand/40">
          <span className="text-sm text-mid">
            <strong>{board.accepted.length}</strong> {t(`dossier${board.accepted.length > 1 ? "s acceptés" : " accepté"} par l'université : la suite (documents, dépôt et décision du visa) se gère dans « Mes dossiers visa ».`, `file(s) accepted by the university: the next steps (documents, filing, decision) are in "My visa files".`)}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-white">{t("Ouvrir", "Open")} <ArrowRight className="h-3.5 w-3.5" aria-hidden /></span>
        </Link>
      )}
    </main>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Page 2 — Mes dossiers visa : documents, paiement, dépôt, décision, rendez-vous.
// Commissions « visa » uniquement.
// ─────────────────────────────────────────────────────────────────────────────
function VisaFileCard({ app, meta, children }: { app: RdvMyApplication; meta: { label: string; color: string }; children: ReactNode }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((value) => !value);
  return (
    <article id={`app-${app.id}`} className={cn("scroll-mt-24 rounded-[20px] border bg-white p-5 shadow-sm", app.visaPaymentDue ? "border-red-200" : "border-line")}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            toggle();
          }
        }}
        className="-m-1 flex cursor-pointer items-start justify-between gap-3 rounded-lg p-1 outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <div className="min-w-0">
          <h3 className="truncate font-display text-base font-semibold text-dark">
            <Link to={studentProfilePath("RDV", app.studentId)} className="hover:text-brand hover:underline" onClick={(event) => event.stopPropagation()}>{app.studentName}</Link>
          </h3>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-mid">
            <GraduationCap className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
            <span className="truncate">{app.universityName}{app.countryName ? ` · ${app.countryName}` : ""}</span>
          </p>
          {app.coverOwnerName && (
            <span className="mt-1 inline-flex items-center rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-700">Remplacement de {app.coverOwnerName}</span>
          )}
        </div>
        <span className="flex shrink-0 items-center gap-2">
          <span className={cn("rounded-full border px-2.5 py-1 text-[11px] font-semibold", meta.color)}>{meta.label}</span>
          <ChevronDown className={cn("h-4 w-4 text-muted transition-transform", open && "rotate-180")} aria-hidden />
        </span>
      </div>
      {(app.visaPrepMeetingAt || app.visaEmbassyAppointmentAt) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {app.visaPrepMeetingAt && (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-mid">
              {app.visaPrepMeetingType === "ONLINE" ? <Video className="h-3 w-3" /> : <Landmark className="h-3 w-3" />}
              {t("Préparation", "Prep")} : {new Date(app.visaPrepMeetingAt).toLocaleString("fr-FR")}
            </span>
          )}
          {app.visaEmbassyAppointmentAt && (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-mid">
              <Landmark className="h-3 w-3" /> {t("Ambassade", "Embassy")} : {new Date(app.visaEmbassyAppointmentAt).toLocaleString("fr-FR")}
            </span>
          )}
        </div>
      )}
      {app.visaPaymentDue && !open && (
        <p className="mt-3 text-[11px] font-semibold text-red-600">{t("Paiement visa non réglé", "Visa payment not settled")}</p>
      )}
      {open && <div className="mt-3">{children}</div>}
    </article>
  );
}

export function RdvVisasPage() {
  const { t } = useLanguage();
  const session = getSession();
  const { applications, loaded, error, busyId, docsByApp, setDocsByApp, load, run } = useRdvData();
  const pipeline = useRdvPipeline();
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const [postponeTarget, setPostponeTarget] = useState<RdvMyApplication | null>(null);
  const [prepMeetingTarget, setPrepMeetingTarget] = useState<RdvMyApplication | null>(null);
  const [embassyTarget, setEmbassyTarget] = useState<RdvMyApplication | null>(null);
  const [visaFilter, setVisaFilter] = useState<VisaFilter>("all");
  const [drawer, setDrawer] = useState<StageDrawerData | null>(null);

  const board = useMemo(() => {
    const visaPrep = applications.filter((a) => a.status === "ACCEPTED" && a.visaStatus === "PREPARATION");
    const visaSubmitted = applications.filter((a) => a.status === "ACCEPTED" && a.visaStatus === "SUBMITTED");
    const visaDone = applications.filter((a) => a.status === "ACCEPTED" && (a.visaStatus === "ACCEPTED" || a.visaStatus === "REJECTED"));
    const visaPostponed = applications.filter((a) => a.status === "POSTPONED" && a.postponedKind === "VISA" && postponedVisible(a));
    const waitingAdvisor = applications.filter((a) => a.status === "ACCEPTED" && !a.visaStatus);
    // Bloqués : dossiers acceptés sans dossier visa ouvert (tranche 2 non réglée) + dossiers ouverts dont le paiement est redevenu dû.
    const blocked = [...waitingAdvisor, ...visaPrep.filter((a) => a.visaPaymentDue)];
    const readyToFile = visaPrep.filter((a) => {
      const docs = docsByApp[a.id];
      return Boolean(a.visaDocsValidatedAt) && !a.visaPaymentDue && docs && docs.filter((d) => d.required).every((d) => d.status === "VALIDATED");
    });

    const tasks = buildVisaTasks(applications, docsByApp, t);
    return { visaPrep, visaSubmitted, visaDone, visaPostponed, waitingAdvisor, blocked, readyToFile, tasks };
  }, [applications, docsByApp, t]);

  if (!session?.user) return null;

  // Réunion de préparation et rendez-vous ambassade : possibles dès l'acceptation par l'université,
  // même avant le dépôt ou la validation des documents visa (les créneaux se réservent tôt).
  const appointmentButtons = (app: RdvMyApplication, busy: boolean) => {
    const link = app.visaPrepMeetingType === "ONLINE" ? app.visaPrepMeetingLocation || "" : "";
    const start = app.visaPrepMeetingAt ? new Date(app.visaPrepMeetingAt).getTime() : 0;
    const joinable = /^https?:\/\//i.test(link) && start > 0 && Date.now() < start + 3 * 3600 * 1000;
    return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (joinable) {
            window.open(link, "_blank", "noopener,noreferrer");
            return;
          }
          const popup = window.open("about:blank", "_blank", "noopener,noreferrer");
          void run(app.id, async () => {
            if (start > Date.now() + 2 * 60 * 1000) {
              const when = new Date(app.visaPrepMeetingAt!).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
              const ok = await confirmDialog(t(`Une réunion est déjà prévue le ${when}. Lancer un Meet maintenant la remplace, pour expliquer les documents visa.`, `A meeting is already set for ${when}. Starting a Meet now replaces it, to explain the visa documents.`), { confirmLabel: t("Lancer le Meet", "Start the Meet") });
              if (!ok) {
                popup?.close();
                return;
              }
            }
            try {
              const result = await launchVisaExplainMeet(app.id);
              if (popup) popup.location.href = result.link;
            } catch (error) {
              popup?.close();
              throw error;
            }
          });
        }}
        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
      >
        <Video className="h-3.5 w-3.5" /> {joinable ? t("Rejoindre le Meet", "Join the Meet") : t("Lancer un Meet", "Start a Meet")}
      </button>
      <button type="button" disabled={busy} onClick={() => setPrepMeetingTarget(app)} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-dark hover:border-brand hover:text-brand disabled:opacity-60">
        <Calendar className="h-3.5 w-3.5" /> {app.visaPrepMeetingAt ? t("Modifier la réunion", "Edit meeting") : t("Planifier une réunion", "Schedule meeting")}
      </button>
      <button type="button" disabled={busy} onClick={() => setEmbassyTarget(app)} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-dark hover:border-brand hover:text-brand disabled:opacity-60">
        <Landmark className="h-3.5 w-3.5" /> {app.visaEmbassyAppointmentAt ? t("Modifier le rendez-vous ambassade", "Edit embassy appointment") : t("Rendez-vous ambassade", "Embassy appointment")}
      </button>
    </>
    );
  };

  const visaApplications = applications.filter((a) => a.visaStatus && a.status !== "POSTPONED");
  const visaCards = visaApplications.filter((app) => {
    if (visaFilter === "preparation") return app.visaStatus === "PREPARATION";
    if (visaFilter === "submitted") return app.visaStatus === "SUBMITTED";
    if (visaFilter === "done") return app.visaStatus === "ACCEPTED" || app.visaStatus === "REJECTED";
    return true;
  });
  const VISA_FILTERS: Array<{ id: VisaFilter; label: string; count: number }> = [
    { id: "all", label: t("Tous", "All"), count: visaApplications.length },
    { id: "preparation", label: t("En préparation", "In preparation"), count: board.visaPrep.length },
    { id: "submitted", label: t("Déposés", "Filed"), count: board.visaSubmitted.length },
    { id: "done", label: t("Terminés", "Closed"), count: board.visaDone.length }
  ];

  if (!loaded) return <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6"><SkeletonPage /></main>;

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <PageHero
        eyebrow={`${session.user.prenom} ${session.user.nom} · ${t("gestionnaire de dossiers", "file manager")}`}
        title={t("Mes dossiers visa", "My visa files")}
        text={
          visaApplications.length === 0 && board.waitingAdvisor.length === 0
            ? t("Aucun dossier visa pour l'instant : ils arrivent ici dès qu'une université accepte un étudiant.", "No visa file yet: they arrive here as soon as a university accepts a student.")
            : board.tasks.length
              ? t(`${visaApplications.length} dossier${visaApplications.length > 1 ? "s" : ""} visa · ${board.tasks.length} action${board.tasks.length > 1 ? "s" : ""} à mener aujourd'hui.`, `${visaApplications.length} visa file(s) · ${board.tasks.length} action(s) to take today.`)
              : t(`${visaApplications.length} dossier${visaApplications.length > 1 ? "s" : ""} visa · tout est à jour.`, `${visaApplications.length} visa file(s) · all up to date.`)
        }
      />

      <ErrorBanner message={error} />

      <RdvPipeline students={pipeline} mode="visa" />

      <RdvStudentSearch applications={applications} pipeline={pipeline} />

      <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t("Indicateurs", "Indicators")}>
        <KpiTile icon={FileText} label={t("En préparation", "In preparation")} value={board.visaPrep.length} hint={t("dossiers en cours", "files in progress")} tone="bg-brand-light text-brand"
          onClick={() => setDrawer({ title: t("En préparation", "In preparation"), hint: t("dossiers en cours", "files in progress"), tone: "bg-brand-light text-brand", icon: FileText, items: appDrawerItems(board.visaPrep, () => ({ badge: t("Paiement dû", "Payment due"), badgeTone: "bg-red-100 text-red-600" })), profilePath: (id) => studentProfilePath("RDV", id) })} />
        <KpiTile icon={Send} label={t("Prêts à déposer", "Ready to file")} value={board.readyToFile.length} hint={t("documents validés, paiement réglé", "documents approved, paid")} tone="bg-brand-light text-brand"
          onClick={() => setDrawer({ title: t("Prêts à déposer", "Ready to file"), hint: t("documents validés, paiement réglé", "documents approved, paid"), tone: "bg-brand-light text-brand", icon: Send, items: appDrawerItems(board.readyToFile), profilePath: (id) => studentProfilePath("RDV", id) })} />
        <KpiTile icon={Plane} label={t("Déposés", "Filed")} value={board.visaSubmitted.length} hint={t("décision attendue", "decision pending")} tone="bg-violet-100 text-brand"
          onClick={() => setDrawer({ title: t("Déposés", "Filed"), hint: t("décision attendue", "decision pending"), tone: "bg-violet-100 text-brand", icon: Plane, items: appDrawerItems(board.visaSubmitted), profilePath: (id) => studentProfilePath("RDV", id) })} />
        <KpiTile icon={Banknote} label={t("Bloqués", "Blocked")} value={board.blocked.length} hint={t("paiement visa non réglé", "visa payment due")} tone="bg-brand-light text-brand"
          onClick={() => setDrawer({ title: t("Bloqués", "Blocked"), hint: t("paiement visa non réglé", "visa payment due"), tone: "bg-brand-light text-brand", icon: Banknote, items: appDrawerItems(board.blocked, () => ({ badge: t("Paiement dû", "Payment due"), badgeTone: "bg-red-100 text-red-600" })), profilePath: (id) => studentProfilePath("RDV", id) })} />
      </section>
      <StageStudentsDrawer data={drawer} onClose={() => setDrawer(null)} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <TaskList tasks={board.tasks} title={t("À faire aujourd'hui", "To do today")} />
        <aside className="min-w-0">
          <MyCommissionsCard title={t("Commissions · visas", "Commissions · visas")} stages={RDV_VISA_STAGES} />
        </aside>
      </div>

      {board.waitingAdvisor.length > 0 && (
        <section className="mt-6 rounded-[20px] border border-red-200 bg-red-50/70 p-5 text-sm text-red-800">
          <p className="flex items-start gap-2 font-semibold">
            <Banknote className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              {t(
                `${board.waitingAdvisor.length} dossier${board.waitingAdvisor.length > 1 ? "s" : ""} bloqué${board.waitingAdvisor.length > 1 ? "s" : ""} : tranche visa non réglée. Le dossier s'ouvre chez vous dès qu'un paiement est enregistré (total, ou partiel avec date limite) ; le Meet, les rendez-vous et les documents visa sont alors possibles.`,
                `${board.waitingAdvisor.length} blocked file${board.waitingAdvisor.length > 1 ? "s" : ""}: visa instalment unpaid. The file opens on your side as soon as a payment is recorded (full, or partial with a deadline); the Meet, appointments and visa documents then become possible.`
              )}
            </span>
          </p>
          <ul className="mt-3 space-y-2">
            {board.waitingAdvisor.map((app) => (
              <li key={app.id} id={`app-${app.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2.5">
                <span className="min-w-0">
                  <Link to={studentProfilePath("RDV", app.studentId)} className="block truncate font-semibold text-dark hover:text-brand">{app.studentName}</Link>
                  <span className="block truncate text-xs text-mid">{app.universityName} · {app.countryName}</span>
                </span>
                <span className="rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-semibold text-red-700">
                  {app.visaPaymentDue
                    ? `${t("Paiement non réglé", "Payment due")} · ${t("reste", "left")} ${formatMoney(app.visaPaymentDue.remaining, app.visaPaymentDue.currency)}`
                    : t("Ouverture en cours", "Opening")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {visaApplications.length === 0 ? (
        <p className="mt-8 rounded-[20px] border border-dashed border-line bg-white p-8 text-sm text-muted">
          {t("Aucun dossier visa à traiter pour l'instant.", "No visa file to handle right now.")}
        </p>
      ) : (
        <section id="visas" className="mt-8 scroll-mt-24">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-dark">
              <Plane className="h-5 w-5 text-brand" aria-hidden /> {t("Dossiers visa", "Visa files")}
            </h2>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("Filtrer les dossiers visa", "Filter visa files")}>
              {VISA_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setVisaFilter(f.id)}
                  aria-pressed={visaFilter === f.id}
                  className={cn("inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition", visaFilter === f.id ? "border-brand bg-brand text-white" : "border-line bg-white text-mid hover:border-brand/40")}
                >
                  {f.label}
                  <span className={cn("rounded-full px-1.5 text-[10px]", visaFilter === f.id ? "bg-white/25" : "bg-slate-100 text-muted")}>{f.count}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            {visaCards.map((app) => {
            const meta = VISA_STEP_META[app.visaStatus || "PREPARATION"];
            const busy = busyId === app.id;
            const docs = docsByApp[app.id] || [];
            const requiredDocs = docs.filter((d) => d.required);
            const allRequiredValidated = requiredDocs.every((d) => d.status === "VALIDATED");
              const paymentDue = app.visaPaymentDue;
              const validated = requiredDocs.filter((d) => d.status === "VALIDATED").length;
            return (
                <VisaFileCard key={app.id} app={app} meta={meta}>
                  <p className="truncate text-xs text-muted">{app.studentEmail}</p>
                  {app.fieldOfStudy && <p className="mt-1 text-xs text-mid">{app.fieldOfStudy}</p>}

                  {paymentDue && (
                    <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                      <Banknote className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                      <span>
                        <strong>{t("Paiement visa non réglé", "Visa payment not settled")}</strong> · {t("reste", "left")} {formatMoney(paymentDue.remaining, paymentDue.currency)}. {t("Le dépôt est bloqué : prévenez le conseiller(ère) commercial(e).", "Filing is blocked: notify the advisor.")}
                      </span>
                    </div>
                  )}

                {app.visaStatus === "REJECTED" && app.visaDecisionReason && (
                  <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                    {t("Motif du refus", "Rejection reason")} : {app.visaDecisionReason}
                  </p>
                )}

                {app.visaStatus === "PREPARATION" && (
                  <div className="mt-4">
                      <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-mid">{t("Documents visa", "Visa documents")}</p>
                        {requiredDocs.length > 0 && <p className="text-[11px] font-semibold text-mid">{validated} / {requiredDocs.length} {t("validés", "approved")}</p>}
                      </div>
                      {requiredDocs.length > 0 && (
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                          <div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${(validated / requiredDocs.length) * 100}%` }} />
                        </div>
                      )}
                    {docs.length === 0 ? (
                      <p className="mt-1.5 text-xs text-muted">{t("Aucun document visa requis pour ce pays pour l'instant.", "No visa document required for this country yet.")}</p>
                    ) : (
                      <div className="mt-2 space-y-2">
                        {docs.map((doc) => (
                          <VisaDocumentReviewRow
                            key={doc.requirementId}
                            applicationId={app.id}
                            doc={doc}
                            allowRejectValidated
                            onReviewed={(updated) => {
                              setDocsByApp((prev) => ({
                                ...prev,
                                [app.id]: (prev[app.id] || []).map((d) => (d.requirementId === updated.requirementId ? updated : d))
                              }));
                              load();
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2">
                    {app.visaStatus === "PREPARATION" && !app.visaDocsValidatedAt && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                        <Clock className="h-3.5 w-3.5" /> {t("En attente de la validation des documents visa par le conseiller(ère) commercial(e).", "Waiting for the advisor to approve the visa documents.")}
                      </span>
                    )}
                    {app.visaStatus === "PREPARATION" && appointmentButtons(app, busy)}
                    {app.visaStatus === "PREPARATION" && app.visaDocsValidatedAt && (
                    <>
                      <button
                        type="button"
                          disabled={busy || !allRequiredValidated || Boolean(paymentDue)}
                        onClick={() => run(app.id, () => submitVisaFile(app.id))}
                          title={paymentDue ? t("Paiement visa non réglé.", "Visa payment not settled.") : !allRequiredValidated ? t("Tous les documents visa obligatoires doivent être validés d'abord.", "All required visa documents must be approved first.") : undefined}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" /> {t("Marquer comme déposé", "Mark as submitted")}
                      </button>
                        {!paymentDue && !allRequiredValidated && requiredDocs.length > 0 && (
                        <span className="text-[11px] text-muted">{t("Le conseiller(ère) commercial(e) doit remplacer le document refusé avant le dépôt.", "The advisor must replace the rejected document before filing.")}</span>
                      )}
                    </>
                  )}
                  {app.visaStatus === "SUBMITTED" && (
                    <>
                        <button type="button" disabled={busy} onClick={() => run(app.id, () => acceptVisa(app.id))} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60">
                        <ThumbsUp className="h-3.5 w-3.5" /> {t("Accepter le visa", "Accept visa")}
                      </button>
                        <button type="button" disabled={busy} onClick={() => setRejectTarget(app.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60">
                        <ThumbsDown className="h-3.5 w-3.5" /> {t("Refuser le visa", "Reject visa")}
                      </button>
                        {appointmentButtons(app, busy)}
                    </>
                  )}
                  {app.visaStatus === "ACCEPTED" && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" /> {t("Dossier complet", "File complete")}</span>
                  )}
                  {app.visaStatus === "REJECTED" && (
                      <>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-500"><XCircle className="h-3.5 w-3.5" /> {t("Dossier clôturé", "File closed")}</span>
                        <button type="button" disabled={busy} onClick={() => setPostponeTarget(app)} className="inline-flex items-center gap-1.5 rounded-lg bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100 disabled:opacity-60">
                          <CalendarClock className="h-3.5 w-3.5" /> {t("Reporter à une date", "Postpone to a date")}
                        </button>
                      </>
                  )}
                </div>
                </VisaFileCard>
            );
          })}
            {visaCards.length === 0 && <p className="rounded-2xl border border-dashed border-line bg-white p-6 text-sm text-muted xl:col-span-2">{t("Aucun dossier visa dans cette catégorie.", "No visa file in this category.")}</p>}
        </div>
        </section>
      )}

      {board.visaPostponed.length > 0 && (
        <section id="visas-a-redeposer" className="mt-8 scroll-mt-24">
          <h2 className="mb-1 flex items-center gap-2 font-display text-lg font-semibold text-dark">
            <CalendarClock className="h-5 w-5 text-orange-500" aria-hidden /> {t("Visas à redéposer", "Visas to refile")}
          </h2>
          <p className="mb-3 text-xs text-muted">{t("Visas refusés reportés à une date : visibles 24 h, puis archivés ; ils reviennent ici un mois avant la date.", "Refused visas postponed to a date: visible for 24 h, then archived; they come back here one month before the date.")}</p>
          <ApplicationTimeline applications={board.visaPostponed} canAct onChanged={load} />
        </section>
      )}

      {postponeTarget && (
        <PostponeModal
          app={postponeTarget}
          onClose={() => setPostponeTarget(null)}
          onDone={() => { setPostponeTarget(null); load(); }}
        />
      )}

      {rejectTarget && (
        <RejectModal
          onClose={() => setRejectTarget(null)}
          onConfirm={(reason) => run(rejectTarget, () => rejectVisa(rejectTarget, reason))}
        />
      )}

      {prepMeetingTarget && (
        <PrepMeetingModal
          app={prepMeetingTarget}
          onClose={() => setPrepMeetingTarget(null)}
          onConfirm={(payload) => run(prepMeetingTarget.id, () => scheduleVisaPrepMeeting(prepMeetingTarget.id, payload))}
        />
      )}

      {embassyTarget && (
        <EmbassyAppointmentModal
          app={embassyTarget}
          onClose={() => setEmbassyTarget(null)}
          onConfirm={(date) => run(embassyTarget.id, () => scheduleVisaEmbassyAppointment(embassyTarget.id, date))}
        />
      )}
    </main>
  );
}
