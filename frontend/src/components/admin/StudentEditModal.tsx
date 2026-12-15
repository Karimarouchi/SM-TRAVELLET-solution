import { GOVERNORATES } from "@/lib/governorates";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { fetchIntakes, getSession, updateStudentProfileByStaff, type AuthUser, type StudentProfile } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";

type Props = {
  studentId: string;
  user: AuthUser;
  profile: StudentProfile;
  onClose: () => void;
  onSaved: (user: AuthUser, profile: StudentProfile) => void;
};

// Correction de la fiche étudiant par l'admin, le conseiller ou le Gestionnaire de dossiers (email, identité, coordonnées, projet).
// Le téléphone : seulement l'étudiant lui-même (son espace) ou l'admin.
export default function StudentEditModal({ studentId, user, profile, onClose, onSaved }: Props) {
  const { t } = useLanguage();
  const canEditPhone = getSession()?.user.role === "ADMIN";
  const [form, setForm] = useState({
    prenom: user.prenom || "", nom: user.nom || "", email: user.email || "", dateNaissance: (user.dateNaissance || "").slice(0, 10),
    gender: profile.gender || "", governorate: profile.governorate || "", phone: profile.phone || "", nationality: profile.nationality || "", residenceCountry: profile.residenceCountry || "", city: profile.city || "",
    currentStudyLevel: profile.currentStudyLevel || "", lastDiploma: profile.lastDiploma || "", studyField: profile.studyField || "",
    currentInstitution: profile.currentInstitution || "", targetField: profile.targetField || "", targetIntake: profile.targetIntake || "",
    targetUniversity: profile.targetUniversity || "", annualBudget: profile.annualBudget ? String(Number(profile.annualBudget)) : ""
  });
  const [intakes, setIntakes] = useState<string[]>([]);
  useEffect(() => { fetchIntakes().then(setIntakes).catch(() => setIntakes([])); }, []);
  // Session actuelle conservée dans la liste même si elle est terminée (affichée comme telle).
  const intakeOptions = form.targetIntake && !intakes.includes(form.targetIntake) ? [form.targetIntake, ...intakes] : intakes;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const emailChanged = form.email.trim().toLowerCase() !== (user.email || "").toLowerCase();

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const field = (key: keyof typeof form, label: string, type = "text") => (
    <label className="block text-xs font-semibold text-muted">
      {label}
      <input type={type} value={form[key]} onChange={set(key)} className="mt-1 w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm font-normal text-dark outline-none focus:border-brand" />
    </label>
  );

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      // Le numéro n'est envoyé que par l'admin (les autres ne peuvent pas le changer).
      const { phone, ...rest } = form;
      const next = await updateStudentProfileByStaff(studentId, canEditPhone ? form : rest);
      void phone;
      onSaved(next.user, next.profile);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Modification impossible.", "Unable to save."));
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-dark">{t("Modifier la fiche de l'étudiant", "Edit student file")}</h3>
            <p className="mt-0.5 text-xs text-muted">{t("Corrigez une erreur de saisie : les changements sont appliqués immédiatement.", "Fix a typing mistake: changes apply immediately.")}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("Fermer", "Close")} className="rounded-lg p-1.5 text-muted hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>

        <p className="mt-5 text-[11px] font-bold uppercase tracking-wide text-brand">{t("Identité et connexion", "Identity and login")}</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {field("prenom", t("Prénom", "First name"))}
          {field("nom", t("Nom", "Last name"))}
          {field("email", "Email", "email")}
          {field("dateNaissance", t("Date de naissance", "Date of birth"), "date")}
        </div>
        {emailChanged && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
            {t("L'étudiant se connectera avec ce nouvel email (mot de passe inchangé) et recevra un message de confirmation à cette adresse.", "The student will log in with this new email (password unchanged) and receive a confirmation message at this address.")}
          </p>
        )}

        <p className="mt-5 text-[11px] font-bold uppercase tracking-wide text-brand">{t("Coordonnées", "Contact")}</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-muted">
            {t("Gouvernorat (Tunisie)", "Governorate (Tunisia)")}
            <select value={form.governorate} onChange={(e) => setForm((f) => ({ ...f, governorate: e.target.value }))} className="mt-1 w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm font-normal text-dark outline-none focus:border-brand">
              <option value="">{t("Non renseigné", "Not set")}</option>
              {GOVERNORATES.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-muted">
            {t("Genre", "Gender")}
            <select value={form.gender} onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))} className="mt-1 w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm font-normal text-dark outline-none focus:border-brand">
              <option value="">{t("Non renseigné", "Not set")}</option>
              <option value="MALE">{t("Homme", "Male")}</option>
              <option value="FEMALE">{t("Femme", "Female")}</option>
            </select>
          </label>
          {canEditPhone ? field("phone", t("Téléphone", "Phone")) : (
            <label className="block text-xs font-semibold text-muted">
              {t("Téléphone", "Phone")}
              <input type="text" value={form.phone} readOnly disabled className="mt-1 w-full cursor-not-allowed rounded-lg border border-line bg-slate-100 px-3 py-2 text-sm font-normal text-muted outline-none" />
              <span className="mt-1 block text-[11px] font-normal text-muted">{t("Seul l'étudiant (depuis son espace) ou l'administrateur peut changer le numéro.", "Only the student (from their space) or the administrator can change the number.")}</span>
            </label>
          )}
          {field("city", t("Ville", "City"))}
          {field("nationality", t("Nationalité", "Nationality"))}
          {field("residenceCountry", t("Pays de résidence", "Country of residence"))}
        </div>

        <p className="mt-5 text-[11px] font-bold uppercase tracking-wide text-brand">{t("Parcours et projet", "Background and project")}</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {field("currentStudyLevel", t("Niveau actuel", "Current level"))}
          {field("lastDiploma", t("Dernier diplôme", "Last diploma"))}
          {field("studyField", t("Filière actuelle", "Current field"))}
          {field("currentInstitution", t("Établissement actuel", "Current institution"))}
          {field("targetField", t("Formation visée", "Target program"))}
          <label className="block text-xs font-semibold text-muted">
            {t("Session de départ", "Departure intake")}
            <select value={form.targetIntake} onChange={(e) => setForm((f) => ({ ...f, targetIntake: e.target.value }))} className="mt-1 w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm font-normal text-dark outline-none focus:border-brand">
              <option value="">{t("— Non renseignée —", "— Not set —")}</option>
              {intakeOptions.map((label) => (
                <option key={label} value={label}>{intakes.includes(label) ? label : `${label} (${t("terminée", "ended")})`}</option>
              ))}
            </select>
          </label>
          {field("targetUniversity", t("Université visée", "Target university"))}
          {field("annualBudget", t("Budget annuel (€)", "Annual budget (€)"), "number")}
        </div>

        {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-line px-4 py-2 text-sm font-semibold text-dark hover:bg-slate-50">{t("Annuler", "Cancel")}</button>
          <button type="button" disabled={busy} onClick={save} className="rounded-xl bg-brand px-5 py-2 text-sm font-bold text-white hover:bg-brand-dark disabled:opacity-60">
            {busy ? t("Enregistrement…", "Saving…") : t("Enregistrer", "Save")}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
