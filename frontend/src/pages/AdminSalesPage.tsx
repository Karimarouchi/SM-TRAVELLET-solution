import {
  assignApplicationRdv,
  assignInterviewRdv,
  createRdvAccount,
  fetchAssignmentBoard,
  fetchPublicCountries,
  fetchRdvAssignments,
  fetchRdvOrientations,
  fetchRdvStudents,
  fetchRdvUsers,
  fetchUnassignedVisaApplications,
  fetchUserAccess,
  setRdvCountries,
  setUserPermissions,
  sendStaffPasswordReset,
  updateStaffAccount,
  setUserRoles,
  type AssignmentBoard,
  type BoardSales,
  type Country,
  type RdvAssignment,
  type RdvOrientation,
  type RdvStudent,
  type RdvUser,
  type UnassignedVisaApplication
} from "@/lib/auth";
import { SkeletonPage, SkeletonRows } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/ui/user-avatar";
import { BarChart3, GraduationCap, LayoutGrid, List, Mail, MapPinOff, MessagesSquare, Phone, Plane, Plus, ShieldCheck, Trophy, Users, Users2, X, ArrowRightLeft } from "lucide-react";
import { DragEvent, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import AdminAssignment from "@/pages/AdminAssignment";

const RDV_STATUS_META: Record<string, { label: string; color: string }> = {
  READY_TO_APPLY: { label: "Prêt à postuler", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  APPLIED: { label: "Déposée", color: "bg-blue-50 text-blue-700 border-blue-200" },
  WAITING_UNIVERSITY_RESPONSE: { label: "En attente de l'université", color: "bg-amber-50 text-amber-700 border-amber-200" },
  INTERVIEW_REQUIRED: { label: "Entretien demandé", color: "bg-violet-50 text-violet-700 border-violet-200" },
  INTERVIEW_SCHEDULED: { label: "Entretien planifié", color: "bg-violet-50 text-violet-700 border-violet-200" },
  INTERVIEW_COMPLETED: { label: "Entretien terminé", color: "bg-violet-50 text-violet-700 border-violet-200" },
  ACCEPTED: { label: "Accepté", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  REJECTED: { label: "Refusé", color: "bg-red-50 text-red-600 border-red-200" },
  CLOSED: { label: "Clôturé", color: "bg-slate-100 text-slate-500 border-slate-200" },
  POSTPONED: { label: "Reporté", color: "bg-amber-50 text-amber-700 border-amber-200" }
};

// Étudiant suivi seulement via l'entretien d'orientation (colonne « Affectation »).
const ORIENTATION_META: Record<string, { label: string; color: string }> = {
  ORIENTATION: { label: "Entretien d'orientation", color: "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200" },
  ORIENTATION_DONE: { label: "Orientation terminée", color: "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200" }
};

const ADDITIONAL_ROLES = [
  { value: "SALES", label: "Conseiller(ère) commercial(e)" },
  { value: "RDV", label: "Gestionnaire de dossiers" },
  { value: "ADMIN", label: "Administrateur" }
];
const ROLE_LABELS: Record<string, string> = { SALES: "Conseiller(ère) commercial(e)", RDV: "Gestionnaire de dossiers", ADMIN: "Administrateur", STUDENT: "Étudiant" };
const PERMISSIONS = [
  { value: "MANAGE_PROGRAMMES", label: "Gérer les programmes" },
  { value: "MANAGE_COUNTRIES", label: "Gérer les pays, documents et universités" },
  { value: "MANAGE_VISA_DOCUMENTS", label: "Gérer les documents visa par destination" },
  { value: "MANAGE_AVIS", label: "Gérer les avis et témoignages" }
];

/* ─── Modal : rôles additionnels + permissions ─────────────── */
function AccessModal({ userId, name, onClose, onSaved }: { userId: string; name: string; onClose: () => void; onSaved: () => void }) {
  const [baseRole, setBaseRole] = useState("");
  const [roles, setRoles] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [account, setAccount] = useState<{ email: string; editable: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchUserAccess(userId)
      .then((access) => {
        setBaseRole(access.baseRole);
        setRoles(access.roles.filter((r) => r !== access.baseRole));
        setPermissions(access.permissions);
        setAccount({ email: access.email || "", editable: Boolean(access.accountEditable) });
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Erreur."))
      .finally(() => setLoading(false));
  }, [userId]);

  const toggle = (list: string[], setList: (v: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  };

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await setUserRoles(userId, [baseRole, ...roles]);
      await setUserPermissions(userId, permissions);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-dark">Accès de {name}</h3>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-muted hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>

        {loading ? (
          <SkeletonRows rows={4} className="mt-6" />
        ) : (
          <>
            <p className="mt-4 text-[11px] font-bold uppercase tracking-wider text-muted">Rôles additionnels</p>
            <div className="mt-2 space-y-2">
              <label className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-muted">
                <input type="checkbox" checked disabled className="h-4 w-4" /> {ROLE_LABELS[baseRole] || baseRole} <span className="text-[10px] uppercase">(rôle de base)</span>
              </label>
              {ADDITIONAL_ROLES.filter((r) => r.value !== baseRole).map((r) => (
                <label key={r.value} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm">
                  <input type="checkbox" checked={roles.includes(r.value)} onChange={() => toggle(roles, setRoles, r.value)} className="h-4 w-4 accent-brand" />
                  {r.label}
                </label>
              ))}
            </div>

            <p className="mt-5 text-[11px] font-bold uppercase tracking-wider text-muted">Permissions additionnelles</p>
            <div className="mt-2 space-y-2">
              {PERMISSIONS.map((p) => (
                <label key={p.value} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm">
                  <input type="checkbox" checked={permissions.includes(p.value)} onChange={() => toggle(permissions, setPermissions, p.value)} className="h-4 w-4 accent-brand" />
                  {p.label}
                </label>
              ))}
            </div>
            {account?.editable && <StaffAccountSection userId={userId} email={account.email} />}
          </>
        )}

        {error && <p className="mt-3 text-xs text-red-500">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-xs font-bold text-muted">Annuler</button>
          <button type="button" disabled={saving || loading} onClick={save} className="rounded-lg bg-brand px-4 py-2 text-xs font-bold text-white disabled:opacity-60">Enregistrer</button>
        </div>
      </div>
    </div>
  );
}

// Compte de connexion d'un conseiller ou d'un gestionnaire de dossiers : e-mail et mot de passe.
function StaffAccountSection({ userId, email: initialEmail }: { userId: string; email: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [savedEmail, setSavedEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const run = async (kind: string, action: () => Promise<string>) => {
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      setNotice(await action());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="mt-5 border-t border-line pt-4">
      <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Compte de connexion</p>
      <label className="mt-2 block text-xs font-semibold text-mid">E-mail
        <div className="mt-1 flex gap-2">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-line px-3 py-2 text-sm text-dark" />
          <button type="button" disabled={Boolean(busy) || !email.trim() || email.trim().toLowerCase() === savedEmail.toLowerCase()} onClick={() => void run("email", async () => { const access = await updateStaffAccount(userId, { email }); setSavedEmail(access.email || email); setEmail(access.email || email); return "E-mail modifié : il sert maintenant à se connecter."; })} className="shrink-0 rounded-lg bg-brand px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Enregistrer</button>
        </div>
      </label>
      <label className="mt-3 block text-xs font-semibold text-mid">Nouveau mot de passe provisoire
        <div className="mt-1 flex gap-2">
          <input type="text" autoComplete="off" value={password} minLength={8} onChange={(e) => setPassword(e.target.value)} placeholder="8 caractères minimum" className="min-w-0 flex-1 rounded-lg border border-line px-3 py-2 text-sm text-dark" />
          <button type="button" disabled={Boolean(busy) || password.length < 8} onClick={() => void run("password", async () => { await updateStaffAccount(userId, { password }); setPassword(""); return "Mot de passe défini. Transmettez-le : il devra le changer à sa prochaine connexion."; })} className="shrink-0 rounded-lg bg-brand px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Définir</button>
        </div>
      </label>
      <button type="button" disabled={Boolean(busy)} onClick={() => void run("reset", async () => { const sent = await sendStaffPasswordReset(userId); return `E-mail de réinitialisation envoyé à ${sent.email}.`; })} className="mt-3 text-xs font-bold text-brand hover:underline disabled:opacity-50">
        Ou envoyer un e-mail pour qu'il choisisse lui-même son mot de passe
      </button>
      {notice && <p role="status" className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">{notice}</p>}
      {error && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}

/* ─── Modal : nouveau compte RDV ───────────────────────────── */
function NewRdvModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ prenom: "", nom: "", email: "", password: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await createRdvAccount(form);
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-dark">Nouveau compte Gestionnaire de dossiers</h3>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-muted hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-4 space-y-3">
          <input type="text" placeholder="Prénom" value={form.prenom} onChange={(e) => setForm({ ...form, prenom: e.target.value })} className="w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm" />
          <input type="text" placeholder="Nom" value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} className="w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm" />
          <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm" />
          <input type="password" placeholder="Mot de passe (8 caractères min.)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm" />
        </div>
        {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-xs font-bold text-muted">Annuler</button>
          <button type="button" disabled={saving} onClick={save} className="rounded-lg bg-brand px-4 py-2 text-xs font-bold text-white disabled:opacity-60">Créer le compte</button>
        </div>
      </div>
    </div>
  );
}

/* ─── Statistiques de performance de l'équipe sales ─────────── */
function SalesStats({ sales }: { sales: BoardSales[] }) {
  const active = sales.filter((s) => s.isActive);
  const totalStudents = sales.reduce((sum, s) => sum + s.students.length, 0);
  const totalCompleted = sales.reduce((sum, s) => sum + s.students.filter((st) => st.onboardingCompleted).length, 0);
  const avgLoad = active.length ? Math.round((totalStudents / active.length) * 10) / 10 : 0;
  const topSales = [...sales].sort((a, b) => b.students.filter((st) => st.onboardingCompleted).length - a.students.filter((st) => st.onboardingCompleted).length)[0];
  const topCompleted = topSales ? topSales.students.filter((st) => st.onboardingCompleted).length : 0;

  const stats = [
    {
      key: "total",
      label: "Étudiants gérés",
      value: totalStudents,
      hint: `Par ${active.length} conseiller(ère) commercial(e)${active.length > 1 ? "s" : ""} actif${active.length > 1 ? "s" : ""}`,
      icon: Users,
      color: "from-violet-500 to-purple-600"
    },
    {
      key: "completed",
      label: "Dossiers complets",
      value: totalCompleted,
      hint: totalStudents ? `${Math.round((totalCompleted / totalStudents) * 100)}% de l'ensemble` : "Aucun étudiant",
      icon: GraduationCap,
      color: "from-emerald-500 to-teal-600"
    },
    {
      key: "load",
      label: "Charge moyenne",
      value: avgLoad,
      hint: "Étudiants par conseiller(ère) commercial(e) actif",
      icon: Users2,
      color: "from-sky-500 to-blue-600"
    },
    {
      key: "top",
      label: "Meilleur conseiller(ère) commercial(e)",
      value: topSales ? `${topSales.prenom} ${topSales.nom}` : "—",
      hint: topSales ? `${topCompleted} dossier${topCompleted > 1 ? "s" : ""} complet${topCompleted > 1 ? "s" : ""}` : "Aucune donnée",
      icon: Trophy,
      color: "from-amber-500 to-orange-600",
      isText: true
    }
  ];

  return (
    <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {stats.map((stat) => (
        <div key={stat.key} className="min-w-0 rounded-[20px] border border-line bg-white p-4 sm:p-5">
          <div className={cn("flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br text-white", stat.color)}>
            <stat.icon className="h-4 w-4" />
          </div>
          <p className={cn("mt-3 font-display font-extrabold text-dark", stat.isText ? "truncate text-lg" : "text-2xl")}>
            {stat.value}
          </p>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted sm:text-xs">{stat.label}</p>
          <p className="mt-1 text-[11px] text-brand">{stat.hint}</p>
        </div>
      ))}
    </div>
  );
}

/* ─── Onglet : Conseillers(ères) commerciaux(ales) (stats + liste + attribution) ────── */
function SalesTab({ board, onOpenAccess, onChanged }: { board: AssignmentBoard | null; onOpenAccess: (id: string, name: string) => void; onChanged: () => void }) {
  const sales = board?.sales || [];
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  return (
    <div className="mt-5">
      <SalesStats sales={sales} />

      <div className="mt-6 flex items-center justify-between">
        <h2 className="font-display text-lg font-bold text-dark">Liste des conseillers(ères) commerciaux(ales)</h2>
        <div className="flex items-center gap-1 rounded-xl border border-line bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setViewMode("cards")}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
              viewMode === "cards" ? "bg-brand text-white shadow" : "text-muted hover:text-dark"
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" /> Cartes
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
              viewMode === "table" ? "bg-brand text-white shadow" : "text-muted hover:text-dark"
            )}
          >
            <List className="h-3.5 w-3.5" /> Tableau
          </button>
        </div>
      </div>

      {!sales.length ? (
        <p className="mt-4 rounded-[20px] border border-dashed border-line bg-white p-8 text-sm text-muted">
          Aucun conseiller(ère) commercial(e) pour l'instant.
        </p>
      ) : viewMode === "cards" ? (
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sales.map((item) => {
            const completedCount = item.students.filter((s) => s.onboardingCompleted).length;
            return (
              <article key={item.id} className={cn("min-w-0 rounded-[20px] border bg-white p-4 sm:p-5", item.isActive ? "border-line" : "border-dashed border-slate-300 opacity-80")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-base font-bold">{item.prenom} {item.nom}</h3>
                    <p className="text-xs text-muted">{!item.jobTitle || item.jobTitle.toLowerCase() === "conseiller" ? "Conseiller(ère) commercial(e)" : item.jobTitle}</p>
                  </div>
                  <span className={cn("rounded-full px-2.5 py-1 text-[10px] font-bold uppercase", item.isActive ? "bg-brand-light text-brand" : "bg-slate-100 text-muted")}>
                    {item.isActive ? "Actif" : "Inactif"}
                  </span>
                </div>
                <p className="mt-3 flex items-center gap-2 text-xs text-mid"><Mail className="h-3.5 w-3.5 shrink-0 text-brand" /> <span className="min-w-0 truncate">{item.email}</span></p>
                <p className="mt-1.5 flex items-center gap-2 text-xs text-mid"><Phone className="h-3.5 w-3.5 text-brand" /> {item.phone || "Non renseigné"}</p>
                <p className="mt-1.5 flex items-center gap-2 text-xs text-mid"><Users className="h-3.5 w-3.5 text-brand" /> {item.students.length} étudiant{item.students.length > 1 ? "s" : ""} · {completedCount} complet{completedCount > 1 ? "s" : ""}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenAccess(item.id, `${item.prenom} ${item.nom}`)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand hover:text-white transition"
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> Gérer les accès
                </button>
                <Link
                  to={`/admin/equipe/${item.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-600 hover:text-white"
                >
                  <BarChart3 className="h-3.5 w-3.5" /> Voir stats
                </Link>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-white shadow-sm">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line bg-slate-50">
                <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-muted">Conseiller(ère) commercial(e)</th>
                <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-muted hidden sm:table-cell">Téléphone</th>
                <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-muted">Étudiants</th>
                <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-muted hidden md:table-cell">Statut</th>
                <th className="px-4 py-3 text-right text-[11px] font-bold uppercase tracking-wider text-muted">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {sales.map((item) => {
                const completedCount = item.students.filter((s) => s.onboardingCompleted).length;
                return (
                  <tr key={item.id} className="transition hover:bg-brand/5">
                    <td className="px-4 py-3">
                      <p className="text-xs font-bold text-dark">{item.prenom} {item.nom}</p>
                      <p className="text-[11px] text-muted">{item.email}</p>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell text-xs text-mid">{item.phone || "—"}</td>
                    <td className="px-4 py-3 text-xs text-mid">{item.students.length} · {completedCount} complet{completedCount > 1 ? "s" : ""}</td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", item.isActive ? "bg-brand-light text-brand" : "bg-slate-100 text-muted")}>
                        {item.isActive ? "Actif" : "Inactif"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                      <Link to={`/admin/equipe/${item.id}`} title="Voir stats" className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-600 hover:text-white">
                        <BarChart3 className="h-3.5 w-3.5" /> Stats
                      </Link>
                      <button
                        type="button"
                        onClick={() => onOpenAccess(item.id, `${item.prenom} ${item.nom}`)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand hover:text-white transition"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> Gérer les accès
                      </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Attribution des étudiants, directement ici ─────────────────── */}
      <div className="mt-8">
        <AdminAssignment onChanged={onChanged} />
      </div>
    </div>
  );
}

/* ─── Attribution des dossiers visa : glisser-déposer, exactement comme
   le tableau d'affectation des Conseillers(ères) commerciaux(ales) ─────────────────────────── */
type VisaCardFile = { id: string; studentId: string; studentName: string; countryName: string; universityName: string; status?: string; kind?: "interview" };
type DraggableVisaCard = { studentId: string; studentName: string; files: VisaCardFile[] };

// Glisser-déposer : un entretien d'orientation est marqué « i: », une candidature non.
const fileToken = (file: VisaCardFile) => (file.kind === "interview" ? `i:${file.id}` : file.id);

function orientationFiles(rows: RdvOrientation[]): VisaCardFile[] {
  return rows.map((row) => ({ id: row.id, studentId: row.studentId, studentName: row.studentName, countryName: row.countryName, universityName: "Orientation", status: row.status, kind: "interview" }));
}

// Une carte par étudiant : tous ses dossiers de la colonne, qui se déplacent ensemble.
function studentCards(files: VisaCardFile[]): DraggableVisaCard[] {
  const cards = new Map<string, DraggableVisaCard>();
  for (const file of files) {
    const card = cards.get(file.studentId);
    if (card) card.files.push(file);
    else cards.set(file.studentId, { studentId: file.studentId, studentName: file.studentName, files: [file] });
  }
  return [...cards.values()];
}

// Refusés et clôturés cachés tant que l'étudiant a un autre dossier actif.
function visibleFiles(files: VisaCardFile[]) {
  const active = files.filter((file) => file.status !== "REJECTED" && file.status !== "CLOSED");
  return active.length ? active : files;
}

function RdvStudentCard({ card, onMove }: { card: DraggableVisaCard; onMove: () => void }) {
  function onDragStart(event: DragEvent<HTMLElement>) {
    event.dataTransfer.setData("text/plain", card.files.map(fileToken).join(","));
    event.dataTransfer.effectAllowed = "move";
  }

  return (
    <article
      draggable
      onDragStart={onDragStart}
      className="cursor-grab rounded-2xl border border-line bg-white p-3 shadow-sm transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-lg active:cursor-grabbing"
    >
      <div className="flex items-center gap-2.5">
        <UserAvatar name={card.studentName} size="lg" className="h-8 w-8 text-[11px]" />
        <Link to={`/conseiller/etudiants/${card.studentId}`} draggable={false} className="min-w-0 flex-1 truncate font-display text-sm font-bold text-dark hover:text-brand hover:underline">
          {card.studentName}
        </Link>
      </div>
      <ul className="mt-2 space-y-2">
        {visibleFiles(card.files).map((file) => {
          const meta = file.status ? (RDV_STATUS_META[file.status] || ORIENTATION_META[file.status] || { label: file.status, color: "bg-slate-100 text-slate-500 border-slate-200" }) : null;
          return (
            <li key={fileToken(file)} className="min-w-0">
              <p className="flex items-center gap-1.5 truncate text-[11px] text-muted">
                {file.kind === "interview"
                  ? <><MessagesSquare className="h-3 w-3 shrink-0 text-fuchsia-600" /> Orientation · {file.countryName}</>
                  : <><GraduationCap className="h-3 w-3 shrink-0 text-brand" /> {file.universityName} · {file.countryName}</>}
              </p>
              {meta && (
                <span className={cn("mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold", meta.color)}>
                  {meta.label}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {/* Alternative tactile au glisser-déposer (téléphone/tablette). */}
      <button
        type="button"
        onClick={onMove}
        className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-0.5 text-[10px] font-bold text-brand transition hover:bg-brand hover:text-white lg:hidden"
      >
        <ArrowRightLeft className="h-3 w-3" /> Attribuer
      </button>
    </article>
  );
}

function RdvDropColumn({
  title,
  cards,
  dropId,
  accent,
  inactive,
  droppable,
  headerExtra,
  onDropCard,
  onMoveCard
}: {
  title: string;
  cards: DraggableVisaCard[];
  dropId: string | null;
  accent?: "amber";
  inactive?: boolean;
  droppable: boolean;
  headerExtra?: React.ReactNode;
  onDropCard: (applicationIds: string[], rdvUserId: string) => void;
  onMoveCard: (card: DraggableVisaCard, fromId: string | null) => void;
}) {
  const [over, setOver] = useState(false);

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setOver(false);
    if (!droppable || !dropId) return;
    const applicationIds = event.dataTransfer.getData("text/plain").split(",").filter(Boolean);
    if (applicationIds.length) onDropCard(applicationIds, dropId);
  }

  return (
    <section
      onDragOver={(event) => { if (droppable) { event.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={handleDrop}
      className={cn(
        "flex min-h-[180px] w-full min-w-[260px] sm:min-h-[320px] max-w-[380px] flex-1 basis-[300px] flex-col rounded-[24px] border p-4 shadow-sm transition-all duration-200",
        inactive ? "border-dashed border-slate-300 bg-slate-50 opacity-80" : "border-line bg-white",
        over && "scale-[1.015] border-brand bg-brand-light/40 shadow-xl ring-2 ring-brand/30"
      )}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {accent === "amber" ? (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                <Users className="h-4 w-4" />
              </span>
            ) : (
              <UserAvatar name={title} size="lg" className="h-8 w-8 text-[11px]" />
            )}
            <h3 className="truncate font-display text-sm font-bold text-dark">{title}</h3>
          </div>
          <p className={cn("mt-1 text-xs font-bold", accent === "amber" ? "text-amber-600" : "text-brand")}>
            {cards.length} étudiant{cards.length > 1 ? "s" : ""}
          </p>
        </div>
        {headerExtra}
      </div>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
        {cards.map((card) => (
          <RdvStudentCard key={card.studentId} card={card} onMove={() => onMoveCard(card, dropId)} />
        ))}
        {!cards.length && (
          <p className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-line px-3 py-8 text-center text-xs text-muted">
            {droppable ? "Glissez un dossier ici" : "Aucun dossier"}
          </p>
        )}
      </div>
    </section>
  );
}

function RdvAssignmentBoard({
  rdvUsers,
  studentsByRdv,
  orientationsByRdv,
  onChanged
}: {
  rdvUsers: RdvUser[];
  studentsByRdv: Record<string, RdvStudent[]>;
  orientationsByRdv: Record<string, RdvOrientation[]>;
  onChanged: () => void;
}) {
  const [unassigned, setUnassigned] = useState<UnassignedVisaApplication[]>([]);
  const [error, setError] = useState("");
  const [moveTarget, setMoveTarget] = useState<{ card: DraggableVisaCard; fromId: string | null } | null>(null);

  const loadUnassigned = () => {
    fetchUnassignedVisaApplications().then(setUnassigned).catch(() => setUnassigned([]));
  };

  useEffect(() => { loadUnassigned(); }, []);

  // tokens : id de candidature, ou « i:<id> » pour un entretien d'orientation (l'entretien suit la carte).
  async function onDropCard(tokens: string[], rdvUserId: string) {
    setError("");
    try {
      for (const token of tokens) {
        if (token.startsWith("i:")) await assignInterviewRdv(token.slice(2), rdvUserId);
        else await assignApplicationRdv(token, rdvUserId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Attribution impossible.");
    }
    loadUnassigned();
    onChanged();
  }

  return (
    <div id="attribution-visa" className="mt-8 scroll-mt-28">
      <h2 className="font-display text-2xl font-extrabold">Attribution des dossiers visa</h2>
      <p className="text-sm text-muted">
        <span className="hidden lg:inline">Glissez les dossiers acceptés vers un Gestionnaire de dossiers.</span>
        <span className="lg:hidden">Touchez « Attribuer » sur un dossier pour choisir son Gestionnaire de dossiers.</span>
      </p>

      {error && <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}

      <div className="mt-4 flex flex-wrap gap-4 pb-4">
        <RdvDropColumn
          title="Non attribués"
          accent="amber"
          dropId={null}
          droppable={false}
          cards={studentCards(unassigned)}
          onDropCard={onDropCard}
          onMoveCard={(card, fromId) => setMoveTarget({ card, fromId })}
        />
        {rdvUsers.map((rdv) => (
          <RdvDropColumn
            key={rdv.id}
            title={`${rdv.prenom} ${rdv.nom}`}
            dropId={rdv.id}
            inactive={!rdv.isActive}
            droppable={rdv.isActive}
            cards={studentCards([...(studentsByRdv[rdv.id] || []), ...orientationFiles(orientationsByRdv[rdv.id] || [])])}
            onDropCard={onDropCard}
            onMoveCard={(card, fromId) => setMoveTarget({ card, fromId })}
          />
        ))}
      </div>

      {moveTarget && createPortal(
        <div className="fixed inset-0 z-[10001] flex items-end justify-center bg-dark/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setMoveTarget(null)}>
          <div
            className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white p-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] shadow-2xl sm:rounded-[28px]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold text-dark">Attribuer le dossier de {moveTarget.card.studentName}</h3>
            <p className="mt-1 text-xs text-muted">{visibleFiles(moveTarget.card.files).map((file) => `${file.universityName} · ${file.countryName}`).join(" / ")}</p>
            <div className="mt-4 space-y-2">
              {rdvUsers.filter((r) => r.isActive && r.id !== moveTarget.fromId).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={async () => {
                    const target = moveTarget;
                    setMoveTarget(null);
                    await onDropCard(target.card.files.map(fileToken), r.id);
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-line px-3 py-2.5 text-left transition hover:border-brand hover:bg-brand-light/40"
                >
                  <UserAvatar name={`${r.prenom} ${r.nom}`} size="sm" className="h-8 w-8 text-[10px]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-dark">{r.prenom} {r.nom}</span>
                    <span className="block text-[11px] text-muted">{(studentsByRdv[r.id] || []).length} dossier{(studentsByRdv[r.id] || []).length > 1 ? "s" : ""}</span>
                  </span>
                </button>
              ))}
              {!rdvUsers.some((r) => r.isActive && r.id !== moveTarget.fromId) && (
                <p className="text-sm text-muted">Aucun autre Gestionnaire de dossiers actif.</p>
              )}
            </div>
            <button type="button" onClick={() => setMoveTarget(null)} className="mt-4 w-full rounded-full border border-line py-2.5 text-sm font-bold text-mid">
              Annuler
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

// Dossier d'inscription : l'université n'a pas encore accepté. Dossier visa : elle a accepté, le visa suit.
const isEnrolmentOpen = (file: RdvStudent) => !["ACCEPTED", "REJECTED", "CLOSED", "POSTPONED"].includes(file.status);
const isVisaOpen = (file: RdvStudent) => file.status === "ACCEPTED" && file.visaStatus !== "ACCEPTED" && file.visaStatus !== "REJECTED";

function openFilesLabel(files: RdvStudent[]) {
  const enrolments = files.filter(isEnrolmentOpen).length;
  const visas = files.filter(isVisaOpen).length;
  return `${enrolments} inscription${enrolments > 1 ? "s" : ""} · ${visas} visa${visas > 1 ? "s" : ""} en cours`;
}

// Étapes d'un dossier visa en cours : le visa suit l'acceptation par l'université.
const VISA_STAGES: Array<{ key: string | null; label: string }> = [
  { key: null, label: "Documents en préparation" },
  { key: "PREPARATION", label: "Chez le Gestionnaire de dossiers" },
  { key: "SUBMITTED", label: "Visa déposé" }
];

function StageList({ stages }: { stages: Array<{ label: string; files: RdvStudent[] }> }) {
  const filled = stages.filter((stage) => stage.files.length > 0);
  if (!filled.length) return <p className="mt-3 text-sm text-muted">Aucun dossier en cours.</p>;
  return (
    <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {filled.map((stage) => (
        <div key={stage.label} className="min-w-0">
          <p className="text-xs font-bold text-dark">{stage.label} <span className="font-semibold text-muted">({stage.files.length})</span></p>
          <ul className="mt-1.5 divide-y divide-line/60">
            {stage.files.map((file) => (
              <li key={file.id} className="py-1.5">
                <Link to={`/conseiller/etudiants/${file.studentId}`} className="block truncate text-sm font-semibold text-brand hover:underline">{file.studentName}</Link>
                <span className="block truncate text-[11px] text-muted">{file.universityName} · {file.countryName}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/* ─── Statistiques de l'équipe RDV ──────────────────────────── */
function RdvStats({
  rdvUsers,
  countries,
  assignments,
  studentsByRdv
}: {
  rdvUsers: RdvUser[];
  countries: Country[];
  assignments: RdvAssignment[];
  studentsByRdv: Record<string, RdvStudent[]>;
}) {
  const [openPanel, setOpenPanel] = useState<"enrolment" | "visa" | null>(null);
  // Un dossier confié à un remplaçant apparaît chez les deux gestionnaires : compté une fois.
  const allStudents = [...new Map(Object.values(studentsByRdv).flat().map((file) => [file.id, file])).values()];
  const visaFiles = allStudents.filter((s) => s.status === "ACCEPTED");
  const enrolmentFiles = allStudents.filter((s) => s.status !== "ACCEPTED");
  const enrolmentOpen = enrolmentFiles.filter(isEnrolmentOpen);
  const visaOpen = visaFiles.filter(isVisaOpen);
  const enrolmentStages = Object.entries(RDV_STATUS_META).map(([key, meta]) => ({ label: meta.label, files: enrolmentOpen.filter((s) => s.status === key) }));
  const visaStages = VISA_STAGES.map((stage) => ({ label: stage.label, files: visaOpen.filter((s) => (s.visaStatus || null) === stage.key) }));
  const covered = new Set(assignments.map((a) => a.countryId));
  const uncoveredCountries = countries.filter((c) => c.active && !covered.has(c.id));
  const topRdv = [...rdvUsers].sort((a, b) => (studentsByRdv[b.id]?.length || 0) - (studentsByRdv[a.id]?.length || 0))[0];
  const topCount = topRdv ? (studentsByRdv[topRdv.id]?.length || 0) : 0;

  const stats = [
    {
      key: "enrolment",
      label: "Dossiers d'inscription en cours",
      value: enrolmentOpen.length,
      panel: "enrolment" as const,
      hint: `${enrolmentFiles.length} dossier${enrolmentFiles.length > 1 ? "s" : ""} d'inscription au total`,
      icon: GraduationCap,
      color: "from-violet-500 to-purple-600"
    },
    {
      key: "visa",
      label: "Dossiers visa en cours",
      value: visaOpen.length,
      panel: "visa" as const,
      hint: `${visaFiles.length} dossier${visaFiles.length > 1 ? "s" : ""} visa au total`,
      icon: Plane,
      color: "from-sky-500 to-blue-600"
    },
    {
      key: "top",
      label: "Meilleur Gestionnaire de dossiers",
      value: topRdv ? `${topRdv.prenom} ${topRdv.nom}` : "—",
      hint: topRdv ? `${topCount} dossier${topCount > 1 ? "s" : ""} suivi${topCount > 1 ? "s" : ""}` : "Aucune donnée",
      icon: Trophy,
      color: "from-amber-500 to-orange-600",
      isText: true
    },
    {
      key: "uncovered",
      label: "Pays sans Gestionnaire de dossiers",
      value: uncoveredCountries.length,
      hint: uncoveredCountries.length ? uncoveredCountries.map((c) => c.name).join(", ") : "Toutes les destinations couvertes",
      icon: MapPinOff,
      color: uncoveredCountries.length ? "from-rose-500 to-pink-600" : "from-emerald-500 to-teal-600"
    }
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {stats.map((stat) => {
          const body = (
            <>
              <div className={cn("flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br text-white", stat.color)}>
                <stat.icon className="h-4 w-4" />
              </div>
              <p className={cn("mt-3 font-display font-extrabold text-dark", stat.isText ? "truncate text-lg" : "text-2xl")}>
                {stat.value}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted sm:text-xs">{stat.label}</p>
              <p className="mt-1 truncate text-[11px] text-brand" title={stat.hint}>{stat.hint}</p>
            </>
          );
          const panel = stat.panel;
          if (!panel) return <div key={stat.key} className="min-w-0 rounded-[20px] border border-line bg-white p-4 sm:p-5">{body}</div>;
          return (
            <button
              key={stat.key}
              type="button"
              aria-expanded={openPanel === panel}
              onClick={() => setOpenPanel((current) => (current === panel ? null : panel))}
              className={cn("min-w-0 rounded-[20px] border bg-white p-4 text-left transition hover:border-brand sm:p-5", openPanel === panel ? "border-brand" : "border-line")}
            >
              {body}
            </button>
          );
        })}
      </div>
      {openPanel && (
        <section className="mt-3 rounded-[20px] border border-line bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-base font-bold text-dark">{openPanel === "visa" ? "Dossiers visa en cours" : "Dossiers d'inscription en cours"}</h3>
            <button type="button" onClick={() => setOpenPanel(null)} aria-label="Fermer" className="rounded-full p-1 text-muted hover:text-dark"><X className="h-4 w-4" /></button>
          </div>
          <StageList stages={openPanel === "visa" ? visaStages : enrolmentStages} />
        </section>
      )}
    </>
  );
}

/* ─── Onglet : Gestionnaires de dossiers (RDV) ──────────────────────── */
function RdvTab({ onNewRdv, onOpenAccess }: { onNewRdv: () => void; onOpenAccess: (id: string, name: string) => void }) {
  const [rdvUsers, setRdvUsers] = useState<RdvUser[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [assignments, setAssignments] = useState<RdvAssignment[]>([]);
  const [studentsByRdv, setStudentsByRdv] = useState<Record<string, RdvStudent[]>>({});
  const [orientationsByRdv, setOrientationsByRdv] = useState<Record<string, RdvOrientation[]>>({});
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  const load = async () => {
    try {
      const [users, countryList, assignmentList] = await Promise.all([
        fetchRdvUsers(),
        fetchPublicCountries(),
        fetchRdvAssignments()
      ]);
      setRdvUsers(users);
      setCountries(countryList);
      setAssignments(assignmentList);
      const [entries, orientations] = await Promise.all([
        Promise.all(users.map(async (u) => [u.id, await fetchRdvStudents(u.id).catch(() => [])] as const)),
        Promise.all(users.map(async (u) => [u.id, await fetchRdvOrientations(u.id).catch(() => [])] as const))
      ]);
      setStudentsByRdv(Object.fromEntries(entries));
      setOrientationsByRdv(Object.fromEntries(orientations));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les Gestionnaires de dossiers.");
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => { load(); }, []);

  if (!loaded) return <SkeletonPage className="mt-5" />;

  return (
    <div className="mt-5">
      <RdvStats rdvUsers={rdvUsers} countries={countries} assignments={assignments} studentsByRdv={studentsByRdv} />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold text-dark">Liste des Gestionnaires de dossiers</h2>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-line bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                viewMode === "cards" ? "bg-brand text-white shadow" : "text-muted hover:text-dark"
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Cartes
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                viewMode === "table" ? "bg-brand text-white shadow" : "text-muted hover:text-dark"
              )}
            >
              <List className="h-3.5 w-3.5" /> Tableau
            </button>
          </div>
          <button type="button" onClick={onNewRdv} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white hover:opacity-90">
            <Plus className="h-3.5 w-3.5" /> Nouveau compte Gestionnaire de dossiers
          </button>
        </div>
      </div>

      {!rdvUsers.length ? (
        <p className="mt-4 rounded-2xl border border-dashed border-line bg-white p-8 text-sm text-muted">
          Aucun Gestionnaire de dossiers pour l'instant. Créez un compte dédié, ou accordez le rôle Gestionnaire de dossiers à un conseiller(ère) commercial(e) existant depuis l'onglet Conseillers(ères) commerciaux(ales).
        </p>
      ) : viewMode === "table" ? (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-white shadow-sm">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line bg-slate-50">
                <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-muted">Gestionnaire de dossiers</th>
                <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-muted hidden sm:table-cell">Pays couverts</th>
                <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-muted">Dossiers</th>
                <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-muted hidden md:table-cell">Statut</th>
                <th className="px-4 py-3 text-right text-[11px] font-bold uppercase tracking-wider text-muted">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {rdvUsers.map((rdv) => {
                const covered = assignments.filter((a) => a.rdvUserId === rdv.id).length;
                const students = studentsByRdv[rdv.id] || [];
                return (
                  <tr key={rdv.id} className="transition hover:bg-brand/5">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar name={`${rdv.prenom} ${rdv.nom}`} size="lg" className="h-8 w-8 text-[11px]" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-dark">{rdv.prenom} {rdv.nom}</p>
                          <p className="truncate text-[11px] text-muted">{rdv.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell text-xs text-mid">{covered} pays</td>
                    <td className="px-4 py-3 text-xs text-mid">{openFilesLabel(students)}</td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", rdv.isActive ? "bg-brand-light text-brand" : "bg-slate-100 text-muted")}>
                        {rdv.isActive ? "Actif" : "Inactif"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                      <Link to={`/admin/equipe/${rdv.id}`} title="Voir stats" className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-600 hover:text-white">
                        <BarChart3 className="h-3.5 w-3.5" /> Stats
                      </Link>
                      <button
                        type="button"
                        onClick={() => onOpenAccess(rdv.id, `${rdv.prenom} ${rdv.nom}`)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand hover:text-white transition"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> Gérer les accès
                      </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          {rdvUsers.map((rdv) => {
            const covered = new Set(assignments.filter((a) => a.rdvUserId === rdv.id).map((a) => a.countryId));
            const rdvStudents = studentsByRdv[rdv.id] || [];
            return (
              <article key={rdv.id} className={cn("min-w-0 rounded-[20px] border bg-white p-4 sm:p-5", rdv.isActive ? "border-line" : "border-dashed border-slate-300 opacity-80")}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 max-w-full items-center gap-2.5">
                    <UserAvatar name={`${rdv.prenom} ${rdv.nom}`} size="lg" />
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-bold text-dark">{rdv.prenom} {rdv.nom}</h3>
                      <p className="truncate text-xs text-muted">{rdv.email}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={cn("rounded-full px-2.5 py-1 text-[10px] font-bold uppercase", rdv.isActive ? "bg-brand-light text-brand" : "bg-slate-100 text-muted")}>
                      {rdv.isActive ? "Actif" : "Inactif"}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenAccess(rdv.id, `${rdv.prenom} ${rdv.nom}`)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand/10 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand hover:text-white transition"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> Accès
                    </button>
                    <Link
                      to={`/admin/equipe/${rdv.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-600 hover:text-white"
                    >
                      <BarChart3 className="h-3.5 w-3.5" /> Stats
                    </Link>
                  </div>
                </div>

                <p className="mt-4 text-[11px] font-bold uppercase tracking-wider text-muted">Pays pris en charge</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {countries.filter((c) => c.active).map((c) => {
                    const active = covered.has(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={async () => {
                          const next = new Set(covered);
                          if (active) next.delete(c.id); else next.add(c.id);
                          setError("");
                          try {
                            await setRdvCountries(rdv.id, Array.from(next));
                            load();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Erreur.");
                          }
                        }}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs font-semibold transition",
                          active ? "border-brand bg-brand text-white" : "border-line bg-slate-50 text-muted hover:border-brand hover:text-brand"
                        )}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>

                <p className="mt-3 flex items-center gap-2 text-xs text-mid">
                  <GraduationCap className="h-3.5 w-3.5 text-brand" /> {openFilesLabel(rdvStudents)}
                </p>
              </article>
            );
          })}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-red-500">{error}</p>}

      <RdvAssignmentBoard rdvUsers={rdvUsers} studentsByRdv={studentsByRdv} orientationsByRdv={orientationsByRdv} onChanged={load} />
    </div>
  );
}

// Conseillers(ères) commerciaux(ales) et gestionnaires de dossiers : section de la page Utilisateurs.
// Le Dashboard renvoie ici avec ?tab=rdv&focus=attribution-visa (ou
// ?tab=conseillers&focus=affectation) : on fait défiler jusqu'à la zone à régler.
export function TeamSection({ tab }: { tab: "sales" | "rdv" }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const focus = searchParams.get("focus");
  const [board, setBoard] = useState<AssignmentBoard | null>(null);
  const [error, setError] = useState("");
  const [accessModal, setAccessModal] = useState<{ id: string; name: string } | null>(null);
  const [newRdvModal, setNewRdvModal] = useState(false);
  const [rdvRefreshKey, setRdvRefreshKey] = useState(0);

  function reload() {
    fetchAssignmentBoard()
      .then(setBoard)
      .catch((err) => setError(err instanceof Error ? err.message : "Impossible de charger les sales."));
  }

  useEffect(() => { reload(); }, []);

  // Défilement vers la zone demandée, une fois la page chargée (les zones se
  // dessinent après leurs données), puis l'adresse est nettoyée du « focus ».
  useEffect(() => {
    if (!focus) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      const target = document.getElementById(focus);
      tries += 1;
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        window.clearInterval(timer);
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.delete("focus");
          return next;
        }, { replace: true });
      } else if (tries > 20) {
        window.clearInterval(timer);
      }
    }, 150);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, tab, board]);

  return (
    <>
      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}

      {tab === "sales" && <SalesTab board={board} onOpenAccess={(id, name) => setAccessModal({ id, name })} onChanged={reload} />}
      {tab === "rdv" && <RdvTab key={rdvRefreshKey} onNewRdv={() => setNewRdvModal(true)} onOpenAccess={(id, name) => setAccessModal({ id, name })} />}

      {accessModal && (
        <AccessModal userId={accessModal.id} name={accessModal.name} onClose={() => setAccessModal(null)} onSaved={reload} />
      )}
      {newRdvModal && (
        <NewRdvModal onClose={() => setNewRdvModal(false)} onCreated={() => setRdvRefreshKey((k) => k + 1)} />
      )}
    </>
  );
}

// Ancienne adresse /admin/sales : tout se fait maintenant dans Utilisateurs.
export default function AdminSalesRedirect() {
  const [searchParams] = useSearchParams();
  const tab = searchParams.get("tab");
  if (tab === "commissions") return <Navigate to="/admin/finance?tab=commissions" replace />;
  const next = new URLSearchParams(searchParams);
  next.set("tab", tab === "rdv" ? "rdv" : "conseillers");
  return <Navigate to={`/admin/users?${next.toString()}`} replace />;
}
