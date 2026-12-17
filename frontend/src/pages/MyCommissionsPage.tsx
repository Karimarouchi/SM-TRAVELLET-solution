import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, Coins, Eye, EyeOff, Flag, Send } from "lucide-react";
import {
  createCommissionClaim,
  fetchMyCommissionClaims,
  fetchMyCommissionStudents,
  fetchMyCommissions,
  getSession,
  type CommissionClaim,
  type CommissionEarning,
  type CommissionStage
} from "@/lib/auth";
import { cycleOf, MONTHS_EN, MONTHS_FR, shiftCycle, STAGE_LABELS_FR } from "@/components/MyCommissionsCard";
import { SkeletonPage } from "@/components/ui/skeleton";
import { FancySelect } from "@/components/ui/fancy-select";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const ALL_STAGES: CommissionStage[] = ["CODE_CLAIMED", "DOCUMENTS_VALIDATED", "APPLIED", "ACCEPTED", "VISA_DOCUMENTS_VALIDATED", "VISA_SUBMITTED", "VISA_ACCEPTED"];
const SALES_STAGES: CommissionStage[] = ["CODE_CLAIMED", "DOCUMENTS_VALIDATED", "VISA_DOCUMENTS_VALIDATED"];
const RDV_STAGES: CommissionStage[] = ["APPLIED", "ACCEPTED", "VISA_SUBMITTED", "VISA_ACCEPTED"];
const dt = (value: number) => `${value.toFixed(2)} DT`;

const STATUS_STYLE: Record<CommissionClaim["status"], string> = {
  OPEN: "bg-amber-50 text-amber-700",
  RESOLVED: "bg-emerald-50 text-emerald-700",
  REJECTED: "bg-red-50 text-red-600"
};

// Toutes les commissions d'un conseiller ou d'un gestionnaire, mois par mois, avec réclamation.
export default function MyCommissionsPage() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const role = getSession()?.user?.role === "RDV" ? "RDV" : "SALES";
  const home = role === "RDV" ? "/rdv" : "/conseiller";
  const stages = role === "RDV" ? RDV_STAGES : SALES_STAGES;

  const [earnings, setEarnings] = useState<CommissionEarning[] | null>(null);
  const [claims, setClaims] = useState<CommissionClaim[]>([]);
  const [students, setStudents] = useState<{ id: string; name: string }[]>([]);
  const currentCycle = useMemo(() => cycleOf(new Date()), []);
  const [cycle, setCycle] = useState(currentCycle);
  const [revealed, setRevealed] = useState(false);
  const [form, setForm] = useState({ studentId: "", stage: "", earningId: "", message: "" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const loadClaims = () => fetchMyCommissionClaims().then(setClaims).catch(() => undefined);
  useEffect(() => {
    fetchMyCommissions().then((d) => setEarnings(d.earnings)).catch((err) => { setError(err instanceof Error ? err.message : "Chargement impossible."); setEarnings([]); });
    fetchMyCommissionStudents().then(setStudents).catch(() => undefined);
    void loadClaims();
  }, []);

  useEffect(() => {
    if (!revealed) return;
    const timer = window.setTimeout(() => setRevealed(false), 30_000);
    return () => window.clearTimeout(timer);
  }, [revealed]);

  const inCycle = useMemo(() => (earnings || []).filter((e) => (e.cycle || cycleOf(new Date(e.earnedAt))) === cycle), [earnings, cycle]);
  const total = inCycle.reduce((sum, e) => sum + e.amountDinar, 0);
  const received = inCycle.filter((e) => e.paidAt).reduce((sum, e) => sum + e.amountDinar, 0);
  const [cy, cm] = cycle.split("-").map(Number);
  const previousMonth = (cm + 10) % 12;
  const blur = revealed ? "" : "select-none blur-[8px]";

  const claimLine = (e: CommissionEarning) => {
    setForm({ studentId: e.studentId, stage: e.stage, earningId: e.id, message: "" });
    setSent(false);
    document.getElementById("reclamation")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const submit = async () => {
    setSending(true);
    setError("");
    try {
      await createCommissionClaim({ studentId: form.studentId || undefined, earningId: form.earningId || undefined, stage: form.stage || undefined, message: form.message });
      setForm({ studentId: "", stage: "", earningId: "", message: "" });
      setSent(true);
      await loadClaims();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Envoi impossible.", "Unable to send."));
    } finally {
      setSending(false);
    }
  };

  if (!earnings) return <SkeletonPage />;

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 sm:px-6">
      {/* En-tête : violet uni, comme /conseiller, Codes et Archive (audit unslop) */}
      <div className="rounded-[28px] bg-brand-dark p-6 text-white sm:p-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => navigate(home)} className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-white/20">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> {t("Retour", "Back")}
          </button>
          <button type="button" onClick={() => setRevealed((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-white/20">
            {revealed ? <EyeOff className="h-3.5 w-3.5" aria-hidden /> : <Eye className="h-3.5 w-3.5" aria-hidden />} {revealed ? t("Masquer les montants", "Hide amounts") : t("Afficher les montants", "Show amounts")}
          </button>
        </div>
        <h1 className="flex items-center gap-2.5 font-voyage text-3xl font-medium tracking-[-0.01em] sm:text-4xl">
          <Coins className="h-6 w-6 text-violet-200" aria-hidden /> {t("Mes commissions", "My commissions")}
        </h1>
        <p className="mt-2 max-w-lg text-sm text-violet-100/85">{t("Vos commissions mois par mois, versées le 26.", "Your commissions month by month, paid on the 26th.")}</p>
      </div>

      <div className="mt-5 flex items-center justify-between gap-2 rounded-2xl border border-line bg-white px-3 py-2.5">
        <button type="button" onClick={() => setCycle(shiftCycle(cycle, -1))} aria-label={t("Mois précédent", "Previous month")} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-mid hover:bg-slate-50 hover:text-brand">
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <span className="text-center">
          <span className="block font-display text-lg font-semibold text-dark">{t(MONTHS_FR[cm - 1], MONTHS_EN[cm - 1]).replace(/^./, (c) => c.toUpperCase())} {cy}{cycle === currentCycle ? ` · ${t("en cours", "current")}` : ""}</span>
          <span className="block text-xs text-muted">{t("du 26", "from 26")} {t(MONTHS_FR[previousMonth], MONTHS_EN[previousMonth])} {t("au 25", "to 25")} {t(MONTHS_FR[cm - 1], MONTHS_EN[cm - 1])} · {t("payé le 26", "paid on the 26th")}</span>
        </span>
        <button type="button" disabled={cycle >= currentCycle} onClick={() => setCycle(shiftCycle(cycle, 1))} aria-label={t("Mois suivant", "Next month")} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-mid hover:bg-slate-50 hover:text-brand disabled:opacity-30">
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {[
          [t("Total du mois", "Month total"), total, "bg-brand"],
          [t("À recevoir", "To receive"), total - received, "bg-amber-500"],
          [t("Déjà reçu", "Received"), received, "bg-emerald-500"]
        ].map(([label, value, dot]) => (
          <div key={String(label)} className="rounded-2xl border border-line bg-white px-4 py-3">
            <p className="flex items-center gap-2 text-sm text-mid"><span className={cn("h-2 w-2 rounded-full", dot as string)} aria-hidden />{label}</p>
            <p className={cn("mt-1.5 font-display text-2xl font-semibold tabular-nums text-dark transition-[filter]", blur)}>{dt(value as number)}</p>
          </div>
        ))}
      </div>

      <section className="mt-6 overflow-hidden rounded-2xl border border-line bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="bg-slate-50 text-xs font-medium text-muted">
                <th className="px-4 py-2.5">{t("Étudiant", "Student")}</th>
                <th className="px-4 py-2.5">{t("Étape", "Step")}</th>
                <th className="px-4 py-2.5">{t("Gagnée le", "Earned on")}</th>
                <th className="px-4 py-2.5 text-right">{t("Montant", "Amount")}</th>
                <th className="px-4 py-2.5">{t("Statut", "Status")}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {inCycle.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-2.5 font-semibold text-dark">{e.studentName} <span className="font-normal text-muted">· {e.countryName}</span></td>
                  <td className="px-4 py-2.5 text-mid">{STAGE_LABELS_FR[e.stage]}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted">{new Date(e.earnedAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })}</td>
                  <td className={cn("whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums text-dark transition-[filter]", blur)}>{dt(e.amountDinar)}</td>
                  <td className="px-4 py-2.5">
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", e.paidAt ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>
                      {e.paidAt ? `${t("Payée", "Paid")} ${new Date(e.paidAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}` : t("À recevoir", "To receive")}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button type="button" onClick={() => claimLine(e)} className="inline-flex items-center gap-1 text-xs font-semibold text-mid hover:text-brand">
                      <Flag className="h-3.5 w-3.5" aria-hidden /> {t("Un problème ?", "Issue?")}
                    </button>
                  </td>
                </tr>
              ))}
              {!inCycle.length && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">{t("Aucune commission ce mois-ci.", "No commission this month.")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section id="reclamation" className="mt-8 scroll-mt-24 rounded-2xl border border-line bg-white p-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-dark">
          <Flag className="h-5 w-5 text-brand" aria-hidden /> {t("Signaler une commission manquante ou erronée", "Report a missing or wrong commission")}
        </h2>
        <p className="mt-1 text-xs text-muted">{t("Choisissez l'étudiant concerné et expliquez le problème : l'administrateur reçoit une notification et vérifie.", "Pick the student and explain the issue: the administrator is notified and checks.")}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="text-sm font-medium text-mid">
            {t("Étudiant", "Student")}
            <FancySelect
              className="mt-1"
              value={form.studentId}
              onChange={(value) => setForm((f) => ({ ...f, studentId: value, earningId: "" }))}
              placeholder={t("Choisir un étudiant", "Choose a student")}
              options={students.map((s) => ({ value: s.id, label: s.name }))}
            />
          </div>
          <div className="text-sm font-medium text-mid">
            {t("Étape concernée", "Step concerned")} · <span className="font-normal text-muted">{t("facultatif", "optional")}</span>
            <FancySelect
              className="mt-1"
              value={form.stage}
              onChange={(value) => setForm((f) => ({ ...f, stage: value, earningId: "" }))}
              placeholder={t("Toutes les étapes", "Any step")}
              options={[{ value: "", label: t("Toutes les étapes", "Any step") }, ...(stages.length ? stages : ALL_STAGES).map((s) => ({ value: s, label: STAGE_LABELS_FR[s] }))]}
            />
          </div>
        </div>
        <label className="mt-3 block text-sm font-medium text-mid">
          {t("Votre message", "Your message")}
          <textarea value={form.message} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} rows={3} maxLength={1000} placeholder={t("Ex. : candidature déposée le 3 déc., commission absente.", "E.g. application filed on Dec 3, commission missing.")} className="mt-1 w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm font-normal text-dark" />
        </label>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        {sent && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{t("Réclamation envoyée à l'administrateur.", "Claim sent to the administrator.")}</p>}
        <button type="button" disabled={sending || !form.studentId || form.message.trim().length < 5} onClick={submit} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-[background-color,transform] hover:bg-brand-dark active:scale-[0.97] disabled:opacity-50">
          <Send className="h-4 w-4" aria-hidden /> {sending ? t("Envoi…", "Sending…") : t("Envoyer la réclamation", "Send claim")}
        </button>

        {claims.length > 0 && (
          <div className="mt-6 border-t border-line pt-4">
            <p className="text-sm font-medium text-mid">{t("Mes réclamations", "My claims")}</p>
            <ul className="mt-2 space-y-2">
              {claims.map((c) => (
                <li key={c.id} className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-dark">{c.studentName}{c.stageLabel ? ` · ${c.stageLabel}` : ""}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", STATUS_STYLE[c.status])}>
                      {c.status === "OPEN" ? t("En cours", "Open") : c.status === "RESOLVED" ? t("Traitée", "Resolved") : t("Refusée", "Rejected")}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-mid">{c.message}</p>
                  {c.adminNote && <p className="mt-1 text-xs font-semibold text-dark">{t("Réponse", "Reply")} : {c.adminNote}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <p className="mt-6 text-center text-xs text-muted"><Link to={home} className="hover:text-brand hover:underline">{t("Retour à mon espace", "Back to my workspace")}</Link></p>
    </main>
  );
}
