import { Skeleton, SkeletonGroup, SkeletonPage } from "@/components/ui/skeleton";
import AcceptanceCelebration from "@/components/espace/AcceptanceCelebration";
import DossierProgress from "@/components/espace/DossierProgress";
import { buildSteps } from "@/components/espace/dossierSteps";
import ReviewCard from "@/components/espace/ReviewCard";
import RouteMap from "@/components/espace/RouteMap";
import DepartureChecklist from "@/components/espace/DepartureChecklist";
import UpcomingAppointments, { buildAppointments } from "@/components/espace/UpcomingAppointments";
import WelcomeExperience from "@/components/espace/WelcomeExperience";
import { PassportBadge } from "@/components/PassportBadge";
import UniversityChoicesPanel from "@/components/UniversityChoicesPanel";
import { UserAvatar } from "@/components/ui/user-avatar";
import {
  fetchMe,
  fetchMyHold,
  fetchMyApplications,
  fetchMyInterviews,
  type StudentInterview,
  fetchMyDocuments,
  fetchMyPayments,
  fetchMyUniversityChoices,
  fetchMyVisaChecklist,
  formatMoney,
  getSession,
  myReceiptPath,
  openProtectedFile,
  type StudentDocumentChecklistItem,
  type StudentPaymentsSummary,
  type StudentProfile,
  type UniversityApplication,
  type VisaDocumentChecklistItem
} from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { monthsLeft as passportMonthsLeft, parseExpiry } from "@/lib/passport";
import { cn } from "@/lib/utils";
import {
  Banknote,
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  FolderOpen,
  GraduationCap,
  MessageSquare,
  PauseCircle,
  Plane,
  PartyPopper,
  ShieldCheck,
  UserRound,
  X
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

const WHATSAPP_HREF = "https://wa.me/21656819899";

type Tone = "danger" | "warning" | "info";
type Todo = { key: string; tone: Tone; icon: typeof FileText; title: string; text: string; to?: string; href?: string; cta: string };

const TODO_STYLES: Record<Tone, { box: string; icon: string; button: string }> = {
  danger: { box: "border-red-200 bg-red-50/60", icon: "bg-red-100 text-red-600", button: "bg-red-600 hover:bg-red-700" },
  // « À faire » : couleurs de la marque (le rouge reste réservé aux vrais problèmes).
  warning: { box: "border-[#c4b5fd] bg-[#f5f3ff]", icon: "bg-[#ede9fe] text-brand", button: "bg-brand hover:bg-brand-dark" },
  info: { box: "border-violet-200 bg-violet-50/60", icon: "bg-violet-100 text-brand", button: "bg-brand hover:bg-brand-hover" }
};

// Titre de l'en-tête : la destination plutôt qu'une salutation (« Votre parcours vers l'Italie »).
function journeyTitle(country: string, t: (fr: string, en: string) => string) {
  const name = country.trim();
  if (!name) return t("Votre parcours", "Your journey");
  const key = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const article = key === "malte" ? "" : /^[aeiouyh]/.test(key) ? "l'" : "la ";
  return t(`Votre parcours vers ${article}${name}`, `Your journey to ${name}`);
}

export default function EspacePage() {
  const { t } = useLanguage();
  const session = getSession();
  const [profile, setProfile] = useState<StudentProfile | null>(session?.profile || null);
  const [applications, setApplications] = useState<UniversityApplication[]>([]);
  const [ready, setReady] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [documents, setDocuments] = useState<StudentDocumentChecklistItem[]>([]);
  const [visaDocuments, setVisaDocuments] = useState<VisaDocumentChecklistItem[]>([]);
  const [visaUploadsOpen, setVisaUploadsOpen] = useState(false);
  const [, setVisaCountryName] = useState("");
  const [payments, setPayments] = useState<StudentPaymentsSummary | null>(null);
  const [interview, setInterview] = useState<StudentInterview | null>(null);
  const [choiceCount, setChoiceCount] = useState<{ used: number; limit: number } | null>(null);
  // Dossier mis en attente par l'équipe : on affiche seulement la date de reprise (le motif reste interne).
  const [holdUntil, setHoldUntil] = useState<string | null>(null);
  // Première visite : écran de bienvenue (une seule fois, enregistré côté serveur).
  const [welcomeDone, setWelcomeDone] = useState(false);
  // « Bravo, nouvelle étape franchie » quand le dossier a avancé depuis la dernière visite.
  const [stepToast, setStepToast] = useState<string | null>(null);

  const load = () => {
    Promise.all([
      fetchMyHold().then((data) => setHoldUntil(data?.untilOn || null)).catch(() => undefined),
      fetchMe().then((data) => setProfile(data.profile || null)).catch(() => undefined),
      fetchMyApplications().then(setApplications).catch(() => undefined),
      fetchMyDocuments().then(setDocuments).catch(() => undefined),
      fetchMyVisaChecklist()
        .then((data) => {
          setVisaCountryName(data.application?.countryName || "");
          setVisaUploadsOpen(Boolean(data.application?.uploadsOpen));
          setVisaDocuments(data.application?.uploadsOpen ? data.checklist : []);
        })
        .catch(() => undefined),
      fetchMyPayments().then(setPayments).catch(() => undefined),
      fetchMyInterviews().then((list) => setInterview(list.find((i) => i.status !== "COMPLETED") || null)).catch(() => undefined),
      fetchMyUniversityChoices().then((data) => setChoiceCount({ used: data.used, limit: data.limit })).catch(() => undefined)
    ]).finally(() => setReady(true));
  };

  useEffect(load, []);

  const activeApplications = useMemo(() => applications.filter((a) => a.status !== "CLOSED"), [applications]);
  const shown = activeApplications.length ? activeApplications : applications;
  const selected = shown.find((a) => a.id === selectedId) || shown[0] || null;
  const dossierStage = profile?.dossierStage || "DOCUMENTS";
  const salesName = profile?.assignedSalesName || "";
  // Gestionnaire de dossiers : celui des candidatures, sinon celui de l'entretien d'orientation.
  const managerName = applications.find((a) => a.status !== "CLOSED" && a.assignedRdvName)?.assignedRdvName || interview?.rdvName || "";

  const journey = useMemo(() => buildSteps({ dossierStage, application: selected, t, plans: payments?.plans, interview }), [dossierStage, selected, payments, interview, t]);

  // Parcours terminé (visa obtenu) : plus de documents ni d'actions à demander.
  const finished = dossierStage === "COMPLETED" || applications.some((a) => a.visaStatus === "ACCEPTED");

  // Le dossier a avancé depuis la dernière visite : petit message de félicitations (une fois par étape).
  useEffect(() => {
    if (!ready || !session?.user) return;
    const key = `smtravel_steps_${session.user.id}`;
    const previous = Number(localStorage.getItem(key) || "-1");
    localStorage.setItem(key, String(journey.doneCount));
    if (previous >= 0 && journey.doneCount > previous) {
      const reached = [...journey.steps].reverse().find((step) => step.state === "done");
      if (reached) setStepToast(reached.label);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, journey.doneCount]);
  useEffect(() => {
    if (!stepToast) return;
    const timer = window.setTimeout(() => setStepToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [stepToast]);

  const docsDone = documents.filter((d) => d.status === "SUBMITTED" || d.status === "VALIDATED").length;



  // « À faire maintenant » : les actions utiles, les plus urgentes d'abord.
  const todos = useMemo<Todo[]>(() => {
    const list: Todo[] = [];
    const rejected = documents.filter((d) => d.status === "REJECTED").length;
    const missing = documents.filter((d) => d.required && d.status === "PENDING").length;
    if (rejected && !finished) {
      list.push({ key: "docs-rejected", tone: "danger", icon: FileText, title: t(`${rejected} document${rejected > 1 ? "s" : ""} à renvoyer`, `${rejected} document${rejected > 1 ? "s" : ""} to resend`), text: t("Votre conseiller(ère) commercial(e) a refusé un document : consultez le motif et déposez-le à nouveau.", "Your advisor rejected a document: check the reason and upload it again."), to: "/documents", cta: t("Renvoyer", "Resend") });
    }
    if (missing && !finished) {
      list.push({ key: "docs-missing", tone: "warning", icon: FolderOpen, title: t(`${missing} document${missing > 1 ? "s" : ""} à déposer`, `${missing} document${missing > 1 ? "s" : ""} to upload`), text: t("Un dossier complet permet de postuler plus vite.", "A complete file lets you apply faster."), to: "/documents", cta: t("Déposer", "Upload") });
    }
    const visaToDo = visaUploadsOpen && !finished ? visaDocuments.filter((d) => d.required && (d.status === "PENDING" || d.status === "REJECTED")).length : 0;
    if (visaToDo) {
      list.push({ key: "visa-docs", tone: "warning", icon: Plane, title: t(`${visaToDo} document${visaToDo > 1 ? "s" : ""} visa à fournir`, `${visaToDo} visa document${visaToDo > 1 ? "s" : ""} to provide`), text: t("Ils sont nécessaires avant le dépôt de votre dossier visa.", "They are needed before your visa file is submitted."), to: "/documents?tab=visa", cta: t("Voir", "View") });
    }
    for (const plan of payments?.plans || []) {
      if (!plan.tranche1.complete) {
        const blocked = applications.some((a) => a.status === "READY_TO_APPLY" && a.countryId === plan.countryId);
        list.push({
          key: `pay1-${plan.id}`,
          tone: blocked ? "danger" : "warning",
          icon: Banknote,
          title: t(`Tranche inscription à régler : ${formatMoney(plan.tranche1.remaining, plan.currency)}`, `Registration instalment due: ${formatMoney(plan.tranche1.remaining, plan.currency)}`),
          text: blocked
            ? t(`${plan.countryName} · votre dossier est prêt mais la candidature est bloquée tant que ce paiement n'est pas réglé auprès de votre conseiller(ère) commercial(e).`, `${plan.countryName} · your file is ready but the application is on hold until you pay your advisor.`)
            : t(`${plan.countryName} · à régler auprès de votre conseiller(ère) commercial(e).`, `${plan.countryName} · to be paid to your advisor.`),
          cta: ""
        });
      } else if (!plan.tranche2.complete && plan.tranche2Due) {
        list.push({ key: `pay2-${plan.id}`, tone: "warning", icon: Banknote, title: t(`Tranche visa à régler : ${formatMoney(plan.tranche2.remaining, plan.currency)}`, `Visa instalment due: ${formatMoney(plan.tranche2.remaining, plan.currency)}`), text: t(`${plan.countryName} · à régler avant le dépôt de votre visa.`, `${plan.countryName} · due before your visa is filed.`), cta: "" });
      }
    }
    const status = profile?.passportStatus;
    if (status === "EXPIRED" || status === "EXPIRING") {
      list.push({ key: "passport", tone: status === "EXPIRED" ? "danger" : "warning", icon: ShieldCheck, title: status === "EXPIRED" ? t("Passeport expiré", "Passport expired") : t("Passeport à renouveler", "Passport to renew"), text: t("Il doit rester au moins 24 mois de validité pour la plupart des démarches.", "Most procedures require at least 24 months of validity."), to: "/profil", cta: t("Mettre à jour", "Update") });
    } else if (!finished && (status === "UNKNOWN" || (status === "NONE" && profile?.hasPassport === null))) {
      list.push({ key: "passport-info", tone: "info", icon: ShieldCheck, title: t("Renseignez votre passeport", "Add your passport details"), text: t("Numéro et date d'expiration : votre conseiller(ère) commercial(e) en a besoin pour votre dossier.", "Number and expiry date: your advisor needs them for your file."), to: "/profil", cta: t("Compléter", "Complete") });
    }
    if (selected?.interviewDate && selected.status === "INTERVIEW_SCHEDULED") {
      const when = new Date(selected.interviewDate);
      if (when.getTime() > Date.now() - 2 * 3600 * 1000) {
        list.push({ key: "interview", tone: "info", icon: CalendarClock, title: t("Entretien programmé", "Interview scheduled"), text: `${selected.universityName} · ${when.toLocaleString("fr-FR", { weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" })}`, href: selected.interviewLink || undefined, cta: selected.interviewLink ? t("Rejoindre", "Join") : "" });
      }
    }
    const rank: Record<Tone, number> = { danger: 0, warning: 1, info: 2 };
    return list.sort((a, b) => rank[a.tone] - rank[b.tone]);
  }, [documents, visaDocuments, visaUploadsOpen, payments, profile, selected, dossierStage, applications, finished, t]);

  if (!session?.user) return null;
  const { user } = session;
  const passportDate = profile?.passportExpiresOn ? parseExpiry(profile.passportExpiresOn) : null;

  if (!ready) {
    return (
      <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <section className="rounded-[28px] bg-brand-dark p-6 sm:p-9">
          <SkeletonGroup>
            <Skeleton light className="h-3.5 w-28" />
            <Skeleton light className="mt-3 h-9 w-64 max-w-full" />
            <Skeleton light className="mt-5 h-9 w-72 max-w-full rounded-full" />
            <Skeleton light className="mt-5 h-2 w-full max-w-md rounded-full" />
          </SkeletonGroup>
        </section>
        <SkeletonPage className="mt-6" />
      </main>
    );
  }

  // Une ligne d'état sous le prénom : ce qui se passe maintenant, en une phrase.
  const statusLine = finished
    ? t("Votre visa est obtenu. Il ne reste plus qu'à préparer le départ.", "Your visa is granted. All that is left is getting ready to leave.")
    : todos.length
      ? t(`${todos.length === 1 ? "Une action vous attend" : `${todos.length} actions vous attendent`} pour faire avancer votre dossier.`, `${todos.length} action(s) waiting to move your file forward.`)
      : t("Rien à faire de votre côté pour l'instant : votre équipe avance sur votre dossier.", "Nothing to do on your side for now: your team is working on your file.");
  const [nextTodo, ...otherTodos] = todos;
  // Toutes les dates à venir du dossier (entretiens, visa, échéances de paiement).
  const appointments = buildAppointments({ applications, interview, plans: payments?.plans || [], t });
  const pressable = "transition-transform duration-150 ease-[cubic-bezier(.23,1,.32,1)] active:scale-[0.97]";

  const todoAction = (todo: Todo, strong: boolean) => {
    if (!todo.cta) return null;
    const className = cn(
      "inline-flex shrink-0 items-center justify-center rounded-xl font-bold",
      pressable,
      strong ? cn("px-5 py-2.5 text-sm text-white", TODO_STYLES[todo.tone].button) : "px-3 py-1.5 text-xs text-brand hover:bg-brand/10"
    );
    return todo.to ? (
      <Link to={todo.to} className={className}>{todo.cta}</Link>
    ) : (
      <a href={todo.href} target="_blank" rel="noreferrer" className={className}>{todo.cta}</a>
    );
  };

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      {profile && !profile.welcomeSeenAt && !welcomeDone ? (
        <WelcomeExperience
          firstName={user.prenom}
          country={profile.preferredCountries?.[0] || ""}
          advisor={salesName ? { name: salesName, role: "SALES" } : null}
          manager={managerName ? { name: managerName, role: "RDV" } : null}
          onDone={() => setWelcomeDone(true)}
        />
      ) : (
        <AcceptanceCelebration applications={applications} firstName={user.prenom} />
      )}
      {stepToast && (
        <div role="status" className="fixed inset-x-0 top-24 z-[60] flex justify-center px-4">
          <div className="flex max-w-md items-center gap-3 rounded-2xl border border-emerald-200 bg-white px-4 py-3 shadow-[0_12px_30px_-12px_rgba(15,23,42,.25)]">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600"><PartyPopper className="h-5 w-5" aria-hidden /></span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-dark">{t("Nouvelle étape franchie", "New step reached")}</p>
              <p className="truncate text-xs text-mid">{stepToast}</p>
            </div>
            <button type="button" onClick={() => setStepToast(null)} className="ml-1 rounded-lg p-1.5 text-muted hover:bg-slate-100" aria-label={t("Fermer", "Close")}><X className="h-4 w-4" aria-hidden /></button>
          </div>
        </div>
      )}

      {/* ── En-tête « ciel de nuit » : le prénom, l'état du dossier en une phrase, et l'itinéraire du dossier. ── */}
      <section className="relative overflow-hidden rounded-[28px] bg-brand-dark px-6 py-7 text-white sm:px-9 sm:py-9">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-end">
          <div className="min-w-0">
            <p className="text-sm text-violet-200/80">{user.prenom} {user.nom}</p>
            <h1 className="mt-1.5 font-voyage text-4xl font-medium leading-[1.05] tracking-[-0.02em] sm:text-[3.2rem]">
              {journeyTitle(profile?.preferredCountries?.[0] || "", t)}
            </h1>
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-violet-100/85">{statusLine}</p>
            <RouteMap dossierStage={dossierStage} finished={finished} country={profile?.preferredCountries?.[0] || ""} />
          </div>

          {/* Votre équipe : le conseiller(ère) commercial(e) et le Gestionnaire de dossiers. */}
          <div className="rounded-2xl bg-white/[0.07] p-5">
            <h2 className="text-sm font-semibold text-violet-100">{t("Votre équipe", "Your team")}</h2>
            <ul className="mt-3 space-y-3">
              {[
                { name: salesName, role: t("Conseiller(ère) commercial(e)", "Advisor"), pending: t("En cours d'attribution", "Being assigned") },
                { name: managerName, role: t("Gestionnaire de dossiers", "File manager"), pending: t("Présenté(e) à l'étape université", "Introduced at the university step") }
              ].map((member) => (
                <li key={member.role} className="flex items-center gap-3">
                  {member.name ? (
                    <UserAvatar name={member.name} size="md" />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-dashed border-white/30"><UserRound className="h-5 w-5 text-violet-200" aria-hidden /></span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-bold">{member.name || member.pending}</p>
                    <p className="text-xs text-violet-200/80">{member.role}</p>
                  </div>
                </li>
              ))}
            </ul>
            <a
              href={WHATSAPP_HREF}
              target="_blank"
              rel="noopener noreferrer"
              className={cn("mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-brand-dark hover:bg-[#ede9fe]", pressable)}
            >
              <MessageSquare className="h-4 w-4" aria-hidden /> {t("Écrire sur WhatsApp", "Message on WhatsApp")}
            </a>
          </div>
        </div>
      </section>

      {holdUntil && (
        <section id="hold" className="mt-6 flex scroll-mt-24 items-center gap-3 rounded-2xl border border-stone-300 bg-stone-50 px-5 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-200 text-stone-700"><PauseCircle className="h-5 w-5" aria-hidden /></span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-dark">
              {t("Votre dossier est en attente", "Your file is on hold")}, {t("reprise le", "resumes on")} {new Date(`${holdUntil}T12:00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })}
            </p>
            <p className="mt-0.5 text-xs text-mid">{t("Votre équipe reprendra le suivi à cette date et vous préviendra. Une question ? Écrivez à votre conseiller(ère) sur WhatsApp.", "Your team will resume on that date and let you know. A question? Message your advisor on WhatsApp.")}</p>
          </div>
        </section>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-8">
          {/* ── La prochaine étape : une seule action forte, les autres en liste. ── */}
          <section aria-labelledby="todo-title">
            <h2 id="todo-title" className="font-voyage text-2xl font-semibold tracking-[-0.01em] text-dark">
              {finished ? t("Félicitations", "Congratulations") : t("Votre prochaine étape", "Your next step")}
            </h2>
            {finished && todos.length === 0 ? (
              <div className="mt-3 flex items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white"><PartyPopper className="h-6 w-6" aria-hidden /></span>
                <div>
                  <p className="text-base font-semibold text-emerald-900">{t("Visa obtenu, votre parcours est terminé", "Visa granted, your journey is complete")}</p>
                  <p className="mt-0.5 text-sm text-emerald-800">{t("Toute l'équipe SM Edu Travel vous souhaite une belle réussite dans vos études. Bon voyage.", "The whole SM Edu Travel team wishes you every success in your studies. Safe travels.")}</p>
                </div>
              </div>
            ) : !nextTodo ? (
              <div className="mt-3 flex items-center gap-3 rounded-2xl border border-line bg-white px-5 py-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600"><CheckCircle2 className="h-5 w-5" aria-hidden /></span>
                <div>
                  <p className="text-sm font-bold text-dark">{t("Tout est à jour", "Everything is up to date")}</p>
                  <p className="text-xs text-mid">{t("Votre équipe s'occupe de la suite et vous préviendra.", "Your team is handling the next steps and will notify you.")}</p>
                </div>
              </div>
            ) : (
              <>
                <div className={cn("mt-3 flex flex-wrap items-center gap-4 rounded-2xl border-2 bg-white p-5 sm:flex-nowrap", TODO_STYLES[nextTodo.tone].box.split(" ")[0])}>
                  <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl", TODO_STYLES[nextTodo.tone].icon)}><nextTodo.icon className="h-6 w-6" aria-hidden /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-bold leading-snug text-dark">{nextTodo.title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-mid">{nextTodo.text}</p>
                  </div>
                  {todoAction(nextTodo, true)}
                </div>
                {otherTodos.length > 0 && (
                  <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-white" aria-label={t("Autres actions", "Other actions")}>
                    {otherTodos.map((todo) => (
                      <li key={todo.key} className="flex items-center gap-3 px-4 py-3">
                        <todo.icon className={cn("h-[18px] w-[18px] shrink-0", todo.tone === "danger" ? "text-red-600" : "text-brand")} aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-dark">{todo.title}</p>
                          <p className="truncate text-xs text-muted">{todo.text}</p>
                        </div>
                        {todoAction(todo, false)}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>

          <UpcomingAppointments appointments={appointments} />

          {/* Après le visa : la liste pour préparer le départ et le compte à rebours. */}
          {finished && <DepartureChecklist country={profile?.preferredCountries?.[0] || ""} />}

          <div id="candidatures" className="scroll-mt-24 [&>section]:mt-0">
            <UniversityChoicesPanel onChanged={load} />
          </div>
          <div id="progression" className="scroll-mt-24 [&>*]:mt-0">
            <DossierProgress dossierStage={dossierStage} applications={shown} plans={payments?.plans} interview={interview} selectedId={selected?.id || null} onSelect={setSelectedId} onRefresh={load} />
          </div>
        </div>

        <aside className="min-w-0 space-y-6">
          {/* ── Le dossier en bref : une liste, pas une grille de chiffres. ── */}
          <section aria-labelledby="brief-title" className="rounded-2xl border border-line bg-white">
            <h2 id="brief-title" className="px-5 pt-4 font-voyage text-lg font-semibold text-dark">{t("Votre dossier en bref", "Your file at a glance")}</h2>
            <dl className="mt-2 divide-y divide-line">
              <Link to="/documents" className="flex items-center gap-3 px-5 py-3 transition hover:bg-brand/[0.04]">
                <FolderOpen className="h-[18px] w-[18px] shrink-0 text-brand" aria-hidden />
                <dt className="flex-1 text-sm text-mid">{t("Documents déposés", "Documents uploaded")}</dt>
                <dd className="text-sm font-bold tabular-nums text-dark">{docsDone}/{documents.length}</dd>
              </Link>
              {selected?.visaStatus && (
                <Link to="/documents?tab=visa" className="flex items-center gap-3 px-5 py-3 transition hover:bg-brand/[0.04]">
                  <Plane className="h-[18px] w-[18px] shrink-0 text-brand" aria-hidden />
                  <dt className="flex-1 text-sm text-mid">{t("Documents visa validés", "Visa documents approved")}</dt>
                  <dd className="text-sm font-bold tabular-nums text-dark">{visaDocuments.filter((d) => d.status === "VALIDATED").length}/{visaDocuments.length}</dd>
                </Link>
              )}
              <a href="#candidatures" className="flex items-center gap-3 px-5 py-3 transition hover:bg-brand/[0.04]">
                <GraduationCap className="h-[18px] w-[18px] shrink-0 text-brand" aria-hidden />
                <dt className="flex-1 text-sm text-mid">{t("Universités visées", "Target universities")}</dt>
                <dd className="text-sm font-bold tabular-nums text-dark">{choiceCount?.used ?? 0}/{choiceCount?.limit ?? 3}</dd>
              </a>
              <Link to="/profil" className="flex items-center gap-3 px-5 py-3 transition hover:bg-brand/[0.04]">
                <ShieldCheck className="h-[18px] w-[18px] shrink-0 text-brand" aria-hidden />
                <dt className="flex-1 text-sm text-mid">{t("Passeport", "Passport")}</dt>
                <dd className="text-right">
                  <PassportBadge status={profile?.passportStatus || "UNKNOWN"} expiresOn={profile?.passportExpiresOn} monthsLeft={passportDate ? passportMonthsLeft(passportDate) : null} />
                </dd>
              </Link>
            </dl>
          </section>

          <section id="paiements" className="scroll-mt-24 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-voyage text-lg font-semibold text-dark">{t("Vos paiements", "Your payments")}</h2>
            {!payments?.plans.length ? (
              <p className="mt-2 text-sm leading-relaxed text-muted">{t("Aucun paiement à suivre pour le moment. Vos reçus apparaîtront ici.", "No payment to track yet. Your receipts will appear here.")}</p>
            ) : (
              <div className="mt-3 space-y-5">
                {payments.plans.map((plan) => (
                  <div key={plan.id}>
                    <p className="text-sm text-mid">
                      {plan.countryName}{plan.levelName ? `, ${plan.levelName}` : ""} : <span className="font-bold tabular-nums text-dark">{formatMoney(plan.total, plan.currency)}</span>
                    </p>
                    <dl className="mt-2 divide-y divide-line rounded-xl border border-line">
                      {([["1", t("Inscription", "Registration"), plan.tranche1], ["2", t("Visa", "Visa"), plan.tranche2]] as const).map(([n, label, tranche]) => (
                        <div key={n} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
                          <dt className="text-mid">{t(`Tranche ${n}`, `Instalment ${n}`)}, {label.toLowerCase()}</dt>
                          {tranche.complete ? (
                            <dd className="inline-flex items-center gap-1 font-bold tabular-nums text-emerald-700"><CheckCircle2 className="h-4 w-4" aria-hidden /> {t("Payée", "Paid")}</dd>
                          ) : n === "2" && !plan.tranche2Due ? (
                            <dd className="text-muted">{t("Après l'acceptation", "After acceptance")}</dd>
                          ) : (
                            <dd className="font-bold tabular-nums text-amber-700">{t("Reste", "Left")} {formatMoney(tranche.remaining, plan.currency)}</dd>
                          )}
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
                {payments.payments.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-dark">{t("Derniers reçus", "Latest receipts")}</h3>
                    <ul className="mt-2 space-y-1.5">
                      {payments.payments.slice(0, 3).map((p) => (
                        <li key={p.id} className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-semibold text-brand">{p.receiptNumber || "—"}</span>
                          <span className="flex-1 truncate text-muted">{new Date(p.paidAt).toLocaleDateString("fr-FR")}, {p.methodLabel.toLowerCase()}</span>
                          <span className="font-bold tabular-nums text-dark">{formatMoney(p.amount, p.currency)}</span>
                          {p.receiptNumber && (
                            <button
                              type="button"
                              onClick={() => openProtectedFile(myReceiptPath(p.id)).catch(() => undefined)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-brand transition-colors hover:bg-brand/10"
                              aria-label={t(`Télécharger le reçu ${p.receiptNumber}`, `Download receipt ${p.receiptNumber}`)}
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden /> PDF
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
        </aside>
      </div>

      <div className="mt-8">
        <ReviewCard />
      </div>
    </main>
  );
}
