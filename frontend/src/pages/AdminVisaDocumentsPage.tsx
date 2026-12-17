import VisaDocumentsPanel from "@/components/admin/VisaDocumentsPanel";
import { Plane } from "lucide-react";

// Page dédiée à la gestion des documents VISA par destination — accessible
// avec la seule permission MANAGE_VISA_DOCUMENTS, ou pour un RDV limité à
// ses pays configurés, sans donner accès aux pays/universités/documents du
// dossier universitaire (réservés à /admin/programmes).
export default function AdminVisaDocumentsPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 sm:px-6 pb-16">
      {/* En-tête : violet uni, sans dégradé ni ombre colorée (audit unslop) */}
      <section className="rounded-[28px] bg-brand-dark p-6 text-white sm:p-8">
        <p className="text-sm text-violet-200/80">Documents visa</p>
        <h1 className="mt-1 flex items-center gap-2.5 font-voyage text-3xl font-medium tracking-[-0.01em] sm:text-4xl">
          <Plane className="h-6 w-6 text-violet-200" aria-hidden /> Documents requis pour le visa
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-violet-100/85">
          Par destination. Ces documents sont demandés à l'étudiant une fois son dossier transféré au Gestionnaire de dossiers, en plus de ceux du dossier universitaire.
        </p>
      </section>

      <VisaDocumentsPanel />
    </main>
  );
}
