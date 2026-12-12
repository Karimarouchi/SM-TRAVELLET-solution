import LeaveCoverDialog from "@/components/rh/LeaveCoverDialog";
import { SkeletonStats } from "@/components/ui/skeleton";
import { decideHrLeave, fetchHrInbox, type HrInbox } from "@/lib/hr";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Coins,
  Eye,
  EyeOff,
  FileText,
  FileWarning,
  Palmtree,
  Users,
  Wallet
} from "lucide-react";
import { animate, useInView } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

const money = (value: number) => `${value.toLocaleString("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} DT`;
const fr = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const monthLabel = (key: string) => new Date(`${key}-01T12:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

// Une alerte = un type d'action (« 5 fiches de paie en brouillon »), avec les premières personnes concernées dessous.
type Kind = "salary" | "commission" | "absence" | "certificate" | "leave" | "contract" | "documents" | "payroll" | "setup";

type Person = { key: string; label: string; sub: string; href: string; amount?: string; leaveId?: string };

type Action = {
  id: string;
  kind: Kind;
  weight: number;
  icon: typeof Clock;
  title: string;
  detail: string;
  amount?: string;
  href: string;
  action: string;
  people: Person[];
};

function CountUp({ value, suffix = "" }: { value: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, value, { duration: 0.8, ease: "easeOut", onUpdate: (next) => setShown(next) });
    return () => controls.stop();
  }, [inView, value]);

  return <span ref={ref}>{Math.round(shown).toLocaleString("fr-FR")}{suffix}</span>;
}

function Bar({ percent, className }: { percent: number; className: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
      <div className={cn("h-full rounded-full", className)} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </div>
  );
}

function Kpi({ icon: Icon, title, tone, children }: { icon: typeof Clock; title: string; tone: string; children: ReactNode }) {
  return (
    <article className="min-w-0 rounded-[24px] border border-line bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex items-center gap-2.5">
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", tone)}>
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <h3 className="min-w-0 truncate text-[11px] font-bold uppercase tracking-wide text-muted">{title}</h3>
      </div>
      <div className="mt-4">{children}</div>
    </article>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const fullName = (row: { prenom: string; nom: string }) => `${row.prenom} ${row.nom}`.trim();

function actionsOf(inbox: HrInbox): Action[] {
  const items: Action[] = [];
  const unpaid = inbox.unpaidSalaries || [];
  if (unpaid.length) {
    items.push({
      id: "salary", kind: "salary", weight: 95, icon: Wallet,
      title: plural(unpaid.length, "salaire impayé", "salaires impayés"),
      detail: `Salaire de ${monthLabel(unpaid[0].month)} à verser`,
      amount: money(unpaid.reduce((sum, row) => sum + row.amount, 0)),
      href: "/admin/rh/paie", action: "Payer les salaires",
      people: unpaid.map((row) => ({ key: row.userId, label: fullName(row), sub: "", amount: money(row.amount), href: `/admin/rh/paie?user=${row.userId}` }))
    });
  }
  if (inbox.lateCertificates.length) {
    const byPerson = new Map<string, { row: HrInbox["lateCertificates"][number]; days: string[] }>();
    for (const row of inbox.lateCertificates) {
      const entry = byPerson.get(row.userId) || { row, days: [] };
      entry.days.push(row.day);
      byPerson.set(row.userId, entry);
    }
    items.push({
      id: "certificate", kind: "certificate", weight: 90, icon: FileWarning,
      title: plural(inbox.lateCertificates.length, "certificat hors délai", "certificats hors délai"),
      detail: "Justificatifs reçus après le délai : à accepter ou refuser",
      href: "/admin/rh/absences", action: "Examiner",
      people: [...byPerson.values()].map(({ row, days }) => ({ key: row.userId, label: fullName(row), sub: days.length > 1 ? `${days.length} jours` : fr(days[0]), href: `/admin/rh/absences?user=${row.userId}` }))
    });
  }
  if (inbox.absences?.length) {
    // Une ligne par personne (et non par jour) : « 21 jours non confirmés ».
    const byPerson = new Map<string, { row: HrInbox["absences"][number]; days: string[] }>();
    for (const row of inbox.absences) {
      const entry = byPerson.get(row.userId) || { row, days: [] };
      entry.days.push(row.day);
      byPerson.set(row.userId, entry);
    }
    const people = [...byPerson.values()].sort((x, y) => y.days.length - x.days.length);
    items.push({
      id: "absence", kind: "absence", weight: 88, icon: AlertTriangle,
      title: plural(people.length, "employé avec absences non confirmées", "employés avec absences non confirmées"),
      detail: `${plural(inbox.absences.length, "jour")} absent ou sans réponse : à confirmer ou justifier`,
      href: "/admin/rh/presences", action: "Confirmer",
      people: people.map(({ row, days }) => ({ key: row.userId, label: fullName(row), sub: `${plural(days.length, "jour")} · du ${fr([...days].sort()[0])} au ${fr([...days].sort().slice(-1)[0])}`, href: `/admin/rh/presences?user=${row.userId}` }))
    });
  }
  if (inbox.leave.length) {
    items.push({
      id: "leave", kind: "leave", weight: 85, icon: Palmtree,
      title: plural(inbox.leave.length, "congé à décider", "congés à décider"),
      detail: "Demandes en attente de votre décision",
      href: "/admin/rh/conges", action: "Voir les demandes",
      people: inbox.leave.map((row) => ({ key: row.id, label: fullName(row), sub: `${fr(row.startOn)} – ${fr(row.endOn)} · ${row.days} j${row.reason ? ` · ${row.reason}` : ""}`, href: `/admin/rh/conges?user=${row.userId}`, leaveId: row.id }))
    });
  }
  const due = inbox.commissionsDue;
  if (due && due.employees > 0 && due.total > 0) {
    items.push({
      id: "commission", kind: "commission", weight: 80, icon: Coins,
      title: `Commissions à payer · ${plural(due.employees, "employé")}`,
      detail: "Cycles clôturés (payables le 26)",
      amount: money(due.total),
      href: "/admin/finance?tab=versements", action: "Payer les commissions",
      people: []
    });
  }
  if ((inbox.documentRequests || []).length) {
    const requests = inbox.documentRequests;
    items.push({
      id: "documents", kind: "documents", weight: 75, icon: FileText,
      title: plural(requests.length, "demande de document", "demandes de documents"),
      detail: "Attestations et fiches de paie demandées par les employés",
      href: "/admin/rh/paie", action: "Valider",
      people: requests.map((row) => ({ key: row.id, label: fullName(row), sub: row.kind === "WORK" ? "Attestation de travail" : `Fiche de paie ${monthLabel(row.month || "")}${row.hasFiche === false ? " · pas encore de fiche" : ""}`, href: `/admin/rh/paie?user=${row.userId}` }))
    });
  }
  if (inbox.contracts.length) {
    const soon = inbox.contracts.some((row) => row.daysLeft <= 7);
    items.push({
      id: "contract", kind: "contract", weight: soon ? 82 : 70, icon: CalendarClock,
      title: plural(inbox.contracts.length, "fin de CDD proche", "fins de CDD proches"),
      detail: "Renouveler ou clôturer le contrat",
      href: "/admin/rh/employes", action: "Ouvrir les fiches",
      people: [...inbox.contracts].sort((x, y) => x.daysLeft - y.daysLeft).map((row) => ({ key: row.userId, label: fullName(row), sub: row.daysLeft === 0 ? "termine aujourd'hui" : `dans ${plural(row.daysLeft, "jour")} · ${fr(row.contractEndsOn)}`, href: `/admin/rh/employes?user=${row.userId}` }))
    });
  }
  if (inbox.payrollDrafts.length) {
    items.push({
      id: "payroll", kind: "payroll", weight: 60, icon: Wallet,
      title: plural(inbox.payrollDrafts.length, "fiche de paie en brouillon", "fiches de paie en brouillon"),
      detail: `${monthLabel(inbox.summary.month)} : à vérifier et valider`,
      amount: money(inbox.payrollDrafts.reduce((sum, row) => sum + row.net, 0)),
      href: "/admin/rh/paie", action: "Valider la paie",
      people: inbox.payrollDrafts.map((row) => ({ key: row.userId, label: fullName(row), sub: "", amount: money(row.net), href: `/admin/rh/paie?user=${row.userId}` }))
    });
  }
  if (inbox.summary.incomplete > 0) {
    items.push({
      id: "fiches", kind: "setup", weight: 45, icon: Users,
      title: plural(inbox.summary.incomplete, "fiche incomplète", "fiches incomplètes"),
      detail: "Sans contrat ou sans date d'embauche : la paie ne peut pas être calculée",
      href: "/admin/rh/employes", action: "Compléter", people: []
    });
  }
  if (inbox.summary.openYears > 0) {
    items.push({
      id: "years", kind: "setup", weight: 40, icon: Palmtree,
      title: plural(inbox.summary.openYears, "année de congé ouverte", "années de congé ouvertes"),
      detail: "À reporter ou à payer",
      href: "/admin/rh/conges", action: "Régler", people: []
    });
  }
  if (!inbox.summary.payroll.hasSignature || !inbox.summary.payroll.hasStamp) {
    const missing = [!inbox.summary.payroll.hasSignature && "la signature", !inbox.summary.payroll.hasStamp && "le cachet"].filter(Boolean).join(" et ");
    items.push({
      id: "brand", kind: "setup", weight: 50, icon: FileWarning,
      title: "Signature ou cachet manquant",
      detail: `Déposez ${missing} avant d'imprimer les fiches.`,
      href: "/admin/rh/parametres", action: "Déposer", people: []
    });
  }
  return items.sort((x, y) => y.weight - x.weight);
}

// Une couleur par type d'alerte (cohérente avec le code couleur des actions des autres espaces).
const KIND_STYLE: Record<Kind, { card: string; icon: string; chip: string; link: string }> = {
  salary: { card: "border-red-200 bg-red-50/50", icon: "bg-red-500", chip: "bg-red-100 text-red-700", link: "text-red-700" },
  commission: { card: "border-red-200 bg-red-50/50", icon: "bg-red-500", chip: "bg-red-100 text-red-700", link: "text-red-700" },
  absence: { card: "border-rose-200 bg-rose-50/50", icon: "bg-rose-500", chip: "bg-rose-100 text-rose-700", link: "text-rose-700" },
  certificate: { card: "border-amber-200 bg-amber-50/50", icon: "bg-amber-500", chip: "bg-amber-100 text-amber-800", link: "text-amber-800" },
  leave: { card: "border-sky-200 bg-sky-50/50", icon: "bg-sky-500", chip: "bg-sky-100 text-sky-700", link: "text-sky-700" },
  contract: { card: "border-indigo-200 bg-indigo-50/50", icon: "bg-indigo-500", chip: "bg-indigo-100 text-indigo-700", link: "text-indigo-700" },
  documents: { card: "border-emerald-200 bg-emerald-50/50", icon: "bg-emerald-500", chip: "bg-emerald-100 text-emerald-700", link: "text-emerald-700" },
  payroll: { card: "border-violet-200 bg-violet-50/50", icon: "bg-violet-500", chip: "bg-violet-100 text-violet-700", link: "text-violet-700" },
  setup: { card: "border-orange-200 bg-orange-50/50", icon: "bg-orange-500", chip: "bg-orange-100 text-orange-700", link: "text-orange-700" }
};

export default function RhHomePage() {
  const [inbox, setInbox] = useState<HrInbox | null>(null);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = () => {
    fetchHrInbox().then(setInbox).catch((err) => setError(err instanceof Error ? err.message : "Chargement impossible."));
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!revealed) return;
    const timer = window.setTimeout(() => setRevealed(false), 20_000);
    return () => window.clearTimeout(timer);
  }, [revealed]);

  const actions = useMemo(() => (inbox ? actionsOf(inbox) : []), [inbox]);
  const summary = inbox?.summary;
  const waiting = actions.length;
  const [showAll, setShowAll] = useState(false);
  const shownActions = showAll ? actions : actions.slice(0, 6);
  const blur = revealed ? "" : "select-none blur-[8px]";
  const payable = summary ? summary.payroll.drafts + summary.payroll.issued : 0;
  const issuedRate = payable ? Math.round((summary!.payroll.issued / payable) * 100) : 0;

  // Accepter : la fenêtre des remplaçants s'ouvre (directement acceptée si personne n'est à remplacer).
  const [approving, setApproving] = useState<HrInbox["leave"][number] | null>(null);

  const decide = async (id: string, status: "APPROVED" | "REJECTED") => {
    setBusyId(id);
    setError("");
    try {
      await decideHrLeave(id, status);
      const next = await fetchHrInbox();
      setInbox(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Décision impossible.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-16 sm:px-6">
      <section className="rounded-[28px] bg-gradient-to-br from-orange-700 via-orange-500 to-amber-400 p-6 text-white shadow-[0_16px_40px_rgba(234,88,12,.22)] sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-sm text-white/80">Espace RH</p>
            <h1 className="mt-1 font-display text-3xl font-extrabold">Tableau de bord</h1>
            <p className="mt-2 max-w-2xl text-sm text-white/85">
              {summary
                ? `${monthLabel(summary.month)}. Effectifs, congés, présences et paie du mois.`
                : "Effectifs, congés, présences et paie du mois."}
            </p>
          </div>
          <div className="rounded-2xl bg-white/15 px-5 py-3 backdrop-blur-sm">
            <p className="text-[11px] font-bold uppercase tracking-wide text-white/75">À traiter</p>
            <p className="font-display text-3xl font-extrabold leading-none">{inbox ? waiting : "–"}</p>
          </div>
        </div>
      </section>

      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}

      <section className="mt-6">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-dark">Indicateurs clés</h2>
            <p className="mt-0.5 text-xs text-muted">{revealed ? "Montants visibles pendant 20 secondes." : "Chiffres du mois en cours. Les montants restent masqués."}</p>
          </div>
          <button
            type="button"
            onClick={() => setRevealed((value) => !value)}
            className="inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-bold text-mid transition hover:border-orange-400 hover:text-orange-700"
          >
            {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {revealed ? "Masquer les montants" : "Afficher les montants"}
          </button>
        </div>

        {!summary ? (
          !error && <SkeletonStats className="mt-6" />
        ) : (
          <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={Users} title="Effectif" tone="bg-orange-100 text-orange-600">
              <p className="font-display text-4xl font-extrabold leading-none text-dark"><CountUp value={summary.headcount} /></p>
              <p className="mt-1 text-[11px] text-muted">personnes dans l'agence</p>
              <div className="mt-4 space-y-2 border-t border-line pt-3 text-xs">
                <p className="flex items-center justify-between"><span className="text-muted">Fiches prêtes</span><strong className="text-dark">{summary.ready}</strong></p>
                <p className="flex items-center justify-between"><span className="text-muted">À compléter</span><strong className={summary.incomplete ? "text-orange-700" : "text-dark"}>{summary.incomplete}</strong></p>
                <p className="flex items-center justify-between"><span className="text-muted">En congé aujourd'hui</span><strong className="text-dark">{summary.onLeave.length}</strong></p>
              </div>
            </Kpi>

            <Kpi icon={Palmtree} title="Congés" tone="bg-amber-100 text-amber-600">
              <p className="font-display text-4xl font-extrabold leading-none text-dark"><CountUp value={inbox.leave.length} /></p>
              <p className="mt-1 text-[11px] text-muted">demande{inbox.leave.length > 1 ? "s" : ""} à accepter</p>
              <div className="mt-4 space-y-2 border-t border-line pt-3 text-xs">
                <p className="flex items-center justify-between"><span className="text-muted">Années à solder</span><strong className={summary.openYears ? "text-amber-700" : "text-dark"}>{summary.openYears}</strong></p>
                {summary.onLeave.slice(0, 2).map((row) => (
                  <p key={row.userId} className="truncate text-dark">{row.prenom} {row.nom} <span className="text-muted">jusqu'au {fr(row.endOn)}</span></p>
                ))}
                {summary.onLeave.length > 2 && <p className="text-muted">+ {summary.onLeave.length - 2} autre{summary.onLeave.length - 2 > 1 ? "s" : ""}</p>}
                {summary.onLeave.length === 0 && <p className="text-muted">Personne en congé aujourd'hui.</p>}
              </div>
            </Kpi>

            <Kpi icon={Clock} title="Présences" tone="bg-rose-100 text-rose-600">
              <p className="font-display text-4xl font-extrabold leading-none text-dark"><CountUp value={inbox.absences.length} /></p>
              <p className="mt-1 text-[11px] text-muted">jour{inbox.absences.length > 1 ? "s" : ""} à confirmer</p>
              <div className="mt-4 space-y-2 border-t border-line pt-3 text-xs">
                <p className="flex items-center justify-between"><span className="text-muted">Minutes retenues</span><strong className="text-dark">{summary.presenceMinutes.toLocaleString("fr-FR")}</strong></p>
                <p className="flex items-center justify-between"><span className="text-muted">Coût du mois</span><strong className={cn("text-rose-600 transition", blur)}>{money(summary.presenceCost)}</strong></p>
                <p className="text-[11px] text-muted">Les absences non validées ne comptent pas encore.</p>
              </div>
            </Kpi>

            <Kpi icon={Wallet} title={`Paie · ${monthLabel(summary.month)}`} tone="bg-emerald-100 text-emerald-600">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className={cn("font-display text-2xl font-extrabold leading-none text-dark transition", blur)}>{money(summary.payroll.net)}</p>
                  <p className="mt-1 text-[11px] text-muted">net des personnes embauchées</p>
                </div>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">{issuedRate}% émises</span>
              </div>
              <div className="mt-4">
                <Bar percent={issuedRate} className="bg-emerald-500" />
              </div>
              <div className="mt-3 space-y-2 text-xs">
                <p className="flex items-center justify-between"><span className="text-muted">Brouillons</span><strong className={summary.payroll.drafts ? "text-orange-700" : "text-dark"}>{summary.payroll.drafts}</strong></p>
                <p className="flex items-center justify-between"><span className="text-muted">Émises</span><strong className="text-dark">{summary.payroll.issued}</strong></p>
                <p className="flex items-center justify-between"><span className="text-muted">Commissions, hors net</span><strong className={cn("text-dark transition", blur)}>{money(summary.payroll.commissions)}</strong></p>
              </div>
            </Kpi>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Link to="/admin/rh/presences" className="block">
              <Kpi icon={Clock} title="Retards à valider" tone="bg-orange-100 text-orange-600">
                <p className="font-display text-4xl font-extrabold leading-none text-dark"><CountUp value={summary.pendingLateDays || 0} /></p>
                <p className="mt-1 text-[11px] text-muted">jour{(summary.pendingLateDays || 0) > 1 ? "s" : ""} hors paie</p>
                <p className="mt-4 border-t border-line pt-3 text-xs text-muted">{(summary.pendingLateMinutes || 0).toLocaleString("fr-FR")} min en attente de confirmation</p>
              </Kpi>
            </Link>
            <Link to="/admin/rh/employes" className="block">
              <Kpi icon={CalendarClock} title="CDD à échéance" tone="bg-rose-100 text-rose-600">
                <p className="font-display text-4xl font-extrabold leading-none text-dark"><CountUp value={inbox.contracts.length} /></p>
                <p className="mt-1 text-[11px] text-muted">contrat{inbox.contracts.length > 1 ? "s" : ""} dans le délai d'alerte</p>
                <p className="mt-4 truncate border-t border-line pt-3 text-xs text-muted">{inbox.contracts[0] ? `${inbox.contracts[0].prenom} ${inbox.contracts[0].nom} · ${inbox.contracts[0].daysLeft} j` : "Aucun CDD proche de la fin."}</p>
              </Kpi>
            </Link>
            <Link to="/admin/rh/absences" className="block">
              <Kpi icon={FileWarning} title="Certificats" tone="bg-amber-100 text-amber-600">
                <p className="font-display text-4xl font-extrabold leading-none text-dark"><CountUp value={inbox.lateCertificates.length} /></p>
                <p className="mt-1 text-[11px] text-muted">certificat{inbox.lateCertificates.length > 1 ? "s" : ""} à examiner</p>
                <p className="mt-4 border-t border-line pt-3 text-xs text-muted">Hors délai, pas encore acceptés.</p>
              </Kpi>
            </Link>
            <Link to="/admin/rh/paie" className="block">
              <Kpi icon={FileText} title="Demandes" tone="bg-emerald-100 text-emerald-600">
                <p className="font-display text-4xl font-extrabold leading-none text-dark"><CountUp value={(inbox.documentRequests || []).length} /></p>
                <p className="mt-1 text-[11px] text-muted">attestation{(inbox.documentRequests || []).length > 1 ? "s" : ""} ou fiche{((inbox.documentRequests || []).length) > 1 ? "s" : ""} demandée{((inbox.documentRequests || []).length) > 1 ? "s" : ""}</p>
                <p className="mt-4 border-t border-line pt-3 text-xs text-muted">{inbox.payrollDrafts.length} fiche{inbox.payrollDrafts.length > 1 ? "s" : ""} encore en brouillon</p>
              </Kpi>
            </Link>
          </div>
          </>
        )}
      </section>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.8fr)]">
        <section className="rounded-[24px] border border-line bg-white p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-dark">Actions prioritaires</h2>
              <p className="mt-0.5 text-xs text-muted">Ce qui attend une décision, regroupé par type d'alerte.</p>
            </div>
            {waiting > 0 && (
              <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-orange-500 px-2 text-[11px] font-bold text-white">{waiting}</span>
            )}
          </div>
          <div className="-mx-2 mt-5 max-h-[520px] space-y-3 overflow-y-auto px-2 py-1 pr-3">
            {shownActions.map((item) => {
              const tone = KIND_STYLE[item.kind];
              const Icon = item.icon;
              const extra = Math.max(0, item.people.length - 3);
              return (
                <article key={item.id} className={cn("rounded-2xl border p-4 transition hover:shadow-[0_8px_30px_rgb(0,0,0,0.06)]", tone.card)}>
                  <Link to={item.href} className="group flex items-start gap-4">
                    <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white", tone.icon)}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-[15px] font-bold text-dark">{item.title}</span>
                      <span className="mt-0.5 block text-xs text-mid">{item.detail}</span>
                      {item.amount && <span className={cn("mt-1.5 inline-flex rounded-lg px-2.5 py-1 text-[11px] font-bold transition", tone.chip, blur)}>{item.amount}</span>}
                    </span>
                    <span className={cn("mt-1 inline-flex shrink-0 items-center gap-1 text-[11px] font-bold", tone.link)}>
                      {item.action} <ArrowRight className="h-3 w-3 transition group-hover:translate-x-1" />
                    </span>
                  </Link>
                  {item.people.length > 0 && (
                    <ul className="mt-3 space-y-1.5 border-t border-black/5 pt-3">
                      {item.people.slice(0, 3).map((person) => (
                        <li key={person.key} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <Link to={person.href} className="min-w-0 truncate font-semibold text-dark hover:text-brand hover:underline">
                            {person.label}{person.sub ? <span className="font-normal text-muted"> · {person.sub}</span> : null}
                          </Link>
                          {person.amount && <span className={cn("shrink-0 font-bold text-dark transition", blur)}>{person.amount}</span>}
                          {person.leaveId && (
                            <span className="flex shrink-0 gap-1">
                              <button type="button" disabled={busyId === person.leaveId} onClick={() => setApproving(inbox?.leave.find((row) => row.id === person.leaveId) || null)} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-60">Accepter</button>
                              <button type="button" disabled={busyId === person.leaveId} onClick={() => void decide(person.leaveId!, "REJECTED")} className="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600 disabled:opacity-60">Refuser</button>
                            </span>
                          )}
                        </li>
                      ))}
                      {extra > 0 && <li><Link to={item.href} className={cn("text-[11px] font-bold hover:underline", tone.link)}>+ {extra} autre{extra > 1 ? "s" : ""}</Link></li>}
                    </ul>
                  )}
                </article>
              );
            })}
            {actions.length > 6 && (
              <button type="button" onClick={() => setShowAll((v) => !v)} className="w-full rounded-xl border border-line bg-white py-2 text-xs font-bold text-brand hover:bg-slate-50">
                {showAll ? "Réduire" : `Voir les ${actions.length} alertes`}
              </button>
            )}
            {inbox && actions.length === 0 && (
              <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-emerald-200 bg-emerald-50 py-10">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100">
                  <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                </div>
                <div className="text-center">
                  <p className="text-sm font-semibold text-emerald-700">Rien n'attend</p>
                  <p className="text-xs text-emerald-600">Salaires, documents et décisions sont à jour.</p>
                </div>
              </div>
            )}
          </div>
        </section>

        {summary && (
          <div className="space-y-4">
            <section className="rounded-[24px] border border-line bg-white p-6">
              <h2 className="font-display text-xl font-bold text-dark">Contrats</h2>
              <p className="mt-0.5 text-xs text-muted">Répartition de l'effectif.</p>
              <div className="mt-5 space-y-3">
                {([
                  ["CDI", summary.contracts.CDI, "bg-orange-500"],
                  ["CIVP", summary.contracts.CIVP, "bg-amber-400"],
                  ["CDD", summary.contracts.CDD, "bg-rose-400"],
                  ["Sans contrat", summary.contracts.none, "bg-slate-300"]
                ] as const).map(([label, count, color]) => (
                  <div key={label}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="font-semibold text-dark">{label}</span>
                      <span className="text-xs text-muted">{count}</span>
                    </div>
                    <Bar percent={summary.headcount ? (count / summary.headcount) * 100 : 0} className={color} />
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-[24px] border border-line bg-white p-6">
              <h2 className="font-display text-xl font-bold text-dark">Ce mois-ci</h2>
              <div className="mt-4 space-y-3 text-sm">
                <p className="flex items-start justify-between gap-3">
                  <span className="text-muted">Prochain jour férié</span>
                  <span className="text-right font-semibold text-dark">
                    {summary.nextHoliday ? `${summary.nextHoliday.label} · ${fr(summary.nextHoliday.day)}` : "Aucun"}
                    {summary.nextHoliday && (
                      <span className={cn("mt-1 block text-[11px]", summary.nextHoliday.paid ? "text-emerald-700" : "text-rose-600")}>
                        {summary.nextHoliday.paid ? "Payé" : "Impayé"}
                      </span>
                    )}
                  </span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="text-muted">Retenues du mois</span>
                  <strong className={cn("text-dark transition", blur)}>{money(summary.payroll.deductions)}</strong>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="text-muted">Signature</span>
                  <strong className={summary.payroll.hasSignature ? "text-emerald-700" : "text-amber-700"}>{summary.payroll.hasSignature ? "Déposée" : "Manquante"}</strong>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="text-muted">Cachet</span>
                  <strong className={summary.payroll.hasStamp ? "text-emerald-700" : "text-amber-700"}>{summary.payroll.hasStamp ? "Déposé" : "Manquant"}</strong>
                </p>
              </div>
            </section>
          </div>
        )}
      </div>

      {approving && (
        <LeaveCoverDialog
          employeeName={`${approving.prenom} ${approving.nom}`.trim()}
          userId={approving.userId}
          startOn={approving.startOn}
          endOn={approving.endOn}
          leaveId={approving.id}
          mode="approve"
          onConfirm={async (plan) => {
            await decideHrLeave(approving.id, "APPROVED", plan);
            setInbox(await fetchHrInbox());
          }}
          onClose={() => setApproving(null)}
        />
      )}
    </main>
  );
}
