import { FancySelect } from "@/components/ui/fancy-select";
import { fetchIntakes, updateStudentProfileByStaff, type StudentProfile } from "@/lib/auth";
import { useEffect, useState } from "react";

// Session de départ (rentrée) : affichée sur la fiche et modifiable par le staff.
// Réutilise la liste des 4 prochaines sessions (/api/intakes) et l'édition staff existante.
export default function StudentIntakeForm({
  studentId,
  profile,
  onSaved
}: {
  studentId: string;
  profile: StudentProfile;
  onSaved: (profile: StudentProfile) => void;
}) {
  const [intakes, setIntakes] = useState<string[]>([]);
  const [value, setValue] = useState(profile.targetIntake || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetchIntakes().then(setIntakes).catch(() => setIntakes([]));
  }, []);

  useEffect(() => {
    setValue(profile.targetIntake || "");
  }, [profile.targetIntake]);

  // La session actuelle peut être « terminée » (hors des 4 prochaines) : on la garde dans la liste.
  const options = profile.targetIntake && !intakes.includes(profile.targetIntake)
    ? [profile.targetIntake, ...intakes]
    : intakes;

  const save = async () => {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const next = await updateStudentProfileByStaff(studentId, { targetIntake: value });
      onSaved(next.profile);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Modification impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="col-span-2 rounded-2xl border border-line bg-slate-50 p-3">
      <p className="text-sm font-semibold text-dark">Changer la session de départ</p>
      <p className="mt-1 text-[11px] leading-relaxed text-muted">Une des 4 prochaines rentrées (février ou septembre).</p>
      <div className="mt-3">
        <FancySelect
          value={value}
          onChange={(next) => {
            setValue(next);
            setSaved(false);
          }}
          options={options.map((label) => ({ value: label, label }))}
          placeholder="Choisir la session"
        />
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {saved && <p className="mt-2 text-xs font-semibold text-emerald-600">Session mise à jour.</p>}
      <button type="button" disabled={busy || !value || value === (profile.targetIntake || "")} onClick={save} className="mt-3 rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">
        {busy ? "Enregistrement…" : "Enregistrer la session"}
      </button>
    </div>
  );
}
