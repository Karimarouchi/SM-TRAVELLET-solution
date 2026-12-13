import {
  confirmStudentImport,
  deleteStudentImport,
  fetchStudentImports,
  previewStudentImport,
  type StudentImportBatch,
  type StudentImportPreview,
  type StudentImportRow
} from "@/lib/auth";
import { downloadCsv, readSpreadsheet } from "@/lib/spreadsheet";
import { cn } from "@/lib/utils";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Trash2, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// Import des anciens étudiants (années passées) depuis un fichier Excel : uniquement pour des
// statistiques complètes. Ni compte, ni conseiller, ni gestionnaire, ni alerte.

const COLUMNS: { key: keyof Omit<StudentImportRow, "line">; label: string; names: string[]; example: [string, string] }[] = [
  { key: "nom", label: "Nom", names: ["nom", "nom de famille", "last name"], example: ["Ben Salah", "Trabelsi"] },
  { key: "prenom", label: "Prénom", names: ["prenom", "first name"], example: ["Amine", "Sarra"] },
  { key: "region", label: "Région", names: ["region", "gouvernorat"], example: ["Sfax", "Tunis"] },
  { key: "genre", label: "Genre", names: ["genre", "sexe", "gender"], example: ["Homme", "Femme"] },
  { key: "universite", label: "Université", names: ["universite", "university", "universite d'accueil"], example: ["University of Debrecen", "Università di Padova"] },
  { key: "pays", label: "Pays", names: ["pays", "pays de l'universite", "country", "destination"], example: ["Hongrie", "Italie"] },
  { key: "visa", label: "Visa", names: ["visa", "visa accepte", "visa obtenu"], example: ["Oui", "Non"] },
  { key: "annee", label: "Année", names: ["annee", "year"], example: ["2024", "2023"] }
];

const norm = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/\s+/g, " ");

// Première ligne non vide = en-têtes ; chaque colonne est reconnue par son nom (ordre libre).
function toRows(table: string[][]): StudentImportRow[] {
  const headerIndex = table.findIndex((row) => row.some((cell) => cell.trim()));
  if (headerIndex < 0) throw new Error("Le fichier est vide.");
  const header = table[headerIndex].map(norm);
  const position = Object.fromEntries(COLUMNS.map((column) => [column.key, header.findIndex((cell) => column.names.includes(cell))]));
  const missing = COLUMNS.filter((column) => position[column.key] < 0).map((column) => column.label);
  if (missing.length) {
    throw new Error(`Colonne${missing.length > 1 ? "s" : ""} introuvable${missing.length > 1 ? "s" : ""} : ${missing.join(", ")}. La première ligne doit contenir : ${COLUMNS.map((c) => c.label).join(", ")}.`);
  }
  return table.slice(headerIndex + 1).flatMap((cells, offset) => {
    if (!cells.some((cell) => cell.trim())) return [];
    const row = { line: headerIndex + offset + 2 } as StudentImportRow;
    for (const column of COLUMNS) row[column.key] = (cells[position[column.key]] || "").trim();
    return [row];
  });
}

function downloadTemplate() {
  downloadCsv("modele-anciens-etudiants.csv", [COLUMNS.map((c) => c.label), COLUMNS.map((c) => c.example[0]), COLUMNS.map((c) => c.example[1])]);
}

const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });

export default function StudentImportModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<StudentImportRow[]>([]);
  const [preview, setPreview] = useState<StudentImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [batches, setBatches] = useState<StudentImportBatch[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<StudentImportBatch | null>(null);

  const loadBatches = () => fetchStudentImports().then(setBatches).catch(() => setBatches([]));
  useEffect(() => { loadBatches(); }, []);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError("");
    setDone("");
    setPreview(null);
    setFileName(file.name);
    setBusy(true);
    try {
      const parsed = toRows(await readSpreadsheet(file));
      if (!parsed.length) throw new Error("Aucun étudiant dans ce fichier (seulement la ligne d'en-têtes).");
      setRows(parsed);
      setPreview(await previewStudentImport(parsed));
    } catch (err) {
      setRows([]);
      setError(err instanceof Error ? err.message : "Lecture du fichier impossible.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function onConfirm() {
    setBusy(true);
    setError("");
    try {
      const result = await confirmStudentImport(rows, fileName);
      setDone(`${result.imported} ancien${result.imported > 1 ? "s" : ""} étudiant${result.imported > 1 ? "s" : ""} importé${result.imported > 1 ? "s" : ""}${result.duplicates ? ` · ${result.duplicates} doublon${result.duplicates > 1 ? "s" : ""} ignoré${result.duplicates > 1 ? "s" : ""}` : ""}${result.newUniversities ? ` · ${result.newUniversities} université${result.newUniversities > 1 ? "s" : ""} ajoutée${result.newUniversities > 1 ? "s" : ""}` : ""}.`);
      setPreview(null);
      setRows([]);
      loadBatches();
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function onDeleteBatch(batch: StudentImportBatch) {
    setBusy(true);
    setError("");
    try {
      const result = await deleteStudentImport(batch.id);
      setConfirmDelete(null);
      setDone(`Import annulé : ${result.removed} étudiant${result.removed > 1 ? "s" : ""} supprimé${result.removed > 1 ? "s" : ""}.`);
      loadBatches();
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Annulation impossible.");
    } finally {
      setBusy(false);
    }
  }

  const summary = preview?.summary;
  // Erreurs d'abord, puis doublons, puis lignes correctes.
  const order = { error: 0, duplicate: 1, ok: 2 } as const;
  const shownRows = preview ? [...preview.rows].sort((a, b) => order[a.status] - order[b.status] || a.line - b.line) : [];

  return createPortal(
    <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/60 p-3" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" role="dialog" aria-modal="true" aria-labelledby="student-import-title">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="student-import-title" className="font-display text-lg font-bold text-dark">Importer d'anciens étudiants</h3>
            <p className="mt-0.5 max-w-2xl text-xs text-muted">
              Les étudiants des années passées, pour que les statistiques soient complètes (Dashboard, taux université et visa, réussite par université).
              Ils apparaissent dans la liste avec leur année. Ils n'ont pas de compte, ni conseiller, ni gestionnaire, et ne créent aucune alerte.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fermer" className="rounded-lg p-1.5 text-muted hover:bg-slate-100 disabled:opacity-40"><X className="h-4 w-4" /></button>
        </div>

        {/* ── 1. Le fichier ── */}
        <div className="mt-5 rounded-2xl border border-line bg-slate-50 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-brand">Le fichier Excel</p>
          <p className="mt-1 text-xs text-mid">
            Une ligne par étudiant, avec ces colonnes en première ligne (dans n'importe quel ordre) :
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {COLUMNS.map((column) => (
              <span key={column.key} className="rounded-full border border-line bg-white px-2.5 py-0.5 text-[11px] font-bold text-dark">{column.label}</span>
            ))}
          </div>
          <ul className="mt-2 space-y-0.5 text-[11px] text-muted">
            <li>· <strong className="text-mid">Visa</strong> : Oui (visa obtenu) ou Non (visa refusé). Tous sont acceptés par l'université.</li>
            <li>· <strong className="text-mid">Année</strong> : l'année de l'étudiant (ex. 2024), pour que les statistiques de cette année soient justes.</li>
            <li>· <strong className="text-mid">Pays</strong> : pays de l'université, parmi ceux de la plateforme. Une université inconnue est ajoutée automatiquement (non conventionnée, invisible pour les étudiants).</li>
            <li>· <strong className="text-mid">Région</strong> : un gouvernorat tunisien. Région et genre peuvent rester vides.</li>
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white shadow transition hover:bg-brand-dark disabled:opacity-50">
              {busy && !preview ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Choisir le fichier Excel
            </button>
            <button type="button" onClick={downloadTemplate} className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-xs font-bold text-mid transition hover:border-brand hover:text-brand">
              <Download className="h-3.5 w-3.5" /> Télécharger le modèle
            </button>
            {fileName && <span className="inline-flex items-center gap-1 text-xs text-muted"><FileSpreadsheet className="h-3.5 w-3.5" /> {fileName}</span>}
            <input ref={inputRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
        </div>

        {error && <p className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}</p>}
        {done && <p role="status" className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {done}</p>}

        {/* ── 2. Aperçu ── */}
        {summary && preview && (
          <div className="mt-5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-brand">Aperçu avant import</p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="À importer" value={summary.ok} tone="ok" hint={`${summary.visaAccepted} visa obtenu · ${summary.visaRejected} refusé`} />
              <Stat label="En erreur" value={summary.errors} tone={summary.errors ? "error" : "muted"} hint={summary.errors ? "à corriger dans le fichier" : "aucune"} />
              <Stat label="Doublons ignorés" value={summary.duplicates} tone="muted" hint="déjà importés ou en double" />
              <Stat label="Universités ajoutées" value={summary.newUniversities.length} tone="muted" hint="inconnues de la plateforme" />
            </div>
            {summary.newUniversities.length > 0 && (
              <p className="mt-2 text-[11px] text-muted">
                Nouvelles universités (non conventionnées) : {summary.newUniversities.map((u) => `${u.name} · ${u.country}`).join(" ; ")}
              </p>
            )}

            <div className="mt-3 max-h-[320px] overflow-auto rounded-xl border border-line">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50">
                  <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-muted">
                    <th className="px-3 py-2">Ligne</th>
                    <th className="px-3 py-2">Étudiant</th>
                    <th className="px-3 py-2">Université · Pays</th>
                    <th className="px-3 py-2">Visa</th>
                    <th className="px-3 py-2">Année</th>
                    <th className="px-3 py-2">Résultat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {shownRows.map((row) => (
                    <tr key={row.line} className={cn(row.status === "error" && "bg-red-50/60", row.status === "duplicate" && "bg-slate-50 text-muted")}>
                      <td className="px-3 py-1.5 text-muted">{row.line}</td>
                      <td className="px-3 py-1.5 font-semibold text-dark">{row.prenom} {row.nom}<span className="block text-[10px] font-normal text-muted">{[row.genre, row.region].filter(Boolean).join(" · ")}</span></td>
                      <td className="px-3 py-1.5">{row.universite}{row.pays ? ` · ${row.pays}` : ""}{row.newUniversity && row.status === "ok" && <span className="ml-1 text-[10px] font-bold text-brand">(nouvelle)</span>}</td>
                      <td className="px-3 py-1.5">{row.visa}</td>
                      <td className="px-3 py-1.5">{row.annee}</td>
                      <td className="px-3 py-1.5">
                        {row.status === "ok" ? <span className="font-bold text-emerald-700">OK</span> : <span className={cn("font-semibold", row.status === "error" ? "text-red-600" : "text-muted")}>{row.message}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              {summary.errors > 0 && <p className="mr-auto text-xs font-semibold text-red-600">Corrigez les lignes en erreur dans le fichier, puis choisissez-le à nouveau.</p>}
              <button type="button" onClick={() => { setPreview(null); setRows([]); setFileName(""); }} disabled={busy} className="rounded-xl border border-line px-4 py-2 text-xs font-bold text-mid hover:bg-slate-50 disabled:opacity-50">Annuler</button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={busy || summary.errors > 0 || summary.ok === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white shadow transition hover:bg-brand-dark disabled:opacity-40"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Importer {summary.ok} étudiant{summary.ok > 1 ? "s" : ""}
              </button>
            </div>
          </div>
        )}

        {/* ── 3. Imports précédents ── */}
        {batches.length > 0 && (
          <div className="mt-6 border-t border-line pt-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-brand">Imports précédents</p>
            <ul className="mt-2 divide-y divide-line/60 rounded-xl border border-line">
              {batches.map((batch) => (
                <li key={batch.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                  <span className="min-w-0">
                    <span className="font-bold text-dark">{batch.students} étudiant{batch.students > 1 ? "s" : ""}</span>
                    {batch.years.length > 0 && <span className="text-mid"> · {batch.years.join(", ")}</span>}
                    <span className="block text-[11px] text-muted">{batch.fileName || "Fichier"} · le {dateLabel(batch.createdAt)}{batch.createdByName ? ` par ${batch.createdByName}` : ""}</span>
                  </span>
                  {confirmDelete?.id === batch.id ? (
                    <span className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-red-600">Supprimer ces {batch.students} étudiants ?</span>
                      <button type="button" onClick={() => onDeleteBatch(batch)} disabled={busy} className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-50">Oui, annuler l'import</button>
                      <button type="button" onClick={() => setConfirmDelete(null)} disabled={busy} className="rounded-lg border border-line px-2.5 py-1 text-[11px] font-bold text-mid">Non</button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setConfirmDelete(batch)} disabled={busy} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 transition hover:bg-red-100 hover:text-red-600 disabled:opacity-50">
                      <Trash2 className="h-3 w-3" /> Annuler cet import
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: number; hint: string; tone: "ok" | "error" | "muted" }) {
  return (
    <div className={cn("rounded-xl border px-3 py-2", tone === "ok" ? "border-emerald-200 bg-emerald-50" : tone === "error" ? "border-red-200 bg-red-50" : "border-line bg-white")}>
      <p className={cn("font-display text-xl font-extrabold", tone === "ok" ? "text-emerald-700" : tone === "error" ? "text-red-600" : "text-dark")}>{value}</p>
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="text-[10px] text-muted">{hint}</p>
    </div>
  );
}
