import type { PassportStatus } from "@/lib/passport";
export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3001";

export function mediaUrl(path?: string | null) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("data:")) return path;
  return `${API_URL}${path}`;
}
const SESSION_KEY = "smtravel_session";

export type UserRole = "STUDENT" | "SALES" | "ADMIN" | "RDV";

export type AuthUser = {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  dateNaissance: string;
  role: UserRole;
  roles: UserRole[];
  permissions?: string[];
  onboardingCompleted?: boolean;
  isActive?: boolean;
  emailVerified?: boolean;
  avatarUrl?: string;
  /** Mot de passe provisoire donné par l'admin : à changer avant d'utiliser l'application. */
  mustChangePassword?: boolean;
  // Présent quand l'admin a ouvert ce compte via « Se connecter en tant que ».
  impersonatedBy?: string;
  /** Compte Manager : rôle ADMIN restreint aux pages cochées par l'admin. */
  isManager?: boolean;
  managerPages?: string[];
};

export type AuthSession = {
  token: string;
  user: AuthUser;
  profile?: StudentProfile | null;
};

export type StudentProfile = {
  gender?: "MALE" | "FEMALE" | "";
  governorate?: string;
  phone: string;
  nationality: string;
  residenceCountry: string;
  city: string;
  currentStudyLevel: string;
  lastDiploma: string;
  studyField: string;
  currentInstitution: string;
  diplomaYear: string | number;
  preferredCountries: string[];
  preferredCity: string;
  targetLevel: string;
  targetLevelId?: string;
  targetField: string;
  targetIntake: string;
  targetUniversity: string;
  annualBudget: string;
  fundingMode: string;
  languageLevel: string;
  languageLevelFrench: string;
  languageLevelEnglish: string;
  languageLevelGerman?: string;
  languageLevelItalian?: string;
  languageLevelSpanish?: string;
  languageTest: string;
  languageTestFrench: string;
  languageTestEnglish: string;
  languageTestFrenchOther: string;
  languageTestEnglishOther: string;
  languageTestsExtra?: Record<string, { test: string; other: string }>;
  hasPassport: boolean | null;
  passportNumber: string;
  passportExpiresOn: string;
  passportStatus: PassportStatus;
  visaAlreadyRequested: boolean | null;
  availableDocuments: string;
  onboardingCompleted: boolean;
  assignedSalesId: string | null;
  assignedSalesName?: string;
  assignedSalesEmail?: string | null;
  assignedSalesPhone?: string | null;
  /** Dossier confié à l'utilisateur connecté pendant le congé de ce conseiller(ère) commercial(e). */
  coverOwnerName?: string | null;
  lockedFields: string[];
  dossierStage: string;
  /** Écran de bienvenue de l'espace déjà vu (null = première visite). */
  welcomeSeenAt?: string | null;
};

export type RegisterPayload = {
  nom: string;
  prenom: string;
  email: string;
  dateNaissance: string;
  phone: string;
  password: string;
  passwordConfirm: string;
  salesCode?: string;
};

export const DEMO_ACCOUNT = {
  email: "demo@smtravel.fr",
  password: "Demo2024!"
};

// « Se connecter en tant que » : la session de l'employé ne vit QUE dans l'onglet où l'admin l'a ouverte
// (sessionStorage). La session admin reste dans localStorage : les autres onglets restent sur le compte admin,
// et « Revenir à mon compte admin » / « Déconnexion » dans cet onglet ramènent simplement à l'admin.
const TAB_SESSION_KEY = "smtravel_tab_session";
const TAB_RETURN_KEY = "smtravel_tab_return";
// Ancien fonctionnement (session de l'employé dans localStorage + admin mis de côté) : converti au chargement.
const ADMIN_RETURN_KEY = "smtravel_admin_return";

function readJson<T>(storage: Storage, key: string): T | null {
  try {
    return JSON.parse(storage.getItem(key) || "null");
  } catch {
    return null;
  }
}

(function migrateLegacyImpersonation() {
  try {
    const legacy = readJson<{ session: AuthSession; path: string }>(localStorage, ADMIN_RETURN_KEY);
    const current = readJson<AuthSession>(localStorage, SESSION_KEY);
    if (legacy?.session && current?.user?.impersonatedBy) {
      sessionStorage.setItem(TAB_SESSION_KEY, JSON.stringify(current));
      sessionStorage.setItem(TAB_RETURN_KEY, legacy.path || "/admin");
      localStorage.setItem(SESSION_KEY, JSON.stringify(legacy.session));
    }
    localStorage.removeItem(ADMIN_RETURN_KEY);
  } catch {
    /* stockage indisponible */
  }
})();

export function getSession(): AuthSession | null {
  const base = readJson<AuthSession>(localStorage, SESSION_KEY);
  const tab = readJson<AuthSession>(sessionStorage, TAB_SESSION_KEY);
  if (tab) {
    // L'admin s'est déconnecté (ou a changé de compte) ailleurs : la session « en tant que » se ferme aussi.
    if (!base?.user || !tab.user?.impersonatedBy || tab.user.impersonatedBy !== base.user.id) {
      sessionStorage.removeItem(TAB_SESSION_KEY);
      sessionStorage.removeItem(TAB_RETURN_KEY);
      return base;
    }
    return tab;
  }
  return base;
}

export function setSession(session: AuthSession) {
  if (session.user.impersonatedBy) {
    sessionStorage.setItem(TAB_SESSION_KEY, JSON.stringify(session));
    return;
  }
  sessionStorage.removeItem(TAB_SESSION_KEY);
  sessionStorage.removeItem(TAB_RETURN_KEY);
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  sessionStorage.removeItem(TAB_SESSION_KEY);
  sessionStorage.removeItem(TAB_RETURN_KEY);
  localStorage.removeItem(SESSION_KEY);
}

export async function impersonateStaff(userId: string, returnPath: string) {
  const next = await request<AuthSession>(`/api/admin/users/${userId}/impersonate`, { method: "POST" });
  setSession(next);
  sessionStorage.setItem(TAB_RETURN_KEY, returnPath);
  return next;
}

// Ferme la session « en tant que » de cet onglet ; renvoie la page d'où l'admin était parti, ou null s'il n'y en a pas.
export function endImpersonation(): string | null {
  const wasImpersonating = Boolean(readJson<AuthSession>(sessionStorage, TAB_SESSION_KEY));
  const path = sessionStorage.getItem(TAB_RETURN_KEY);
  sessionStorage.removeItem(TAB_SESSION_KEY);
  sessionStorage.removeItem(TAB_RETURN_KEY);
  if (!wasImpersonating || !getSession()?.user) return null;
  return path || "/admin";
}

export function postLoginPath(session: AuthSession) {
  if (session.user.emailVerified === false) return "/verify-email";
  if (session.user.role === "ADMIN") return "/admin";
  if (session.user.role === "SALES") return "/conseiller";
  if (session.user.role === "STUDENT" && !session.user.onboardingCompleted) {
    return "/onboarding";
  }
  return "/espace";
}

export type BoardStudent = {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  onboardingCompleted: boolean;
  assignedSalesId: string | null;
  residenceCountry: string;
  preferredCountries: string[];
  targetField: string;
  phone: string;
  city: string;
  currentStudyLevel: string;
  avatarUrl?: string;
};

export type BoardSales = {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  phone: string;
  jobTitle: string;
  isActive: boolean;
  studentCount: number;
  students: BoardStudent[];
};

export type AssignmentBoard = {
  autoAssignSales: boolean;
  unassigned: BoardStudent[];
  sales: BoardSales[];
};

export type DashboardKpi = { value: number; hint: string };

export type AdminDashboard = {
  filters: {
    period: string;
    salesId: string;
    destination: string;
    status: string;
    destinations: string[];
    sales: Array<{ id: string; prenom: string; nom: string; isActive: boolean }>;
  };
  kpis: {
    students: DashboardKpi;
    completed: DashboardKpi;
    newcomers: DashboardKpi;
    incomplete: DashboardKpi;
    activeSales: DashboardKpi;
    unassigned: DashboardKpi;
    visasObtainedMonth: DashboardKpi;
    stalledDossiers: DashboardKpi;
  };
  pipeline: Array<{ key: string; label: string; count: number }>;
  funnel: Array<{ key: string; label: string; count: number }>;
  monthlyGrowth: Array<{ month: string; current: number; previous: number }>;
  alerts: Array<{
    id: string;
    studentId: string | null;
    student: string;
    sales: string;
    problem: string;
    sinceDays: number;
    tone: "danger" | "warning" | "success";
    // Page où régler l'alerte et libellé du bouton d'action.
    link?: string;
    actionLabel?: string;
    // Alerte « prioritaire » : peut être reportée ou terminée.
    actionKey?: string;
    signature?: number;
    countdown?: number | null;
  }>;
  destinations: Array<{ name: string; count: number; percent: number }>;
  regionStats: { regions: Array<{ name: string; count: number; percent: number }>; withRegion: number; total: number };
  genderStats: { genders: Array<{ name: string; count: number; percent: number }>; withGender: number; total: number };
  salesPerformance: Array<{
    id: string;
    prenom: string;
    nom: string;
    email: string;
    phone: string;
    isActive: boolean;
    students: number;
    completed: number;
    share: number;
  }>;
  rdvPerformance: Array<{
    id: string;
    prenom: string;
    nom: string;
    email: string;
    isActive: boolean;
    students: number;
    completed: number;
    share: number;
  }>;
  autoAssignSales: boolean;
};

export async function fetchAssignmentBoard() {
  return request<AssignmentBoard>("/api/admin/board");
}

export type PipelineStageKey =
  | "onboarding"
  | "orientation"
  | "in_translation"
  | "registration_blocked"
  | "ready_to_apply"
  | "applied"
  | "waiting_response"
  | "interview"
  | "accepted"
  | "visa_payment_blocked"
  | "visa_preparation"
  | "visa_submitted"
  | "completed"
  | "rejected"
  | "visa_rejected"
  | "postponed"
  | "visa_postponed"
  | "on_hold"
  | "no_application";

export type PipelineStage = { key: PipelineStageKey; label: string };

/** « En attente » : tout le dossier est en pause jusqu'à une date (conseiller, Gestionnaire de dossiers, admin). */
export type StudentHold = {
  id: string;
  untilOn: string;
  reason: string;
  createdAt: string;
  createdByName: string | null;
  createdByRole: string | null;
  endedAt: string | null;
  endKind: "RESUMED" | "EXPIRED" | null;
};
export type StudentHoldState = { active: StudentHold | null; history: StudentHold[] };

export async function fetchStudentHold(studentId: string) {
  return request<StudentHoldState>(`/api/students/${studentId}/hold`);
}

export async function setStudentHold(studentId: string, payload: { untilOn: string; reason: string }) {
  return request<StudentHoldState>(`/api/students/${studentId}/hold`, { method: "PUT", body: JSON.stringify(payload) });
}

export async function resumeStudentHold(studentId: string) {
  return request<StudentHoldState>(`/api/students/${studentId}/hold`, { method: "DELETE" });
}

export async function fetchMyHold() {
  return request<{ untilOn: string } | null>("/api/students/me/hold");
}

export type StudentApplicationSummary = {
  id: string;
  countryName: string;
  universityName: string;
  status: string;
  visaStatus: string | null;
  rdvName: string | null;
  rdvId?: string | null;
  countryId?: string;
  universityId?: string;
  conventionnee?: boolean;
  updatedAt: string | null;
};

export type BlockerReason = { key: string; tone: "danger" | "warning" | "info"; text: string; items?: string[] };
/** Étudiant « sans candidature » : pourquoi (documents manquants / à valider / refusés, vœu absent…). */
export type StudentBlockers = { reasons: BlockerReason[]; documents: { required: number; validated: number } };

export async function fetchApplicationBlockers(studentId: string) {
  return request<StudentBlockers>(`/api/students/${studentId}/application-blockers`);
}

/** Ce dont la pipeline a besoin pour afficher un étudiant (admin, conseiller et Gestionnaire de dossiers). */
export type PipelineStudent = {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  avatarUrl: string;
  isActive: boolean;
  assignedSalesName: string | null;
  stage: PipelineStageKey;
  /** Date de reprise si le dossier est « En attente ». */
  holdUntil?: string | null;
  applications: StudentApplicationSummary[];
};

export type RdvPipelineStudent = PipelineStudent & {
  interview: { id: string; status: "PENDING" | "SCHEDULED" | "COMPLETED"; countryName: string; scheduledAt: string | null } | null;
};

export async function fetchRdvPipeline(rdvUserId?: string) {
  return request<{ students: RdvPipelineStudent[] }>(rdvUserId ? `/api/admin/rdv/${rdvUserId}/pipeline` : "/api/rdv/me/pipeline");
}

export type StudentOverview = {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  dateNaissance: string;
  createdAt: string | null;
  onboardingCompleted: boolean;
  onboardingCompletedAt: string | null;
  assignedSalesId: string | null;
  assignedSalesName: string | null;
  avatarUrl: string;
  residenceCountry: string;
  targetField: string;
  phone: string;
  city: string;
  currentStudyLevel: string;
  preferredCountries: string[];
  // Liste admin : état et date seulement, jamais le numéro.
  passportStatus: PassportStatus;
  passportExpiresOn: string;
  passportMonthsLeft: number | null;
  isActive: boolean;
  dossierStage: string;
  governorate?: string;
  gender?: string;
  birthDate?: string;
  paymentStatus?: "none" | "tranche1" | "full" | "imported";
  targetIntake?: string;
  // Ancien étudiant importé (fichier Excel) : son année. Absent pour un étudiant de la plateforme.
  importedYear?: number | null;
  stage: PipelineStageKey;
  applications: StudentApplicationSummary[];
  blockers?: StudentBlockers | null;
};

// ── Import des anciens étudiants (années passées, pour des statistiques complètes) ──
export type StudentImportRow = { line: number; nom: string; prenom: string; region: string; genre: string; universite: string; pays: string; visa: string; annee: string };
export type StudentImportPreviewRow = StudentImportRow & { status: "ok" | "error" | "duplicate"; message: string; newUniversity: boolean };
export type StudentImportPreview = {
  summary: { total: number; ok: number; errors: number; duplicates: number; visaAccepted: number; visaRejected: number; newUniversities: { country: string; name: string }[] };
  rows: StudentImportPreviewRow[];
};
export type StudentImportBatch = { id: string; fileName: string | null; rowCount: number; students: number; years: number[]; createdAt: string; createdByName: string | null };

export async function previewStudentImport(rows: StudentImportRow[]) {
  return request<StudentImportPreview>("/api/admin/student-imports/preview", { method: "POST", body: JSON.stringify({ rows }) });
}

export async function confirmStudentImport(rows: StudentImportRow[], fileName: string) {
  return request<{ batchId: string; imported: number; duplicates: number; newUniversities: number }>("/api/admin/student-imports", { method: "POST", body: JSON.stringify({ rows, fileName }) });
}

export async function fetchStudentImports() {
  return request<StudentImportBatch[]>("/api/admin/student-imports");
}

export async function deleteStudentImport(id: string) {
  return request<{ removed: number }>(`/api/admin/student-imports/${id}`, { method: "DELETE" });
}

// « Préparer mon départ » (après le visa) : tâches cochées et date de départ.
export type DepartureState = { departureOn: string | null; items: { key: string; done: boolean; doneAt: string | null }[] };
export async function fetchMyDeparture() {
  return request<DepartureState>("/api/students/me/departure");
}
export async function setMyDepartureItem(key: string, done: boolean) {
  return request<DepartureState>(`/api/students/me/departure/items/${encodeURIComponent(key)}`, { method: "PUT", body: JSON.stringify({ done }) });
}
export async function setMyDepartureDate(date: string | null) {
  return request<DepartureState>("/api/students/me/departure/date", { method: "PUT", body: JSON.stringify({ date }) });
}
// Reçu PDF d'un paiement de l'étudiant (ouvert avec sa session, jamais par un lien public).
export const myReceiptPath = (paymentId: string) => `/api/students/me/payments/${paymentId}/receipt`;

// L'étudiant a vu l'écran de bienvenue (une seule fois, tous appareils confondus).
export async function markWelcomeSeen() {
  return request<{ ok: boolean }>("/api/students/me/welcome-seen", { method: "POST" });
}

export async function fetchStudentsOverview() {
  return request<{ stages: PipelineStage[]; intakes?: string[]; students: StudentOverview[] }>("/api/admin/students-overview");
}

export async function setStudentActive(studentId: string, isActive: boolean) {
  return request<{ id: string; isActive: boolean }>(`/api/admin/students/${studentId}/active`, {
    method: "PATCH",
    body: JSON.stringify({ isActive })
  });
}

// Répartition automatique : équitable (par charge) ou par pourcentage.
export type AutoAssignMode = "balanced" | "percentage";
export type AutoAssignShare = {
  salesId: string;
  prenom: string;
  nom: string;
  email: string;
  isActive: boolean;
  percent: number;
  receivedStudents: number;
  receivedWhatsapp: number;
};
export type AutoAssignSettings = { mode: AutoAssignMode; shares: AutoAssignShare[]; totalPercent: number };

export async function fetchAutoAssignShares() {
  return request<AutoAssignSettings>("/api/admin/auto-assign-shares");
}

export async function saveAutoAssignShares(payload: { mode: AutoAssignMode; shares: { salesId: string; percent: number }[] }) {
  return request<AutoAssignSettings>("/api/admin/auto-assign-shares", { method: "PUT", body: JSON.stringify(payload) });
}

export type StudentDeletionPreview = {
  id: string;
  name: string;
  email: string;
  documents: number;
  applications: number;
  commissions: number;
  whatsappContacts: number;
  codesUsed: number;
  canDelete: boolean;
};

// Ce qui disparaîtra avec le compte (affiché dans la fenêtre de confirmation).
export async function fetchStudentDeletionPreview(studentId: string) {
  return request<StudentDeletionPreview>(`/api/admin/students/${studentId}/deletion-preview`);
}

export async function deleteStudent(studentId: string) {
  return request<{ id: string }>(`/api/admin/students/${studentId}`, { method: "DELETE" });
}

export type BackupStatus = { success: boolean | null; at: string | null; error?: string; triggeredBy?: string };

export async function fetchBackupStatus() {
  return request<BackupStatus>("/api/admin/backup/status");
}

export async function runBackupNow() {
  return request<BackupStatus>("/api/admin/backup/run", { method: "POST" });
}

export async function fetchRestoreStatus() {
  return request<BackupStatus>("/api/admin/backup/restore-status");
}

export async function runRestoreNow() {
  return request<BackupStatus>("/api/admin/backup/restore", { method: "POST" });
}

export type ArchivedEntry = {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentNationality: string | null;
  studentResidenceCountry: string | null;
  studentPhone: string | null;
  studentAvatarUrl?: string | null;
  countryId: string;
  countryName: string;
  universityId: string;
  universityName: string;
  salesId: string | null;
  salesName: string | null;
  rdvId: string | null;
  rdvName: string | null;
  status: string;
  visaStatus: string | null;
  dossierStage: string | null;
  appliedAt: string | null;
  studyDate?: string | null;
  decisionAt: string | null;
  postponedKind?: "APPLICATION" | "VISA" | null;
  postponedAt?: string | null;
  retryOn?: string | null;
  retryIntake?: string;
  updatedAt: string;
};

// Étudiant clôturé (sorti du processus), visible uniquement dans l'archive.
export type ClosedStudent = {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  avatarUrl: string;
  phone: string;
  nationality: string;
  residenceCountry: string;
  closedAt: string | null;
  closedReason: string;
  salesName: string | null;
  closedByName: string | null;
};

export async function fetchArchive(params?: { salesId?: string; countryId?: string; search?: string }, signal?: AbortSignal) {
  const qs = new URLSearchParams();
  if (params?.salesId) qs.set("salesId", params.salesId);
  if (params?.countryId) qs.set("countryId", params.countryId);
  if (params?.search) qs.set("search", params.search);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return request<{ entries: ArchivedEntry[]; total: number; closedStudents?: ClosedStudent[] }>(`/api/archive${suffix}`, { signal });
}

// Clôturer un étudiant (il sort du processus → archive) / le réactiver.
export async function closeStudent(studentId: string, reason?: string) {
  return request<{ studentId: string; closed: boolean }>(`/api/students/${studentId}/close`, {
    method: "POST",
    body: JSON.stringify({ reason: reason || "" })
  });
}

export async function reopenStudent(studentId: string) {
  return request<{ studentId: string; closed: boolean }>(`/api/students/${studentId}/reopen`, { method: "POST" });
}

export type ArchiveSettings = { enabled: boolean; days: number };

export async function fetchArchiveSettings() {
  return request<ArchiveSettings>("/api/archive/settings");
}

export async function updateArchiveSettings(data: ArchiveSettings) {
  return request<{ success: boolean }>("/api/archive/settings", {
    method: "PUT",
    body: JSON.stringify(data)
  });
}

export async function purgeArchive() {
  return request<{ purgedStudents: number; purgedFiles: number }>("/api/archive/purge", {
    method: "POST"
  });
}

export type AdminInsights = {
  postponed: { total: number; due30: number; visa: number; application: number };
  acceptance: {
    accepted: number;
    rejected: number;
    decided: number;
    rate: number | null;
    byCountry: Array<{ country: string; accepted: number; rejected: number; decided: number; rate: number | null }>;
  };
  visa: { obtained: number; rejected: number; pending: number; rate: number | null };
  delays: { universityDays: number | null; visaDays: number | null };
  finances: {
    perCurrency: Array<{ currency: string; thisMonth: number; lastMonth: number; outstanding: number }>;
    visaBlocked: number;
  };
  commissions: { salesThisMonth: number; rdvThisMonth: number; totalThisMonth: number; totalLastMonth: number; dueTotal?: number };
  newStudents: { thisWeek: number; lastWeek: number; thisMonth: number; lastMonth: number };
  withoutRdv: number;
};

export async function fetchAdminInsights(): Promise<AdminInsights> {
  return request<AdminInsights>("/api/admin/insights");
}

export type UniversityStat = { id: string; name: string; countryId: string; countryName: string; conventionnee: boolean; gender: "MALE" | "FEMALE" | ""; total: number };
export type UniversitySuccess = {
  year: number | null;
  years: number[];
  universities: UniversityStat[];
  acceptations: UniversityStat[];
  refus: UniversityStat[];
};

export type UniversityStudent = { id: string; name: string; gender: "MALE" | "FEMALE" | ""; fieldOfStudy: string; countryName: string; visaDecisionAt: string | null };
export async function fetchUniversityStudents(universityId: string, year?: number | null): Promise<UniversityStudent[]> {
  return request<UniversityStudent[]>(`/api/admin/insights/universities/${universityId}/students${year ? `?year=${year}` : ""}`);
}

export type IndicatorListItem = { key: string; studentId: string; name: string; line: string; detail?: string; badge?: string; badgeTone?: "success" | "danger" | "warning" | "neutral" };
export async function fetchIndicatorList(kind: string): Promise<{ title: string; items: IndicatorListItem[] }> {
  return request<{ title: string; items: IndicatorListItem[] }>(`/api/admin/insights/lists/${kind}`);
}

export async function fetchUniversitySuccess(year?: number | null): Promise<UniversitySuccess> {
  return request<UniversitySuccess>(`/api/admin/insights/universities${year ? `?year=${year}` : ""}`);
}

export async function fetchAdminDashboard(params: {
  period?: string;
  salesId?: string;
  destination?: string;
  status?: string;
}) {
  const query = new URLSearchParams();
  if (params.period) query.set("period", params.period);
  if (params.salesId) query.set("salesId", params.salesId);
  if (params.destination) query.set("destination", params.destination);
  if (params.status) query.set("status", params.status);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return request<AdminDashboard>(`/api/admin/dashboard${suffix}`);
}

export type StalledAlertFrequency = "once" | "daily" | "weekly";

export type AdminSettings = {
  autoAssignSales: boolean;
  stalledAlertDays: number;
  stalledAlertFrequency: StalledAlertFrequency;
  stalledAlertEmail: string;
  emailFromName: string;
  emailFromAddress: string;
  emailHasAppPassword: boolean;
  emailSmtpHost: string;
  emailSmtpPort: number | null;
  workDays: number[];
  workStart: string;
  workEnd: string;
  workTimezone: string;
  /** Réponse automatique WhatsApp des jours non travaillés. */
  whatsappAutoReplyEnabled: boolean;
  whatsappAutoReplyText: string;
  /** Message de bienvenue au tout premier message d'un nouveau client WhatsApp. */
  whatsappWelcomeEnabled: boolean;
  whatsappWelcomeText: string;
  /** Pause de chaque conseiller(ère) : non comptée dans son temps de réponse WhatsApp. */
  salesPauses: SalesPause[];
  /** Réponses rapides WhatsApp : le conseiller(ère) tape /raccourci pour insérer le texte. */
  whatsappQuickReplies: QuickReply[];
  /** Numérotation des factures de l'année en cours. */
  invoiceYear: number;
  invoiceLastNumber: number;
  /** Taux de TVA (%) appliqué aux nouvelles factures : le montant payé est un montant TTC. */
  invoiceVatRate: number;
  /** Timbre fiscal (DT) porté sur chaque facture en dinars ; inclus dans le total TTC. */
  invoiceStampDuty: number;
};

export type QuickReply = { shortcut: string; text: string };

export type SalesPause = { userId: string; prenom: string; nom: string; start: string; end: string };

export async function fetchAdminSettings() {
  return request<AdminSettings>("/api/admin/settings");
}

export async function updateAdminSettings(payload: Partial<AdminSettings> & { emailAppPassword?: string }) {
  return request<AdminSettings>("/api/admin/settings", {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

// ── Statistiques Admin (durées en heures ouvrées, cf. Paramètres) ─────────
export type PerformancePeriod = "7" | "30" | "90" | "all";
export type PerfDuration = { minutes: number | null; label: string; count: number };

export type WhatsAppFunnel = {
  conversations: number;
  answered: number;
  unanswered: number;
  codeSent: number;
  registered: number;
  converted: number;
  notConverted: number;
  /** Conversations terminées (motif choisi ou « sans suite » automatique), et leur détail par motif. */
  closed?: number;
  closedByReason?: Record<string, number>;
  conversionRate: number | null;
};

// Conversation qui attend une réponse (Dashboard) : à quel conseiller(ère) commercial(e), depuis quand, où l'ouvrir.
export type PendingConversation = {
  contactId: string;
  name: string;
  phone: string;
  ownerId: string | null;
  ownerName: string;
  segment: "inscrits" | "prospects";
  since: string;
  waitingLabel: string;
  waitingMinutes: number;
};

export type PerfContactItem = { contactId: string; name: string; phone: string; lastMessageAt?: string | null; since?: string; waitingLabel?: string };
export type PerfDossierItem = { name: string; step: string; waitingLabel: string };

export type SalesPerformance = {
  whatsapp: WhatsAppFunnel & { firstReply: PerfDuration; reply: PerfDuration; pendingNow: number; messagesSent: number; messagesReceived: number; conversationsHandled: number };
  students: number;
  handoff: PerfDuration;
  documentReview: PerfDuration;
  documentsValidated: number;
  documentsRejected: number;
  acceptedToVisaDocs: PerfDuration;
  halfwayDossiers: number;
  codes: { created: number; used: number; sentOnWhatsapp: number };
  lists?: { notConverted: PerfContactItem[]; unanswered: PerfContactItem[]; pending: PerfContactItem[]; halfway: PerfDossierItem[] };
};

export type RdvPerformance = {
  dossiers: number;
  readyToApplied: PerfDuration;
  appliedToDecision: PerfDuration;
  visaDocsToSubmit: PerfDuration;
  accepted: number;
  rejected: number;
  visaAccepted: number;
  visaRejected: number;
  acceptanceRate: number | null;
  visaAcceptanceRate: number | null;
  halfwayDossiers: number;
  lists?: { halfway: PerfDossierItem[] };
};

export type StaffPerformance = {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  phone: string;
  isActive: boolean;
  roles: string[];
  sales: SalesPerformance | null;
  rdv: RdvPerformance | null;
};

export type PerfWorkHours = { days: number[]; start: string; end: string; timezone: string; halfwayMinutes: number };

export type TeamPerformance = {
  period: PerformancePeriod;
  workHours: PerfWorkHours;
  whatsapp: WhatsAppFunnel & {
    unassigned: number;
    firstReply: PerfDuration;
    reply: PerfDuration;
    pendingNow: number;
    pending: PendingConversation[];
  };
  staff: StaffPerformance[];
};

export async function fetchTeamPerformance(period: PerformancePeriod) {
  return request<TeamPerformance>(`/api/admin/performance?period=${period}`);
}

// Un cas mesuré (réponse, document, dossier) : dates de début et de fin, durée en heures de travail.
export type StaffEvent = { student: string; sub: string; from: string; to: string; minutes: number; outcome: string | null };
export type StaffDetail = Partial<Record<"reply" | "review" | "handoff" | "visaDocs" | "readyToApplied" | "appliedToDecision" | "visaDocsToSubmit" | "visaDecision", StaffEvent[]>>;

export async function fetchUserPerformance(userId: string, period: PerformancePeriod) {
  return request<{ period: PerformancePeriod; workHours: PerfWorkHours; user: StaffPerformance; detail: StaffDetail }>(
    `/api/admin/performance/users/${userId}?period=${period}`
  );
}

export async function createSalesAccount(payload: {
  prenom: string;
  nom: string;
  email: string;
  password: string;
  phone: string;
}) {
  return request("/api/admin/sales", { method: "POST", body: JSON.stringify(payload) });
}

export async function setSalesActive(salesId: string, isActive: boolean) {
  return request<{ id: string; isActive: boolean }>(`/api/admin/sales/${salesId}/active`, {
    method: "PATCH",
    body: JSON.stringify({ isActive })
  });
}

export async function transferSalesWork(salesId: string, toSalesId: string) {
  return request<{ id: string; isActive: boolean; transferred: number }>(`/api/admin/sales/${salesId}/transfer`, {
    method: "POST",
    body: JSON.stringify({ toSalesId })
  });
}

export async function deleteSales(salesId: string) {
  return request<{ id: string }>(`/api/admin/sales/${salesId}`, { method: "DELETE" });
}

export async function assignStudent(studentId: string, salesId: string | null) {
  return request<{ studentId: string; assignedSalesId: string | null }>(`/api/students/${studentId}/assign`, {
    method: "PATCH",
    body: JSON.stringify({ salesId })
  });
}

export async function fetchMyStudents(params?: { page?: number; pageSize?: number; search?: string }) {
  const qs = new URLSearchParams();
  if (params?.page) qs.set("page", String(params.page));
  if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
  if (params?.search) qs.set("search", params.search);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return request<{ students: BoardStudent[]; total: number; page: number; pageSize: number }>(`/api/students${suffix}`);
}

// ==========================================
// SALES CODES
// ==========================================
export type SalesCode = {
  id: string;
  code: string;
  countryId: string | null;
  countryName: string | null;
  prefillCurrentStudyLevel: string | null;
  prefillTargetLevel: string | null;
  prefillLevelId?: string | null;
  prefillPhone: string | null;
  whatsappContactId: string | null;
  whatsappContactLabel: string | null;
  whatsappSent?: boolean;
  whatsappError?: string;
  used: boolean;
  usedByStudentId: string | null;
  usedByName: string | null;
  usedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  /** Reçu automatique de la tranche 1 encaissée à la création du code. */
  paymentReceipt?: string | null;
};

export type SalesCodePayload = {
  countryId?: string;
  levelId?: string;
  prefillCurrentStudyLevel?: string;
  prefillTargetLevel?: string;
  prefillPhone?: string;
  expiresAt?: string;
  whatsappContactId?: string;
  /** Tranche 1 (inscription) encaissée : obligatoire quand le pays a un tarif. */
  payment?: {
    confirmed: boolean;
    method?: PaymentMethod;
    reference?: string;
    paidAt?: string;
    amount?: number;
    deadline?: string;
    /** Remise accordée sur la tranche 1 : le client ne règle que le montant net (l'admin est prévenu). */
    discount?: { kind: DiscountKind; value: number; reason?: string };
  };
};

export async function fetchMySalesCodes(): Promise<SalesCode[]> {
  return request<SalesCode[]>("/api/sales/me/codes");
}

export async function createSalesCode(payload: SalesCodePayload): Promise<SalesCode> {
  return request<SalesCode>("/api/sales/me/codes", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

// Ouvre un document protégé (passeport, diplôme...) dans un nouvel onglet :
// le fichier est récupéré avec la session de l'utilisateur, jamais via un
// lien public. L'onglet est ouvert tout de suite (au clic) pour ne pas être
// bloqué par le navigateur, puis rempli une fois le fichier reçu.
export async function openProtectedFile(pathname: string) {
  const tab = window.open("", "_blank");
  try {
    const session = getSession();
    // Documents étudiants : lien signé de quelques minutes dont l'adresse se termine par le nom
    // d'origine du fichier. L'onglet et « Enregistrer sous » gardent ce nom (jamais un nom aléatoire).
    if (/^\/api\/documents\/files\/[^/]+$/.test(pathname)) {
      const link = await fetch(`${API_URL}${pathname}/link`, {
        headers: session?.token ? { Authorization: `Bearer ${session.token}` } : {}
      });
      const data = await link.json().catch(() => ({}));
      if (!link.ok || !data.url) throw new Error(data.error || "Impossible d'ouvrir ce document.");
      if (tab) tab.location.href = `${API_URL}${data.url}`;
      else window.location.href = `${API_URL}${data.url}`;
      return;
    }
    const response = await fetch(`${API_URL}${pathname}`, {
      headers: session?.token ? { Authorization: `Bearer ${session.token}` } : {}
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "Impossible d'ouvrir ce document.");
    }
    const url = URL.createObjectURL(await response.blob());
    if (tab) tab.location.href = url;
    else window.location.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    tab?.close();
    throw error;
  }
}

export async function request<T>(pathname: string, options?: RequestInit): Promise<T> {
  const session = getSession();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options?.headers as Record<string, string> | undefined)
  };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;

  const response = await fetch(`${API_URL}${pathname}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    // Compte bloqué pendant la session : on referme tout de suite.
    if (response.status === 401 && data.code === "ACCOUNT_BLOCKED") {
      // Compte de l'employé ouvert « en tant que » : seul cet onglet revient à l'admin.
      const back = session?.user.impersonatedBy ? endImpersonation() : null;
      if (!back) clearSession();
      window.location.hash = `#${back || "/login"}`;
    }
    throw new Error(data.error || "Une erreur est survenue.");
  }
  return data as T;
}

export async function login(email: string, password: string) {
  const data = await request<AuthSession>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });
  setSession(data);
  return data;
}

// Mot de passe oublié : 1) un code est envoyé par email  2) on le vérifie
// (on reçoit un jeton à usage unique)  3) on choisit le nouveau mot de passe.
export async function forgotPassword(email: string) {
  return request<{ ok: boolean; message: string }>("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email })
  });
}

export async function verifyResetCode(email: string, code: string) {
  return request<{ ok: boolean; resetToken: string }>("/api/auth/verify-reset-code", {
    method: "POST",
    body: JSON.stringify({ email, code })
  });
}

export async function resetPassword(token: string, password: string) {
  return request<{ ok: boolean }>("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password })
  });
}

export async function register(payload: RegisterPayload) {
  const data = await request<AuthSession>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  setSession(data);
  return data;
}

export async function fetchMe() {
  const data = await request<AuthSession>("/api/auth/me");
  const current = getSession();
  // Session « en tant que » : on garde la marque d'impersonation (sinon le bandeau et le retour admin disparaissent).
  const impersonatedBy = current?.user.impersonatedBy;
  setSession({ ...data, token: current?.token || data.token, user: impersonatedBy ? { ...data.user, impersonatedBy, mustChangePassword: false } : data.user });
  return data;
}

export async function verifyEmailCode(code: string) {
  const data = await request<AuthSession>("/api/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ code })
  });
  const current = getSession();
  setSession({ ...data, token: current?.token || data.token });
  return data;
}

export async function resendVerificationEmail() {
  return request<{ ok: boolean; alreadyVerified?: boolean }>("/api/auth/resend-verification", {
    method: "POST"
  });
}

export async function uploadAvatar(image: string) {
  const data = await request<{ user: AuthUser; profile?: StudentProfile }>("/api/students/me/avatar", {
    method: "POST",
    body: JSON.stringify({ image })
  });
  const session = getSession();
  if (session) {
    setSession({
      ...session,
      user: { ...session.user, ...data.user },
      profile: data.profile || session.profile
    });
  }
  return data;
}

export async function updateIdentity(payload: { prenom: string; nom: string; dateNaissance: string }) {
  const data = await request<{ user: AuthUser; profile?: StudentProfile }>("/api/students/me/identity", {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
  const session = getSession();
  if (session) {
    setSession({
      ...session,
      user: { ...session.user, ...data.user },
      profile: data.profile || session.profile
    });
  }
  return data;
}

export async function saveOnboarding(payload: Record<string, unknown>) {
  const data = await request<{ profile: StudentProfile; onboardingCompleted: boolean }>(
    "/api/students/me/onboarding",
    { method: "PUT", body: JSON.stringify(payload) }
  );
  const session = getSession();
  if (session) {
    setSession({
      ...session,
      user: { ...session.user, onboardingCompleted: true },
      profile: data.profile
    });
  }
  return data;
}

export async function logout() {
  const session = getSession();
  if (session?.token) {
    try {
      await request("/api/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    }
  }
  // Ferme tout : la session « en tant que » de l'onglet et la session admin (ex. déconnexion pour inactivité).
  clearSession();
}

export type ProgrammeDetail = {
  id?: string;
  name: string;       // ex: "Licence", "Master", "English Language Courses"
  desc: string;       // description longue du niveau
  lang: string;       // ex: "Français ou Anglais"
  fees: string;       // ex: "Sur demande"
  dates: string;      // ex: "Du 01/05 au 30/06"
  status: string;     // ex: "Inscription ouverte"
  scholarship: string;// bourses & avantages
};

// Traductions saisies par l'admin (le français reste dans les champs principaux).
export type ProgrammeLevelTranslation = Partial<Record<"name" | "desc" | "lang" | "dates" | "status" | "scholarship", string>>;
export type ProgrammeTranslation = Partial<Record<"title" | "country" | "degrees" | "description" | "badge" | "statusLabel", string>> & {
  levels?: Record<string, ProgrammeLevelTranslation>;
};
export type ProgrammeTranslations = Partial<Record<"en" | "ar", ProgrammeTranslation>>;

export type Programme = {
  id: string;
  title: string;
  country: string;
  countryId: string | null;
  degrees: string;
  description: string;
  imageUrl: string;
  badge: string;
  statusLabel: string;
  gradientStyle: string;
  isFeatured: boolean;
  displayOrder: number;
  details: ProgrammeDetail[];
  translations?: ProgrammeTranslations;
  createdAt?: string;
  updatedAt?: string;
};

export type ProgrammePayload = Omit<Programme, "id" | "createdAt" | "updatedAt">;

export async function fetchPublicProgrammes(): Promise<Programme[]> {
  const res = await fetch(`${API_URL}/api/public/programmes`);
  if (!res.ok) throw new Error("Erreur de chargement des programmes");
  return res.json();
}

export async function fetchAdminProgrammes(): Promise<Programme[]> {
  return request<Programme[]>("/api/admin/programmes");
}

export async function createProgramme(payload: Partial<ProgrammePayload>): Promise<Programme> {
  return request<Programme>("/api/admin/programmes", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export async function updateProgramme(id: string, payload: Partial<ProgrammePayload>): Promise<Programme> {
  return request<Programme>(`/api/admin/programmes/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

export async function deleteProgramme(id: string): Promise<{ success: boolean; id: string }> {
  return request<{ success: boolean; id: string }>(`/api/admin/programmes/${id}`, {
    method: "DELETE"
  });
}

export async function uploadProgrammeImage(image: string): Promise<{ imageUrl: string }> {
  return request<{ imageUrl: string }>("/api/admin/programmes/upload-image", {
    method: "POST",
    body: JSON.stringify({ image })
  });
}

// ==========================================
// THÈME SAISONNIER DE LA VITRINE (déco de fête)
// ==========================================
export type SiteThemeItem = {
  key: string;
  label: string;
  available: boolean;
  enabled: boolean;
  message: string;
  defaultMessage: string;
  recurrence: string;
  recurrenceType: "greg" | "hijri";
  // Date de référence (ancre) modifiable ; ISO YYYY-MM-DD. customAnchor = date personnalisée par l'admin.
  anchorStart: string;
  anchorEnd: string;
  customAnchor: boolean;
  // Prochaine occurrence (ou en cours) calculée côté serveur ; dates ISO YYYY-MM-DD.
  window: { start: string; end: string; activeNow: boolean } | null;
};
export type SiteThemeConfig = { activeKey: string | null; themes: SiteThemeItem[] };
// anchorStart/anchorEnd : vides (null) = revenir à la date du code.
export type SiteThemeUpdate = { themeKey: string; enabled: boolean; message: string; anchorStart: string | null; anchorEnd: string | null };

export async function fetchSiteTheme(): Promise<SiteThemeConfig> {
  return request<SiteThemeConfig>("/api/admin/site-theme");
}

export async function saveSiteTheme(payload: SiteThemeUpdate): Promise<SiteThemeConfig> {
  return request<SiteThemeConfig>("/api/admin/site-theme", {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

// ==========================================
// COUNTRIES & DOCUMENT REQUIREMENTS
// ==========================================
export type Country = {
  id: string;
  code: string;
  name: string;
  active: boolean;
  displayOrder: number;
  createdAt?: string;
  updatedAt?: string;
};

export type CountryPayload = {
  code?: string;
  name?: string;
  displayOrder?: number;
};

export type AcceptedFileType = "IMAGE" | "PDF" | "IMAGE_PDF";
export type DocumentCategory = "DOSSIER" | "VISA";

export type DocumentRequirement = {
  id: string;
  countryId: string;
  /** Renseigné pour un document propre à une université (sinon commun au pays). */
  universityId?: string | null;
  name: string;
  description: string | null;
  required: boolean;
  active: boolean;
  displayOrder: number;
  acceptedFileTypes: AcceptedFileType;
  category: DocumentCategory;
  createdAt?: string;
  updatedAt?: string;
};

export type DocumentRequirementPayload = {
  name?: string;
  description?: string | null;
  required?: boolean;
  displayOrder?: number;
  acceptedFileTypes?: AcceptedFileType;
  category?: DocumentCategory;
};

export async function fetchPublicCountries(): Promise<Country[]> {
  const res = await fetch(`${API_URL}/api/public/countries`);
  if (!res.ok) throw new Error("Erreur de chargement des pays");
  return res.json();
}

export async function fetchAdminCountries(): Promise<Country[]> {
  return request<Country[]>("/api/admin/countries");
}

// ==========================================
// COMMISSIONS (Sales / RDV)
// ==========================================
export type CommissionRole = "SALES" | "RDV";
export type CommissionStage = "CODE_CLAIMED" | "DOCUMENTS_VALIDATED" | "APPLIED" | "ACCEPTED" | "VISA_DOCUMENTS_VALIDATED" | "VISA_SUBMITTED" | "VISA_ACCEPTED";

export type CommissionRule = {
  id: string;
  countryId: string;
  countryName: string;
  role: CommissionRole;
  stage: CommissionStage;
  amountDinar: number;
  active: boolean;
};

export type CommissionEarning = {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  studentId: string;
  studentName?: string;
  applicationId: string | null;
  countryId: string;
  countryName: string;
  role: CommissionRole;
  stage: CommissionStage;
  amountDinar: number;
  earnedAt: string;
  /** Mois de paie ("2026-12") : cycle du 26 à 00:00 au 25 à 23:59, payé le 26. */
  cycle?: string;
  /** Date du versement (null = commission encore à verser). */
  paidAt?: string | null;
  payoutNumber?: string | null;
};

// ── Versement des commissions (admin) ──
export type PayoutLine = {
  id: string;
  studentName: string;
  countryName: string;
  role: CommissionRole;
  stage: CommissionStage;
  amountDinar: number;
  earnedAt: string;
  cycle?: string;
};
export type OpenCycle = { cycle: string; closesOn: string; total: number; count: number };
export type DueEmployee = {
  userId: string;
  name: string;
  email: string;
  isActive: boolean;
  roles: CommissionRole[];
  total: number;
  count: number;
  oldestAt: string;
  lines: PayoutLine[];
};
// Commissions du cycle en cours : visibles par l'admin, payables seulement à la clôture (le 26 à 00:00).
export type OpenDueEmployee = DueEmployee & { closesOn: string };
export type DueSummary = { due: number; dueCount: number; employees: number; paidThisMonth: number; payoutsThisMonth: number };
export type CommissionPayout = {
  id: string;
  number: string;
  userId: string;
  userName: string;
  amountDinar: number;
  count: number;
  paidAt: string;
  paidByName: string | null;
  lines: PayoutLine[];
};
export type UserCommissionMonth = { cycle: string; closed: boolean; closesOn: string; total: number; count: number; paidTotal: number; unpaidTotal: number; lines: Array<PayoutLine & { paid: boolean }> };
export type UserCommissions = { due: PayoutLine[]; dueTotal: number; openTotal: number; months: UserCommissionMonth[]; paidTotal: number; payouts: CommissionPayout[] };

export async function fetchCommissionsDue() {
  return request<{ employees: DueEmployee[]; openEmployees?: OpenDueEmployee[]; totals: DueSummary; openCycles?: OpenCycle[] }>("/api/admin/commission-payouts/due");
}
export async function fetchCommissionPayouts(filters: { year?: number; month?: number; userId?: string } = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => value && params.set(key, String(value)));
  return request<{ payouts: CommissionPayout[] }>(`/api/admin/commission-payouts?${params.toString()}`);
}
export async function fetchUserCommissionPayouts(userId: string) {
  return request<UserCommissions>(`/api/admin/commission-payouts/users/${userId}`);
}
export async function payUserCommissions(userId: string, earningIds?: string[]) {
  return request<{ id: string; number: string; amountDinar: number; count: number }>(`/api/admin/commission-payouts/users/${userId}/pay`, {
    method: "POST",
    body: JSON.stringify({ earningIds })
  });
}
export async function payAllCommissions() {
  return request<{ payouts: number; total: number }>("/api/admin/commission-payouts/pay-all", { method: "POST" });
}

export async function fetchCommissionRules(): Promise<CommissionRule[]> {
  return request<CommissionRule[]>("/api/admin/commission-rules");
}

export async function upsertCommissionRule(payload: { countryId: string; role: CommissionRole; stage: CommissionStage; amountDinar: number }): Promise<CommissionRule> {
  return request<CommissionRule>("/api/admin/commission-rules", { method: "POST", body: JSON.stringify(payload) });
}

export async function setCommissionRuleActive(id: string, active: boolean): Promise<CommissionRule> {
  return request<CommissionRule>(`/api/admin/commission-rules/${id}/active`, { method: "PATCH", body: JSON.stringify({ active }) });
}

export async function deleteCommissionRule(id: string): Promise<{ success: boolean; id: string }> {
  return request(`/api/admin/commission-rules/${id}`, { method: "DELETE" });
}

export async function fetchAllCommissionEarnings(): Promise<CommissionEarning[]> {
  return request<CommissionEarning[]>("/api/admin/commission-earnings");
}

export async function fetchMyCommissions(): Promise<{ earnings: CommissionEarning[]; total: number; paidTotal?: number; dueTotal?: number }> {
  return request("/api/me/commissions");
}

export async function createCountry(payload: CountryPayload): Promise<Country> {
  return request<Country>("/api/admin/countries", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export async function updateCountry(id: string, payload: CountryPayload): Promise<Country> {
  return request<Country>(`/api/admin/countries/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

export async function setCountryActive(id: string, active: boolean): Promise<Country> {
  return request<Country>(`/api/admin/countries/${id}/active`, {
    method: "PATCH",
    body: JSON.stringify({ active })
  });
}

export async function fetchCountryDocuments(countryId: string): Promise<DocumentRequirement[]> {
  return request<DocumentRequirement[]>(`/api/admin/countries/${countryId}/documents`);
}

export async function createCountryDocument(
  countryId: string,
  payload: DocumentRequirementPayload
): Promise<DocumentRequirement> {
  return request<DocumentRequirement>(`/api/admin/countries/${countryId}/documents`, {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export async function updateCountryDocument(
  id: string,
  payload: DocumentRequirementPayload
): Promise<DocumentRequirement> {
  return request<DocumentRequirement>(`/api/admin/documents/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

export async function setDocumentActive(id: string, active: boolean): Promise<DocumentRequirement> {
  return request<DocumentRequirement>(`/api/admin/documents/${id}/active`, {
    method: "PATCH",
    body: JSON.stringify({ active })
  });
}

export async function deleteCountryDocument(id: string): Promise<{ success: boolean; id: string }> {
  return request<{ success: boolean; id: string }>(`/api/admin/documents/${id}`, {
    method: "DELETE"
  });
}

// ==========================================
// COUNTRY UNIVERSITIES
// ==========================================
export type CountryUniversity = {
  id: string;
  countryId: string;
  name: string;
  active: boolean;
  /** true = université conventionnée (documents définis par l'admin). */
  partner?: boolean;
  displayOrder: number;
  createdAt?: string;
  updatedAt?: string;
};

export type PublicUniversity = {
  id: string;
  countryId: string;
  countryName: string;
  name: string;
};

export type CountryUniversityPayload = {
  name?: string;
  displayOrder?: number;
};

export async function fetchPublicUniversities(countryIds: string[]): Promise<PublicUniversity[]> {
  if (!countryIds.length) return [];
  const res = await fetch(`${API_URL}/api/public/universities?countryIds=${countryIds.join(",")}`);
  if (!res.ok) throw new Error("Erreur de chargement des universités");
  return res.json();
}

export async function fetchCountryUniversities(countryId: string): Promise<CountryUniversity[]> {
  return request<CountryUniversity[]>(`/api/admin/countries/${countryId}/universities`);
}

export async function createCountryUniversity(
  countryId: string,
  payload: CountryUniversityPayload
): Promise<CountryUniversity> {
  return request<CountryUniversity>(`/api/admin/countries/${countryId}/universities`, {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export async function updateCountryUniversity(
  id: string,
  payload: CountryUniversityPayload
): Promise<CountryUniversity> {
  return request<CountryUniversity>(`/api/admin/universities/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

export async function setUniversityActive(id: string, active: boolean): Promise<CountryUniversity> {
  return request<CountryUniversity>(`/api/admin/universities/${id}/active`, {
    method: "PATCH",
    body: JSON.stringify({ active })
  });
}

export async function deleteCountryUniversity(id: string): Promise<{ success: boolean; id: string }> {
  return request<{ success: boolean; id: string }>(`/api/admin/universities/${id}`, {
    method: "DELETE"
  });
}

// ==========================================
// STUDENT DOCUMENTS (checklist du pays choisi)
// ==========================================
export type StudentDocumentStatus = "PENDING" | "SUBMITTED" | "VALIDATED" | "REJECTED";

/** Traduction demandée pour un document validé (champ supplémentaire à remplir). */
export type TranslationSlot = {
  id: string;
  status: "PENDING" | "SUBMITTED" | "VALIDATED" | "REJECTED";
  fileUrl: string | null;
  originalFilename: string | null;
  rejectionReason: string | null;
  requestedAt: string;
  submittedAt: string | null;
  reviewedAt: string | null;
};

export async function requestTranslation(studentId: string, name: string, universityId?: string | null) {
  return request<TranslationSlot>(`/api/students/${studentId}/translations`, { method: "POST", body: JSON.stringify({ name, universityId: universityId || undefined }) });
}
export async function deleteTranslation(translationId: string) {
  return request<{ id: string }>(`/api/translations/${translationId}`, { method: "DELETE" });
}
export async function uploadMyTranslation(translationId: string, file: string, originalFilename?: string) {
  return request<TranslationSlot>(`/api/students/me/translations/${translationId}/file`, { method: "POST", body: JSON.stringify({ file, originalFilename }) });
}
export async function uploadTranslationAsStaff(translationId: string, file: string, originalFilename?: string) {
  return request<TranslationSlot>(`/api/translations/${translationId}/file`, { method: "POST", body: JSON.stringify({ file, originalFilename }) });
}
export async function reviewTranslation(translationId: string, status: "VALIDATED" | "REJECTED", reason?: string) {
  return request<TranslationSlot>(`/api/translations/${translationId}/review`, { method: "PATCH", body: JSON.stringify({ status, reason }) });
}

export type StudentDocumentChecklistItem = {
  name: string;
  /** Document propre à une université (absent = commun au pays). */
  universityId?: string | null;
  universityName?: string | null;
  description: string | null;
  required: boolean;
  acceptedFileTypes: AcceptedFileType;
  countries: string[];
  status: StudentDocumentStatus;
  fileUrl: string | null;
  originalFilename: string | null;
  rejectionReason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  /** Traduction demandée par le conseiller(ère) commercial(e) pour ce document validé. */
  translation?: TranslationSlot | null;
};

export async function fetchMyDocuments(): Promise<StudentDocumentChecklistItem[]> {
  return request<StudentDocumentChecklistItem[]>("/api/students/me/documents");
}

// Le conseiller(ère) commercial(e) (ou l'admin) dépose un document à la place de l'étudiant : validé automatiquement.
export async function uploadStudentDocumentAsStaff(
  studentId: string,
  name: string,
  file: string,
  originalFilename?: string,
  universityId?: string | null
): Promise<StudentDocumentChecklistItem> {
  return request<StudentDocumentChecklistItem>(`/api/students/${studentId}/documents`, {
    method: "POST",
    body: JSON.stringify({ name, file, originalFilename, universityId: universityId || undefined })
  });
}

export async function uploadMyDocument(
  name: string,
  file: string,
  originalFilename?: string,
  universityId?: string | null
): Promise<StudentDocumentChecklistItem> {
  return request<StudentDocumentChecklistItem>("/api/students/me/documents", {
    method: "POST",
    body: JSON.stringify({ name, file, originalFilename, universityId: universityId || undefined })
  });
}

// ==========================================
// VISA DOCUMENTS (checklist scopée à la candidature visa en cours)
// ==========================================
export type VisaDocumentChecklistItem = {
  requirementId: string;
  name: string;
  description: string | null;
  required: boolean;
  acceptedFileTypes: AcceptedFileType;
  status: StudentDocumentStatus;
  fileUrl: string | null;
  originalFilename: string | null;
  rejectionReason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
};

export type MyVisaChecklist = {
  application: { id: string; countryName: string; visaStatus: string; uploadsOpen?: boolean; paymentBlocked?: boolean; appointmentAt?: string | null } | null;
  checklist: VisaDocumentChecklistItem[];
};

export type ReusableStudyDocument = {
  id: string;
  name: string;
  originalFilename: string | null;
  universityName: string | null;
  status: StudentDocumentStatus;
};

export async function fetchMyVisaChecklist(): Promise<MyVisaChecklist> {
  return request<MyVisaChecklist>("/api/students/me/visa-documents");
}

export async function uploadMyVisaDocument(
  requirementId: string,
  file: string,
  originalFilename?: string
): Promise<VisaDocumentChecklistItem> {
  return request<VisaDocumentChecklistItem>("/api/students/me/visa-documents", {
    method: "POST",
    body: JSON.stringify({ requirementId, file, originalFilename })
  });
}

export async function fetchApplicationStudyDocuments(applicationId: string): Promise<ReusableStudyDocument[]> {
  return request<ReusableStudyDocument[]>(`/api/applications/${applicationId}/study-documents`);
}

export async function reuseStudyDocumentForVisa(
  applicationId: string,
  requirementId: string,
  sourceDocumentId: string
): Promise<VisaDocumentChecklistItem> {
  return request<VisaDocumentChecklistItem>(`/api/applications/${applicationId}/visa-documents/reuse`, {
    method: "POST",
    body: JSON.stringify({ requirementId, sourceDocumentId })
  });
}

export async function fetchApplicationVisaDocuments(applicationId: string): Promise<VisaDocumentChecklistItem[]> {
  return request<VisaDocumentChecklistItem[]>(`/api/applications/${applicationId}/visa-documents`);
}

export async function uploadApplicationVisaDocument(
  applicationId: string,
  requirementId: string,
  file: string,
  originalFilename?: string
): Promise<VisaDocumentChecklistItem> {
  return request<VisaDocumentChecklistItem>(`/api/applications/${applicationId}/visa-documents`, {
    method: "POST",
    body: JSON.stringify({ requirementId, file, originalFilename })
  });
}

export async function reviewApplicationVisaDocument(
  applicationId: string,
  requirementId: string,
  status: "VALIDATED" | "REJECTED",
  reason?: string
): Promise<VisaDocumentChecklistItem> {
  return request<VisaDocumentChecklistItem>(`/api/applications/${applicationId}/visa-documents/review`, {
    method: "PATCH",
    body: JSON.stringify({ requirementId, status, reason })
  });
}

// ==========================================
// UNIVERSITY APPLICATIONS (candidatures)
// ==========================================
export type ApplicationStatus =
  | "READY_TO_APPLY"
  | "APPLIED"
  | "WAITING_UNIVERSITY_RESPONSE"
  | "INTERVIEW_REQUIRED"
  | "INTERVIEW_SCHEDULED"
  | "INTERVIEW_COMPLETED"
  | "ACCEPTED"
  | "REJECTED"
  | "CLOSED"
  | "POSTPONED";

export type UniversityApplication = {
  id: string;
  universityCelebratedAt?: string | null;
  visaCelebratedAt?: string | null;
  studentId: string;
  countryId: string;
  countryName: string;
  universityId: string;
  universityName: string;
  choiceId?: string | null;
  fieldOfStudy?: string;
  programmeId: string | null;
  programmeTitle: string | null;
  salesId: string | null;
  assignedRdvId: string | null;
  assignedRdvName?: string | null;
  assignedRdvEmail?: string | null;
  assignedRdvPhone?: string | null;
  status: ApplicationStatus;
  appliedAt: string | null;
  studyDate?: string | null;
  applicationReference: string | null;
  portalLogin?: string | null;
  portalPassword?: string | null;
  portalUrl?: string | null;
  notes: string | null;
  interviewDate: string | null;
  interviewType: "ONLINE" | "IN_PERSON" | null;
  interviewLink: string | null;
  interviewInstructions: string | null;
  decisionAt: string | null;
  decisionReason: string | null;
  acceptanceReference: string | null;
  visaStatus: "PREPARATION" | "SUBMITTED" | "ACCEPTED" | "REJECTED" | null;
  visaSubmittedAt: string | null;
  visaDecisionAt: string | null;
  visaDecisionReason: string | null;
  visaPrepMeetingAt: string | null;
  visaPrepMeetingType: "ONLINE" | "IN_PERSON" | null;
  visaPrepMeetingLocation: string | null;
  visaPrepMeetingInstructions: string | null;
  visaEmbassyAppointmentAt: string | null;
  staffMeetAt: string | null;
  staffMeetLink: string | null;
  staffMeetInstructions: string | null;
  visaDocsValidatedAt: string | null;
  /** Vide tant que les documents sont en traduction (la candidature n'est pas encore chez le RDV). */
  translationDoneAt?: string | null;
  postponedKind?: "APPLICATION" | "VISA" | null;
  postponedAt?: string | null;
  retryOn?: string | null;
  retryIntake?: string;
  /** Tranche inscription restant due (listes du RDV) : bloque le dépôt de la candidature. */
  registrationPaymentDue?: { remaining: number; currency: "TND" | "EUR" } | null;
  postponedNote?: string;
  retryOfId?: string | null;
  attemptNumber?: number;
  createdAt: string;
  updatedAt: string;
};

export type ApplicationHistoryEntry = {
  id: string;
  application_id: string | null;
  student_id: string;
  old_status: string | null;
  new_status: string;
  changed_by: string | null;
  changed_by_prenom: string | null;
  changed_by_nom: string | null;
  changed_at: string;
  comment: string | null;
};

export async function fetchMyApplications(): Promise<UniversityApplication[]> {
  return request<UniversityApplication[]>("/api/students/me/applications");
}

export async function markApplicationCelebrated(applicationId: string, kind: "university" | "visa") {
  await request(`/api/students/me/applications/${applicationId}/celebrated`, { method: "POST", body: JSON.stringify({ kind }) });
}

export async function fetchStudentApplications(studentId: string): Promise<UniversityApplication[]> {
  return request<UniversityApplication[]>(`/api/students/${studentId}/applications`);
}

export async function fetchStudentApplicationHistory(studentId: string): Promise<ApplicationHistoryEntry[]> {
  return request<ApplicationHistoryEntry[]>(`/api/students/${studentId}/applications/history`);
}

export async function markApplicationTranslationDone(applicationId: string): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/translation-done`, { method: "PATCH" });
}

export type DepositRecapDocument = {
  name: string;
  required: boolean;
  status: "PENDING" | "SUBMITTED" | "VALIDATED" | "REJECTED" | string;
  originalFilename: string | null;
  universityName: string | null;
  translationStatus: string | null;
};

export type DepositRecap = {
  student: {
    name: string;
    email: string | null;
    phone: string | null;
    city: string | null;
    nationality: string | null;
    passportNumber: string | null;
    passportExpiresOn: string | null;
    currentStudyLevel: string | null;
    lastDiploma: string | null;
    targetLevel: string | null;
    targetField: string | null;
    annualBudget: string | null;
    french: string | null;
    english: string | null;
    italian: string | null;
    salesName: string | null;
  };
  application: {
    universityName: string;
    fieldOfStudy: string | null;
    countryName: string;
    programmeTitle: string | null;
    rdvName: string | null;
    status: string;
  };
  payment: {
    currency: string;
    tranche1: { due: number; paid: number; remaining: number; complete: boolean };
    tranche2: { due: number; paid: number; remaining: number; complete: boolean };
  } | null;
  documents: DepositRecapDocument[];
  ready: boolean;
};

export async function fetchDepositRecap(applicationId: string): Promise<DepositRecap> {
  return request<DepositRecap>(`/api/applications/${applicationId}/deposit-recap`);
}

export async function markApplicationApplied(
  applicationId: string,
  payload: { universityId?: string; universityName?: string; programmeId?: string; appliedAt: string; applicationReference?: string; portalLogin: string; portalPassword: string; portalUrl: string; studyDate?: string; notes?: string }
): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/apply`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

// Correction du compte créé sur la plateforme de l'université (Gestionnaire de dossiers ou admin).
// Mot de passe laissé vide = inchangé.
export async function updateApplicationPortalAccount(
  applicationId: string,
  payload: { portalLogin: string; portalPassword?: string; portalUrl: string }
): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/portal-account`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

// Correction silencieuse : change le nom de l'université (et la filière) sans e-mail ni notification.
export async function correctApplicationUniversity(
  applicationId: string,
  payload: { universityName: string; fieldOfStudy?: string }
): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/university`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

// Retire une candidature déjà déposée. Aucun e-mail, aucune notification.
export async function deleteDepositedApplication(applicationId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/applications/${applicationId}`, { method: "DELETE" });
}

export async function scheduleStaffMeet(
  applicationId: string,
  payload: { date: string; link: string; instructions?: string }
): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/staff-meet`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export async function scheduleApplicationInterview(
  applicationId: string,
  payload: { interviewDate: string; interviewType: "ONLINE" | "IN_PERSON"; interviewLink?: string; instructions?: string }
): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/interview`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export async function completeApplicationInterview(applicationId: string): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/interview-completed`, { method: "PATCH" });
}

export async function acceptApplication(
  applicationId: string,
  payload: { reference?: string; comment?: string }
): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/accept`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export async function rejectApplication(applicationId: string, reason: string): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/reject`, {
    method: "PATCH",
    body: JSON.stringify({ reason })
  });
}

export async function closeApplication(applicationId: string, comment?: string): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/close`, {
    method: "PATCH",
    body: JSON.stringify({ comment })
  });
}

export async function reapplyApplication(
  applicationId: string,
  payload: { universityId?: string; universityName?: string; programmeId?: string }
): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/reapply`, {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

// Refus à retenter plus tard : le dossier sort du pipeline actif jusqu'à la date.
export async function postponeApplication(
  applicationId: string,
  payload: { retryOn: string; intake?: string; note?: string }
): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/postpone`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export async function retryPostponedApplication(applicationId: string): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/retry`, { method: "POST" });
}

export type RdvSuggestion = { rdvUserId: string | null; rdvName: string | null; fallback: boolean };

export async function fetchRdvSuggestion(applicationId: string): Promise<RdvSuggestion> {
  return request<RdvSuggestion>(`/api/applications/${applicationId}/rdv-suggestion`);
}

export async function assignApplicationRdv(applicationId: string, rdvUserId?: string): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/assign-rdv`, {
    method: "PATCH",
    body: JSON.stringify({ rdvUserId })
  });
}

// Le conseiller(ère) commercial(e) confirme les documents visa (même si le pays n'en demande aucun) : le dossier part chez le RDV.
// Le conseiller a contacté l'étudiant au sujet de la tranche visa : l'action quitte sa liste (retour dans 4 jours).
export async function markPaymentContacted(applicationId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/applications/${applicationId}/payment-contact`, { method: "POST" });
}

// Date de relance choisie : l'action revient ce jour-là si l'étudiant n'a toujours pas payé.
export async function setPaymentFollowup(applicationId: string, date: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/applications/${applicationId}/payment-followup`, { method: "PATCH", body: JSON.stringify({ date }) });
}

export async function submitVisaFile(applicationId: string): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/visa-submit`, { method: "PATCH" });
}

export async function acceptVisa(applicationId: string, comment?: string): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/visa-accept`, {
    method: "PATCH",
    body: JSON.stringify({ comment })
  });
}

export async function rejectVisa(applicationId: string, reason: string): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/visa-reject`, {
    method: "PATCH",
    body: JSON.stringify({ reason })
  });
}

export async function launchVisaExplainMeet(applicationId: string): Promise<{ link: string; calendarLink: string | null; application: UniversityApplication }> {
  return request(`/api/applications/${applicationId}/visa-explain-meet`, { method: "POST" });
}

export async function scheduleVisaPrepMeeting(
  applicationId: string,
  payload: { date: string; type: "ONLINE" | "IN_PERSON"; location: string; instructions?: string }
): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/visa-prep-meeting`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export async function scheduleVisaEmbassyAppointment(applicationId: string, date: string): Promise<UniversityApplication> {
  return request<UniversityApplication>(`/api/applications/${applicationId}/visa-embassy-appointment`, {
    method: "PATCH",
    body: JSON.stringify({ date })
  });
}

/** Tranche visa encore due : le dépôt du visa est bloqué tant qu'elle n'est pas payée. */
export type VisaPaymentDue = { remaining: number; currency: Currency };

export type RdvMyApplication = UniversityApplication & { studentName: string; studentEmail: string; visaPaymentDue?: VisaPaymentDue | null; translationsPending?: string[]; coverOwnerName?: string | null; studentHoldUntil?: string | null };

export async function fetchMyRdvApplications(rdvUserId?: string): Promise<RdvMyApplication[]> {
  return request<RdvMyApplication[]>(rdvUserId ? `/api/admin/rdv/${rdvUserId}/applications` : "/api/rdv/me/applications");
}

// ==========================================
// ADMIN: RÔLES MULTIPLES & RDV
// ==========================================
export type RdvUser = { id: string; prenom: string; nom: string; email: string; isActive: boolean };
export type RdvAssignment = { rdvUserId: string; countryId: string; rdvName: string; countryName: string };

export type UserAccess = { id: string; baseRole: string; roles: string[]; permissions: string[]; email?: string; accountEditable?: boolean };

export const changeMyPassword = (currentPassword: string, newPassword: string) =>
  request<AuthSession>("/api/auth/change-password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) });

export const changeMyEmail = (currentPassword: string, email: string) =>
  request<AuthSession>("/api/auth/change-email", { method: "POST", body: JSON.stringify({ currentPassword, email }) });

export const updateStaffAccount = (userId: string, body: { email?: string; password?: string }) =>
  request<UserAccess>(`/api/admin/users/${userId}/account`, { method: "PATCH", body: JSON.stringify(body) });

export const sendStaffPasswordReset = (userId: string) =>
  request<{ ok: boolean; email: string }>(`/api/admin/users/${userId}/password-reset`, { method: "POST" });

export async function fetchUserAccess(userId: string): Promise<UserAccess> {
  return request<UserAccess>(`/api/admin/users/${userId}/access`);
}

export async function setUserRoles(userId: string, roles: string[]): Promise<{ id: string; baseRole: string; roles: string[] }> {
  return request(`/api/admin/users/${userId}/roles`, { method: "PATCH", body: JSON.stringify({ roles }) });
}

export async function setUserPermissions(userId: string, permissions: string[]): Promise<{ id: string; permissions: string[] }> {
  return request(`/api/admin/users/${userId}/permissions`, { method: "PATCH", body: JSON.stringify({ permissions }) });
}

export async function createRdvAccount(payload: { prenom: string; nom: string; email: string; password: string }): Promise<RdvUser> {
  return request<RdvUser>("/api/admin/rdv", { method: "POST", body: JSON.stringify(payload) });
}

export async function fetchRdvUsers(): Promise<RdvUser[]> {
  return request<RdvUser[]>("/api/admin/rdv");
}

export async function fetchRdvAssignments(): Promise<RdvAssignment[]> {
  return request<RdvAssignment[]>("/api/admin/rdv-assignments");
}

export async function setRdvCountries(rdvUserId: string, countryIds: string[]): Promise<{ rdvUserId: string; countryIds: string[] }> {
  return request(`/api/admin/rdv-assignments/${rdvUserId}`, { method: "PUT", body: JSON.stringify({ countryIds }) });
}

export type RdvStudent = {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  countryId: string;
  countryName: string;
  universityId: string;
  universityName: string;
  programmeTitle: string | null;
  status: string;
  visaStatus: string | null;
  updatedAt: string;
};

export async function fetchRdvStudents(rdvUserId: string): Promise<RdvStudent[]> {
  return request<RdvStudent[]>(`/api/admin/rdv/${rdvUserId}/students`);
}

// Étudiants suivis par le Gestionnaire seulement via l'entretien d'orientation (id = entretien).
export type RdvOrientation = {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  countryId: string;
  countryName: string;
  status: "ORIENTATION" | "ORIENTATION_DONE";
};

export async function fetchRdvOrientations(rdvUserId: string): Promise<RdvOrientation[]> {
  return request<RdvOrientation[]>(`/api/admin/rdv/${rdvUserId}/orientations`);
}

export type UnassignedVisaApplication = {
  id: string;
  studentId: string;
  studentName: string;
  countryName: string;
  universityName: string;
  decisionAt: string | null;
};

export async function fetchUnassignedVisaApplications(): Promise<UnassignedVisaApplication[]> {
  return request<UnassignedVisaApplication[]>("/api/admin/rdv-unassigned-applications");
}

// ==========================================
// STUDENT DETAIL + DOCUMENT REVIEW (Sales/Admin)
// ==========================================
export async function fetchStudentDetail(studentId: string): Promise<{ user: AuthUser; profile: StudentProfile }> {
  return request<{ user: AuthUser; profile: StudentProfile }>(`/api/students/${studentId}`);
}

export async function fetchStudentDocuments(studentId: string): Promise<StudentDocumentChecklistItem[]> {
  return request<StudentDocumentChecklistItem[]>(`/api/students/${studentId}/documents`);
}

export async function rejectDocumentAsRdv(
  studentId: string,
  name: string,
  reason: string,
  universityId?: string | null
): Promise<StudentDocumentChecklistItem> {
  return request<StudentDocumentChecklistItem>(`/api/students/${studentId}/documents/rdv-reject`, {
    method: "PATCH",
    body: JSON.stringify({ name, reason, universityId: universityId || undefined })
  });
}

export async function reviewStudentDocument(
  studentId: string,
  name: string,
  status: "VALIDATED" | "REJECTED",
  reason?: string,
  universityId?: string | null
): Promise<StudentDocumentChecklistItem> {
  return request<StudentDocumentChecklistItem>(`/api/students/${studentId}/documents/review`, {
    method: "PATCH",
    body: JSON.stringify({ name, status, reason, universityId: universityId || undefined })
  });
}

// ==========================================
// CANDIDATURES MULTIPLES (jusqu'à 3 en même temps)
// ==========================================
export type UniversityChoice = {
  id: string;
  studentId: string;
  countryId: string;
  countryName: string;
  universityId: string;
  universityName: string;
  /** Université conventionnée (documents définis par l'admin). */
  partner: boolean;
  fieldOfStudy: string;
  addedByRole: string;
  applicationId: string | null;
  applicationStatus: string | null;
  specificDocsCount: number;
};

export type UniversityChoicesSummary = { limit: number; used: number; legacy?: boolean; choices: UniversityChoice[] };

export type StudentInterview = {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  countryId: string;
  countryName: string;
  rdvId: string | null;
  rdvName: string | null;
  rdvEmail: string | null;
  rdvPhone: string | null;
  confirmedAt: string | null;
  status: "PENDING" | "SCHEDULED" | "COMPLETED";
  scheduledAt: string | null;
  meetLink: string | null;
  completedAt: string | null;
  createdAt: string;
  // Université écrite par l'étudiant dans sa fiche : proposition à valider pendant la réunion.
  proposal?: { universityName: string; fieldOfStudy: string } | null;
};

export type RdvOption = { id: string; name: string; specialist: boolean; activeLoad: number };
export type StaffInterview = StudentInterview & { options: RdvOption[] };

export async function fetchStudentInterviews(studentId: string): Promise<StaffInterview[]> {
  return request<StaffInterview[]>(`/api/students/${studentId}/interviews`);
}

export async function assignInterviewRdv(id: string, rdvId: string): Promise<StudentInterview> {
  return request<StudentInterview>(`/api/interviews/${id}/assign`, { method: "PATCH", body: JSON.stringify({ rdvId }) });
}

export type InterviewPick = { countryId?: string; universityId?: string; universityName?: string; fieldOfStudy: string };

export async function fetchMyInterviews(): Promise<StudentInterview[]> {
  return request<StudentInterview[]>("/api/students/me/interviews");
}

export async function fetchRdvInterviews(): Promise<StudentInterview[]> {
  return request<StudentInterview[]>("/api/rdv/me/interviews");
}

export async function scheduleStudentInterview(id: string, payload: { date: string; link?: string }): Promise<StudentInterview> {
  return request<StudentInterview>(`/api/interviews/${id}/schedule`, { method: "PATCH", body: JSON.stringify(payload) });
}

export async function chooseInterviewUniversities(id: string, picks: InterviewPick[]): Promise<StudentInterview> {
  return request<StudentInterview>(`/api/interviews/${id}/universities`, { method: "POST", body: JSON.stringify({ picks }) });
}

export type UniversityPickerItem = { id: string; countryId: string; name: string; partner: boolean };

export type UniversityChoicePayload = {
  countryId: string;
  universityId?: string;
  universityName?: string;
  fieldOfStudy: string;
};

export async function fetchMyUniversityChoices(): Promise<UniversityChoicesSummary> {
  return request<UniversityChoicesSummary>("/api/students/me/university-choices");
}

export async function addMyUniversityChoice(payload: UniversityChoicePayload): Promise<UniversityChoicesSummary> {
  return request<UniversityChoicesSummary>("/api/students/me/university-choices", { method: "POST", body: JSON.stringify(payload) });
}

export async function fetchStudentUniversityChoices(studentId: string): Promise<UniversityChoicesSummary> {
  return request<UniversityChoicesSummary>(`/api/students/${studentId}/university-choices`);
}

export async function addStudentUniversityChoice(studentId: string, payload: UniversityChoicePayload): Promise<UniversityChoicesSummary> {
  return request<UniversityChoicesSummary>(`/api/students/${studentId}/university-choices`, { method: "POST", body: JSON.stringify(payload) });
}

export async function removeUniversityChoice(choiceId: string): Promise<UniversityChoicesSummary> {
  return request<UniversityChoicesSummary>(`/api/university-choices/${choiceId}`, { method: "DELETE" });
}

export async function fetchUniversityPicker(countryId: string): Promise<UniversityPickerItem[]> {
  return request<UniversityPickerItem[]>(`/api/countries/${countryId}/university-picker`);
}

// Documents propres à une université (admin : toutes ; conseiller(ère) commercial(e) : hors conventions).
export async function fetchUniversityDocuments(universityId: string): Promise<DocumentRequirement[]> {
  return request<DocumentRequirement[]>(`/api/universities/${universityId}/documents`);
}

export async function createUniversityDocument(universityId: string, payload: DocumentRequirementPayload): Promise<DocumentRequirement> {
  return request<DocumentRequirement>(`/api/universities/${universityId}/documents`, { method: "POST", body: JSON.stringify(payload) });
}

export async function updateUniversityDocument(id: string, payload: DocumentRequirementPayload): Promise<DocumentRequirement> {
  return request<DocumentRequirement>(`/api/university-documents/${id}`, { method: "PUT", body: JSON.stringify(payload) });
}

export async function setUniversityDocumentActive(id: string, active: boolean): Promise<DocumentRequirement> {
  return request<DocumentRequirement>(`/api/university-documents/${id}/active`, { method: "PATCH", body: JSON.stringify({ active }) });
}

export async function deleteUniversityDocument(id: string): Promise<{ success: boolean; id: string }> {
  return request<{ success: boolean; id: string }>(`/api/university-documents/${id}`, { method: "DELETE" });
}

export async function setUniversityPartner(id: string, partner: boolean): Promise<CountryUniversity> {
  return request<CountryUniversity>(`/api/admin/universities/${id}/partner`, { method: "PATCH", body: JSON.stringify({ partner }) });
}

// ==========================================
// AVIS (Témoignages)
// ==========================================
export type AvisStatus = "pending" | "approved" | "rejected";
export type AvisSource = "manual" | "student";

export type AvisTranslations = Partial<Record<"en" | "ar", Partial<Record<"content" | "programme" | "author_name", string>>>>;

export type Avis = {
  id: string;
  author_name: string;
  author_country?: string;
  author_photo?: string;
  programme?: string;
  rating: number;
  content: string;
  source: AvisSource;
  student_id?: string;
  status: AvisStatus;
  display_order: number;
  translations?: AvisTranslations;
  created_at: string;
  updated_at: string;
};

export type AvisPayload = Partial<Omit<Avis, "id" | "created_at" | "updated_at">>;

export async function fetchPublicAvis(): Promise<Avis[]> {
  const res = await fetch(`${API_URL}/api/public/avis`);
  if (!res.ok) throw new Error("Erreur de chargement des avis");
  return res.json();
}

export async function fetchAdminAvis(status?: AvisStatus): Promise<Avis[]> {
  const query = status ? `?status=${status}` : "";
  return request<Avis[]>(`/api/admin/avis${query}`);
}

export async function createManualAvis(payload: AvisPayload): Promise<Avis> {
  return request<Avis>("/api/admin/avis", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export async function updateAvis(id: string, payload: AvisPayload): Promise<Avis> {
  return request<Avis>(`/api/admin/avis/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

export async function patchAvisStatus(id: string, status: AvisStatus): Promise<Avis> {
  return request<Avis>(`/api/admin/avis/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status })
  });
}

export async function deleteAvis(id: string): Promise<{ success: boolean }> {
  return request<{ success: boolean }>(`/api/admin/avis/${id}`, {
    method: "DELETE"
  });
}

export async function submitStudentAvis(payload: { rating: number; content: string; programme?: string }): Promise<{ message: string; avis: Avis }> {
  return request<{ message: string; avis: Avis }>("/api/students/avis", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

// ==========================================
// FINANCE : tarifs par pays, plans de paiement (2 tranches), paiements
// ==========================================
export type Currency = "TND" | "EUR";
export type PaymentMethod = "CASH" | "TRANSFER" | "CARD" | "CHEQUE";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Espèces",
  TRANSFER: "Virement",
  CARD: "Carte",
  CHEQUE: "Chèque"
};

export function formatMoney(amount: number, currency: Currency | string): string {
  const symbol = currency === "EUR" ? "€" : "DT";
  return `${amount.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${symbol}`;
}

export type LevelPricing = {
  levelId: string;
  levelName: string;
  configured: boolean;
  currency: Currency;
  tranche1: number | null;
  tranche2: number | null;
};

export type CountryPricing = {
  countryId: string;
  countryName: string;
  code: string;
  configured: boolean;
  currency: Currency;
  tranche1: number | null;
  tranche2: number | null;
  /** Un tarif par niveau du programme. Vide si le pays n'a aucun niveau. */
  levels?: LevelPricing[];
};

export type TrancheState = {
  /** Montant à payer, remise déduite. */
  due: number;
  paid: number;
  remaining: number;
  complete: boolean;
  /** Prix catalogue de la tranche (avant remise). */
  base?: number;
  /** Remise accordée sur la tranche (0 si aucune). */
  discount?: number;
  /** Date limite promise pour payer le reste (AAAA-MM-JJ). */
  deadline?: string | null;
};

export type PaymentPlan = {
  id: string;
  studentId: string;
  studentName: string;
  countryId: string;
  countryName: string;
  currency: Currency;
  salesId: string | null;
  salesName: string | null;
  dossierStage: string | null;
  tranche1: TrancheState;
  tranche2: TrancheState;
  total: number;
  paidTotal: number;
  remainingTotal: number;
  /** Tranche 2 exigible : une université de ce pays a accepté l'étudiant. */
  tranche2Due: boolean;
  /** Montant à payer maintenant (sans la tranche 2 tant qu'elle n'est pas due). */
  dueNow: number;
  status: "PAID" | "PARTIAL" | "UNPAID";
  late: boolean;
  levelId?: string | null;
  levelName?: string | null;
};

export type StudentPayment = {
  id: string;
  planId: string;
  countryName: string;
  tranche: 1 | 2;
  amount: number;
  currency: Currency;
  method: PaymentMethod;
  methodLabel: string;
  paidAt: string;
  /** Reçu automatique (001-2026). */
  receiptNumber: string | null;
  /** Numéro du chèque ou code du virement (absent pour espèces et carte). */
  reference: string | null;
  referenceLabel: string | null;
  studentId?: string;
  studentName?: string;
  recordedByName: string | null;
  recordedByRole: string;
  status: "ACTIVE" | "CANCELLED";
  cancelReason: string | null;
  createdAt: string;
};

/** Mode de paiement qui demande un numéro à saisir, avec son libellé. */
export const PAYMENT_REFERENCE_LABELS: Partial<Record<PaymentMethod, string>> = {
  CHEQUE: "Numéro du chèque"
};

export type DiscountKind = "PERCENT" | "AMOUNT";

export type PaymentDiscount = {
  id: string;
  planId: string;
  tranche: 1 | 2;
  kind: DiscountKind;
  /** Pourcentage (kind PERCENT) ou montant dans la monnaie du plan (kind AMOUNT). */
  value: number;
  /** Montant de la remise dans la monnaie du plan. */
  amount: number;
  reason: string | null;
  status: "ACTIVE" | "CANCELLED";
  createdByName: string | null;
  createdByRole: "ADMIN" | "SALES";
  createdAt: string;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancelReason: string | null;
};

export type StudentPaymentsSummary = {
  plans: PaymentPlan[];
  payments: StudentPayment[];
  discounts?: PaymentDiscount[];
  canCancel: boolean;
  /** Le conseiller de l'étudiant et l'admin peuvent accorder une remise. */
  canDiscount?: boolean;
};

export type DiscountPayload = { countryId: string; tranche: 1 | 2; kind: DiscountKind; value: number; reason?: string };

export type RecordPaymentPayload = {
  countryId: string;
  tranche: 1 | 2;
  amount?: number;
  method: PaymentMethod;
  paidAt?: string;
  reference?: string;
  /** Paiement partiel : date limite pour payer le reste. */
  deadline?: string;
};

type CurrencyBucket = { collected: number; remaining: number };
export type FinanceOverview = {
  collected: Partial<Record<Currency, { total: number; month: number }>>;
  remaining: Partial<Record<Currency, number>>;
  lateCount: number;
  planCount: number;
  commissionsDue: number;
  visaBlocked: number;
  byCountry: Array<{ name: string; byCurrency: Partial<Record<Currency, CurrencyBucket>> }>;
  bySales: Array<{ name: string; byCurrency: Partial<Record<Currency, CurrencyBucket>> }>;
};

// ── Facturation (chèques et virements) ──
export type InvoicingPayment = {
  id: string;
  receiptNumber: string | null;
  tranche: 1 | 2;
  countryName: string;
  method: "CHEQUE" | "TRANSFER";
  methodLabel: string;
  referenceLabel: string;
  reference: string | null;
  paidAt: string;
  amount: number;
  currency: Currency;
  invoiceId: string | null;
  invoiceNumber: string | null;
};

export type InvoicingStudent = {
  studentId: string;
  name: string;
  email: string;
  payments: InvoicingPayment[];
  invoices: Array<{ id: string; number: string; issuedAt: string; total: number; currency: Currency; lines: number; hasCancelled: boolean }>;
  toInvoiceCount: number;
  toInvoiceTotals: Partial<Record<Currency, number>>;
};

export async function fetchInvoicing() {
  return request<{ students: InvoicingStudent[] }>("/api/admin/finance/invoicing");
}

export async function createInvoice(studentId: string, paymentIds: string[]) {
  return request<{ id: string; number: string; total: number; currency: Currency; issuedAt: string }>("/api/admin/finance/invoices", {
    method: "POST",
    body: JSON.stringify({ studentId, paymentIds })
  });
}

// Télécharge le PDF d'une facture (route protégée : le jeton est envoyé dans l'en-tête).
export async function downloadInvoicePdf(invoiceId: string, number: string) {
  const session = getSession();
  const response = await fetch(`${API_URL}/api/admin/finance/invoices/${invoiceId}/pdf`, {
    headers: session?.token ? { Authorization: `Bearer ${session.token}` } : {}
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Impossible de télécharger la facture.");
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = `Facture-${number}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export type FinanceStats = {
  months: Array<{
    month: string;
    currency: Currency;
    collected: number;
    count: number;
    tranche1: number;
    tranche2: number;
    methods: Record<PaymentMethod, number>;
    cancelledCount: number;
    cancelledAmount: number;
  }>;
  byCountry: Array<{ month: string; currency: Currency; name: string; collected: number }>;
  bySales: Array<{ month: string; currency: Currency; name: string; collected: number }>;
  billed: Array<{ month: string; currency: Currency; plans: number; due: number }>;
  /** Encaissé par étudiant et par mois, avec université, genre, région, niveau et session. */
  dimensions: Array<{ month: string; currency: Currency; studentId: string; university: string; gender: string; region: string; level: string; intake: string; collected: number }>;
  /** Remises actives (mois d'octroi). */
  discounts: Array<{ month: string; currency: Currency; tranche: number; amount: number; countryName: string; role: string; grantedBy: string }>;
  receivables: FinanceReceivables;
};

export type ReceivableLine = { planId: string; studentId: string; studentName: string; countryName: string; salesName: string | null; currency: Currency };
export type FinanceReceivables = {
  recovery: Partial<Record<Currency, {
    billed: number; collected: number; exigible: number; collectedExigible: number;
    t1Due: number; t1Paid: number; t2Due: number; t2Paid: number; plans: number; fullyPaid: number; overpaid: number;
  }>>;
  partial: Array<ReceivableLine & { total: number; paid: number; remaining1: number; remaining2: number; remainingTotal: number; dueNow: number; tranche2Due: boolean; late: boolean }>;
  aging: Array<ReceivableLine & { tranche: number; amount: number; days: number; bucket: string }>;
  agingBuckets: Array<{ id: string; label: string }>;
};

export async function fetchFinanceStats(): Promise<FinanceStats> {
  return request<FinanceStats>("/api/admin/finance/stats");
}

export async function fetchFinanceOverview(): Promise<FinanceOverview> {
  return request<FinanceOverview>("/api/admin/finance/overview");
}

export type FinanceCharge = {
  id: string;
  kind: "FIXED" | "VARIABLE";
  label: string;
  basis: "AMOUNT" | "PERCENT";
  amount: number;
  percent: number | null;
  startsOn: string | null;
  endsOn: string | null;
  spentOn: string | null;
  rhythm: "MONTHLY" | "QUARTERLY" | "SEMESTER";
  periods: number | null;
  yearCost: number;
};

export type FinanceExercise = {
  year: number;
  collected: number;
  collectedEur: number;
  salaries: number;
  commissions: number;
  salaryPayments: Array<{ id: string; userId: string; prenom: string; nom: string; month: string; amount: number; paidOn: string }>;
  personnel: number;
  fixed: number;
  variable: number;
  result: number;
  charges: FinanceCharge[];
};

export const fetchFinanceExercise = (year?: number) =>
  request<FinanceExercise>(`/api/admin/finance/exercise${year ? `?year=${year}` : ""}`);

export const saveFinanceCharge = (body: Record<string, unknown>) =>
  request<FinanceExercise>("/api/admin/finance/charges", { method: "POST", body: JSON.stringify(body) });

export const removeFinanceCharge = (id: string, year: number) =>
  request<FinanceExercise>(`/api/admin/finance/charges/${id}?year=${year}`, { method: "DELETE" });

export async function fetchFinancePlans(filters: { status?: string; countryId?: string; salesId?: string; q?: string } = {}): Promise<PaymentPlan[]> {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => value && params.set(key, value));
  return request<PaymentPlan[]>(`/api/admin/finance/plans?${params.toString()}`);
}

export async function fetchFinancePricing(): Promise<CountryPricing[]> {
  return request<CountryPricing[]>("/api/admin/finance/pricing");
}

export async function saveFinancePricing(countryId: string, payload: { currency: Currency; tranche1: number; tranche2: number; levelId?: string }): Promise<CountryPricing> {
  return request<CountryPricing>(`/api/admin/finance/pricing/${countryId}`, { method: "PUT", body: JSON.stringify(payload) });
}

export async function removeFinancePricing(countryId: string, levelId?: string): Promise<CountryPricing> {
  const query = levelId ? `?levelId=${encodeURIComponent(levelId)}` : "";
  return request<CountryPricing>(`/api/admin/finance/pricing/${countryId}${query}`, { method: "DELETE" });
}

export async function setStudentDestination(studentId: string, payload: { countryId: string; levelId?: string }): Promise<{ profile: StudentProfile }> {
  return request(`/api/students/${studentId}/destination`, { method: "PATCH", body: JSON.stringify(payload) });
}

// Tarif d'un pays (conseiller(ère) commercial(e) : pour confirmer la tranche 1 à la création d'un code).
export async function fetchCountryPricing(countryId: string): Promise<CountryPricing> {
  return request<CountryPricing>(`/api/finance/pricing/${countryId}`);
}

export async function fetchStudentPayments(studentId: string): Promise<StudentPaymentsSummary> {
  return request<StudentPaymentsSummary>(`/api/students/${studentId}/payments`);
}

// Paiements de l'étudiant connecté (lecture seule).
export async function fetchMyPayments(): Promise<StudentPaymentsSummary> {
  return request<StudentPaymentsSummary>("/api/students/me/payments");
}

export async function recordStudentPayment(studentId: string, payload: RecordPaymentPayload): Promise<StudentPaymentsSummary> {
  return request<StudentPaymentsSummary>(`/api/students/${studentId}/payments`, { method: "POST", body: JSON.stringify(payload) });
}

// Remise sur une tranche : le conseiller de l'étudiant (l'admin est prévenu) ou l'admin.
export async function applyStudentDiscount(studentId: string, payload: DiscountPayload): Promise<StudentPaymentsSummary> {
  return request<StudentPaymentsSummary>(`/api/students/${studentId}/discounts`, { method: "POST", body: JSON.stringify(payload) });
}

export async function cancelStudentDiscount(discountId: string, reason: string): Promise<StudentPaymentsSummary> {
  return request<StudentPaymentsSummary>(`/api/discounts/${discountId}/cancel`, { method: "PATCH", body: JSON.stringify({ reason }) });
}

export async function fetchPaymentJournal(filters: { q?: string; method?: string; status?: string } = {}): Promise<StudentPayment[]> {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => value && params.set(key, value));
  return request<StudentPayment[]>(`/api/admin/finance/payments?${params.toString()}`);
}

export async function updateStudentPaymentDate(paymentId: string, paidAt: string): Promise<StudentPaymentsSummary> {
  return request<StudentPaymentsSummary>(`/api/payments/${paymentId}/date`, { method: "PATCH", body: JSON.stringify({ paidAt }) });
}

export async function cancelStudentPayment(paymentId: string, reason: string): Promise<StudentPaymentsSummary> {
  return request<StudentPaymentsSummary>(`/api/payments/${paymentId}/cancel`, { method: "PATCH", body: JSON.stringify({ reason }) });
}

// ==========================================
// ESPACE CONSEILLER : vue d'ensemble de ses étudiants
// ==========================================
export type SalesAttentionItem = {
  key: string; tone: "danger" | "warning" | "info"; weight: number; text: string; action?: string; applicationId?: string; snoozable?: boolean;
  /** « choose-rdv » : entretien d'orientation en attente du choix du Gestionnaire de dossiers. */
  interviewId?: string;
  proposedRdvId?: string | null;
  rdvOptions?: { id: string; name: string; specialist: boolean; activeLoad: number }[];
};

// Contact fait : l'action disparaît et revient le lendemain de la date de relance si rien n'a changé.
export async function contactSalesAction(studentId: string, key: string, followupOn?: string): Promise<{ ok: boolean; followupOn: string }> {
  return request<{ ok: boolean; followupOn: string }>(`/api/sales/students/${studentId}/action-contact`, { method: "POST", body: JSON.stringify({ key, followupOn }) });
}

export type SalesOverviewStudent = {
  id: string;
  /** Étudiant d'un conseiller(ère) commercial(e) en congé, traité en remplacement. */
  coverOwnerName?: string | null;
  prenom: string;
  nom: string;
  email: string;
  phone: string;
  city: string;
  avatarUrl: string;
  isActive: boolean;
  createdAt: string | null;
  preferredCountries: string[];
  targetField: string;
  /** Session de départ (ex. « Février 2027 ») ; fixée par le conseiller ou l'admin. */
  targetIntake: string;
  /** "MALE" | "FEMALE" | "" (anciens comptes : à renseigner par le conseiller). */
  gender?: string;
  onboardingCompleted: boolean;
  stage: PipelineStageKey;
  /** Date de reprise si le dossier est « En attente ». */
  holdUntil?: string | null;
  docs: { toReview: number; rejected: number; validated: number };
  passport: { status: PassportStatus; expiresOn: string; monthsLeft: number | null };
  payment: { late: boolean; status: "PAID" | "PARTIAL" | "UNPAID"; remaining: Array<{ currency: Currency; amount: number }> } | null;
  choices: number;
  application: { id: string; status: string; visaStatus: string | null; universityName: string; fieldOfStudy: string; countryName: string } | null;
  nextInterviewAt: string | null;
  attention: SalesAttentionItem[];
  score: number;
  blockers?: StudentBlockers | null;
};

export type SalesOverview = {
  stages: Array<{ key: string; label: string }>;
  stageCounts: Record<string, number>;
  /** Les 4 prochaines sessions proposées. */
  intakes: string[];
  kpis: { students: number; needAttention: number; docsToReview: number; paymentsLate: number; inProgress: number; visasObtained: number };
  students: SalesOverviewStudent[];
};

export async function fetchSalesOverview(): Promise<SalesOverview> {
  return request<SalesOverview>("/api/sales/me/overview");
}

export type StaffProfileEdit = Partial<{
  prenom: string; nom: string; email: string; dateNaissance: string;
  gender: string; phone: string; nationality: string; residenceCountry: string; city: string; governorate: string;
  currentStudyLevel: string; lastDiploma: string; studyField: string; currentInstitution: string;
  targetField: string; targetIntake: string; targetUniversity: string; annualBudget: string;
}>;
// Historique des modifications de la fiche par l'équipe (admin seulement).
export type StudentProfileChange = { id: string; changedAt: string; changedByName: string | null; changedByRole: string | null; field: string; oldValue: string | null; newValue: string | null };
export async function fetchStudentProfileHistory(studentId: string): Promise<StudentProfileChange[]> {
  return request<StudentProfileChange[]>(`/api/students/${studentId}/profile-history`);
}

export async function updateStudentProfileByStaff(studentId: string, payload: StaffProfileEdit): Promise<{ user: AuthUser; profile: StudentProfile }> {
  return request(`/api/students/${studentId}/profile`, { method: "PATCH", body: JSON.stringify(payload) });
}

export type CommissionClaim = {
  id: string;
  userId: string;
  userName?: string;
  role?: CommissionRole;
  studentId: string | null;
  studentName: string | null;
  earningId: string | null;
  stage: CommissionStage | null;
  stageLabel: string | null;
  message: string;
  status: "OPEN" | "RESOLVED" | "REJECTED";
  adminNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  earnings?: { id: string; stage: CommissionStage; stageLabel: string; amountDinar: number; earnedAt: string; paid: boolean }[];
};
export async function fetchMyCommissionClaims() {
  return request<CommissionClaim[]>("/api/me/commission-claims");
}
export async function fetchMyCommissionStudents() {
  return request<{ id: string; name: string }[]>("/api/me/commission-claims/students");
}
export async function createCommissionClaim(payload: { studentId?: string; earningId?: string; stage?: string; message: string }) {
  return request<CommissionClaim>("/api/me/commission-claims", { method: "POST", body: JSON.stringify(payload) });
}
export async function fetchAdminCommissionClaims(status?: string) {
  return request<CommissionClaim[]>(`/api/admin/commission-claims${status ? `?status=${status}` : ""}`);
}
export async function resolveCommissionClaim(id: string, payload: { status: "RESOLVED" | "REJECTED"; note?: string }) {
  return request<CommissionClaim>(`/api/admin/commission-claims/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}


// ── Comptes Manager (admin seulement) ───────────────────────────────────────
export type ManagerAccount = {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  isActive: boolean;
  pages: string[];
  lastLoginAt: string | null;
  createdAt: string;
};
export const fetchManagers = () => request<{ pages: string[]; managers: ManagerAccount[] }>("/api/admin/managers");
export const createManager = (body: { prenom: string; nom: string; email: string; password: string; pages: string[] }) =>
  request<ManagerAccount>("/api/admin/managers", { method: "POST", body: JSON.stringify(body) });
export const setManagerPages = (id: string, pages: string[]) =>
  request<ManagerAccount>(`/api/admin/managers/${id}/pages`, { method: "PATCH", body: JSON.stringify({ pages }) });
export const setManagerActive = (id: string, isActive: boolean) =>
  request<ManagerAccount>(`/api/admin/managers/${id}/active`, { method: "PATCH", body: JSON.stringify({ isActive }) });
export const resetManagerPassword = (id: string, password: string) =>
  request<ManagerAccount>(`/api/admin/managers/${id}/password`, { method: "POST", body: JSON.stringify({ password }) });
export const deleteManager = (id: string) => request<{ ok: boolean }>(`/api/admin/managers/${id}`, { method: "DELETE" });


// ── Actions prioritaires (Reporter / Terminer) ──────────────────────────────
export type PriorityActionItem = {
  key: string;
  studentId: string | null;
  student: string;
  problem: string;
  sinceDays: number;
  tone: "danger" | "warning" | "success";
  link?: string;
  actionLabel?: string;
  countdown?: number | null;
};

export function fetchMyPriorityActions() {
  return request<{ items: PriorityActionItem[] }>("/api/rdv/me/priority-actions");
}

export function actOnPriorityAction(body: { key: string; action: "SNOOZE" | "DONE"; signature?: number }) {
  return request<{ ok: boolean; returnOn: string | null }>("/api/priority-actions", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

// Sessions de départ proposées (les 4 prochaines : février / septembre).
export async function fetchIntakes(): Promise<string[]> {
  return request<{ intakes: string[] }>("/api/intakes").then((r) => r.intakes || []);
}
