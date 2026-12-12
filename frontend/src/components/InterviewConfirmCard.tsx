import { FancySelect } from "@/components/ui/fancy-select";
import { assignInterviewRdv, type StaffInterview } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { CheckCircle2, UserCheck } from "lucide-react";
import { useEffect, useState } from "react";

// Carte du conseiller : dès la fin de l'onboarding, il choisit le Gestionnaire de dossiers (réunion d'orientation).
// Le choix se fait une seule fois : la carte disparaît et cette personne suit l'étudiant jusqu'à la fin.
function Row({ interview, onChanged }: { interview: StaffInterview; onChanged: () => void }) {
  const { t } = useLanguage();
  const [rdvId, setRdvId] = useState(interview.rdvId || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const specialists = interview.options.filter((o) => o.specialist);

  useEffect(() => setRdvId(interview.rdvId || ""), [interview.rdvId]);

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await assignInterviewRdv(interview.id, rdvId);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Action impossible.", "Unable to do that."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <p className="text-sm font-bold text-dark">{t("Pays", "Country")} : {interview.countryName}</p>
      <p className="mt-2 text-xs text-muted">
        {specialists.length
          ? t(`Gestionnaires de dossiers pour ce pays (${interview.countryName}) : ${specialists.map((s) => s.name).join(", ")}.`, `File managers for ${interview.countryName}: ${specialists.map((s) => s.name).join(", ")}.`)
          : t(`Aucun Gestionnaire de dossiers n'est spécialisé sur ce pays (${interview.countryName}) : le moins chargé est proposé.`, `No file manager is specialised in ${interview.countryName}: the least loaded one is proposed.`)}
      </p>
      <div className="mt-3 space-y-3">
        <div>
          <label className="mb-1 block text-[11px] font-bold text-mid">{t("Gestionnaire de dossiers", "File manager")}</label>
          <FancySelect
            value={rdvId}
            onChange={setRdvId}
            options={interview.options.map((o) => ({
              value: o.id,
              label: `${o.name} · ${o.specialist ? t("spécialiste", "specialist") : t("autre", "other")} · ${o.activeLoad} ${t("dossier(s) en cours", "active file(s)")}`
            }))}
            placeholder={t("Aucun Gestionnaire de dossiers disponible", "No file manager available")}
          />
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}
        <div className="flex justify-end">
          <button
            type="button"
            disabled={busy || !rdvId}
            onClick={submit}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> {busy ? "…" : t("Confirmer ce choix", "Confirm this choice")}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function InterviewConfirmCard({ interviews, onChanged }: { interviews: StaffInterview[]; onChanged: () => void }) {
  const { t } = useLanguage();
  const pending = interviews.filter((i) => !i.confirmedAt && i.status !== "COMPLETED");
  if (!pending.length) return null;

  return (
    <section id="choose-rdv" className="scroll-mt-24 rounded-[24px] border border-amber-300 bg-amber-50/60 p-5 shadow-sm sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold text-dark">
        <UserCheck className="h-5 w-5 text-brand" aria-hidden />
        {t("Choisir le Gestionnaire de dossiers", "Choose the file manager")}
      </h2>
      <p className="mt-1 text-xs text-muted">
        {t(
          "Choisissez la personne qui fera la réunion d'orientation (choix des universités) et suivra l'étudiant jusqu'à la fin de son parcours : ce choix se fait une seule fois.",
          "Choose who will hold the orientation meeting (choice of universities) and follow the student until the end of the journey: this choice is made only once."
        )}
      </p>
      <div className="mt-4 space-y-3">
        {pending.map((interview) => (
          <Row key={interview.id} interview={interview} onChanged={onChanged} />
        ))}
      </div>
    </section>
  );
}
