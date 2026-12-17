import { getSession, fetchMyCommissions, type CommissionEarning, type CommissionStage } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight, Coins, Eye, EyeOff } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

export const STAGE_LABELS_FR: Record<CommissionStage, string> = {
  CODE_CLAIMED: "Étudiant inscrit via un code",
  DOCUMENTS_VALIDATED: "Documents du dossier validés",
  APPLIED: "Candidature déposée",
  ACCEPTED: "Candidature acceptée",
  VISA_DOCUMENTS_VALIDATED: "Documents visa validés",
  VISA_SUBMITTED: "Prise de rendez-vous visa",
  VISA_ACCEPTED: "Visa accepté"
};

// Commissions d'un responsable RDV : par inscription (candidature déposée, acceptée)
// ou par visa (dossier déposé, visa accepté).
export const RDV_INSCRIPTION_STAGES: CommissionStage[] = ["APPLIED", "ACCEPTED"];
export const RDV_VISA_STAGES: CommissionStage[] = ["VISA_SUBMITTED", "VISA_ACCEPTED"];

export const MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Mois de paie ("2026-12") d'une date : le cycle va du 26 à 00:00 au 25 à 23:59 (heure de Tunis) et se paie le 26.
export function cycleOf(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit" }).format(date).split("-").map(Number);
  let [year, month] = parts;
  if (parts[2] >= 26) { month += 1; if (month > 12) { month = 1; year += 1; } }
  return `${year}-${String(month).padStart(2, "0")}`;
}
export function shiftCycle(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Carte « Mes commissions », réutilisée par l'espace Sales et par les deux
// pages du RDV. `stages` limite la carte à un type de commission : chaque page
// n'affiche que les gains qui la concernent.
export default function MyCommissionsCard({ title, stages }: { title?: string; stages?: CommissionStage[] }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const goToPage = () => navigate(getSession()?.user?.role === "RDV" ? "/rdv/commissions" : "/conseiller/commissions");
  const [all, setAll] = useState<CommissionEarning[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Montants floutés par défaut : personne à côté de l'écran ne les lit.
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    fetchMyCommissions()
      .then((data) => setAll(data.earnings))
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  // Se re-floute tout seul après 20 secondes.
  useEffect(() => {
    if (!revealed) return;
    const timer = window.setTimeout(() => setRevealed(false), 20_000);
    return () => window.clearTimeout(timer);
  }, [revealed]);

  const currentCycle = useMemo(() => cycleOf(new Date()), []);
  const [cycle, setCycle] = useState(currentCycle);
  const earnings = useMemo(() => (stages ? all.filter((e) => stages.includes(e.stage)) : all).filter((e) => (e.cycle || cycleOf(new Date(e.earnedAt))) === cycle), [all, stages, cycle]);
  const total = useMemo(() => earnings.reduce((sum, e) => sum + e.amountDinar, 0), [earnings]);
  const received = useMemo(() => earnings.filter((e) => e.paidAt).reduce((sum, e) => sum + e.amountDinar, 0), [earnings]);
  const toReceive = total - received;

  if (!loaded) return null;

  const [cy, cm] = cycle.split("-").map(Number);
  const monthName = `${MONTHS_FR[cm - 1]} ${cy}`;
  const monthNameEn = `${MONTHS_EN[cm - 1]} ${cy}`;
  const prevCycle = shiftCycle(cycle, -1);
  const nextCycle = shiftCycle(cycle, 1);
  const periodLabel = `${t("du 26", "from 26")} ${t(MONTHS_FR[(cm + 10) % 12], MONTHS_EN[(cm + 10) % 12])} ${t("au 25", "to 25")} ${t(MONTHS_FR[cm - 1], MONTHS_EN[cm - 1])}`;

  const blur = revealed ? "" : "select-none blur-[8px] group-hover/amount:select-auto group-hover/amount:blur-0";
  const label = revealed ? t("Masquer les montants", "Hide amounts") : t("Afficher les montants", "Show amounts");

  return (
    <section className="rounded-[20px] border border-brand/20 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <button type="button" onClick={goToPage} title={t("Voir le détail de mes commissions", "See my commissions in detail")} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <Coins className="h-5 w-5" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block font-display text-base font-semibold leading-tight text-dark">{title || t("Mes commissions", "My commissions")}</span>
            <span className="mt-0.5 block text-xs text-muted">
              {earnings.length} {t(`gain${earnings.length !== 1 ? "s" : ""} enregistré${earnings.length !== 1 ? "s" : ""}`, `earning${earnings.length !== 1 ? "s" : ""} recorded`)}
            </span>
          </span>
        </button>
        <span className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            aria-label={label}
            title={label}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line text-mid transition hover:border-brand hover:text-brand"
          >
            {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={goToPage}
            aria-label={t("Voir le détail", "See details")}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-slate-50 hover:text-brand"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </span>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-2 py-1.5">
        <button type="button" onClick={() => setCycle(prevCycle)} aria-label={t("Mois précédent", "Previous month")} className="inline-flex h-7 w-7 items-center justify-center rounded-full text-mid hover:bg-white hover:text-brand">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        <span className="text-center">
          <span className="block text-sm font-semibold text-dark">{t(monthName, monthNameEn).replace(/^./, (c) => c.toUpperCase())}{cycle === currentCycle ? ` · ${t("en cours", "current")}` : ""}</span>
          <span className="block text-[10px] text-muted">{periodLabel} · {t("payé le 26", "paid on the 26th")}</span>
        </span>
        <button type="button" disabled={cycle >= currentCycle} onClick={() => setCycle(nextCycle)} aria-label={t("Mois suivant", "Next month")} className="inline-flex h-7 w-7 items-center justify-center rounded-full text-mid hover:bg-white hover:text-brand disabled:opacity-30">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {/* Le montant a sa propre ligne : il ne peut plus passer sous le titre. */}
      <div className="group/amount">
      <p aria-hidden={!revealed} className={cn("mt-3 whitespace-nowrap font-display text-3xl font-semibold leading-none tabular-nums text-dark transition-[filter]", blur)}>
        {total.toFixed(2)} <span className="text-lg">DT</span>
      </p>
      <p className={cn("mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-medium tabular-nums transition-[filter]", blur)}>
        <span className="text-amber-700">{t("À recevoir", "To receive")} : {toReceive.toFixed(2)} DT</span>
        <span className="text-emerald-700">{t("Déjà reçu", "Received")} : {received.toFixed(2)} DT</span>
      </p>
      </div>

      <button type="button" onClick={goToPage} className="mt-4 text-left text-xs font-semibold text-brand hover:underline">
        {t("Voir toutes mes commissions et signaler un problème →", "See all my commissions and report an issue →")}
      </button>
    </section>
  );
}
