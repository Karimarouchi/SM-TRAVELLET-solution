import ApplicationBlockers from "@/components/ApplicationBlockers";
import { startPolling } from "@/lib/polling";
import SeeAllButton from "@/components/ui/see-all-button";
import { Skeleton, SkeletonRows } from "@/components/ui/skeleton";
import StudentsPipelineBoard, { STAGE_META, StageBadge } from "@/components/admin/StudentsPipelineBoard";
import StageStudentsDrawer, { type StageDrawerData, type StageDrawerItem } from "@/components/StageStudentsDrawer";
import MyCommissionsCard from "@/components/MyCommissionsCard";
import { PassportBadge } from "@/components/PassportBadge";
import { UserAvatar } from "@/components/ui/user-avatar";
import { assignInterviewRdv, contactSalesAction, fetchSalesOverview, formatMoney, getSession, markPaymentContacted, setPaymentFollowup, updateStudentProfileByStaff, type PipelineStageKey, type SalesAttentionItem, type SalesOverview, type SalesOverviewStudent } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { actionIconClass, salesActionCategory } from "@/lib/actionStyles";
import { fetchWhatsAppUnread } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Banknote,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  KeyRound,
  MessageCircle,
  Search,
  ListChecks,
  Trophy,
  UserCheck,
  Users
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FancySelect } from "@/components/ui/fancy-select";
import { Link, useNavigate } from "react-router-dom";

type Filter = "all" | "attention" | "docs" | "payment" | "in_progress" | PipelineStageKey;
type Sort = "priority" | "recent" | "name";

// « Mes étudiants » : 5 par page ; un dossier terminé (visa obtenu) passe aux archives.
const PAGE_SIZE = 5;

// Ordre du parcours ; « completed » est exclu car ces dossiers vont dans l'archive.
const STAGE_ORDER: PipelineStageKey[] = [
  "onboarding",
  "no_application",
  "in_translation",
  "registration_blocked",
  "ready_to_apply",
  "applied",
  "waiting_response",
  "interview",
  "accepted",
  "visa_payment_blocked",
  "visa_preparation",
  "visa_submitted",
  "rejected",
  "visa_rejected",
  "postponed",
  "visa_postponed",
  "on_hold"
];

const NOT_IN_PROGRESS: PipelineStageKey[] = ["completed", "rejected", "visa_rejected"];

const STAGE_GROUPS: Array<{ fr: string; en: string; stages: PipelineStageKey[] }> = [
  { fr: "Dossier", en: "File", stages: ["onboarding", "no_application", "in_translation", "registration_blocked", "ready_to_apply"] },
  { fr: "Université", en: "University", stages: ["applied", "waiting_response", "interview", "accepted", "visa_payment_blocked"] },
  { fr: "Visa", en: "Visa", stages: ["visa_preparation", "visa_submitted"] },
  { fr: "Refus, reports et attente", en: "Refusals, postponed and on hold", stages: ["rejected", "visa_rejected", "postponed", "visa_postponed", "on_hold"] }
];

function matchesFilter(student: SalesOverviewStudent, filter: Filter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "attention":
      return student.attention.length > 0;
    case "docs":
      return student.docs.toReview > 0;
    case "payment":
      return Boolean(student.payment?.late);
    case "in_progress":
      return Boolean(student.application) && !NOT_IN_PROGRESS.includes(student.stage);
    default:
      return student.stage === filter;
  }
}

// Ouvre la conversation du contact DANS la messagerie interne (pas wa.me).
// On vise la messagerie « Inscrits » par défaut ; si le contact est un prospect,
// la messagerie bascule toute seule vers « Non inscrits ».
function whatsappHref(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits ? `/whatsapp/inscrits?openPhone=${digits}` : "";
}

function fullName(student: SalesOverviewStudent) {
  return `${student.prenom} ${student.nom}`.trim();
}

// Étudiant d'un collègue en congé, confié en remplacement.
function CoverTag({ student }: { student: SalesOverviewStudent }) {
  if (!student.coverOwnerName) return null;
  return <span className="inline-flex shrink-0 items-center rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-700">Remplacement de {student.coverOwnerName}</span>;
}

const ACTION_TITLES: Record<string, [string, string]> = {
  "registration-payment": ["Relancer le paiement · tranche 1", "Chase payment · instalment 1"],
  "visa-payment": ["Relancer le paiement · tranche 2", "Chase payment · instalment 2"],
  "docs-review": ["Documents à valider", "Documents to review"],
  payment: ["Paiement en retard", "Payment overdue"],
  passport: ["Passeport à vérifier", "Passport to check"],
  onboarding: ["Relancer l'onboarding", "Chase onboarding"],
  stalled: ["Relancer : aucune candidature", "Chase: no application"],
  "visa-docs": ["Valider les documents visa", "Validate visa documents"],
  rejected: ["Proposer une suite", "Propose a next step"],
  intake: ["Choisir la session de départ", "Choose the departure intake"],
  gender: ["Renseigner le genre", "Set the gender"],
  "choose-rdv": ["Choisir le Gestionnaire de dossiers", "Choose the file manager"]
};

// Gestionnaire de dossiers de l'entretien d'orientation : le proposé en tête, puis les spécialistes du pays,
// puis les autres (du moins chargé au plus chargé). Un clic enregistre le choix (une seule fois).
function RdvPicker({ item, onPick }: { item: SalesAttentionItem; onPick: (rdvId: string) => Promise<unknown> }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const options = [...(item.rdvOptions || [])].sort((a, b) => Number(b.id === item.proposedRdvId) - Number(a.id === item.proposedRdvId));
  const pick = (id: string) => {
    setBusy(id);
    onPick(id).finally(() => { setBusy(""); setOpen(false); });
  };
  return (
    <span className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        disabled={Boolean(busy)}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
      >
        <UserCheck className="h-3.5 w-3.5" aria-hidden /> {busy ? "…" : t("Choisir", "Choose")}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-line bg-white p-2 shadow-lg">
          <p className="mb-1.5 px-1 text-[11px] font-semibold text-mid">{t("Qui suivra l'étudiant jusqu'à la fin ? (choix définitif)", "Who will follow the student to the end? (final choice)")}</p>
          {options.length === 0 && <p className="px-2.5 py-1.5 text-xs text-muted">{t("Aucun Gestionnaire de dossiers disponible.", "No file manager available.")}</p>}
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              disabled={Boolean(busy)}
              onClick={() => pick(o.id)}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-brand-light disabled:opacity-50"
            >
              <span className="min-w-0 truncate font-semibold text-dark">
                {o.name}
                {o.id === item.proposedRdvId && <span className="ml-1.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">{t("proposé", "suggested")}</span>}
              </span>
              <span className="shrink-0 text-[10px] text-muted">
                {o.specialist ? t("spécialiste", "specialist") : t("autre", "other")} · {o.activeLoad} {t("en cours", "active")}
              </span>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

// Genre manquant (anciens comptes) : un clic sur Homme ou Femme l'enregistre et retire l'action.
function GenderButtons({ onPick }: { onPick: (gender: "MALE" | "FEMALE") => Promise<unknown> }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState<"" | "MALE" | "FEMALE">("");
  const pick = (gender: "MALE" | "FEMALE") => {
    setBusy(gender);
    onPick(gender).finally(() => setBusy(""));
  };
  return (
    <span className="inline-flex overflow-hidden rounded-lg border border-brand/30 bg-white" role="group" aria-label={t("Genre de l'étudiant", "Student's gender")}>
      {([["MALE", t("Homme", "Male")], ["FEMALE", t("Femme", "Female")]] as const).map(([value, label], i) => (
        <button
          key={value}
          type="button"
          disabled={Boolean(busy)}
          onClick={() => pick(value)}
          className={cn("px-3 py-2 text-xs font-semibold text-brand transition-colors hover:bg-brand hover:text-white disabled:opacity-50", i > 0 && "border-l border-brand/20")}
        >
          {busy === value ? "…" : label}
        </button>
      ))}
    </span>
  );
}

// Session de départ : le conseiller choisit parmi les 4 prochaines sessions ; l'alerte disparaît aussitôt.
function IntakePicker({ intakes, onPick }: { intakes: string[]; onPick: (intake: string) => void }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <span className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
      >
        <CalendarDays className="h-3.5 w-3.5" aria-hidden /> {t("Choisir la session", "Choose intake")}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-56 rounded-xl border border-line bg-white p-2 shadow-lg">
          <p className="mb-1.5 px-1 text-[11px] font-semibold text-mid">{t("Session de départ de l'étudiant :", "Student's departure intake:")}</p>
          {intakes.map((label) => (
            <button key={label} type="button" onClick={() => { setOpen(false); onPick(label); }} className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-dark hover:bg-brand-light hover:text-brand">
              {label}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}


// Choix de la date de relance : l'action disparaît maintenant et revient à la date choisie si rien n'est réglé.
function FollowUpPicker({ onPick }: { onPick: (date: string) => void }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const today = new Date();
  const ymd = (offset: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const pick = (value: string) => { if (value) { setOpen(false); onPick(value); } };
  return (
    <span className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-white px-2.5 py-2 text-xs font-semibold text-mid transition hover:border-brand hover:text-brand"
      >
        <CalendarClock className="h-3.5 w-3.5" aria-hidden /> {t("Rappel à une date", "Remind on a date")}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-60 rounded-xl border border-line bg-white p-3 shadow-lg">
          <p className="mb-2 text-[11px] font-semibold text-mid">{t("L'action revient à cette date si rien n'est réglé.", "The action comes back on that date if nothing is settled.")}</p>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {[1, 3, 7].map((n) => (
              <button key={n} type="button" onClick={() => pick(ymd(n))} className="rounded-lg bg-brand/10 px-2.5 py-1 text-[11px] font-semibold text-brand hover:bg-brand/20">
                {n === 1 ? t("Demain", "Tomorrow") : t(`Dans ${n} j`, `In ${n} d`)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <input type="date" value={date} min={ymd(0)} onChange={(e) => setDate(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5 text-xs" />
            <button type="button" disabled={!date} onClick={() => pick(date)} className="rounded-lg bg-brand px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40">OK</button>
          </div>
        </div>
      )}
    </span>
  );
}

// Une vraie action = une ligne. WhatsApp ouvre la conversation et enregistre le contact : l'action disparaît,
// puis revient le lendemain de la date de relance (3 jours par défaut) si la situation n'est pas réglée.
function ActionRow({ student, item, intakes, onDone }: { student: SalesOverviewStudent; item: SalesAttentionItem; intakes: string[]; onDone: () => void }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [titleFr, titleEn] = ACTION_TITLES[item.key] || [item.text, item.text];
  const wa = whatsappHref(student.phone);
  const chase = item.action === "payment-contact" && item.applicationId;
  const iconTone = actionIconClass(salesActionCategory(item.key));
  const isPassport = item.key === "passport";
  const [error, setError] = useState("");
  const canContact = Boolean((chase || item.snoozable) && !isPassport);
  const markContacted = (date?: string) => {
    const done = chase
      ? date ? setPaymentFollowup(item.applicationId!, date) : markPaymentContacted(item.applicationId!)
      : contactSalesAction(student.id, item.key, date);
    done.then(() => onDone()).catch((err) => setError(err instanceof Error ? err.message : "Action impossible."));
  };
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:flex-nowrap">
      <span className={cn("flex w-5 shrink-0 justify-center self-start pt-0.5", iconTone)}>
        {item.key === "passport" ? <KeyRound className="h-5 w-5" aria-hidden /> : item.tone === "danger" ? <AlertTriangle className="h-5 w-5" aria-hidden /> : item.key === "docs-review" || item.key === "visa-docs" ? <FileCheck2 className="h-5 w-5" aria-hidden /> : <ClipboardCheck className="h-5 w-5" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-dark">{t(titleFr, titleEn)}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-mid">
          <Link to={`/conseiller/etudiants/${student.id}`} className="font-semibold text-dark hover:text-brand hover:underline">{fullName(student)}</Link>
          {" · "}{item.text}
        </p>
        {error && <p className="mt-0.5 text-[11px] font-semibold text-red-600">{error}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
        {canContact && wa && (
          <button
            type="button"
            onClick={() => { markContacted(); navigate(wa); }}
            title={t("Ouvre la conversation WhatsApp et retire l'action ; elle revient si rien n'est réglé", "Opens the WhatsApp conversation and hides the action; it returns if nothing is settled")}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-2 text-xs font-semibold text-mid transition-colors hover:border-emerald-600 hover:text-emerald-700"
          >
            <MessageCircle className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> WhatsApp
          </button>
        )}
        {canContact && <FollowUpPicker onPick={(date) => markContacted(date)} />}
        {item.key === "intake" && (
          <IntakePicker
            intakes={intakes}
            onPick={(intake) => updateStudentProfileByStaff(student.id, { targetIntake: intake }).then(() => onDone()).catch((err) => setError(err instanceof Error ? err.message : "Action impossible."))}
          />
        )}
        {item.key === "gender" && (
          <GenderButtons
            onPick={(gender) => updateStudentProfileByStaff(student.id, { gender }).then(() => onDone()).catch((err) => setError(err instanceof Error ? err.message : "Action impossible."))}
          />
        )}
        {item.key === "choose-rdv" && item.interviewId && (
          <RdvPicker
            item={item}
            onPick={(rdvId) => assignInterviewRdv(item.interviewId!, rdvId).then(() => onDone()).catch((err) => setError(err instanceof Error ? err.message : "Action impossible."))}
          />
        )}
        {isPassport && (
          <button
            type="button"
            onClick={() => markContacted()}
            title={t("L'étudiant refait son passeport : l'action disparaît et revient dans 15 jours si ce n'est pas fait", "The student renews the passport: the action disappears and returns in 15 days if not done")}
            className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover active:scale-[0.97]"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden /> {t("L'étudiant le refait", "Student is renewing it")}
          </button>
        )}
        <Link to={`/conseiller/etudiants/${student.id}`} className="inline-flex items-center gap-1 px-1.5 py-2 text-xs font-semibold text-brand hover:underline">
          {t("Ouvrir", "Open")} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}

function PaymentBadge({ payment }: { payment: SalesOverviewStudent["payment"] }) {
  if (!payment) return <span className="text-[11px] text-muted">—</span>;
  if (payment.late) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600">
        <AlertTriangle className="h-2.5 w-2.5" aria-hidden /> En retard
      </span>
    );
  }
  if (payment.status === "PAID") {
    return <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700"><CheckCircle2 className="h-2.5 w-2.5" aria-hidden /> Payé</span>;
  }
  const rest = payment.remaining[0];
  return (
    <span className="inline-flex flex-col">
      <span className="inline-flex w-fit items-center rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">{payment.status === "PARTIAL" ? "Partiel" : "À payer"}</span>
      {rest && <span className="mt-0.5 text-[10px] text-muted">reste {formatMoney(rest.amount, rest.currency)}</span>}
    </span>
  );
}

function DocsCell({ docs }: { docs: SalesOverviewStudent["docs"] }) {
  if (!docs.toReview && !docs.rejected && !docs.validated) return <span className="text-[11px] text-muted">—</span>;
  return (
    <span className="flex flex-col gap-0.5">
      {docs.toReview > 0 && <span className="inline-flex w-fit items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">{docs.toReview} à valider</span>}
      {docs.rejected > 0 && <span className="text-[10px] font-semibold text-red-600">{docs.rejected} refusé{docs.rejected > 1 ? "s" : ""}</span>}
      {docs.validated > 0 && <span className="text-[10px] text-muted">{docs.validated} validé{docs.validated > 1 ? "s" : ""}</span>}
    </span>
  );
}

function RowActions({ student, compact = false }: { student: SalesOverviewStudent; compact?: boolean }) {
  const { t } = useLanguage();
  const wa = whatsappHref(student.phone);
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {wa && (
        <Link to={wa} aria-label={`WhatsApp ${fullName(student)}`} title="WhatsApp" className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 transition hover:bg-emerald-600 hover:text-white">
          <MessageCircle className="h-4 w-4" aria-hidden />
        </Link>
      )}
      <Link to={`/conseiller/etudiants/${student.id}`} className={cn("inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-hover", compact && "px-2.5")}>
        {t("Ouvrir", "Open")} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </span>
  );
}

function KpiTile({
  icon: Icon,
  label,
  value,
  hint,
  tone,
  active,
  onClick
}: {
  icon: typeof Users;
  label: string;
  value: ReactNode;
  hint: string;
  tone: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "group min-w-0 rounded-2xl border bg-white p-4 text-left shadow-sm transition-[border-color,box-shadow] duration-150 active:scale-[0.99]",
        active ? "border-brand ring-2 ring-brand/20" : "border-line hover:border-brand/40"
      )}
    >
      <div className="flex items-center gap-2.5">
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", tone)}>
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <p className="min-w-0 truncate text-sm font-medium text-mid">{label}</p>
      </div>
      <p className="mt-3 font-display text-3xl font-semibold leading-none tabular-nums text-dark">{value}</p>
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </button>
  );
}

function destinationsOf(s: SalesOverviewStudent): string[] {
  const set = new Set<string>();
  if (s.application?.countryName) set.add(s.application.countryName);
  for (const c of s.preferredCountries || []) if (c) set.add(c);
  return [...set];
}
function matchesDestination(s: SalesOverviewStudent, destination: string) {
  return !destination || destinationsOf(s).includes(destination);
}

export default function SalesEspacePage() {
  const { t } = useLanguage();
  const session = getSession();
  const [data, setData] = useState<SalesOverview | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("priority");
  const [search, setSearch] = useState("");
  const [destination, setDestination] = useState("");
  const [unread, setUnread] = useState(0);
  const [page, setPage] = useState(1);

  const reload = () => { fetchSalesOverview().then(setData).catch(() => undefined); };

  useEffect(() => {
    fetchSalesOverview()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : t("Impossible de charger vos étudiants.", "Unable to load your students.")));
    const refresh = () => fetchWhatsAppUnread().then((u) => setUnread(u.unread)).catch(() => undefined);
    refresh();
    // Onglet caché : en pause, actualisé au retour.
    return startPolling(refresh, 15000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allStudents = data?.students || [];
  // Les dossiers terminés (visa obtenu) sont dans l'archive, plus dans cette liste.
  const students = allStudents.filter((s) => s.stage !== "completed");
  const archivedCount = allStudents.length - students.length;
  const [showAllActions, setShowAllActions] = useState(false);
  // Une ligne par vraie action, la plus urgente d'abord.
  const actions = useMemo(
    () => students
      .flatMap((student) => student.attention.map((item) => ({ student, item })))
      .sort((a, b) => b.item.weight - a.item.weight || fullName(a.student).localeCompare(fullName(b.student))),
    [students]
  );
  const shownActions = showAllActions ? actions : actions.slice(0, 6);

  // Cartes d'indicateurs : un clic ouvre la liste détaillée des étudiants concernés (comme chez le Gestionnaire de dossiers).
  const [drawer, setDrawer] = useState<StageDrawerData | null>(null);
  const money = (p: SalesOverviewStudent["payment"]) => (p?.remaining[0] ? `${t("reste", "left")} ${formatMoney(p.remaining[0].amount, p.remaining[0].currency)}` : "");
  const openDrawer = (kind: "attention" | "docs" | "payment" | "in_progress" | "visa") => {
    const list = kind === "visa" ? allStudents.filter((s) => s.stage === "completed") : students.filter((s) => matchesFilter(s, kind));
    const base = (s: SalesOverviewStudent): StageDrawerItem => ({ key: s.id, studentId: s.id, name: fullName(s), line: s.preferredCountries.join(", ") || s.email, country: s.application?.countryName });
    const config: Record<typeof kind, { title: string; hint: string; tone: string; icon: StageDrawerData["icon"]; item: (s: SalesOverviewStudent) => StageDrawerItem }> = {
      attention: { title: t("À traiter", "To handle"), hint: t("dossiers demandant une action", "files needing action"), tone: "bg-brand-light text-brand", icon: ClipboardCheck,
        item: (s) => ({ ...base(s), detail: s.attention[0]?.text, badge: `${s.attention.length} ${t(s.attention.length > 1 ? "actions" : "action", s.attention.length > 1 ? "actions" : "action")}`, badgeTone: "bg-amber-100 text-amber-800" }) },
      docs: { title: t("Documents", "Documents"), hint: t("à valider", "to review"), tone: "bg-brand-light text-brand", icon: FileCheck2,
        item: (s) => ({ ...base(s), detail: `${s.docs.toReview} ${t("à valider", "to review")}${s.docs.rejected ? ` · ${s.docs.rejected} ${t("refusé(s)", "rejected")}` : ""}`, badge: `${s.docs.toReview}`, badgeTone: "bg-sky-100 text-sky-700" }) },
      payment: { title: t("Paiements", "Payments"), hint: t("en retard", "overdue"), tone: "bg-brand-light text-brand", icon: Banknote,
        item: (s) => ({ ...base(s), detail: money(s.payment), badge: t("En retard", "Overdue"), badgeTone: "bg-red-100 text-red-600" }) },
      in_progress: { title: t("En cours", "In progress"), hint: t("candidatures et visas", "applications and visas"), tone: "bg-brand-light text-brand", icon: GraduationCap,
        item: (s) => ({ ...base(s), detail: s.application ? `${s.application.universityName}${s.application.fieldOfStudy ? ` · ${s.application.fieldOfStudy}` : ""}` : "", badge: STAGE_META[s.stage].label, badgeTone: "bg-slate-100 text-slate-600" }) },
      visa: { title: t("Visas obtenus", "Visas granted"), hint: t("dossiers terminés", "completed files"), tone: "bg-brand-light text-brand", icon: Trophy,
        item: (s) => ({ ...base(s), detail: s.application ? `${s.application.universityName}` : "", badge: t("Visa obtenu", "Visa granted"), badgeTone: "bg-emerald-100 text-emerald-700" }) }
    };
    const c = config[kind];
    setDrawer({ title: c.title, hint: c.hint, tone: c.tone, icon: c.icon, items: list.map(c.item), profilePath: (id) => `/conseiller/etudiants/${id}` });
  };

  // Pipeline : même Kanban que le dashboard admin, limité à mes étudiants.
  const pipelineStudents = allStudents.map((s) => ({
    id: s.id, prenom: s.prenom, nom: s.nom, email: s.email, avatarUrl: s.avatarUrl, isActive: s.isActive, assignedSalesName: null, stage: s.stage,
    applications: s.application ? [{ id: s.application.id, countryName: s.application.countryName, universityName: s.application.universityName, status: s.application.status, visaStatus: s.application.visaStatus, rdvName: null, updatedAt: null }] : []
  }));
  const blockedT1 = allStudents.filter((s) => s.stage === "registration_blocked").length;
  const blockedT2 = allStudents.filter((s) => s.stage === "visa_payment_blocked").length;

  // Destinations : pays de la candidature, sinon pays souhaités. Un étudiant peut en avoir plusieurs.
  const destinationOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of students) for (const d of destinationsOf(s)) counts.set(d, (counts.get(d) || 0) + 1);
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [students]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = students.filter((s) => matchesFilter(s, filter) && matchesDestination(s, destination) && (!q || `${s.prenom} ${s.nom} ${s.email} ${s.phone}`.toLowerCase().includes(q)));
    if (sort === "recent") return [...list].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    if (sort === "name") return [...list].sort((a, b) => fullName(a).localeCompare(fullName(b)));
    return list;
  }, [students, filter, search, sort, destination]);

  // Retour à la première page quand le filtre, la recherche ou le tri change.
  useEffect(() => {
    setPage(1);
  }, [filter, search, sort, destination]);
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const paged = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  if (!session?.user) return null;
  const k = data?.kpis;

  const STAGE_FILTERS: Array<{ id: Filter; label: string; count: number }> = STAGE_ORDER.map((stage) => ({
    id: stage,
    label: STAGE_META[stage].label,
    count: students.filter((s) => s.stage === stage).length
  }));
  const FILTERS: Array<{ id: Filter; label: string; count: number }> = [
    { id: "all", label: t("Tous", "All"), count: students.length },
    { id: "attention", label: t("À traiter", "To handle"), count: k?.needAttention || 0 },
    ...STAGE_FILTERS
  ];

  const toggle = (next: Filter) => {
    setFilter((current) => (current === next ? "all" : next));
    document.getElementById("mes-etudiants")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      {/* ── En-tête ─────────────────────────────────────────────────── */}
      <section className="rounded-[28px] bg-brand-dark p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-sm text-violet-200/80">{session.user.prenom} {session.user.nom} · {t("conseiller(ère) commercial(e)", "advisor")}</p>
            <h1 className="mt-1.5 font-voyage text-3xl font-medium tracking-[-0.01em] sm:text-4xl">{t("Mes étudiants", "My students")}</h1>
            <p className="mt-2 max-w-xl text-sm text-violet-100/85">
              {!k
                ? !error && <Skeleton light className="h-4 w-64 max-w-full" />
                : k.needAttention
                  ? t(`${k.students} étudiant${k.students > 1 ? "s" : ""} suivis · ${k.needAttention} dossier${k.needAttention > 1 ? "s" : ""} à traiter aujourd'hui.`, `${k.students} students · ${k.needAttention} file(s) to handle today.`)
                  : t(`${k.students} étudiant${k.students > 1 ? "s" : ""} suivis · tout est à jour`, `${k.students} students · everything is up to date`)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/conseiller/codes" className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-brand-dark transition-colors hover:bg-violet-50">
              <KeyRound className="h-4 w-4" aria-hidden /> {t("Générer un code", "Generate a code")}
            </Link>
            <Link to="/whatsapp" className="relative inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20">
              <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp
              {unread > 0 && <span className="rounded-full bg-emerald-400 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-950">{unread}</span>}
            </Link>
          </div>
        </div>
      </section>

      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}

      {/* ── Indicateurs (cliquables : ils filtrent la liste) ─────────── */}
      <section className="mt-6 rounded-[24px] border border-line bg-white p-5 shadow-sm sm:p-6" aria-label={t("Pipeline des étudiants", "Student pipeline")}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-dark">{t("Pipeline de mes étudiants", "My students' pipeline")}</h2>
          <span className="text-xs text-muted">{allStudents.length} {t(allStudents.length > 1 ? "étudiants" : "étudiant", allStudents.length > 1 ? "students" : "student")}</span>
        </div>
        {(blockedT1 > 0 || blockedT2 > 0) && (
          <p className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="status">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
            {[blockedT1 ? `${blockedT1} ${t("bloqué(s) · tranche 1", "blocked · instalment 1")}` : "", blockedT2 ? `${blockedT2} ${t("bloqué(s) · tranche 2", "blocked · instalment 2")}` : ""].filter(Boolean).join(" · ")} : {t("paiement non réglé, contactez l'étudiant.", "payment due, contact the student.")}
          </p>
        )}
        <p className="mt-1 mb-3 text-xs text-muted">{t("Passez la souris sur un étudiant pour voir où il en est, puis ouvrez sa fiche.", "Hover a student to see where they stand, then open their file.")}</p>
        <StudentsPipelineBoard students={pipelineStudents} viewAll={false} />
      </section>

      <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-5" aria-label={t("Indicateurs", "Indicators")}>
        <KpiTile icon={ClipboardCheck} label={t("À traiter", "To handle")} value={k?.needAttention ?? "–"} hint={t("dossiers demandant une action", "files needing action")} tone="bg-brand-light text-brand" active={false} onClick={() => openDrawer("attention")} />
        <KpiTile icon={FileCheck2} label={t("Documents", "Documents")} value={k?.docsToReview ?? "–"} hint={t("à valider", "to review")} tone="bg-brand-light text-brand" active={false} onClick={() => openDrawer("docs")} />
        <KpiTile icon={Banknote} label={t("Paiements", "Payments")} value={k?.paymentsLate ?? "–"} hint={t("en retard", "overdue")} tone="bg-brand-light text-brand" active={false} onClick={() => openDrawer("payment")} />
        <KpiTile icon={GraduationCap} label={t("En cours", "In progress")} value={k?.inProgress ?? "–"} hint={t("candidatures et visas", "applications and visas")} tone="bg-brand-light text-brand" active={false} onClick={() => openDrawer("in_progress")} />
        <KpiTile icon={Trophy} label={t("Visas obtenus", "Visas granted")} value={k?.visasObtained ?? "–"} hint={t("dossiers terminés", "completed files")} tone="bg-brand-light text-brand" active={false} onClick={() => openDrawer("visa")} />
        <StageStudentsDrawer data={drawer} onClose={() => setDrawer(null)} />
      </section>

      {/* ── À traiter maintenant + commissions ──────────────────────── */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-labelledby="urgent-title" className="min-w-0">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="urgent-title" className="flex items-center gap-2 font-display text-lg font-semibold text-dark">
              <ListChecks className="h-5 w-5 text-brand" aria-hidden /> {t("À traiter maintenant", "To handle now")}
            </h2>
            {actions.length > 6 && (
              <SeeAllButton total={actions.length} expanded={showAllActions} onToggle={() => setShowAllActions((v) => !v)} />
            )}
          </div>
          {!data ? (
            !error && <SkeletonRows rows={3} />
          ) : actions.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl border border-line bg-white px-5 py-4">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
              <div>
                <p className="text-sm font-semibold text-dark">{t("Rien d'urgent", "Nothing urgent")}</p>
                <p className="text-xs text-muted">{t("Aucun dossier ne demande d'action pour l'instant.", "No file needs action right now.")}</p>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
              {shownActions.map(({ student, item }) => (
                <ActionRow key={`${student.id}-${item.key}`} student={student} item={item} intakes={data?.intakes || []} onDone={reload} />
              ))}
            </div>
          )}
        </section>

        <aside className="min-w-0 space-y-4">
          <MyCommissionsCard />
          <section className="rounded-[20px] border border-line bg-white p-5 shadow-sm">
            <h2 className="font-display text-base font-semibold text-dark">{t("Où en sont mes étudiants", "Where my students stand")}</h2>
            <div className="mt-3 space-y-2.5">
              {STAGE_FILTERS.filter((f) => f.count > 0).map((f) => (
                <button key={f.id} type="button" onClick={() => toggle(f.id)} className="block w-full text-left">
                  <span className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-mid">{f.label}</span>
                    <span className="font-semibold tabular-nums text-dark">{f.count}</span>
                  </span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-line">
                    <span className="block h-full rounded-full bg-brand transition-[width] duration-300 ease-out" style={{ width: `${students.length ? (f.count / students.length) * 100 : 0}%` }} />
                  </span>
                </button>
              ))}
            </div>
          </section>
        </aside>
      </div>

      {/* ── Mes étudiants ───────────────────────────────────────────── */}
      <section id="mes-etudiants" className="mt-8 scroll-mt-24">
        <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-semibold text-dark">
          <Users className="h-5 w-5 text-brand" aria-hidden /> {t("Mes étudiants", "My students")}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.filter((f) => f.id === "all" || f.id === "attention").map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
                filter === f.id ? "border-brand bg-brand text-white" : "border-line bg-white text-mid hover:border-brand/40"
              )}
            >
              {f.label}
              <span className={cn("rounded-full px-1.5 text-[10px]", filter === f.id ? "bg-white/25" : "bg-slate-100 text-muted")}>{f.count}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" role="group" aria-label={t("Filtrer par étape", "Filter by stage")}>
          {STAGE_GROUPS.map((group) => (
            <div key={group.fr} className="rounded-2xl border border-line bg-white p-3 shadow-sm">
              <p className="mb-1.5 px-1 text-xs font-medium text-muted">{t(group.fr, group.en)}</p>
              <div className="space-y-0.5">
                {group.stages.map((stage) => {
                  const count = STAGE_FILTERS.find((f) => f.id === stage)?.count || 0;
                  const active = filter === stage;
                  return (
                    <button
                      key={stage}
                      type="button"
                      onClick={() => setFilter(active ? "all" : stage)}
                      aria-pressed={active}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition",
                        active ? "bg-brand/10 font-semibold text-brand ring-1 ring-brand/30" : "hover:bg-slate-50",
                        !active && (count ? "font-semibold text-dark" : "text-muted/70")
                      )}
                    >
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", STAGE_META[stage].dot, !count && !active && "opacity-40")} aria-hidden />
                      <span className="min-w-0 flex-1 leading-snug">{STAGE_META[stage].label}</span>
                      <span className={cn("shrink-0 rounded-full px-1.5 text-[10px] font-semibold", active ? "bg-brand text-white" : count ? "bg-slate-100 text-dark" : "text-muted/60")}>{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("Rechercher un étudiant, e-mail, téléphone…", "Search a student, email, phone…")}
              className="w-full rounded-xl border border-line bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
            />
          </div>
          {destinationOptions.length > 0 && (
            <div className="w-full sm:w-56">
              <FancySelect
                value={destination}
                onChange={setDestination}
                placeholder={t("Toutes les destinations", "All destinations")}
                options={[
                  { value: "", label: t("Toutes les destinations", "All destinations") },
                  ...destinationOptions.map(([name, count]) => ({ value: name, label: `${name} (${count})` }))
                ]}
              />
            </div>
          )}
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-line bg-white p-1 shadow-sm" role="group" aria-label={t("Trier", "Sort")}>
            {([["priority", t("Priorité", "Priority")], ["recent", t("Récents", "Recent")], ["name", t("Nom", "Name")]] as Array<[Sort, string]>).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setSort(id)} aria-pressed={sort === id} className={cn("rounded-lg px-3 py-1.5 text-xs font-semibold transition", sort === id ? "bg-brand text-white shadow" : "text-muted hover:text-dark")}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {data && visible.length === 0 && (
          <p className="mt-4 rounded-[20px] border border-dashed border-line bg-white p-8 text-center text-sm text-muted">
            {students.length === 0 ? t("Aucun étudiant ne vous est encore affecté.", "No student has been assigned to you yet.") : t("Aucun étudiant ne correspond à ce filtre.", "No student matches this filter.")}
          </p>
        )}

        {visible.length > 0 && (
          <>
            {/* Cartes : une par étudiant, même hauteur et mêmes zones pour tous */}
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {paged.map((student) => (
                <article key={student.id} className="flex h-full flex-col rounded-2xl border border-line bg-white p-4 shadow-sm transition hover:border-brand/40 hover:shadow-md">
                  <div className="flex items-start gap-3">
                    <UserAvatar name={fullName(student)} src={student.avatarUrl} size="lg" />
                    <div className="min-w-0 flex-1">
                      <Link to={`/conseiller/etudiants/${student.id}`} className="block truncate text-sm font-semibold text-dark hover:text-brand">{fullName(student)}</Link>
                      <p className="truncate text-[11px] text-muted">{student.preferredCountries.join(", ") || student.email}</p>
                      <CoverTag student={student} />
                    </div>
                    {student.targetIntake && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-light px-2 py-0.5 text-[10px] font-semibold text-brand" title={t("Session de départ", "Departure intake")}>
                        <CalendarDays className="h-3 w-3" aria-hidden /> {student.targetIntake}
                      </span>
                    )}
                  </div>
                  <div className="mt-2"><StageBadge stage={student.stage} /></div>
                  <div className="mt-3 min-h-[2.25rem] text-[11px] text-muted">
                    {student.application && <p className="truncate">{student.application.universityName}{student.application.fieldOfStudy ? ` · ${student.application.fieldOfStudy}` : ""}</p>}
                    {student.nextInterviewAt && (
                      <p className="mt-0.5 inline-flex items-center gap-1 font-semibold text-violet-700">
                        <CalendarClock className="h-3 w-3" aria-hidden /> {new Date(student.nextInterviewAt).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </p>
                    )}
                    {student.stage === "no_application" && <ApplicationBlockers blockers={student.blockers} compact className="mt-1" />}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5">
                    <div><p className="text-xs text-muted">{t("Docs", "Docs")}</p><div className="mt-1"><DocsCell docs={student.docs} /></div></div>
                    <div><p className="text-xs text-muted">{t("Passeport", "Passport")}</p><div className="mt-1"><PassportBadge status={student.passport.status} expiresOn={student.passport.expiresOn} monthsLeft={student.passport.monthsLeft} /></div></div>
                    <div><p className="text-xs text-muted">{t("Paiement", "Payment")}</p><div className="mt-1"><PaymentBadge payment={student.payment} /></div></div>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                    {student.attention.length > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                        <AlertTriangle className="h-3 w-3" aria-hidden /> {student.attention.length} {t(student.attention.length > 1 ? "actions" : "action", student.attention.length > 1 ? "actions" : "action")}
                      </span>
                    ) : <span className="text-[11px] font-semibold text-emerald-700">{t("À jour", "Up to date")}</span>}
                    <RowActions student={student} compact />
                  </div>
                </article>
              ))}
            </div>

            {/* Pagination */}
            {visible.length > PAGE_SIZE && (
              <nav className="mt-4 flex flex-wrap items-center justify-between gap-3" aria-label={t("Pagination des étudiants", "Students pagination")}>
                <p className="text-xs text-muted">
                  {t("Étudiants", "Students")} {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, visible.length)} {t("sur", "of")} {visible.length}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage === 1}
                    onClick={() => setPage(currentPage - 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-mid transition hover:border-brand hover:text-brand disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden /> {t("Précédent", "Previous")}
                  </button>
                  {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setPage(n)}
                      aria-current={n === currentPage ? "page" : undefined}
                      className={cn("h-8 min-w-8 rounded-lg px-2 text-xs font-semibold transition", n === currentPage ? "bg-brand text-white shadow" : "border border-line bg-white text-mid hover:border-brand hover:text-brand")}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={currentPage === pageCount}
                    onClick={() => setPage(currentPage + 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-mid transition hover:border-brand hover:text-brand disabled:opacity-40"
                  >
                    {t("Suivant", "Next")} <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
              </nav>
            )}
          </>
        )}

        {archivedCount > 0 && (
          <Link to="/archive" className="mt-4 inline-flex items-center gap-2 rounded-xl border border-line bg-white px-4 py-2.5 text-xs font-semibold text-mid shadow-sm transition hover:border-brand hover:text-brand">
            <Archive className="h-4 w-4 text-brand" aria-hidden />
            {t(`${archivedCount} dossier${archivedCount > 1 ? "s" : ""} terminé${archivedCount > 1 ? "s" : ""} dans l'archive`, `${archivedCount} completed file${archivedCount > 1 ? "s" : ""} in the archive`)}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        )}
      </section>
    </main>
  );
}
