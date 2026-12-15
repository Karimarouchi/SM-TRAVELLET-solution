import type { StudentOverview } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { STAGE_META } from "@/components/admin/StudentsPipelineBoard";
import { FancySelect } from "@/components/ui/fancy-select";
import { Download, Filter, RotateCcw, X } from "lucide-react";
import { useMemo } from "react";

// Filtres de la page Utilisateurs > Étudiants.
// Pipeline : seulement « gestionnaire de dossier » et « conseiller ». Tableau : tous les autres.

export type PipelineFilters = { rdv: string; sales: string };
export type TableFilters = { destination: string; university: string; convention: string; payment: string; region: string; field: string; age: string; gender: string; rdv: string; sales: string; intake: string; outcome: string };

export const EMPTY_PIPELINE_FILTERS: PipelineFilters = { rdv: "", sales: "" };
export const EMPTY_TABLE_FILTERS: TableFilters = { destination: "", university: "", convention: "", payment: "", region: "", field: "", age: "", gender: "", rdv: "", sales: "", intake: "", outcome: "" };

// Résultat d'un étudiant : il compte dès qu'une de ses candidatures a ce résultat
// (un étudiant refusé par une université et accepté par une autre apparaît dans les deux).
const OUTCOMES: Record<string, { label: string; test: (a: StudentOverview["applications"][number]) => boolean }> = {
  uni_accepted: { label: "Accepté par l'université", test: (a) => a.status === "ACCEPTED" },
  uni_rejected: { label: "Refusé par l'université", test: (a) => a.status === "REJECTED" },
  visa_accepted: { label: "Visa accepté", test: (a) => a.visaStatus === "ACCEPTED" },
  visa_rejected: { label: "Visa refusé", test: (a) => a.visaStatus === "REJECTED" }
};
const hasOutcome = (s: StudentOverview, key: string) => Boolean(OUTCOMES[key]) && s.applications.some(OUTCOMES[key].test);

const AGE_BUCKETS = [
  { id: "16-19", label: "16 – 19 ans", min: 16, max: 19 },
  { id: "20-22", label: "20 – 22 ans", min: 20, max: 22 },
  { id: "23-25", label: "23 – 25 ans", min: 23, max: 25 },
  { id: "26-30", label: "26 – 30 ans", min: 26, max: 30 },
  { id: "31+", label: "31 ans et +", min: 31, max: 200 }
];

function ageOf(birthDate?: string): number | null {
  if (!birthDate) return null;
  const born = new Date(`${birthDate}T12:00:00`);
  if (Number.isNaN(born.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - born.getFullYear();
  if (now.getMonth() < born.getMonth() || (now.getMonth() === born.getMonth() && now.getDate() < born.getDate())) age -= 1;
  return age;
}

const clean = (value?: string | null) => String(value || "").trim();
const destinationsOf = (s: StudentOverview) => Array.from(new Set([...s.applications.map((a) => clean(a.countryName)), ...(s.preferredCountries || []).map(clean)].filter(Boolean)));

export function applyPipelineFilters(list: StudentOverview[], f: PipelineFilters): StudentOverview[] {
  return list.filter(
    (s) =>
      (!f.rdv || s.applications.some((a) => a.rdvId === f.rdv)) &&
      (!f.sales || s.assignedSalesId === f.sales)
  );
}

// Session de départ : une des 4 prochaines, « passée » (ou hors liste) ou « non renseignée ».
const INTAKE_PAST = "__past";
const INTAKE_NONE = "__none";
function intakeBucket(s: StudentOverview, intakes: string[]): string {
  const value = (s.targetIntake || "").trim();
  if (!value) return INTAKE_NONE;
  return intakes.includes(value) ? value : INTAKE_PAST;
}

export function applyTableFilters(list: StudentOverview[], f: TableFilters, intakes: string[] = []): StudentOverview[] {
  const bucket = AGE_BUCKETS.find((b) => b.id === f.age);
  return list.filter((s) => {
    if (f.intake && intakeBucket(s, intakes) !== f.intake) return false;
    if (f.destination && !destinationsOf(s).includes(f.destination)) return false;
    if (f.university && !s.applications.some((a) => a.universityId === f.university)) return false;
    if (f.convention === "yes" && !s.applications.some((a) => a.conventionnee)) return false;
    if (f.convention === "no" && !s.applications.some((a) => a.conventionnee === false)) return false;
    if (f.payment && (s.paymentStatus || "none") !== f.payment) return false;
    if (f.region && clean(s.governorate) !== f.region) return false;
    if (f.field && clean(s.targetField) !== f.field) return false;
    if (f.gender && (s.gender || "") !== f.gender) return false;
    if (f.outcome && !hasOutcome(s, f.outcome)) return false;
    if (f.rdv && !s.applications.some((a) => a.rdvId === f.rdv)) return false;
    if (f.sales && s.assignedSalesId !== f.sales) return false;
    if (bucket) {
      const age = ageOf(s.birthDate);
      if (age === null || age < bucket.min || age > bucket.max) return false;
    }
    return true;
  });
}

type Option = { id: string; label: string; count?: number };

function FilterSelect({ label, icon, value, onChange, options, allLabel }: { label: string; icon: string; value: string; onChange: (next: string) => void; options: Option[]; allLabel: string }) {
  // Même liste déroulante que partout dans l'application (FancySelect), pas la liste native du navigateur.
  return (
    <div className="block min-w-0">
      <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
        <span aria-hidden>{icon}</span> {label}
      </span>
      <FancySelect
        value={value}
        onChange={onChange}
        placeholder={allLabel}
        options={[
          { value: "", label: allLabel },
          ...options.map((option) => ({ value: option.id, label: `${option.label}${option.count !== undefined ? ` (${option.count})` : ""}` }))
        ]}
      />
    </div>
  );
}

// Choix rapide en boutons : plus simple à lire qu'une liste quand il y a peu d'options.
function Segmented({ label, icon, value, onChange, options }: { label: string; icon: string; value: string; onChange: (next: string) => void; options: Option[] }) {
  return (
    <div className="min-w-0">
      <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
        <span aria-hidden>{icon}</span> {label}
      </span>
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
        {options.map((option) => {
          const on = value === option.id;
          return (
            <button
              key={option.id || "all"}
              type="button"
              onClick={() => onChange(option.id)}
              className={cn("rounded-lg px-3 py-1.5 text-xs font-bold transition", on ? "bg-white text-brand shadow-sm" : "text-slate-500 hover:text-slate-800")}
            >
              {option.label}
              {option.count !== undefined && <span className={cn("ml-1.5 text-[10px]", on ? "text-brand/70" : "text-slate-400")}>{option.count}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function counted(values: string[]): Option[] {
  const map = new Map<string, number>();
  for (const value of values) if (value) map.set(value, (map.get(value) || 0) + 1);
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr")).map(([id, count]) => ({ id, label: id, count }));
}

function Header({ title, hint, activeCount, shown, total, onReset, action }: { title: string; hint: string; activeCount: number; shown: number; total: number; onReset: () => void; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand text-white shadow-sm"><Filter className="h-4 w-4" /></span>
        <div>
          <p className="font-display text-[15px] font-extrabold leading-tight text-dark">{title}</p>
          <p className="text-xs text-muted">{hint}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded-full px-3 py-1.5 text-xs font-bold", activeCount > 0 ? "bg-brand/10 text-brand" : "bg-slate-100 text-slate-600")}>
          {activeCount > 0 ? `${shown} résultat${shown > 1 ? "s" : ""} sur ${total}` : `${total} étudiant${total > 1 ? "s" : ""}`}
        </span>
        {activeCount > 0 && (
          <button type="button" onClick={onReset} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600">
            <RotateCcw className="h-3 w-3" /> Effacer les filtres
          </button>
        )}
        {action}
      </div>
    </div>
  );
}

function peopleOptions(students: StudentOverview[]): { rdv: Option[]; sales: Option[] } {
  const rdv = new Map<string, { label: string; ids: Set<string> }>();
  const sales = new Map<string, { label: string; ids: Set<string> }>();
  for (const s of students) {
    if (s.assignedSalesId && s.assignedSalesName) {
      const entry = sales.get(s.assignedSalesId) || { label: s.assignedSalesName, ids: new Set<string>() };
      entry.ids.add(s.id);
      sales.set(s.assignedSalesId, entry);
    }
    for (const app of s.applications) {
      if (!app.rdvId || !app.rdvName) continue;
      const entry = rdv.get(app.rdvId) || { label: app.rdvName, ids: new Set<string>() };
      entry.ids.add(s.id);
      rdv.set(app.rdvId, entry);
    }
  }
  const toOptions = (map: Map<string, { label: string; ids: Set<string> }>): Option[] =>
    [...map.entries()].map(([id, entry]) => ({ id, label: entry.label, count: entry.ids.size })).sort((a, b) => a.label.localeCompare(b.label, "fr"));
  return { rdv: toOptions(rdv), sales: toOptions(sales) };
}

export function PipelineFilterBar({ students, value, onChange, shown }: { students: StudentOverview[]; value: PipelineFilters; onChange: (next: PipelineFilters) => void; shown: number }) {
  const options = useMemo(() => peopleOptions(students), [students]);
  const activeCount = Object.values(value).filter(Boolean).length;
  return (
    <section className="rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-5">
      <Header title="Pipeline" hint="Affichez le pipeline d'une seule personne" activeCount={activeCount} shown={shown} total={students.length} onReset={() => onChange(EMPTY_PIPELINE_FILTERS)} />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <FilterSelect icon="📁" label="Gestionnaire de dossier" allLabel="Tous les gestionnaires" value={value.rdv} onChange={(rdv) => onChange({ ...value, rdv })} options={options.rdv} />
        <FilterSelect icon="🧑‍💼" label="Conseiller(ère) commercial(e)" allLabel="Tous les conseillers" value={value.sales} onChange={(sales) => onChange({ ...value, sales })} options={options.sales} />
      </div>
    </section>
  );
}

const TABLE_LABELS: Record<keyof TableFilters, string> = {
  destination: "Destination", university: "Université", convention: "Convention", payment: "Paiement", region: "Région", field: "Spécialité", age: "Âge", gender: "Sexe", rdv: "Gestionnaire", sales: "Conseiller", intake: "Session", outcome: "Résultat"
};

const PAYMENT_LABEL: Record<string, string> = { none: "Aucun paiement", tranche1: "Tranche 1 payée", full: "Payé en totalité", imported: "Ancien étudiant (importé)" };

// Export Excel (CSV ; avec BOM UTF-8 pour que les accents s'ouvrent bien) de la liste affichée, filtres compris.
function exportStudents(list: StudentOverview[]) {
  const cell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const header = ["Prénom", "Nom", "E-mail", "Téléphone", "Session", "Sexe", "Âge", "Région", "Spécialité", "Destinations", "Universités", "Convention", "Gestionnaire(s) de dossier", "Conseiller", "Étape", "Paiement", "Compte", "Année (ancien étudiant)"];
  const rows = list.map((s) => {
    const age = ageOf(s.birthDate);
    const universities = Array.from(new Set(s.applications.map((a) => a.universityName)));
    const conventions = new Set(s.applications.map((a) => (a.conventionnee ? "Conventionnée" : "Non conventionnée")));
    const rdvs = Array.from(new Set(s.applications.map((a) => a.rdvName).filter(Boolean)));
    return [
      s.prenom, s.nom, s.importedYear ? "" : s.email, s.phone, s.targetIntake || "", s.gender === "MALE" ? "Homme" : s.gender === "FEMALE" ? "Femme" : "", age ?? "", s.governorate || "", s.targetField || "",
      destinationsOf(s).join(" / "), universities.join(" / "), [...conventions].join(" / "), rdvs.join(" / "), s.assignedSalesName || "",
      STAGE_META[s.stage]?.label || s.stage, PAYMENT_LABEL[s.paymentStatus || "none"], s.isActive ? "Actif" : "Bloqué", s.importedYear ? String(s.importedYear) : ""
    ];
  });
  const csv = "\uFEFF" + [header, ...rows].map((row) => row.map(cell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `etudiants-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function TableFilterBar({ students, filtered, value, onChange, intakes = [] }: { students: StudentOverview[]; filtered: StudentOverview[]; value: TableFilters; onChange: (next: TableFilters) => void; intakes?: string[] }) {
  const options = useMemo(() => {
    const people = peopleOptions(students);
    const universities = new Map<string, { label: string; ids: Set<string> }>();
    for (const s of students) {
      for (const app of s.applications) {
        if (!app.universityId) continue;
        const entry = universities.get(app.universityId) || { label: `${app.universityName}${app.countryName ? ` · ${app.countryName}` : ""}`, ids: new Set<string>() };
        entry.ids.add(s.id);
        universities.set(app.universityId, entry);
      }
    }
    return {
      rdv: people.rdv,
      sales: people.sales,
      destination: counted(students.flatMap(destinationsOf)),
      university: [...universities.entries()].map(([id, entry]) => ({ id, label: entry.label, count: entry.ids.size })).sort((a, b) => a.label.localeCompare(b.label, "fr")),
      region: counted(students.map((s) => clean(s.governorate))),
      field: counted(students.map((s) => clean(s.targetField))),
      intake: [
        ...intakes.map((label) => ({ id: label, label, count: students.filter((s) => intakeBucket(s, intakes) === label).length })),
        { id: INTAKE_PAST, label: "Session passée", count: students.filter((s) => intakeBucket(s, intakes) === INTAKE_PAST).length },
        { id: INTAKE_NONE, label: "Non renseignée", count: students.filter((s) => intakeBucket(s, intakes) === INTAKE_NONE).length }
      ],
      age: AGE_BUCKETS.map((b) => ({ id: b.id, label: b.label, count: students.filter((s) => { const a = ageOf(s.birthDate); return a !== null && a >= b.min && a <= b.max; }).length }))
    };
  }, [students, intakes]);

  const activeKeys = (Object.keys(value) as Array<keyof TableFilters>).filter((key) => value[key]);
  const set = (key: keyof TableFilters, next: string) => onChange({ ...value, [key]: next });
  const labelOf = (key: keyof TableFilters): string => {
    const raw = value[key];
    if (key === "convention") return raw === "yes" ? "Conventionnées" : "Non conventionnées";
    if (key === "payment") return PAYMENT_LABEL[raw] || raw;
    if (key === "gender") return raw === "MALE" ? "Hommes" : "Femmes";
    if (key === "outcome") return OUTCOMES[raw]?.label || raw;
    const list = options[key as keyof typeof options] as Option[] | undefined;
    return list?.find((o) => o.id === raw)?.label || raw;
  };
  const countPayment = (id: string) => students.filter((s) => (s.paymentStatus || "none") === id).length;
  const countGender = (id: string) => students.filter((s) => s.gender === id).length;

  return (
    <section className="rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-5">
      <Header
        title="Tableau des étudiants"
        hint="Filtrez, puis exportez exactement la liste affichée"
        activeCount={activeKeys.length}
        shown={filtered.length}
        total={students.length}
        onReset={() => onChange(EMPTY_TABLE_FILTERS)}
        action={
          <button
            type="button"
            onClick={() => exportStudents(filtered)}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> Exporter en Excel ({filtered.length})
          </button>
        }
      />

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <FilterSelect icon="📁" label="Gestionnaire de dossier" allLabel="Tous" value={value.rdv} onChange={(v) => set("rdv", v)} options={options.rdv} />
        <FilterSelect icon="🧑‍💼" label="Conseiller(ère) commercial(e)" allLabel="Tous" value={value.sales} onChange={(v) => set("sales", v)} options={options.sales} />
        <FilterSelect icon="🌍" label="Destination" allLabel="Toutes" value={value.destination} onChange={(v) => set("destination", v)} options={options.destination} />
        <FilterSelect icon="🎓" label="Université" allLabel="Toutes" value={value.university} onChange={(v) => set("university", v)} options={options.university} />
        <FilterSelect icon="📍" label="Région" allLabel="Toutes" value={value.region} onChange={(v) => set("region", v)} options={options.region} />
        <FilterSelect icon="📚" label="Spécialité" allLabel="Toutes" value={value.field} onChange={(v) => set("field", v)} options={options.field} />
        <FilterSelect icon="🗓️" label="Session de départ" allLabel="Toutes" value={value.intake} onChange={(v) => set("intake", v)} options={options.intake} />
        <FilterSelect icon="🎂" label="Âge" allLabel="Tous" value={value.age} onChange={(v) => set("age", v)} options={options.age} />
      </div>

      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-4 border-t border-slate-100 pt-4">
        <Segmented
          icon="💳" label="Paiement" value={value.payment} onChange={(v) => set("payment", v)}
          options={[{ id: "", label: "Tous" }, { id: "none", label: "Aucun", count: countPayment("none") }, { id: "tranche1", label: "Tranche 1", count: countPayment("tranche1") }, { id: "full", label: "Full paid", count: countPayment("full") }, ...(countPayment("imported") ? [{ id: "imported", label: "Anciens étudiants (importés)", count: countPayment("imported") }] : [])]}
        />
        <Segmented
          icon="🏛️" label="Type d'université" value={value.convention} onChange={(v) => set("convention", v)}
          options={[{ id: "", label: "Toutes" }, { id: "yes", label: "Conventionnées" }, { id: "no", label: "Non conventionnées" }]}
        />
        <Segmented
          icon="👤" label="Sexe" value={value.gender} onChange={(v) => set("gender", v)}
          options={[{ id: "", label: "Tous" }, { id: "MALE", label: "Hommes", count: countGender("MALE") }, { id: "FEMALE", label: "Femmes", count: countGender("FEMALE") }]}
        />
        <Segmented
          icon="🏁" label="Résultat" value={value.outcome} onChange={(v) => set("outcome", v)}
          options={[{ id: "", label: "Tous" }, ...Object.entries(OUTCOMES).map(([id, o]) => ({ id, label: o.label, count: students.filter((s) => hasOutcome(s, id)).length }))]}
        />
      </div>

      {activeKeys.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Filtres actifs</span>
          {activeKeys.map((key) => (
            <button key={key} type="button" onClick={() => set(key, "")} className="inline-flex items-center gap-1.5 rounded-full bg-brand/10 px-3 py-1 text-xs font-bold text-brand transition hover:bg-brand/20">
              {TABLE_LABELS[key]} : {labelOf(key)} <X className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
