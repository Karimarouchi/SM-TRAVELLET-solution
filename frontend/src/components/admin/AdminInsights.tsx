import StageStudentsDrawer, { type StageDrawerData } from "@/components/StageStudentsDrawer";
import { fetchAdminInsights, fetchFinanceExercise, fetchIndicatorList, fetchUniversityStudents, fetchUniversitySuccess, type AdminInsights, type FinanceExercise, type UniversitySuccess } from "@/lib/auth";
import { SkeletonStats } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  ArrowDownRight,
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  CalendarClock,
  ChevronRight,
  Clock,
  Coins,
  Eye,
  EyeOff,
  GraduationCap,
  MapPin,
  Plane,
  Search,
  Timer,
  UserPlus,
  Wallet,
  X
} from "lucide-react";
import { FancySelect } from "@/components/ui/fancy-select";
import { animate, motion, useInView } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";

// ── Briques d'animation ──────────────────────────────────────────────────────

// Compteur qui monte jusqu'à sa valeur quand la carte apparaît à l'écran.
function CountUp({ value, decimals = 0, suffix = "" }: { value: number; decimals?: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, value, { duration: 1.1, ease: "easeOut", onUpdate: (v) => setShown(v) });
    return () => controls.stop();
  }, [inView, value]);

  return <span ref={ref}>{shown.toFixed(decimals)}{suffix}</span>;
}

// Anneau de progression : le trait se dessine à l'apparition.
function Ring({ percent, color, children }: { percent: number | null; color: string; children?: ReactNode }) {
  const size = 92;
  const stroke = 9;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const value = Math.max(0, Math.min(100, percent ?? 0));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-slate-100" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          whileInView={{ strokeDashoffset: circumference * (1 - value / 100) }}
          viewport={{ once: true }}
          transition={{ duration: 1.2, ease: "easeOut" }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

// Barre horizontale qui s'étire à l'apparition.
function Bar({ percent, className }: { percent: number; className?: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
      <motion.div
        className={cn("h-full rounded-full", className)}
        initial={{ width: 0 }}
        whileInView={{ width: `${Math.max(2, Math.min(100, percent))}%` }}
        viewport={{ once: true }}
        transition={{ duration: 0.9, ease: "easeOut" }}
      />
    </div>
  );
}

function Delta({ current, previous, suffix = "", blur = "" }: { current: number; previous: number; suffix?: string; blur?: string }) {
  if (previous === 0 && current === 0) return <span className="text-[11px] text-muted">= période précédente</span>;
  const diff = current - previous;
  const up = diff >= 0;
  const text = previous === 0 ? `+${current}${suffix} (nouveau)` : `${up ? "+" : ""}${Math.round((diff / previous) * 100)}%`;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-[11px] font-bold", up ? "text-emerald-600" : "text-rose-500")}>
      {up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
      <span className={cn("transition", previous === 0 && blur)}>{text}</span>
    </span>
  );
}

function Card({ icon: Icon, title, tone, children, delay = 0, className, onOpen, hint }: { icon: typeof Clock; title: string; tone: string; children: ReactNode; delay?: number; className?: string; onOpen?: () => void; hint?: string }) {
  // Carte cliquable : les boutons et liens à l'intérieur gardent leur propre action.
  const interactive = onOpen
    ? {
        role: "button" as const,
        tabIndex: 0,
        title: hint || "Voir le détail",
        onClick: (e: React.MouseEvent) => {
          if ((e.target as HTMLElement).closest("a,button")) return;
          onOpen();
        },
        onKeyDown: (e: React.KeyboardEvent) => {
          if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); onOpen(); }
        }
      }
    : {};
  return (
    <motion.article
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.45, delay, ease: "easeOut" }}
      whileHover={{ y: -3 }}
      {...interactive}
      className={cn("min-w-0 rounded-[24px] border border-line bg-white p-5 shadow-sm transition-shadow hover:shadow-lg", onOpen && "cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand", className)}
    >
      <div className="flex items-center gap-2.5">
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", tone)}>
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <h3 className="min-w-0 truncate text-[11px] font-bold uppercase tracking-wide text-muted">{title}</h3>
      </div>
      <div className="mt-4">{children}</div>
    </motion.article>
  );
}

const money = (value: number, currency: string) =>
  `${value.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} ${currency === "EUR" ? "€" : currency === "TND" ? "DT" : currency}`;

// Étudiants arrivés au bout par université (université et visa acceptés), filtrés par année.
function UniversitySuccessCard() {
  const [year, setYear] = useState<number | null>(null);
  const [data, setData] = useState<UniversitySuccess | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchUniversitySuccess(year)
      .then((next) => {
        setData(next);
        setError("");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Statistique indisponible."));
  }, [year]);

  const [tab, setTab] = useState<"all" | "conv" | "non">("all");
  const [countryId, setCountryId] = useState("");
  const [gender, setGender] = useState<"" | "MALE" | "FEMALE" | "NONE">("");
  const [search, setSearch] = useState("");
  const [drawer, setDrawer] = useState<StageDrawerData | null>(null);
  const openUniversity = async (row: { id: string; name: string; countryName: string }) => {
    try {
      const list = await fetchUniversityStudents(row.id, year);
      const genderLabel = { MALE: "Homme", FEMALE: "Femme", "": "" } as const;
      setDrawer({
        title: row.name,
        hint: `${row.countryName} · université et visa acceptés`,
        tone: "bg-emerald-100 text-emerald-600",
        icon: GraduationCap,
        items: list.map((s) => ({ key: s.id, studentId: s.id, name: s.name, line: s.fieldOfStudy || row.countryName, country: row.countryName, detail: [genderLabel[s.gender], s.visaDecisionAt ? `visa le ${new Date(s.visaDecisionAt).toLocaleDateString("fr-FR")}` : ""].filter(Boolean).join(" · "), badge: "Visa accepté", badgeTone: "bg-emerald-100 text-emerald-700" })),
        profilePath: (id) => `/conseiller/etudiants/${id}`
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Liste indisponible.");
    }
  };

  // Une ligne par université : les comptes par genre sont additionnés après filtrage.
  const raw = data?.universities || [];
  const countries = [...new Map(raw.map((r) => [r.countryId, r.countryName])).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr"));
  const q = search.trim().toLowerCase();
  const filteredRaw = raw.filter((r) =>
    (!countryId || r.countryId === countryId) &&
    (!gender || (gender === "NONE" ? r.gender === "" : r.gender === gender)) &&
    (!q || r.name.toLowerCase().includes(q))
  );
  const merged = new Map<string, { id: string; name: string; countryName: string; conventionnee: boolean; total: number }>();
  for (const r of filteredRaw) {
    const row = merged.get(r.id) || { id: r.id, name: r.name, countryName: r.countryName, conventionnee: r.conventionnee, total: 0 };
    row.total += r.total;
    merged.set(r.id, row);
  }
  const allRows = [...merged.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "fr"));
  const count = (list: typeof allRows) => list.reduce((sum, row) => sum + row.total, 0);
  const rows = tab === "conv" ? allRows.filter((r) => r.conventionnee) : tab === "non" ? allRows.filter((r) => !r.conventionnee) : allRows;
  const total = count(rows);
  const top = rows[0]?.total || 0;
  const convTotal = count(rows.filter((r) => r.conventionnee));
  const summary = [
    { label: rows.length > 1 ? "universités" : "université", value: String(rows.length) },
    { label: "pays", value: String(new Set(rows.map((r) => r.countryName)).size) },
    { label: "conventionnées", value: total > 0 ? `${Math.round((convTotal / total) * 100)}%` : "–" }
  ];
  const filtersActive = Boolean(countryId || gender || q || tab !== "all");
  const resetFilters = () => { setTab("all"); setCountryId(""); setGender(""); setSearch(""); };
  const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  const rankTone = (i: number) => i === 0 ? "bg-amber-100 text-amber-700 ring-1 ring-amber-200" : i === 1 ? "bg-slate-200 text-slate-700" : i === 2 ? "bg-orange-100 text-orange-700" : "bg-slate-100 text-slate-500";

  return (
    <Card icon={GraduationCap} title="Étudiants acceptés par université" tone="bg-emerald-100 text-emerald-600" delay={0.2} className="col-span-full">
      {/* En-tête : total, chiffres clés, année */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 px-5 py-3 text-white shadow-md shadow-emerald-500/20">
            <p className="font-display text-3xl font-extrabold leading-none"><CountUp value={total} /></p>
            <p className="mt-1 text-[11px] font-semibold text-white/90">étudiant{total > 1 ? "s" : ""} partis</p>
          </div>
          <p className="max-w-[170px] text-xs leading-snug text-muted">avec l'université <strong className="text-dark">et</strong> le visa acceptés</p>
          <div className="flex flex-wrap gap-2">
            {summary.map((s) => (
              <div key={s.label} className="min-w-[84px] rounded-xl border border-line bg-slate-50/70 px-3 py-2">
                <p className="font-display text-lg font-extrabold leading-none text-dark">{s.value}</p>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-muted">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="w-full sm:w-48">
          <p className="mb-1 text-[11px] font-bold text-muted">Année du visa</p>
          <FancySelect
            value={year === null ? "" : String(year)}
            onChange={(v) => setYear(v ? Number(v) : null)}
            options={[{ value: "", label: "Toutes les années" }, ...(data?.years || []).map((y) => ({ value: String(y), label: String(y) }))]}
          />
        </div>
      </div>

      {/* Filtres */}
      <div className="mt-5 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-slate-50/60 p-2">
        <div className="inline-flex max-w-full overflow-x-auto rounded-xl bg-white p-1 shadow-sm ring-1 ring-line">
          {([["all", "Toutes", count(allRows)], ["conv", "Conventionnées", count(allRows.filter((r) => r.conventionnee))], ["non", "Non conventionnées", count(allRows.filter((r) => !r.conventionnee))]] as const).map(([key, label, n]) => (
            <button key={key} type="button" onClick={() => setTab(key)} className={cn("shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition", tab === key ? "bg-brand text-white shadow-sm" : "text-mid hover:bg-brand-light hover:text-brand")}>
              {label} <span className={cn("ml-0.5 rounded-full px-1.5 py-0.5 text-[10px]", tab === key ? "bg-white/20 text-white" : "bg-slate-100 text-muted")}>{n}</span>
            </button>
          ))}
        </div>
        <FancySelect
          className="w-full sm:w-44"
          value={countryId}
          onChange={setCountryId}
          options={[{ value: "", label: "Tous les pays" }, ...countries.map(([id, name]) => ({ value: id, label: name }))]}
        />
        <FancySelect
          className="w-full sm:w-44"
          value={gender}
          onChange={(v) => setGender(v as typeof gender)}
          options={[{ value: "", label: "Tous les genres" }, { value: "MALE", label: "Hommes" }, { value: "FEMALE", label: "Femmes" }, { value: "NONE", label: "Non renseigné" }]}
        />
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une université…"
            aria-label="Rechercher une université"
            className="w-full rounded-xl border border-line bg-white py-2.5 pl-9 pr-3 text-sm text-dark outline-none transition placeholder:text-muted hover:border-brand/50 focus:border-brand focus:shadow-[0_0_0_4px_rgba(109,40,217,0.12)]"
          />
        </div>
        {filtersActive && (
          <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1 rounded-xl px-3 py-2.5 text-xs font-bold text-muted transition hover:bg-white hover:text-brand">
            <X className="h-3.5 w-3.5" /> Réinitialiser
          </button>
        )}
      </div>

      {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}
      {!error && data && rows.length === 0 && (
        <div className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-line py-8 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-400"><GraduationCap className="h-5 w-5" /></span>
          <p className="mt-2 text-sm font-semibold text-dark">Aucun étudiant ne correspond à ces filtres</p>
          {filtersActive && <button type="button" onClick={resetFilters} className="mt-1 text-xs font-bold text-brand hover:underline">Réinitialiser les filtres</button>}
        </div>
      )}

      {/* Classement */}
      {rows.length > 0 && (
        <ol className="mt-4 grid gap-3 md:grid-cols-2">
          {rows.map((row, i) => {
            const share = total > 0 ? Math.round((row.total / total) * 100) : 0;
            return (
              <li key={row.id} className="min-w-0">
                <button type="button" onClick={() => void openUniversity(row)} title="Voir la liste des étudiants" className="group flex w-full min-w-0 items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500">
                  <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold", rankTone(i))}>{i + 1}</span>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-50 to-teal-100 font-display text-sm font-extrabold text-emerald-700">{initials(row.name)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="min-w-0 max-w-full truncate text-sm font-bold text-dark" title={row.name}>{row.name}</span>
                      <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold", row.conventionnee ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "bg-slate-100 text-slate-600")}>
                        {row.conventionnee && <BadgeCheck className="h-3 w-3" />}
                        {row.conventionnee ? "Conventionnée" : "Non conventionnée"}
                      </span>
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted"><MapPin className="h-3 w-3" aria-hidden />{row.countryName}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="min-w-0 flex-1"><Bar percent={top > 0 ? (row.total / top) * 100 : 0} className="bg-gradient-to-r from-emerald-400 to-teal-500" /></div>
                      <span className="shrink-0 text-[10px] font-bold text-emerald-700">{share}%</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-display text-xl font-extrabold leading-none text-dark">{row.total}</p>
                    <p className="mt-1 text-[10px] font-semibold text-muted">étudiant{row.total > 1 ? "s" : ""}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-500" aria-hidden />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <StageStudentsDrawer data={drawer} onClose={() => setDrawer(null)} />
    </Card>
  );
}

// ── Section ──────────────────────────────────────────────────────────────────

export default function AdminInsightsSection() {
  const [data, setData] = useState<AdminInsights | null>(null);
  const [exercise, setExercise] = useState<FinanceExercise | null>(null);
  const [error, setError] = useState("");
  // Montants floutés par défaut (comme les commissions) ; re-floutés après 20 s.
  const [revealed, setRevealed] = useState(false);
  const navigate = useNavigate();
  const [drawer, setDrawer] = useState<StageDrawerData | null>(null);
  const toneClass = { success: "bg-emerald-100 text-emerald-700", danger: "bg-red-100 text-red-600", warning: "bg-orange-100 text-orange-600", neutral: "bg-slate-100 text-slate-600" } as const;
  const openList = async (kind: string, icon: StageDrawerData["icon"], tone: string, hint: string) => {
    try {
      const list = await fetchIndicatorList(kind);
      setDrawer({
        title: list.title,
        hint,
        tone,
        icon,
        items: list.items.map((it) => ({ ...it, badgeTone: it.badgeTone ? toneClass[it.badgeTone] : undefined })),
        profilePath: (id) => `/conseiller/etudiants/${id}`
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Liste indisponible.");
    }
  };

  useEffect(() => {
    fetchAdminInsights()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Indicateurs indisponibles."));
    fetchFinanceExercise().then(setExercise).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!revealed) return;
    const timer = window.setTimeout(() => setRevealed(false), 20_000);
    return () => window.clearTimeout(timer);
  }, [revealed]);

  if (error) return <p className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>;
  if (!data) return <SkeletonStats className="mt-6" />;

  const blur = revealed ? "" : "select-none blur-[8px]";
  const eyeLabel = revealed ? "Masquer les montants" : "Afficher les montants";
  const { postponed, acceptance, visa, delays, finances, commissions, newStudents } = data;
  const maxDelay = Math.max(delays.universityDays ?? 0, delays.visaDays ?? 0, 1);

  return (
    <section className="mt-6">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-dark">Indicateurs clés</h2>
          <p className="mt-0.5 text-xs text-muted">Résultats réels : décisions, délais, finances et activité commerciale.</p>
        </div>
        <button
          type="button"
          onClick={() => setRevealed((v) => !v)}
          aria-label={eyeLabel}
          title={eyeLabel}
          className="inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-bold text-mid transition hover:border-brand hover:text-brand"
        >
          {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {revealed ? "Masquer les montants" : "Afficher les montants"}
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Nouveaux étudiants */}
        <Card icon={UserPlus} title="Nouveaux étudiants" tone="bg-violet-100 text-brand" hint="Voir les étudiants inscrits ce mois-ci" onOpen={() => void openList("new-month", UserPlus, "bg-violet-100 text-brand", "inscrits ce mois-ci")}>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="font-display text-4xl font-extrabold leading-none text-dark"><CountUp value={newStudents.thisWeek} /></p>
              <p className="mt-1 text-[11px] text-muted">cette semaine</p>
            </div>
            <Delta current={newStudents.thisWeek} previous={newStudents.lastWeek} />
          </div>
          <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-3">
            <div>
              <p className="font-display text-2xl font-extrabold leading-none text-dark"><CountUp value={newStudents.thisMonth} /></p>
              <p className="mt-1 text-[11px] text-muted">ce mois-ci</p>
            </div>
            <Delta current={newStudents.thisMonth} previous={newStudents.lastMonth} />
          </div>
        </Card>

        {/* Taux d'acceptation */}
        <Card icon={GraduationCap} title="Acceptation universités" tone="bg-emerald-100 text-emerald-600" delay={0.06} hint="Voir les étudiants acceptés" onOpen={() => void openList("uni-accepted", GraduationCap, "bg-emerald-100 text-emerald-600", "acceptés par une université")}>
          <div className="flex items-center gap-4">
            <Ring percent={acceptance.rate} color="#10b981">
              <span className="font-display text-xl font-extrabold text-dark">
                {acceptance.rate === null ? "–" : <CountUp value={acceptance.rate} suffix="%" />}
              </span>
            </Ring>
            <div className="min-w-0 text-xs text-muted">
              <p><strong className="text-emerald-600">{acceptance.accepted}</strong> acceptées</p>
              <p><button type="button" onClick={() => void openList("uni-refused", GraduationCap, "bg-rose-100 text-rose-600", "candidatures refusées")} className="text-left hover:underline"><strong className="text-rose-500">{acceptance.rejected}</strong> refusées</button></p>
              <p className="mt-1 text-[11px]">{acceptance.decided} décision{acceptance.decided > 1 ? "s" : ""}</p>
            </div>
          </div>
          {acceptance.byCountry.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-line pt-3">
              {acceptance.byCountry.slice(0, 4).map((row) => (
                <div key={row.country}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="truncate font-semibold text-dark">{row.country}</span>
                    <span className="shrink-0 text-muted">{row.rate}% · {row.decided}</span>
                  </div>
                  <Bar percent={row.rate ?? 0} className="bg-emerald-500" />
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Taux de visa */}
        <Card icon={Plane} title="Obtention du visa" tone="bg-sky-100 text-sky-600" delay={0.12} hint="Voir les visas obtenus" onOpen={() => void openList("visa-obtained", Plane, "bg-sky-100 text-sky-600", "visas obtenus")}>
          <div className="flex items-center gap-4">
            <Ring percent={visa.rate} color="#0ea5e9">
              <span className="font-display text-xl font-extrabold text-dark">
                {visa.rate === null ? "–" : <CountUp value={visa.rate} suffix="%" />}
              </span>
            </Ring>
            <div className="min-w-0 text-xs text-muted">
              <p><strong className="text-sky-600">{visa.obtained}</strong> obtenus</p>
              <p><button type="button" onClick={() => void openList("visa-refused", Plane, "bg-rose-100 text-rose-600", "visas refusés")} className="text-left hover:underline"><strong className="text-rose-500">{visa.rejected}</strong> refusés</button></p>
              <p className="mt-1 text-[11px]"><button type="button" onClick={() => void openList("visa-pending", Plane, "bg-sky-100 text-sky-600", "en attente de décision")} className="text-left hover:underline">{visa.pending} en attente de décision</button></p>
            </div>
          </div>
        </Card>

        {/* Dossiers reportés */}
        <Card icon={CalendarClock} title="Dossiers reportés" tone="bg-orange-100 text-orange-600" delay={0.18} hint="Voir les dossiers reportés" onOpen={() => void openList("postponed", CalendarClock, "bg-orange-100 text-orange-600", "refus à retenter plus tard")}>
          <p className="font-display text-4xl font-extrabold leading-none text-dark"><CountUp value={postponed.total} /></p>
          <p className="mt-1 text-[11px] text-muted">refus à retenter plus tard</p>
          <div className="mt-4 space-y-2 border-t border-line pt-3 text-xs">
            <p className="flex items-center justify-between">
              <span className="text-muted">Date dans les 30 jours</span>
              <strong className={cn(postponed.due30 > 0 ? "text-orange-600" : "text-dark")}>{postponed.due30}</strong>
            </p>
            <p className="flex items-center justify-between"><span className="text-muted">Candidatures</span><strong className="text-dark">{postponed.application}</strong></p>
            <p className="flex items-center justify-between"><span className="text-muted">Visas</span><strong className="text-dark">{postponed.visa}</strong></p>
          </div>
        </Card>

        {/* Délais moyens */}
        <Card icon={Timer} title="Délais moyens" tone="bg-amber-100 text-amber-600" hint="Voir les dossiers les plus lents" onOpen={() => void openList("slow", Timer, "bg-amber-100 text-amber-600", "en attente depuis le plus longtemps")}>
          <div className="space-y-4">
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-xs font-semibold text-dark">Réponse de l'université</span>
                <span className="font-display text-xl font-extrabold text-dark">
                  {delays.universityDays === null ? "–" : <CountUp value={delays.universityDays} decimals={1} suffix=" j" />}
                </span>
              </div>
              <Bar percent={delays.universityDays === null ? 0 : (delays.universityDays / maxDelay) * 100} className="bg-amber-400" />
            </div>
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-xs font-semibold text-dark">Décision du visa</span>
                <span className="font-display text-xl font-extrabold text-dark">
                  {delays.visaDays === null ? "–" : <CountUp value={delays.visaDays} decimals={1} suffix=" j" />}
                </span>
              </div>
              <Bar percent={delays.visaDays === null ? 0 : (delays.visaDays / maxDelay) * 100} className="bg-sky-400" />
            </div>
            <p className="text-[11px] text-muted">Du dépôt à la décision, sur les dossiers déjà tranchés.</p>
          </div>
        </Card>

        {/* Chiffre d'affaires */}
        <Card icon={Wallet} title="Encaissements" tone="bg-emerald-100 text-emerald-600" delay={0.06} hint="Ouvrir la finance · paiements" onOpen={() => navigate("/admin/finance?tab=paiements")}>
          {finances.perCurrency.length === 0 ? (
            <p className="text-xs text-muted">Aucun paiement enregistré pour l'instant.</p>
          ) : (
            <div className="space-y-4">
              {finances.perCurrency.map((row) => (
                <div key={row.currency}>
                  <div className="flex items-end justify-between gap-2">
                    <p className={cn("font-display text-2xl font-extrabold leading-none text-dark transition", blur)}>{money(row.thisMonth, row.currency)}</p>
                    <Delta current={row.thisMonth} previous={row.lastMonth} blur={blur} />
                  </div>
                  <p className="mt-1 text-[11px] text-muted">encaissés ce mois-ci</p>
                  <p className="mt-2 flex items-center justify-between text-xs">
                    <span className="text-muted">Reste à encaisser</span>
                    <strong className={cn("text-amber-600 transition", blur)}>{money(row.outstanding, row.currency)}</strong>
                  </p>
                </div>
              ))}
              <p className="flex items-center justify-between border-t border-line pt-3 text-xs">
                <span className="flex items-center gap-1.5 text-muted"><Banknote className="h-3.5 w-3.5" /> Visas bloqués par un paiement</span>
                <strong className={cn(finances.visaBlocked > 0 ? "text-rose-500" : "text-dark")}>{finances.visaBlocked}</strong>
              </p>
            </div>
          )}
        </Card>

        <Card icon={Wallet} title={`Résultat ${exercise?.year || new Date().getFullYear()}`} tone="bg-violet-100 text-brand" delay={0.08} hint="Ouvrir la finance · aperçu" onOpen={() => navigate("/admin/finance?tab=apercu")}>
          <p className={cn("font-display text-3xl font-extrabold leading-none transition", (exercise?.result || 0) < 0 ? "text-rose-600" : "text-dark", blur)}>
            {exercise ? money(exercise.result, "TND") : "–"}
          </p>
          <p className="mt-1 text-[11px] text-muted">encaissé moins salaires payés, commissions et charges</p>
          {exercise && (
            <div className="mt-4 space-y-2 border-t border-line pt-3 text-xs">
              <p className="flex items-center justify-between"><span className="text-muted">Encaissé</span><strong className={cn("text-dark transition", blur)}>{money(exercise.collected, "TND")}</strong></p>
              <p className="flex items-center justify-between"><span className="text-muted">Équipe</span><strong className={cn("text-dark transition", blur)}>{money(exercise.personnel, "TND")}</strong></p>
              <p className="flex items-center justify-between"><span className="text-muted">Charges</span><strong className={cn("text-dark transition", blur)}>{money(exercise.fixed + exercise.variable, "TND")}</strong></p>
            </div>
          )}
          <Link to="/admin/finance?tab=charges" className="mt-3 inline-flex text-[11px] font-bold text-brand hover:underline">Gérer les charges →</Link>
        </Card>

        {/* Commissions */}
        <Card icon={Coins} title="Commissions du mois" tone="bg-violet-100 text-brand" delay={0.12} hint="Ouvrir les versements" onOpen={() => navigate("/admin/finance?tab=versements")}>
          <div className="flex items-end justify-between gap-2">
            <p className={cn("font-display text-3xl font-extrabold leading-none text-dark transition", blur)}>{money(commissions.totalThisMonth, "TND")}</p>
            <Delta current={commissions.totalThisMonth} previous={commissions.totalLastMonth} blur={blur} />
          </div>
          <p className="mt-1 text-[11px] text-muted">coût commercial du mois</p>
          {(commissions.dueTotal ?? 0) > 0 && (
            <Link to="/admin/finance?tab=versements" className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700 transition hover:bg-amber-100">
              À verser : <span className={cn("transition", blur)}>{money(commissions.dueTotal ?? 0, "TND")}</span> →
            </Link>
          )}
          <div className="mt-4 space-y-3 border-t border-line pt-3">
            {[
              { label: "Équipe Conseillers(ères) commerciaux(ales)", value: commissions.salesThisMonth, color: "bg-violet-500" },
              { label: "Équipe Gestionnaires de dossiers", value: commissions.rdvThisMonth, color: "bg-sky-500" }
            ].map((row) => (
              <div key={row.label}>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-dark">{row.label}</span>
                  <span className={cn("text-muted transition", blur)}>{money(row.value, "TND")}</span>
                </div>
                <Bar percent={commissions.totalThisMonth > 0 ? (row.value / commissions.totalThisMonth) * 100 : 0} className={row.color} />
              </div>
            ))}
          </div>
        </Card>

        {/* « Acceptés sans gestionnaire de dossiers » n'est pas une carte : c'est une action prioritaire
            (tableau de bord admin), affichée seulement quand au moins un dossier est concerné. */}

        <UniversitySuccessCard />
      </div>
      <StageStudentsDrawer data={drawer} onClose={() => setDrawer(null)} />
    </section>
  );
}
