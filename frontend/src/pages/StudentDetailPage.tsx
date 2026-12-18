import { FancySelect } from "@/components/ui/fancy-select";
import {
  fetchApplicationStudyDocuments,
  fetchApplicationVisaDocuments,
  reuseStudyDocumentForVisa,
  fetchStudentApplications,
  fetchApplicationBlockers,
  fetchStudentApplicationHistory,
  fetchStudentDetail,
  fetchStudentDocuments,
  fetchStudentPayments,
  formatMoney,
  getSession,
  reviewApplicationVisaDocument,
  rejectDocumentAsRdv,
  requestTranslation,
  reviewStudentDocument,
  uploadStudentDocumentAsStaff,
  type ApplicationHistoryEntry,
  type AuthUser,
  type PaymentPlan,
  type PipelineStageKey,
  type StudentDocumentChecklistItem,
  type StudentBlockers,
  type StudentProfile,
  type UniversityApplication,
  type ReusableStudyDocument,
  type VisaDocumentChecklistItem
} from "@/lib/auth";
import { SkeletonPage } from "@/components/ui/skeleton";
import { openProtectedFile } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import ApplicationTimeline from "@/components/admin/ApplicationTimeline";
import StudentDestinationForm from "@/components/admin/StudentDestinationForm";
import StudentIntakeForm from "@/components/admin/StudentIntakeForm";
import CloseStudentButton from "@/components/admin/CloseStudentButton";
import StudentEditModal from "@/components/admin/StudentEditModal";
import StudentProfileHistory from "@/components/admin/StudentProfileHistory";
import UniversityChoicesPanel from "@/components/UniversityChoicesPanel";
import InterviewConfirmCard from "@/components/InterviewConfirmCard";
import { InterviewCard } from "@/components/RdvInterviewsSection";
import { fetchMyRdvApplications, fetchStudentInterviews, fetchStudentHold, type RdvMyApplication, type StaffInterview, type StudentHoldState } from "@/lib/auth";
import StudentHoldCard from "@/components/StudentHoldCard";
import ApplicationBlockers from "@/components/ApplicationBlockers";
import StudentNotes from "@/components/StudentNotes";
import StudentMailLog from "@/components/StudentMailLog";
import TranslationSlot from "@/components/TranslationSlot";
import NonPartnerDocsCard from "@/components/NonPartnerDocsCard";
import StudentPaymentsPanel from "@/components/StudentPaymentsPanel";
import StaffVisaUploadButton from "@/components/StaffVisaUploadButton";
import { StageBadge } from "@/components/admin/StudentsPipelineBoard";
import { UserAvatar } from "@/components/ui/user-avatar";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  MessageCircle,
  Phone,
  Plane,
  ListChecks,
  Clock,
  FileText,
  GraduationCap,
  Globe2,
  History,
  LayoutGrid,
  Mail,
  ThumbsDown,
  ThumbsUp,
  Upload,
  CircleHelp,
  Languages,
  UserRound,
  UsersRound,
  XCircle
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PassportBadge } from "@/components/PassportBadge";
import { monthsLeft, parseExpiry } from "@/lib/passport";

function statusMeta(t: (fr: string, en: string) => string): Record<StudentDocumentChecklistItem["status"], { label: string; color: string; icon: typeof Clock }> {
  return {
    PENDING: { label: t("À déposer", "To upload"), color: "bg-slate-100 text-slate-600 border-slate-200", icon: Clock },
    SUBMITTED: { label: t("En attente de vérification", "Awaiting review"), color: "bg-amber-50 text-amber-700 border-amber-200", icon: Clock },
    VALIDATED: { label: t("Validé", "Approved"), color: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: CheckCircle2 },
    REJECTED: { label: t("Refusé", "Rejected"), color: "bg-red-50 text-red-600 border-red-200", icon: XCircle }
  };
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 break-words text-sm font-semibold text-dark">{value || "—"}</p>
    </div>
  );
}

type Alert = { key: string; tone: "danger" | "warning" | "info"; text: string; target: string };

const ALERT_STYLES: Record<Alert["tone"], string> = {
  danger: "border-red-200 bg-red-50 text-red-700",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  info: "border-violet-200 bg-violet-50 text-violet-700"
};

// Étape du pipeline d'un étudiant (même règle que la liste du conseiller(ère) commercial(e)).
function stageOf(onboardingCompleted: boolean, applications: UniversityApplication[]): PipelineStageKey {
  if (!onboardingCompleted) return "onboarding";
  const open = applications.filter((a) => a.status !== "CLOSED");
  const latest = open.find((a) => a.status !== "REJECTED") || open[0];
  if (!latest) return "no_application";
  if (latest.status === "POSTPONED") return latest.postponedKind === "VISA" ? "visa_postponed" : "postponed";
  if (latest.status === "REJECTED") return "rejected";
  if (latest.status === "ACCEPTED") {
    if (latest.visaStatus === "ACCEPTED") return "completed";
    if (latest.visaStatus === "REJECTED") return "visa_rejected";
    if (latest.visaStatus === "SUBMITTED") return "visa_submitted";
    if (latest.visaStatus === "PREPARATION") return "visa_preparation";
    return "accepted";
  }
  if (["INTERVIEW_REQUIRED", "INTERVIEW_SCHEDULED", "INTERVIEW_COMPLETED"].includes(latest.status)) return "interview";
  if (latest.status === "WAITING_UNIVERSITY_RESPONSE") return "waiting_response";
  if (latest.status === "APPLIED") return "applied";
  if (!latest.translationDoneAt) return "in_translation";
  return "ready_to_apply";
}

function scrollToSection(id: string) {
  // Une section repliée s'ouvre d'abord, puis la page défile jusqu'à elle.
  window.dispatchEvent(new CustomEvent("open-section", { detail: id }));
  window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
}

// Section repliée par défaut : l'admin / le conseiller(ère) commercial(e) l'ouvre quand il en a besoin.
function CollapsibleSection({ id, icon, title, summary, children }: { id: string; icon: React.ReactNode; title: string; summary?: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const handler = (event: Event) => {
      if ((event as CustomEvent<string>).detail === id) setOpen(true);
    };
    window.addEventListener("open-section", handler);
    return () => window.removeEventListener("open-section", handler);
  }, [id]);
  return (
    <section id={id} className="scroll-mt-24">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3.5 text-left transition-colors hover:border-brand/40"
      >
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-2 font-display text-lg font-semibold text-dark">{icon} {title}</span>
          {summary}
        </span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} aria-hidden />
      </button>
      {open && <div className="mt-3">{children}</div>}
    </section>
  );
}

function DocSummary({ docs }: { docs: Array<{ status: string }> }) {
  const validated = docs.filter((d) => d.status === "VALIDATED").length;
  const toReview = docs.filter((d) => d.status === "SUBMITTED").length;
  const rejected = docs.filter((d) => d.status === "REJECTED").length;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <span className="text-muted">{validated}/{docs.length} validés</span>
      {toReview > 0 && <span className="font-medium text-amber-700">· {toReview} à vérifier</span>}
      {rejected > 0 && <span className="font-medium text-red-600">· {rejected} refusé{rejected > 1 ? "s" : ""}</span>}
    </span>
  );
}

function ContactButton({ href, icon: Icon, label, tone }: { href: string; icon: typeof Mail; label: string; tone: string }) {
  return (
    <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" className={cn("inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition", tone)}>
      <Icon className="h-4 w-4" aria-hidden /> {label}
    </a>
  );
}

function InfoGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-dark">{title}</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">{children}</div>
    </div>
  );
}

export default function StudentDetailPage() {
  const { t } = useLanguage();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [documents, setDocuments] = useState<StudentDocumentChecklistItem[]>([]);
  const [applications, setApplications] = useState<UniversityApplication[]>([]);
  const [history, setHistory] = useState<ApplicationHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const session = getSession();
  const role = session?.user?.role;
  const canActUniversity = role === "ADMIN";
  // Le Gestionnaire de dossiers consulte le profil de ses étudiants en lecture seule.
  const isReviewer = role === "SALES" || role === "ADMIN";
  const passportExpiry = profile?.passportExpiresOn ? parseExpiry(profile.passportExpiresOn) : null;
  const passportMonthsLeft = passportExpiry ? monthsLeft(passportExpiry) : null;
  const [activeTab, setActiveTab] = useState<"overview" | "history">("overview");
  // Gestionnaire de dossiers : mêmes boutons que sur /rdv (déposer, Meet, réponse…) pour les candidatures
  // qu'il suit, y compris en remplacement d'un collègue en congé. Sa liste apporte aussi le paiement et les
  // traductions en attente, qui désactivent « Marquer comme candidature déposée » comme sur /rdv.
  const [rdvApps, setRdvApps] = useState<Record<string, RdvMyApplication>>({});
  useEffect(() => {
    if (role !== "RDV" || !id || !applications.length) return;
    fetchMyRdvApplications()
      .then((list) => setRdvApps(Object.fromEntries(list.filter((a) => a.studentId === id).map((a) => [a.id, a]))))
      .catch(() => setRdvApps({}));
  }, [role, id, applications]);
  const shownApplications = role === "RDV"
    ? applications.map((app) => {
        const mine = rdvApps[app.id];
        return mine ? { ...app, registrationPaymentDue: mine.registrationPaymentDue, translationsPending: mine.translationsPending, visaPaymentDue: mine.visaPaymentDue } : app;
      })
    : applications;
  const [visaBundles, setVisaBundles] = useState<{ application: UniversityApplication; docs: VisaDocumentChecklistItem[] }[]>([]);
  const [studyDocs, setStudyDocs] = useState<ReusableStudyDocument[]>([]);
  const [plans, setPlans] = useState<PaymentPlan[]>([]);
  const [blockers, setBlockers] = useState<StudentBlockers | null>(null);
  const visaDocs = visaBundles.flatMap((bundle) => bundle.docs);

  const loadApplications = () => {
    if (!id) return;
    fetchStudentApplications(id).then(setApplications).catch(() => undefined);
    fetchStudentApplicationHistory(id).then(setHistory).catch(() => undefined);
  };

  useEffect(() => {
    const accepted = applications.filter((a) => a.status === "ACCEPTED");
    if (!accepted.length) {
      setVisaBundles([]);
      return;
    }
    let cancelled = false;
    Promise.all(
      accepted.map((application) =>
        fetchApplicationVisaDocuments(application.id)
          .then((docs) => ({ application, docs }))
          .catch(() => ({ application, docs: [] as VisaDocumentChecklistItem[] }))
      )
    ).then((rows) => {
      if (!cancelled) setVisaBundles(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [applications]);

  useEffect(() => {
    const target = visaBundles.find((bundle) => bundle.application.status === "ACCEPTED");
    if (!target || (role !== "SALES" && role !== "ADMIN" && role !== "RDV")) {
      setStudyDocs([]);
      return;
    }
    fetchApplicationStudyDocuments(target.application.id).then(setStudyDocs).catch(() => setStudyDocs([]));
  }, [visaBundles, role]);

  const reloadPayments = () => {
    if (!id || (role !== "SALES" && role !== "ADMIN" && role !== "RDV")) return;
    fetchStudentPayments(id).then((data) => setPlans(data.plans)).catch(() => undefined);
  };

  useEffect(() => {
    if (!id) return;
    reloadPayments();
    Promise.all([fetchStudentDetail(id), fetchStudentDocuments(id), fetchStudentApplications(id), fetchStudentApplicationHistory(id)])
      .then(([detail, docs, apps, hist]) => {
        setUser(detail.user);
        setProfile(detail.profile);
        setDocuments(docs);
        setHistory(hist);
        setApplications(apps);
      })
      .catch((err) => setError(err instanceof Error ? err.message : t("Impossible de charger le dossier.", "Unable to load this file.")))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleReviewed = (updated: StudentDocumentChecklistItem) => {
    setDocuments((prev) => prev.map((d) => (d.name === updated.name && (d.universityId || null) === (updated.universityId || null) ? updated : d)));
  };

  // Entretiens d'orientation : portent le Gestionnaire de dossiers choisi, dès avant la première candidature.
  const [interviews, setInterviews] = useState<StaffInterview[]>([]);
  const documentStatuses = documents.map((d) => d.status).join("");
  const loadInterviews = () => {
    if (id) fetchStudentInterviews(id).then(setInterviews).catch(() => setInterviews([]));
  };
  useEffect(loadInterviews, [id, documentStatuses]);

  // « En attente » : pause complète du dossier jusqu'à une date (conseiller, Gestionnaire de dossiers, admin).
  const canHold = role === "SALES" || role === "RDV" || role === "ADMIN";
  const [hold, setHold] = useState<StudentHoldState | null>(null);
  useEffect(() => {
    if (!id || !canHold) return;
    fetchStudentHold(id).then(setHold).catch(() => setHold(null));
  }, [id, canHold]);
  const onHold = Boolean(hold?.active);

  // Un vœu ajouté ou retiré change la checklist et les candidatures.
  const [choicesVersion, setChoicesVersion] = useState(0);
  const reloadAfterChoice = () => {
    if (!id) return;
    setChoicesVersion((v) => v + 1);
    fetchStudentDocuments(id).then(setDocuments).catch(() => undefined);
    loadApplications();
  };

  // reviewStudentDocument nécessite l'id étudiant : on le fournit via une closure locale
  const reviewFor = (name: string, status: "VALIDATED" | "REJECTED", reason?: string, universityId?: string | null) =>
    id
      ? role === "RDV"
        ? rejectDocumentAsRdv(id, name, reason || "", universityId)
        : reviewStudentDocument(id, name, status, reason, universityId)
      : Promise.reject(new Error(t("Étudiant inconnu.", "Unknown student.")));

  // Dépôt d'un document à la place de l'étudiant (conseiller(ère) commercial(e) / admin) : lu en base64 puis validé d'office.
  const uploadFor = (doc: StudentDocumentChecklistItem, file: File) =>
    new Promise<StudentDocumentChecklistItem>((resolve, reject) => {
      if (!id) return reject(new Error(t("Étudiant inconnu.", "Unknown student.")));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(t("Lecture du fichier impossible.", "Unable to read the file.")));
      reader.onload = () => uploadStudentDocumentAsStaff(id, doc.name, reader.result as string, file.name, doc.universityId).then(resolve, reject);
      reader.readAsDataURL(file);
    });

  // Même règle que le pipeline : une traduction demandée non validée place l'étudiant en « Documents en traduction »
  // tant qu'aucune candidature n'est déposée.
  const pendingTranslation = documents.some((doc) => doc.translation && doc.translation.status !== "VALIDATED");
  const stage = useMemo<PipelineStageKey>(() => {
    if (onHold) return "on_hold";
    const base = stageOf(Boolean(profile?.onboardingCompleted), applications);
    return pendingTranslation && ["no_application", "ready_to_apply", "in_translation"].includes(base) ? "in_translation" : base;
  }, [profile, applications, pendingTranslation, onHold]);

  // « Sans candidature » : on explique pourquoi (documents manquants, vœu absent…), pour le conseiller(ère) commercial(e) et l'admin.
  useEffect(() => {
    if (!id || stage !== "no_application" || !isReviewer) {
      setBlockers(null);
      return;
    }
    fetchApplicationBlockers(id).then(setBlockers).catch(() => setBlockers(null));
  }, [id, stage, isReviewer, documents]);
  const docsToReview = documents.filter((d) => d.status === "SUBMITTED").length;
  const docsRejected = documents.filter((d) => d.status === "REJECTED").length;
  const docsValidated = documents.filter((d) => d.status === "VALIDATED").length;
  const alerts = useMemo<Alert[]>(() => {
    // Pause complète : rien à traiter tant que le dossier est en attente.
    if (hold?.active) {
      const day = new Date(`${hold.active.untilOn}T12:00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
      return [{ key: "hold", tone: "info", text: t(`Dossier en attente jusqu'au ${day}`, `File on hold until ${day}`), target: "hold" }];
    }
    const list: Alert[] = [];
    if (docsToReview && isReviewer) list.push({ key: "docs", tone: "warning", text: t(`${docsToReview} document${docsToReview > 1 ? "s" : ""} à valider`, `${docsToReview} document(s) to review`), target: "documents" });
    const visaToReview = visaBundles.filter((bundle) => !bundle.application.visaStatus || bundle.application.visaStatus === "PREPARATION").flatMap((bundle) => bundle.docs).filter((d) => d.status === "SUBMITTED").length;
    if (visaToReview && isReviewer) list.push({ key: "visa-docs", tone: "warning", text: t(`${visaToReview} document${visaToReview > 1 ? "s" : ""} visa à valider`, `${visaToReview} visa document(s) to review`), target: "visa-documents" });
    const visaRejectedByRdv = visaBundles.filter((bundle) => bundle.application.visaStatus === "PREPARATION").flatMap((bundle) => bundle.docs).filter((d) => d.status === "REJECTED").length;
    if (visaRejectedByRdv && isReviewer) list.push({ key: "visa-rejected", tone: "danger", text: t(`${visaRejectedByRdv} document${visaRejectedByRdv > 1 ? "s" : ""} visa refusé${visaRejectedByRdv > 1 ? "s" : ""} par le Gestionnaire de dossiers : contactez l'étudiant et déposez le nouveau fichier`, `${visaRejectedByRdv} visa document(s) rejected by the visa officer: contact the student and upload the new file`), target: "visa-documents" });
    const late = plans.find((p) => p.late);
    if (late) list.push({ key: "payment", tone: "danger", text: isReviewer ? t(`Paiement en retard : reste ${formatMoney(late.dueNow, late.currency)}`, `Payment overdue: ${formatMoney(late.dueNow, late.currency)} left`) : t("Paiement en retard", "Payment overdue"), target: "paiements" });
    if (profile?.passportStatus === "EXPIRED") list.push({ key: "passport", tone: "danger", text: t("Passeport expiré", "Passport expired"), target: "profil" });
    else if (profile?.passportStatus === "EXPIRING") list.push({ key: "passport", tone: "warning", text: t("Passeport à renouveler", "Passport to renew"), target: "profil" });
    if (docsRejected) list.push({ key: "rejected", tone: "info", text: t(`${docsRejected} document${docsRejected > 1 ? "s" : ""} refusé${docsRejected > 1 ? "s" : ""} : en attente de l'étudiant`, `${docsRejected} rejected document(s): waiting for the student`), target: "documents" });
    if (isReviewer && applications.some((a) => a.status === "READY_TO_APPLY" && !a.translationDoneAt)) list.push({ key: "translation", tone: "warning", text: t("Documents en traduction : confirmer la fin de la traduction", "Documents in translation: confirm when done"), target: "candidatures" });
    if (stage === "accepted") list.push({ key: "visa-prep", tone: "info", text: t("Accepté : préparer les documents visa", "Accepted: prepare visa documents"), target: "visa-documents" });
    return list;
  }, [docsToReview, docsRejected, visaBundles, plans, profile, stage, isReviewer, applications, hold, t]);

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 sm:px-6 pb-16 pt-10 text-center">
        <SkeletonPage className="text-left" />
      </main>
    );
  }

  if (error || !user || !profile) {
    return (
      <main className="mx-auto max-w-4xl px-4 sm:px-6 pb-16 pt-10">
        <p className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">{error || t("Dossier introuvable.", "File not found.")}</p>
      </main>
    );
  }

  // RDV (gestionnaire de dossiers) en relation avec l'étudiant, avec les candidatures qu'il suit.
  const rdvContacts = (() => {
    const map = new Map<string, { id: string; name: string; email: string | null; phone: string | null; universities: string[] }>();
    for (const app of applications) {
      if (!app.assignedRdvId || !app.assignedRdvName || app.status === "CLOSED") continue;
      const entry = map.get(app.assignedRdvId) || { id: app.assignedRdvId, name: app.assignedRdvName, email: app.assignedRdvEmail || null, phone: app.assignedRdvPhone || null, universities: [] };
      entry.universities.push(app.universityName);
      map.set(app.assignedRdvId, entry);
    }
    // Choisi par le conseiller : il suit le dossier même avant qu'une candidature lui soit transmise.
    for (const item of interviews) {
      if (!item.confirmedAt || !item.rdvId || !item.rdvName || map.has(item.rdvId)) continue;
      map.set(item.rdvId, { id: item.rdvId, name: item.rdvName, email: item.rdvEmail, phone: item.rdvPhone, universities: [item.countryName] });
    }
    return [...map.values()];
  })();
  const openApplications = applications.filter((a) => a.status !== "CLOSED");
  const phoneDigits = (profile.phone || "").replace(/\D/g, "");
  const fullName = `${user.prenom} ${user.nom}`.trim();
  const passportOk = profile.passportStatus === "VALID";

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mb-4 mt-2 inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-muted shadow-sm transition hover:text-brand"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {t("Retour", "Back")}
      </button>

      {/* ── En-tête du dossier ─────────────────────────────────────── */}
      <section className="rounded-[28px] bg-brand-dark p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex min-w-0 items-center gap-4">
            <UserAvatar name={fullName} src={user.avatarUrl} size="xl" className="ring-4 ring-white/25" />
            <div className="min-w-0">
              <h1 className="truncate font-voyage text-3xl font-medium tracking-[-0.01em] sm:text-4xl">{fullName}</h1>
              <p className="mt-1 flex items-center gap-1.5 truncate text-sm text-white/85"><Mail className="h-3.5 w-3.5 shrink-0" /> {user.email}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white px-1 py-0.5"><StageBadge stage={stage} /></span>
                {profile.coverOwnerName && (
                  <span className="inline-flex items-center rounded-full bg-orange-100 px-3 py-1 text-[11px] font-semibold text-orange-700">Remplacement de {profile.coverOwnerName} pendant son congé</span>
                )}
                {profile.preferredCountries.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold"><Globe2 className="h-3 w-3" aria-hidden /> {profile.preferredCountries.join(", ")}</span>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {phoneDigits && <ContactButton href={`#/whatsapp/inscrits?openPhone=${phoneDigits}`} icon={MessageCircle} label="WhatsApp" tone="bg-emerald-500 text-white hover:bg-emerald-600" />}
            {phoneDigits && <ContactButton href={`tel:+${phoneDigits}`} icon={Phone} label={t("Appeler", "Call")} tone="bg-white/15 text-white ring-1 ring-white/25 hover:bg-white/25" />}
            {/* Écrire depuis la boîte mail de l'agence (équipe SM) ; le lien mailto reste le repli pour l'ouvrir dans un autre logiciel. */}
            <Link to={`/mail?compose=1&to=${encodeURIComponent(user.email)}&name=${encodeURIComponent(fullName)}`} className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2 text-xs font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/25">
              <Mail className="h-3.5 w-3.5" aria-hidden /> {t("Écrire un mail", "Write an email")}
            </Link>
            {id && (role === "SALES" || role === "ADMIN") && (
              <CloseStudentButton studentId={id} studentName={fullName} onClosed={() => navigate(role === "ADMIN" ? "/admin/users" : "/conseiller")} />
            )}
          </div>
        </div>

        {/* Équipe en charge : le conseiller(ère) commercial(e) et le(s) Responsable(s) Dossier de l'étudiant. */}
        <div className="mt-5">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-violet-200/80">
            <UsersRound className="h-3.5 w-3.5" aria-hidden /> {t("Équipe en charge", "Team in charge")}
          </p>
          <div className="grid gap-2.5 md:grid-cols-2">
            <TeamCard
              role={t("Conseiller(ère) commercial(e)", "Advisor")}
              icon={UserRound}
              name={profile.assignedSalesName || null}
              detail={profile.coverOwnerName ? t("En congé : vous le remplacez", "On leave: you are covering") : null}
              email={profile.assignedSalesEmail || null}
              phone={profile.assignedSalesPhone || null}
              empty={t("Aucun conseiller(ère) commercial(e) assigné.", "No advisor assigned.")}
            />
            {rdvContacts.length === 0 ? (
              <TeamCard
                role={t("Gestionnaire de dossiers", "Visa officer")}
                icon={Plane}
                name={null}
                empty={openApplications.length
                  ? t("Pas encore assigné : choisi automatiquement dès que les documents sont validés et traduits.", "Not assigned yet: picked automatically once documents are approved and translated.")
                  : t("Choisi par le conseiller(ère) commercial(e) dès que les documents du pays sont validés.", "Chosen by the advisor once the country documents are approved.")}
              />
            ) : (
              rdvContacts.map((rdv) => (
                <TeamCard
                  key={rdv.id}
                  role={t("Gestionnaire de dossiers", "Visa officer")}
                  icon={Plane}
                  name={rdv.name}
                  detail={`${t("Suit", "Handles")} : ${rdv.universities.join(", ")}`}
                  email={rdv.email}
                  phone={rdv.phone}
                />
              ))
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {[
            { label: t("Documents", "Documents"), value: docsToReview ? `${docsToReview} ${t("à valider", "to review")}` : `${docsValidated} ${t("validé" + (docsValidated > 1 ? "s" : ""), "approved")}`, warn: docsToReview > 0, target: "documents" },
            { label: t("Passeport", "Passport"), value: passportOk ? t("Valide", "Valid") : profile.passportStatus === "EXPIRING" ? t("À renouveler", "To renew") : profile.passportStatus === "EXPIRED" ? t("Expiré", "Expired") : t("À renseigner", "To fill"), warn: !passportOk, target: "profil" },
            { label: t("Paiement", "Payment"), value: plans.length ? (plans.every((p) => p.status === "PAID") ? t("Soldé", "Settled") : plans.some((p) => p.late) ? t("En retard", "Overdue") : t("En cours", "In progress")) : "—", warn: plans.some((p) => p.late), target: "paiements" },
            { label: t("Candidatures", "Applications"), value: `${applications.filter((a) => a.status !== "CLOSED").length}`, warn: false, target: "candidatures" }
          ].map((chip) => (
            <button key={chip.label} type="button" onClick={() => scrollToSection(chip.target)} className="rounded-2xl bg-white/[0.07] px-4 py-3 text-left transition-colors hover:bg-white/[0.12]">
              <p className="text-xs text-violet-200/80">{chip.label}</p>
              <p className={cn("mt-0.5 text-sm font-semibold", chip.warn ? "text-amber-200" : "text-white")}>{chip.value}</p>
            </button>
          ))}
        </div>

        {/* Bascule : Vue d'ensemble / Historique complet */}
        <div className="relative mt-5 inline-flex items-center gap-1 rounded-xl bg-white/[0.07] p-1">
          <button type="button" onClick={() => setActiveTab("overview")} className={cn("flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition", activeTab === "overview" ? "bg-white text-brand" : "text-white/80 hover:text-white")}>
            <LayoutGrid className="h-3.5 w-3.5" /> {t("Vue d'ensemble", "Overview")}
          </button>
          <button type="button" onClick={() => setActiveTab("history")} className={cn("flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition", activeTab === "history" ? "bg-white text-brand" : "text-white/80 hover:text-white")}>
            <History className="h-3.5 w-3.5" /> {t("Historique complet", "Full history")}
          </button>
        </div>
      </section>

      {activeTab === "overview" ? (
        <>
          {isReviewer && stage === "no_application" && blockers && (
            <section className="mt-6 rounded-2xl border border-line bg-white p-4 shadow-sm" aria-label={t("Pourquoi pas encore de candidature", "Why no application yet")}>
              <p className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-dark">
                <CircleHelp className="h-4 w-4 text-brand" aria-hidden /> {t("Pourquoi pas encore de candidature ?", "Why no application yet?")}
                <span className="text-xs font-normal text-muted">{blockers.documents.validated}/{blockers.documents.required} {t("documents validés", "documents approved")}</span>
              </p>
              <ApplicationBlockers blockers={blockers} />
            </section>
          )}

          {/* À traiter */}
          {alerts.length > 0 && (
            <section className="mt-6 rounded-2xl border border-line bg-white p-4 shadow-sm" aria-label={t("À traiter", "To handle")}>
              <p className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-dark"><ListChecks className="h-4 w-4 text-brand" aria-hidden /> {t("À traiter sur ce dossier", "To handle on this file")}</p>
              <div className="flex flex-wrap gap-2">
                {alerts.map((alert) => (
                  <button key={alert.key} type="button" onClick={() => scrollToSection(alert.target)} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition hover:shadow-sm", ALERT_STYLES[alert.tone])}>
                    {alert.tone === "danger" && <AlertTriangle className="h-3 w-3" aria-hidden />} {alert.text} <ArrowRight className="h-3 w-3 opacity-60" aria-hidden />
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            {/* Colonne de travail */}
            <div className="min-w-0 space-y-6">
              {canHold && id && hold && <StudentHoldCard studentId={id} state={hold} onChanged={setHold} />}
              {isReviewer && <InterviewConfirmCard interviews={interviews} onChanged={loadInterviews} />}

              {(role === "RDV" || role === "ADMIN") && interviews.some((i) => i.confirmedAt && i.status !== "COMPLETED") && (
                <section id="interviews" className="scroll-mt-24 rounded-[24px] border border-fuchsia-200 bg-fuchsia-50/50 p-5 shadow-sm sm:p-6">
                  <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-dark">
                    <GraduationCap className="h-5 w-5 text-brand" /> {t("Entretien d'orientation", "Orientation interview")}
                  </h2>
                  <p className="mt-1 text-xs text-muted">{t("Planifiez la réunion d'orientation avec l'étudiant, puis saisissez avec lui l'université et la filière (1 à 3). Vous pourrez ensuite les modifier dans « Universités visées » tant que la candidature n'est pas déposée.", "Schedule the orientation meeting with the student, then enter the university and field together (1 to 3). You can change them later in \"Target universities\" until the application is filed.")}</p>
                  <div className="mt-4 space-y-3">
                    {interviews.filter((i) => i.confirmedAt && i.status !== "COMPLETED").map((interview) => (
                      <InterviewCard key={interview.id} interview={interview} onChanged={() => { loadInterviews(); reloadAfterChoice(); }} />
                    ))}
                  </div>
                </section>
              )}

              {id && <div id="notes" className="scroll-mt-24 [&>*]:mt-0"><StudentNotes studentId={id} /></div>}
              {id && <StudentMailLog studentId={id} />}

              {id && (role === "SALES" || role === "ADMIN") && (
                <NonPartnerDocsCard
                  studentId={id}
                  refreshKey={choicesVersion}
                  onChanged={() => {
                    fetchStudentDocuments(id).then(setDocuments).catch(() => undefined);
                  }}
                />
              )}

              <CollapsibleSection
                id="documents"
                icon={<FileText className="h-5 w-5 text-brand" />}
                title={`${t("Documents", "Documents")} (${documents.length})`}
                summary={documents.length ? <DocSummary docs={documents} /> : undefined}
              >
                <div className="space-y-3">
                  {documents.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-line bg-white p-6 text-sm text-muted">
                      {t("Aucun document requis pour l'instant (l'étudiant n'a pas encore choisi de pays).", "No documents required yet (the student hasn't chosen a country yet).")}
                    </p>
                  ) : (
                    documents.map((doc) => (
                      <DocumentReviewRow key={`${doc.universityId || "pays"}:${doc.name}`} doc={doc} reviewFor={reviewFor} onReviewed={handleReviewed} canReview={isReviewer} rejectOnly={role === "RDV"} onUpload={isReviewer && profile?.onboardingCompleted && id ? (file) => uploadFor(doc, file) : undefined} translationMode={isReviewer ? "staff" : "readonly"} onTranslationChanged={() => id && fetchStudentDocuments(id).then(setDocuments).catch(() => undefined)} studentId={id} />
                    ))
                  )}
                </div>
              </CollapsibleSection>

              {visaBundles.length > 0 && (role === "SALES" || role === "ADMIN" || role === "RDV") && (
                <CollapsibleSection
                  id="visa-documents"
                  icon={<FileText className="h-5 w-5 text-brand" />}
                  title={t("Documents visa", "Visa documents")}
                  summary={visaDocs.length ? <DocSummary docs={visaDocs} /> : undefined}
                >
                  <p className="text-xs text-muted">
                    {t("La liste des documents est celle du pays. Le conseiller(ère) commercial(e) ou l'étudiant dépose le fichier, le conseiller(ère) commercial(e) le valide. Le Gestionnaire de dossiers peut ensuite refuser un document validé, avec un motif : le conseiller(ère) commercial(e) est prévenu et redépose le fichier. Le dossier reste chez le Gestionnaire de dossiers.", "The document list is the country's. The advisor or the student uploads the file, and the advisor approves it. The visa officer can then reject an approved document, with a reason: the advisor is notified and uploads the new file. The file stays with the visa officer.")}
                  </p>
                  <div className="mt-3 space-y-4">
                    {visaBundles.map((bundle) => {
                      const withOfficer = bundle.application.visaStatus === "PREPARATION";
                      const visaOpen = !bundle.application.visaStatus || withOfficer;
                      const isSalesSide = role === "SALES" || role === "ADMIN";
                      const isStaffSide = isSalesSide || role === "RDV";
                      return (
                        <div key={bundle.application.id}>
                          <p className="text-xs font-semibold text-dark">{bundle.application.universityName}{bundle.application.countryName ? ` · ${bundle.application.countryName}` : ""}</p>
                          {!bundle.application.visaStatus && isSalesSide ? (
                            <p className="mt-1 text-xs text-amber-700">{t("Le dossier visa s'ouvre dès que la tranche visa est réglée (totalité, ou une partie avec date limite). Sinon l'ajout de documents est refusé.", "The visa file opens once the visa instalment is paid (in full, or partly with a deadline). Otherwise adding documents is refused.")}</p>
                          ) : withOfficer ? (
                            <p className="mt-1 text-xs text-muted">{t("Dossier visa chez le Gestionnaire de dossiers. Le conseiller et le gestionnaire peuvent déposer, valider ou refuser un document : l'étudiant reçoit le motif d'un refus.", "The visa file is with the visa officer. The advisor and the officer can add, approve or reject a document: the student receives the reason for a rejection.")}</p>
                          ) : null}
                          <div className="mt-2 space-y-2">
                            {bundle.docs.length === 0 ? (
                              <p className="rounded-2xl border border-dashed border-line bg-white p-6 text-sm text-muted">
                                {t("Aucun document visa configuré pour ce pays.", "No visa document configured for this country.")}
                              </p>
                            ) : (
                              bundle.docs.map((doc) => (
                                <VisaSalesReviewRow
                                  key={doc.requirementId}
                                  applicationId={bundle.application.id}
                                  doc={doc}
                                  canOpenFile
                                  canUpload={isStaffSide && visaOpen && doc.status !== "VALIDATED"}
                                  canValidate={isStaffSide && visaOpen && (doc.status === "SUBMITTED" || doc.status === "REJECTED")}
                                  canRejectStudent={isStaffSide && visaOpen && doc.status === "SUBMITTED"}
                                  canRejectValidated={isStaffSide && visaOpen && doc.status === "VALIDATED"}
                                  studyDocs={studyDocs}
                                  onReviewed={(updated) => {
                                    setVisaBundles((prev) => prev.map((row) => row.application.id === bundle.application.id
                                      ? { ...row, docs: row.docs.map((item) => (item.requirementId === updated.requirementId ? updated : item)) }
                                      : row));
                                    loadApplications();
                                  }}
                                />
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CollapsibleSection>
              )}

              <section id="candidatures" className="scroll-mt-24">
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-dark">
                  <GraduationCap className="h-5 w-5 text-brand" /> {t("Candidatures universitaires", "University applications")} ({applications.length})
                </h2>
                <div className="mt-3">
                  <ApplicationTimeline applications={shownApplications} canAct={canActUniversity} canActOn={role === "RDV" ? (app) => Boolean(rdvApps[app.id]) : undefined} canDelete={role === "SALES" || role === "RDV" || role === "ADMIN"} canMarkTranslation={isReviewer} onChanged={reloadAfterChoice} />
                </div>
              </section>

              {id && <div id="choices" className="scroll-mt-24 [&>section]:mt-0"><UniversityChoicesPanel studentId={id} refreshKey={choicesVersion} onChanged={reloadAfterChoice} readOnly={!isReviewer && role !== "RDV"} /></div>}
            </div>

            {/* Colonne latérale : profil et paiements */}
            <aside className="min-w-0 space-y-6">
              <section id="profil" className="scroll-mt-24 rounded-[24px] border border-line bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-dark">
                    <UserRound className="h-5 w-5 text-brand" /> {t("Profil", "Profile")}
                  </h2>
                  {id && user && (role === "SALES" || role === "RDV" || role === "ADMIN") && (
                    <button type="button" onClick={() => setEditOpen(true)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-dark hover:border-brand hover:text-brand">
                      {t("Modifier la fiche", "Edit file")}
                    </button>
                  )}
                </div>
                {editOpen && id && user && (
                  <StudentEditModal studentId={id} user={user} profile={profile} onClose={() => setEditOpen(false)} onSaved={(nextUser, nextProfile) => { setUser(nextUser); setProfile(nextProfile); }} />
                )}
                {/* Qui a modifié quoi sur la fiche (admin). */}
                {id && role === "ADMIN" && <div className="mt-3"><StudentProfileHistory studentId={id} refreshKey={profile} /></div>}
                <div className="mt-4 space-y-5">
                  <InfoGroup title={t("Contact", "Contact")}>
                    <InfoRow label={t("Téléphone", "Phone")} value={profile.phone} />
                    <InfoRow label={t("Ville", "City")} value={profile.city} />
                    <InfoRow label={t("Nationalité", "Nationality")} value={profile.nationality} />
                    <InfoRow label={t("Résidence", "Residence")} value={profile.residenceCountry} />
                  </InfoGroup>
                  <InfoGroup title={t("Passeport", "Passport")}>
                    <div className="col-span-2 min-w-0">
                      {profile.passportNumber ? <p className="break-words font-mono text-sm font-semibold tracking-wide text-dark">{profile.passportNumber}</p> : null}
                      <p className="mt-1">
                        <PassportBadge status={profile.passportStatus} expiresOn={profile.passportExpiresOn} monthsLeft={passportMonthsLeft} showDate />
                      </p>
                    </div>
                  </InfoGroup>
                  <InfoGroup title={t("Projet d'études", "Study project")}>
                    <InfoRow label={t("Pays", "Country")} value={profile.preferredCountries.join(", ")} />
                    <InfoRow label={t("Niveau", "Level")} value={profile.targetLevel} />
                    {id && (role === "SALES" || role === "RDV" || role === "ADMIN") && (
                      <StudentDestinationForm studentId={id} profile={profile} onSaved={(next) => { setProfile(next); reloadPayments(); }} />
                    )}
                    <InfoRow label={t("Session de départ", "Departure intake")} value={profile.targetIntake || t("Non renseignée", "Not set")} />
                    {id && (role === "SALES" || role === "RDV" || role === "ADMIN") && (
                      <StudentIntakeForm studentId={id} profile={profile} onSaved={(next) => setProfile(next)} />
                    )}
                    <InfoRow label={t("Formation", "Program")} value={profile.targetField} />
                    <InfoRow label={t("Budget annuel", "Annual budget")} value={profile.annualBudget ? `${Number(profile.annualBudget)} €` : ""} />
                  </InfoGroup>
                  <InfoGroup title={t("Parcours et langues", "Background and languages")}>
                    <InfoRow label={t("Niveau actuel", "Current level")} value={profile.currentStudyLevel} />
                    <InfoRow label={t("Dernier diplôme", "Last diploma")} value={profile.lastDiploma} />
                    <InfoRow label={t("Français", "French")} value={profile.languageLevelFrench} />
                    <InfoRow label={t("Anglais", "English")} value={profile.languageLevelEnglish} />
                    {profile.languageTest ? <InfoRow label={t("Test de langue", "Language test")} value={profile.languageTest} /> : null}
                    {profile.languageLevelGerman ? <InfoRow label={t("Allemand", "German")} value={profile.languageLevelGerman} /> : null}
                    {profile.languageLevelItalian ? <InfoRow label={t("Italien", "Italian")} value={profile.languageLevelItalian} /> : null}
                    {profile.languageLevelSpanish ? <InfoRow label={t("Espagnol", "Spanish")} value={profile.languageLevelSpanish} /> : null}
                  </InfoGroup>
                </div>
              </section>

              {id && (role === "SALES" || role === "ADMIN") && (
                <div id="paiements" className="scroll-mt-24 [&>section]:mt-0">
                  <StudentPaymentsPanel studentId={id} onChanged={reloadPayments} compact />
                </div>
              )}
            </aside>
          </div>
        </>
      ) : (
        <FullHistoryTimeline history={history} />
      )}
    </main>
  );
}

// Chronologie de l'audit du dossier (documents, candidature, visa,
// transferts) pour que l'Admin/Sales voie d'un coup d'œil ce qui s'est passé.
function FullHistoryTimeline({ history }: { history: ApplicationHistoryEntry[] }) {
  const { t } = useLanguage();
  const entries = [...history].sort((a, b) => new Date(b.changed_at).getTime() - new Date(a.changed_at).getTime());

  const fmt = (value: string) =>
    new Date(value).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <section className="mt-6">
      <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-dark">
        <History className="h-5 w-5 text-brand" /> {t("Historique complet", "Full history")} ({entries.length})
      </h2>
      <div className="mt-3 space-y-2">
        {entries.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line bg-white p-6 text-sm text-muted">
            {t("Aucun événement pour l'instant.", "No event yet.")}
          </p>
        ) : (
          entries.map((entry) => (
            <div key={entry.id} className="rounded-xl border border-line bg-white px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="flex items-center gap-1.5 font-semibold text-dark">
                  <History className="h-3.5 w-3.5 shrink-0 text-brand" />
                  {entry.old_status ? `${entry.old_status} → ${entry.new_status}` : entry.new_status}
                </p>
                <p className="shrink-0 text-muted">{fmt(entry.changed_at)}</p>
              </div>
              {entry.comment && <p className="mt-1 text-mid">{entry.comment}</p>}
              <p className="mt-1 text-[11px] text-muted">
                {t("Par", "By")} {entry.changed_by_prenom ? `${entry.changed_by_prenom} ${entry.changed_by_nom}` : t("le système", "the system")}
              </p>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function DocumentReviewRow({
  doc,
  reviewFor,
  onReviewed,
  canReview = true,
  rejectOnly = false,
  onUpload,
  translationMode = "readonly",
  onTranslationChanged,
  studentId
}: {
  /** staff : demander / suivre / valider la traduction ; readonly : simple suivi. */
  translationMode?: "staff" | "readonly";
  onTranslationChanged?: () => void;
  studentId?: string;
  /** Conseiller(ère) commercial(e) / admin : dépose un fichier à la place de l'étudiant (validé automatiquement). */
  onUpload?: (file: File) => Promise<StudentDocumentChecklistItem>;
  canReview?: boolean;
  /** Gestionnaire de dossiers : peut seulement refuser (avec motif) un document déjà validé. */
  rejectOnly?: boolean;
  doc: StudentDocumentChecklistItem;
  reviewFor: (name: string, status: "VALIDATED" | "REJECTED", reason?: string, universityId?: string | null) => Promise<StudentDocumentChecklistItem>;
  onReviewed: (d: StudentDocumentChecklistItem) => void;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const meta = statusMeta(t)[doc.status];
  const StatusIcon = meta.icon;
  const handleValidate = async () => {
    setBusy(true);
    setError("");
    try {
      const updated = await reviewFor(doc.name, "VALIDATED", undefined, doc.universityId);
      onReviewed(updated);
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
      const updated = await reviewFor(doc.name, "REJECTED", reason.trim(), doc.universityId);
      onReviewed(updated);
      setRejecting(false);
      setReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Erreur.", "Error."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-focus={`doc:${doc.universityId || "pays"}:${doc.name}`} className="rounded-2xl border border-line bg-white p-4">
      <div role="button" tabIndex={0} aria-expanded={open} onClick={() => setOpen((v) => !v)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((v) => !v); } }} className="flex cursor-pointer flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <div>
            <p className="text-sm font-semibold text-dark">
              {doc.name}
              {doc.required && <span className="ml-1.5 text-red-500">*</span>}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {doc.universityName ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                  <GraduationCap className="h-2.5 w-2.5" /> {doc.universityName}
                </span>
              ) : (
                doc.countries.map((c) => (
                  <span key={c} className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-semibold text-brand">
                    <Globe2 className="h-2.5 w-2.5" /> {c}
                  </span>
                ))
              )}
            </div>
            {open && doc.fileUrl && (
              <span onClick={(e) => e.stopPropagation()} className="block"><button
                type="button"
                onClick={() => openProtectedFile(doc.fileUrl!).catch((err) => setError(err instanceof Error ? err.message : t("Impossible d'ouvrir ce document.", "Unable to open this document.")))}
                className="mt-1 inline-block text-left text-xs text-brand underline"
              >
                {doc.originalFilename || t("Voir le fichier", "View file")}
              </button></span>
            )}
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-2">
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold", meta.color)}>
            <StatusIcon className="h-3 w-3" /> {meta.label}
          </span>
          <ChevronDown className={cn("h-4 w-4 text-muted transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </span>
      </div>

      {open && onUpload && (
        <div className="mt-3 flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <label className={cn("inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand/10 px-3 py-1.5 text-xs font-semibold text-brand transition hover:bg-brand/20", busy && "pointer-events-none opacity-60")}>
            <Upload className="h-3 w-3" /> {doc.fileUrl ? t("Remplacer le fichier", "Replace the file") : t("Ajouter le document", "Add the document")}
            <input
              type="file"
              className="sr-only"
              accept={doc.acceptedFileTypes === "PDF" ? "application/pdf" : doc.acceptedFileTypes === "IMAGE" ? "image/png,image/jpeg,image/webp" : "image/png,image/jpeg,image/webp,application/pdf"}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setBusy(true);
                setError("");
                try {
                  onReviewed(await onUpload(file));
                } catch (err) {
                  setError(err instanceof Error ? err.message : t("Échec de l'envoi.", "Upload failed."));
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
          <span className="text-[11px] text-muted">{t("Le document est validé automatiquement.", "The document is approved automatically.")}</span>
        </div>
      )}

      {open && doc.status === "REJECTED" && doc.rejectionReason && (
        <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{t("Motif", "Reason")} : {doc.rejectionReason}</p>
      )}

      {(canReview || rejectOnly) && open && (rejectOnly ? doc.status === "VALIDATED" : doc.status === "SUBMITTED" || doc.status === "REJECTED" || doc.status === "VALIDATED") && (
        <div className="mt-3 space-y-2">
          {!rejecting ? (
            <div className="flex items-center gap-2">
              {!rejectOnly && (
                <button
                  type="button"
                  disabled={busy || doc.status === "VALIDATED"}
                  onClick={handleValidate}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition disabled:opacity-60"
                >
                  <ThumbsUp className="h-3 w-3" /> {t("Valider", "Approve")}
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => setRejecting(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-100 transition"
              >
                <ThumbsDown className="h-3 w-3" /> {t("Refuser", "Reject")}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={rejectOnly ? t("Motif du refus (obligatoire, visible par l'étudiant et le conseiller(ère) commercial(e))", "Rejection reason (required, visible to the student and the advisor)") : t("Motif du refus (obligatoire, visible par l'étudiant)", "Rejection reason (required, visible to the student)")}
                className="w-full resize-none rounded-lg border border-line bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-brand"
                autoFocus
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setRejecting(false); setReason(""); }}
                  className="rounded-lg border border-line px-3 py-1.5 text-[11px] font-semibold text-muted hover:bg-slate-50"
                >
                  {t("Annuler", "Cancel")}
                </button>
                <button
                  type="button"
                  disabled={busy || !reason.trim()}
                  onClick={handleReject}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {t("Confirmer le refus", "Confirm rejection")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {open && error && <p className="mt-2 text-xs text-red-500">{error}</p>}

      {/* Traduction : le conseiller(ère) commercial(e) / l'admin choisit les documents validés qui doivent aussi être traduits. */}
      {doc.translation && <TranslationSlot translation={doc.translation} docName={doc.name} mode={translationMode} onChanged={() => onTranslationChanged?.()} />}
      {open && !doc.translation && doc.status === "VALIDATED" && translationMode === "staff" && studentId && (
        <div className="mt-3">
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await requestTranslation(studentId, doc.name, doc.universityId);
                onTranslationChanged?.();
              } catch (err) {
                setError(err instanceof Error ? err.message : t("Demande impossible.", "Request failed."));
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 transition hover:bg-violet-100 disabled:opacity-60"
          >
            <Languages className="h-3 w-3" aria-hidden /> {t("Demander la traduction", "Request the translation")}
          </button>
          <span className="ml-2 text-[11px] text-muted">{t("Ouvre un champ « traduction » pour l'étudiant et pour vous.", "Opens a “translation” field for the student and for you.")}</span>
        </div>
      )}
    </div>
  );
}

function VisaSalesReviewRow({
  applicationId,
  doc,
  onReviewed,
  canOpenFile = true,
  canUpload = false,
  canValidate = false,
  canRejectStudent = false,
  canRejectValidated = false,
  studyDocs = []
}: {
  applicationId: string;
  doc: VisaDocumentChecklistItem;
  onReviewed: (d: VisaDocumentChecklistItem) => void;
  canOpenFile?: boolean;
  canUpload?: boolean;
  canValidate?: boolean;
  canRejectStudent?: boolean;
  canRejectValidated?: boolean;
  studyDocs?: ReusableStudyDocument[];
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const meta = statusMeta(t)[doc.status];
  const StatusIcon = meta.icon;
  const showReject = (canRejectStudent && (doc.status === "SUBMITTED" || doc.status === "REJECTED")) || canRejectValidated;

  return (
    <div data-focus={`visadoc:${doc.requirementId}`} className="rounded-2xl border border-line bg-white p-4">
      <div role="button" tabIndex={0} aria-expanded={open} onClick={() => setOpen((v) => !v)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((v) => !v); } }} className="flex cursor-pointer flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <div>
            <p className="text-sm font-semibold text-dark">
              {doc.name}
              {doc.required && <span className="ml-1.5 text-red-500">*</span>}
            </p>
            {open && canOpenFile && doc.fileUrl && (
              <span onClick={(e) => e.stopPropagation()} className="block"><button
                type="button"
                onClick={() => openProtectedFile(doc.fileUrl!).catch((err) => setError(err instanceof Error ? err.message : t("Impossible d'ouvrir ce document.", "Unable to open this document.")))}
                className="mt-1 inline-block text-left text-xs text-brand underline"
              >
                {doc.originalFilename || t("Voir le fichier", "View file")}
              </button></span>
            )}
            {open && !canOpenFile && doc.originalFilename && (
              <p className="mt-1 text-xs text-muted">{doc.originalFilename}</p>
            )}
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-2">
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold", meta.color)}>
            <StatusIcon className="h-2.5 w-2.5" /> {meta.label}
          </span>
          <ChevronDown className={cn("h-4 w-4 text-muted transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </span>
      </div>
      {open && canUpload && studyDocs.length > 0 && (
        <label className="mt-3 block text-xs text-muted">
          {t("Reprendre un document déjà déposé pour l'université", "Reuse a document already filed for the university")}
          <FancySelect
            className="mt-1"
            value=""
            placeholder={t("Choisir un document déjà déposé", "Choose an already filed document")}
            options={studyDocs.map((item) => ({ value: item.id, label: `${item.name}${item.universityName ? ` · ${item.universityName}` : ""}${item.originalFilename ? ` · ${item.originalFilename}` : ""}` }))}
            onChange={async (sourceId) => {
              if (busy) return;
              if (!sourceId) return;
              setBusy(true);
              setError("");
              try {
                onReviewed(await reuseStudyDocumentForVisa(applicationId, doc.requirementId, sourceId));
              } catch (err) {
                setError(err instanceof Error ? err.message : t("Erreur.", "Error."));
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
      )}
      {open && doc.status === "REJECTED" && doc.rejectionReason && (
        <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{t("Motif", "Reason")} : {doc.rejectionReason}</p>
      )}
      {open && doc.status === "REJECTED" && canUpload && !canRejectStudent && (
        <p className="mt-3 text-xs text-muted">{t("Contactez l'étudiant, puis déposez le nouveau fichier. Le dossier reste chez le Gestionnaire de dossiers.", "Contact the student, then upload the new file. The file stays with the visa officer.")}</p>
      )}
      {open && canUpload && <StaffVisaUploadButton applicationId={applicationId} doc={doc} onUploaded={onReviewed} />}
      {open && (canValidate || showReject) && (
        <div className="mt-3">
          {rejecting ? (
            <div className="space-y-2">
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} placeholder={t("Motif du refus (obligatoire, visible par l'étudiant)", "Rejection reason (required, visible to the student)")} className="w-full rounded-lg border border-line px-3 py-2 text-xs" />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy || !reason.trim()}
                  onClick={async () => {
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
                  }}
                  className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {t("Confirmer le refus", "Confirm rejection")}
                </button>
                <button type="button" onClick={() => setRejecting(false)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted">{t("Annuler", "Cancel")}</button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              {canValidate && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      onReviewed(await reviewApplicationVisaDocument(applicationId, doc.requirementId, "VALIDATED"));
                    } catch (err) {
                      setError(err instanceof Error ? err.message : t("Erreur.", "Error."));
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <ThumbsUp className="h-3 w-3" /> {t("Valider", "Approve")}
                </button>
              )}
              {showReject && (
                <button type="button" onClick={() => setRejecting(true)} className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-600">
                  <ThumbsDown className="h-3 w-3" /> {t("Refuser", "Reject")}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {open && error && <p className="mt-2 text-xs text-red-500">{error}</p>}
    </div>
  );
}

// Carte « équipe en charge » dans l'en-tête violet de la fiche étudiant.
function TeamCard({ role, icon: Icon, name, detail, email, phone, empty }: { role: string; icon: typeof Plane; name: string | null; detail?: string | null; email?: string | null; phone?: string | null; empty?: string }) {
  return (
    <div className="rounded-2xl bg-white/[0.07] p-3.5">
      <p className="flex items-center gap-1.5 text-xs text-violet-200/80"><Icon className="h-3 w-3" aria-hidden /> {role}</p>
      {name ? (
        <>
          <div className="mt-2 flex items-center gap-2.5">
            <UserAvatar name={name} size="sm" className="h-9 w-9 shrink-0 text-xs ring-2 ring-white/30" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{name}</p>
              {detail && <p className="truncate text-[11px] text-white/75">{detail}</p>}
            </div>
          </div>
          {(email || phone) && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {email && (
                <a href={`mailto:${email}`} className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-white/20">
                  <Mail className="h-3 w-3 shrink-0" /> <span className="truncate">{email}</span>
                </a>
              )}
              {phone && (
                <a href={`tel:${phone}`} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-white/20">
                  <Phone className="h-3 w-3 shrink-0" /> {phone}
                </a>
              )}
            </div>
          )}
        </>
      ) : (
        <p className="mt-2 text-xs text-white/80">{empty}</p>
      )}
    </div>
  );
}
