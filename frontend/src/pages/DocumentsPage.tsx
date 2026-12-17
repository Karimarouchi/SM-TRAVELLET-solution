import VisaDocumentsChecklist from "@/components/VisaDocumentsChecklist";
import { SkeletonRows } from "@/components/ui/skeleton";
import TranslationSlot from "@/components/TranslationSlot";
import { Confetti } from "@/components/espace/AcceptanceCelebration";
import { fetchMyDocuments, fetchMyVisaChecklist, getSession, openProtectedFile, uploadMyDocument, type StudentDocumentChecklistItem, type VisaDocumentChecklistItem } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Info,
  PartyPopper,
  FileText,
  FolderOpen,
  Globe2,
  GraduationCap,
  Plane,
  Upload,
  XCircle
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";

function statusMeta(t: (fr: string, en: string) => string): Record<StudentDocumentChecklistItem["status"], { label: string; color: string; icon: typeof Clock }> {
  return {
    PENDING: { label: t("À déposer", "To upload"), color: "bg-slate-100 text-slate-600 border-slate-200", icon: Clock },
    SUBMITTED: { label: t("Envoyé · en vérification", "Sent · under review"), color: "bg-amber-50 text-amber-700 border-amber-200", icon: Clock },
    VALIDATED: { label: t("Validé", "Approved"), color: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: CheckCircle2 },
    REJECTED: { label: t("Refusé · à renvoyer", "Rejected · resend"), color: "bg-red-50 text-red-600 border-red-200", icon: XCircle }
  };
}

function acceptAttr(type: StudentDocumentChecklistItem["acceptedFileTypes"]) {
  if (type === "IMAGE") return "image/png,image/jpeg,image/webp";
  if (type === "PDF") return "application/pdf";
  return "image/png,image/jpeg,image/webp,application/pdf";
}

function typeLabel(type: StudentDocumentChecklistItem["acceptedFileTypes"], t: (fr: string, en: string) => string) {
  if (type === "IMAGE") return t("Image (PNG/JPG/WEBP)", "Image (PNG/JPG/WEBP)");
  if (type === "PDF") return "PDF";
  return t("Image ou PDF", "Image or PDF");
}

// « À quoi ça sert » : une phrase simple pour les documents les plus courants (reconnus par leur nom).
function docPurpose(name: string, t: (fr: string, en: string) => string): string | null {
  const n = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/tradui|apostill/.test(n)) return t("La version officielle traduite, exigée par l'université du pays.", "The official translated version required by the university.");
  if (/passeport/.test(n)) return t("Il prouve votre identité et servira ensuite pour la demande de visa.", "It proves your identity and is used later for the visa application.");
  if (/releve/.test(n)) return t("L'université s'en sert pour étudier votre niveau et votre candidature.", "The university uses it to assess your level and application.");
  if (/diplome|bac\b/.test(n)) return t("Il prouve que vous avez le niveau requis pour la formation demandée.", "It proves you have the level required for the program.");
  if (/langue/.test(n)) return t("Il montre que vous pourrez suivre les cours dans cette langue.", "It shows you can follow classes in this language.");
  if (/\bcv\b|curriculum/.test(n)) return t("Il présente votre parcours à l'université, en une page.", "It presents your background to the university, on one page.");
  if (/photo/.test(n)) return t("Elle sert pour votre dossier d'inscription et votre carte d'étudiant.", "Used for your enrolment file and student card.");
  if (/motivation/.test(n)) return t("Elle explique pourquoi vous choisissez cette formation.", "It explains why you chose this program.");
  if (/formulaire/.test(n)) return t("Le formulaire officiel de l'université, rempli et signé.", "The university's official form, filled in and signed.");
  return null;
}

function DocumentRow({ doc, onUploaded, onReload }: { doc: StudentDocumentChecklistItem; onUploaded: (updated: StudentDocumentChecklistItem) => void; onReload: () => void }) {
  const { t } = useLanguage();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const meta = statusMeta(t)[doc.status];
  const purpose = docPurpose(doc.name, t);
  // Un document validé reste remplaçable par l'étudiant (règle inchangée).
  const locked = false;
  const StatusIcon = meta.icon;

  const handleFile = (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setError(t("Le fichier dépasse 5 Mo.", "The file exceeds 5 MB."));
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      setUploading(true);
      setError("");
      try {
        const updated = await uploadMyDocument(doc.name, reader.result as string, file.name, doc.universityId);
        onUploaded(updated);
      } catch (err) {
        setError(err instanceof Error ? err.message : t("Échec de l'envoi.", "Upload failed."));
      } finally {
        setUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = "";
  };

  return (
    <div
      data-focus={`doc:${doc.universityId || "pays"}:${doc.name}`}
      // Glisser-déposer un fichier directement sur la carte du document.
      onDragOver={(e) => { if (locked || uploading) return; e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        if (locked || uploading) return;
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleFile(file);
      }}
      className={cn(
        "relative bg-white p-4 transition-colors first:rounded-t-2xl last:rounded-b-2xl sm:p-5",
        dragOver && "bg-brand/[0.06] outline outline-2 -outline-offset-2 outline-brand/50"
      )}
    >
      {dragOver && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-brand/10 text-sm font-bold text-brand">
          <Upload className="mr-2 h-4 w-4" aria-hidden /> {t("Déposez le fichier ici", "Drop the file here")}
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <div>
            <p className="text-sm font-bold text-dark">
              {doc.name}
              {doc.required && <span className="ml-1.5 text-red-500">*</span>}
            </p>
            {doc.description && <p className="mt-0.5 text-xs text-muted">{doc.description}</p>}
            {purpose && doc.status !== "VALIDATED" && (
              <p className="mt-1 flex items-start gap-1 text-[11px] text-mid">
                <Info className="mt-px h-3 w-3 shrink-0 text-brand" aria-hidden /> {purpose}
              </p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {doc.universityName ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                  <GraduationCap className="h-2.5 w-2.5" /> {doc.universityName}
                </span>
              ) : (
                doc.countries.map((c) => (
                  <span key={c} className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-semibold text-brand">
                    <Globe2 className="h-2.5 w-2.5" /> {c}
                  </span>
                ))
              )}
              <span className="text-[10px] text-muted">· {typeLabel(doc.acceptedFileTypes, t)}</span>
            </div>
          </div>
        </div>
        {doc.status !== "PENDING" && (
          <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold", meta.color)}>
            <StatusIcon className="h-3 w-3" /> {meta.label}
          </span>
        )}
      </div>

      {doc.status === "REJECTED" && doc.rejectionReason && (
        <div className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {doc.rejectionReason}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {!locked && <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className={cn("inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-transform duration-150 ease-[cubic-bezier(.23,1,.32,1)] active:scale-[0.97] disabled:opacity-60", doc.status === "REJECTED" ? "bg-red-600 text-white hover:bg-red-700" : doc.fileUrl ? "border border-line bg-white text-mid hover:border-brand hover:text-brand" : "bg-brand/10 text-brand hover:bg-brand/15")}
        >
          {uploading ? (
            <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          {doc.fileUrl ? t("Remplacer le fichier", "Replace file") : t("Déposer ou glisser le fichier", "Upload or drop the file")}
        </button>}
        {doc.fileUrl && (
          <button
            type="button"
            onClick={() => openProtectedFile(doc.fileUrl!).catch((err) => setError(err instanceof Error ? err.message : t("Impossible d'ouvrir ce fichier.", "Unable to open this file.")))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-bold text-mid transition hover:border-brand hover:text-brand"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden /> {t("Voir mon fichier", "View my file")}
          </button>
        )}
        {doc.originalFilename && <span className="max-w-[200px] truncate text-xs text-muted">{doc.originalFilename}</span>}
        <input ref={inputRef} type="file" accept={acceptAttr(doc.acceptedFileTypes)} className="hidden" onChange={onChange} />
      </div>
      {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
      {doc.translation && <TranslationSlot translation={doc.translation} docName={doc.name} mode="student" onChanged={onReload} />}
    </div>
  );
}

export default function DocumentsPage() {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const [documents, setDocuments] = useState<StudentDocumentChecklistItem[]>([]);
  const [visaDocuments, setVisaDocuments] = useState<VisaDocumentChecklistItem[]>([]);
  const [visaAvailable, setVisaAvailable] = useState(false);
  const [visaUploadsOpen, setVisaUploadsOpen] = useState(false);
  const [visaStatus, setVisaStatus] = useState("");
  const [visaCountryName, setVisaCountryName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"dossier" | "visa">(searchParams.get("tab") === "visa" ? "visa" : "dossier");

  const load = () => {
    setLoading(true);
    Promise.all([
      fetchMyDocuments(),
      fetchMyVisaChecklist()
    ])
      .then(([dossierDocs, visaData]) => {
        setDocuments(dossierDocs);
        setVisaDocuments(visaData.checklist);
        setVisaAvailable(Boolean(visaData.application));
        setVisaUploadsOpen(Boolean(visaData.application?.uploadsOpen));
        setVisaStatus(visaData.application?.visaStatus || "");
        setVisaCountryName(visaData.application?.countryName || "");
      })
      .catch((err) => setError(err instanceof Error ? err.message : t("Impossible de charger vos documents.", "Unable to load your documents.")))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleUploaded = (updated: StudentDocumentChecklistItem) => {
    setDocuments((prev) => prev.map((d) => (d.name === updated.name && (d.universityId || null) === (updated.universityId || null) ? updated : d)));
  };

  const handleVisaUploaded = (updated: VisaDocumentChecklistItem) => {
    setVisaDocuments((prev) => prev.map((d) => (d.requirementId === updated.requirementId ? updated : d)));
  };

  const switchTab = (next: "dossier" | "visa") => {
    setTab(next);
    setSearchParams(next === "visa" ? { tab: "visa" } : {}, { replace: true });
  };

  const total = documents.length;
  const done = documents.filter((d) => d.status === "SUBMITTED" || d.status === "VALIDATED").length;
  // Confettis la première fois que tous les documents sont déposés (une fois par étudiant, sur cet appareil).
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    if (loading || !total || done !== total) return;
    const key = `smtravel_docs_complete_${getSession()?.user.id || ""}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
    setCelebrate(true);
  }, [loading, total, done]);
  const visaTotal = visaDocuments.length;
  const visaDone = visaDocuments.filter((d) => d.status === "VALIDATED").length;
  const activeTotal = tab === "dossier" ? total : visaTotal;
  const activeDone = tab === "dossier" ? done : visaDone;

  return (
    <main className="mx-auto max-w-4xl px-4 sm:px-6 pb-16">
      <section className="rounded-[28px] bg-brand-dark px-6 py-7 text-white sm:px-9 sm:py-9">
        <h1 className="font-voyage text-4xl font-semibold tracking-[-0.02em] sm:text-5xl">{t("Vos documents", "Your documents")}</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-violet-100/85">
          {tab === "dossier" ? (
            t(
              "Les documents demandés pour votre inscription. Déposez chacun une seule fois (même s'il sert pour plusieurs pays) : cliquez sur « Déposer », ou glissez simplement le fichier sur le document.",
              "The documents required for your enrolment. Upload each one once (even if it is used for several countries): click « Upload », or simply drag the file onto the document."
            )
          ) : (
            t(
              `Documents requis pour votre demande de visa${visaCountryName ? ` · ${visaCountryName}` : ""}. Votre gestionnaire de dossiers doit valider chaque document avant le dépôt du dossier.`,
              `Documents required for your visa application${visaCountryName ? ` · ${visaCountryName}` : ""}. Your visa officer must approve each document before the file can be submitted.`
            )
          )}
        </p>

        {visaAvailable && (
          <div className="relative mt-6 inline-flex items-center gap-1 rounded-xl bg-white/[0.08] p-1">
            <button
              type="button"
              onClick={() => switchTab("dossier")}
              className={cn(
                "rounded-lg px-4 py-1.5 text-xs font-bold transition",
                tab === "dossier" ? "bg-white text-brand" : "text-violet-100/80 hover:text-white"
              )}
            >
              {t("Documents inscription", "Enrollment documents")}
            </button>
            <button
              type="button"
              onClick={() => switchTab("visa")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-bold transition",
                tab === "visa" ? "bg-white text-brand" : "text-violet-100/80 hover:text-white"
              )}
            >
              <Plane className="h-3.5 w-3.5" /> {t("Documents visa", "Visa documents")}
            </button>
          </div>
        )}

        {activeTotal > 0 && (
          <div className="mt-4 flex items-center gap-3">
            <div className="h-[3px] max-w-xs flex-1 overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-[#c4b5fd] transition-[width] duration-500 ease-out" style={{ width: `${(activeDone / activeTotal) * 100}%` }} />
            </div>
            <span className="text-sm font-semibold tabular-nums text-violet-100">
              {activeDone} / {activeTotal} {tab === "dossier" ? t("déposés", "uploaded") : t("validés", "approved")}
            </span>
          </div>
        )}
      </section>

      {error && (
        <div className="mt-4 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>
      )}

      {loading ? (
        <SkeletonRows rows={6} className="mt-6" />
      ) : tab === "dossier" ? (
        documents.length === 0 ? (
          <div className="mt-16 text-center">
            <FolderOpen className="mx-auto h-12 w-12 text-line" />
            <p className="mt-4 font-display text-lg font-bold text-dark">{t("Aucun document requis pour l'instant", "No documents required yet")}</p>
            <p className="text-sm text-muted">
              {t(
                "Choisissez au moins un pays préféré dans votre profil pour voir la liste des documents à fournir.",
                "Choose at least one preferred country in your profile to see the list of documents to provide."
              )}
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            {done === total && total > 0 && (
              <div className="relative overflow-hidden rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4">
                {celebrate && <Confetti count={70} />}
                <div className="relative flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white"><PartyPopper className="h-6 w-6" aria-hidden /></span>
                  <div>
                    <p className="font-display text-lg font-semibold text-emerald-900">{t("Tous vos documents sont déposés", "All your documents are uploaded")}</p>
                    <p className="text-xs text-emerald-700">{t("Votre conseiller(ère) commercial(e) les vérifie et vous prévient s'il faut en changer un.", "Your advisor reviews them and lets you know if one needs to change.")}</p>
                  </div>
                </div>
              </div>
            )}
            {[
              { key: "todo", title: t("À déposer", "To upload"), tone: "text-amber-700", icon: Upload, items: documents.filter((d) => d.status === "PENDING" || d.status === "REJECTED") },
              { key: "review", title: t("En vérification", "Under review"), tone: "text-sky-700", icon: Clock, items: documents.filter((d) => d.status === "SUBMITTED") },
              { key: "ok", title: t("Validés", "Approved"), tone: "text-emerald-700", icon: CheckCircle2, items: documents.filter((d) => d.status === "VALIDATED") }
            ].filter((group) => group.items.length > 0).map((group) => (
              <section key={group.key} aria-label={group.title}>
                <h2 className="mb-3 flex items-baseline gap-2 font-voyage text-xl font-semibold text-dark">
                  <group.icon className={cn("h-[18px] w-[18px] self-center", group.tone)} aria-hidden /> {group.title}
                  <span className="font-body text-sm font-semibold tabular-nums text-muted">{group.items.length}</span>
                </h2>
                <div className="divide-y divide-line rounded-2xl border border-line bg-white">
                  {group.items.map((doc) => (
                    <div key={`${doc.universityId || "pays"}:${doc.name}`}>
                      {doc.universityName && (
                        <p className="flex items-center gap-1.5 px-4 pt-3 text-xs font-semibold text-violet-700 sm:px-5">
                          <GraduationCap className="h-3.5 w-3.5" aria-hidden /> {t(`Spécifique à ${doc.universityName}`, `Specific to ${doc.universityName}`)}
                        </p>
                      )}
                      <DocumentRow doc={doc} onUploaded={handleUploaded} onReload={load} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      ) : (
        <>
          {!visaUploadsOpen && (
            <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {t("Vos documents visa se déposent dès que votre tranche visa est réglée (totalité, ou une partie avec une date limite pour le reste). Voyez avec votre conseiller.", "Your visa documents can be uploaded once your visa instalment is paid (in full, or partly with a deadline for the rest). Check with your advisor.")}
            </p>
          )}
          <div id="visa-documents" className="scroll-mt-24" />
          <VisaDocumentsChecklist
            documents={visaDocuments}
            onUploaded={handleVisaUploaded}
            locked={!visaUploadsOpen || visaStatus === "SUBMITTED" || visaStatus === "ACCEPTED" || visaStatus === "REJECTED"}
            freezeValidated={visaStatus === "PREPARATION"}
          />
        </>
      )}
    </main>
  );
}
