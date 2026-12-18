import { confirmDialog } from "@/components/ui/dialog-host";
import { startPolling } from "@/lib/polling";
import { SkeletonRows, SkeletonThread } from "@/components/ui/skeleton";
import WhatsAppDiagnosticModal from "@/components/WhatsAppDiagnosticModal";
import WhatsAppCloseModal from "@/components/WhatsAppCloseModal";
import { fetchAssignmentBoard, fetchMyStudents, getSession, type BoardSales, type BoardStudent } from "@/lib/auth";
import {
  assignWhatsAppOwner,
  blockWhatsAppConversation,
  closeWhatsAppConversation,
  closureReason,
  reopenWhatsAppConversation,
  type ClosureReason,
  fetchWhatsAppConversations,
  fetchWhatsAppMessages,
  fetchWhatsAppQuickReplies,
  formatWhatsAppPhone,
  hideWhatsAppMessage,
  linkWhatsAppStudent,
  muteWhatsAppConversation,
  sendWhatsAppMedia,
  sendWhatsAppMessage,
  segmentOf,
  WA_ACCEPTED_FILES,
  WA_MAX_DOCUMENT_BYTES,
  WA_MAX_IMAGE_BYTES,
  WHATSAPP_SEGMENTS,
  type WhatsAppConversation,
  type WhatsAppMessage,
  type WhatsAppSegment
} from "@/lib/whatsapp";
import { playWhatsAppSound } from "@/lib/sounds";
import WhatsAppMedia from "@/components/WhatsAppMedia";
import WhatsAppTemplatePicker from "@/components/WhatsAppTemplatePicker";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/ui/user-avatar";
import {
  AlertCircle,
  ArrowLeft,
  Activity,
  Ban,
  Bell,
  BellOff,
  Bot,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  ExternalLink,
  EyeOff,
  FileText,
  FileWarning,
  Link2,
  Link2Off,
  MessageCircle,
  Paperclip,
  Search,
  Send,
  ShieldCheck,
  UserCog,
  X
} from "lucide-react";
import { KeyboardEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

const MAX_LENGTH = 4096;
const LIST_POLL_MS = 10_000;
const THREAD_POLL_MS = 5_000;
const TEXT_TYPES = ["text", "button", "interactive", "template"];

// Gras façon WhatsApp : *texte* s'affiche en gras (sur une seule ligne).
function withBold(text: string) {
  return text.split(/(\*[^*\n]+\*)/g).map((part, index) =>
    /^\*[^*\n]+\*$/.test(part) ? <strong key={index}>{part.slice(1, -1)}</strong> : part
  );
}

function displayName(item: WhatsAppConversation) {
  return item.studentName || item.profileName || formatWhatsAppPhone(item.phone);
}

function listTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Hier";
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
}

function clock(value: string) {
  return new Date(value).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function dayLabel(value: string) {
  const date = new Date(value);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return "Aujourd'hui";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Hier";
  return date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
}

function StatusTicks({ message }: { message: WhatsAppMessage }) {
  if (message.status === "failed") {
    return (
      <span title={message.error || "Échec de l'envoi"}>
        <AlertCircle className="h-3.5 w-3.5 text-red-500" />
      </span>
    );
  }
  if (message.status === "read") return <CheckCheck className="h-4 w-4 text-[#53bdeb]" />;
  if (message.status === "delivered") return <CheckCheck className="h-4 w-4 text-[#8696a0]" />;
  if (message.status === "sent") return <Check className="h-4 w-4 text-[#8696a0]" />;
  return <Clock className="h-3 w-3 text-[#8696a0]" />;
}

/* ─── Modale : lier la conversation à un étudiant ─────────────────────── */
/* ─── Confirmation : masquer un message (dans l'application seulement) ─── */
function HideMessageModal({ message, onClose, onConfirm }: { message: WhatsAppMessage; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de masquer ce message.");
      setBusy(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[10001] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-md rounded-t-[28px] bg-white p-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] shadow-2xl sm:rounded-[28px]">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
            <EyeOff className="h-5 w-5" />
          </span>
          <h3 className="font-display text-lg font-bold text-dark">Masquer ce message ?</h3>
        </div>
        <p className="mt-3 line-clamp-3 rounded-xl bg-[#d9fdd3] px-3 py-2 text-sm text-[#111b21]">{message.body}</p>
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] leading-snug text-amber-900">
          <p className="font-bold">L'étudiant le verra toujours sur son WhatsApp.</p>
          <p className="mt-1">
            WhatsApp ne permet pas de supprimer un message envoyé depuis l'application. Il sera seulement masqué ici, pour les
            conseillers(ères) commerciaux(ales) et l'admin. Pour corriger une erreur, envoyez plutôt un nouveau message à l'étudiant.
          </p>
        </div>
        {error && <p className="mt-3 text-xs font-semibold text-red-600">{error}</p>}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 rounded-full border border-line py-2.5 text-sm font-bold text-mid">
            Annuler
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            className="flex-1 rounded-full bg-amber-500 py-2.5 text-sm font-bold text-white transition hover:bg-amber-600 disabled:opacity-60"
          >
            {busy ? "..." : "Masquer ici"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function LinkStudentModal({ onClose, onPick }: { onClose: () => void; onPick: (studentId: string) => Promise<void> }) {
  const [search, setSearch] = useState("");
  const [students, setStudents] = useState<BoardStudent[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchMyStudents({ search, pageSize: 20 })
        .then((data) => setStudents(data.students))
        .catch((err) => setError(err instanceof Error ? err.message : "Erreur."));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  async function pick(studentId: string) {
    setBusyId(studentId);
    setError("");
    try {
      await onPick(studentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
      setBusyId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-dark">
            <Link2 className="h-5 w-5 text-brand" /> Lier à un étudiant
          </h3>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-muted hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <p className="mt-1 text-xs text-muted">La conversation sera ensuite suivie par le conseiller(ère) commercial(e) de cet étudiant.</p>
        <label className="mt-4 flex items-center gap-2 rounded-xl border border-line bg-slate-50 px-3 py-2.5 focus-within:border-brand">
          <Search className="h-4 w-4 text-muted" />
          <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom ou email de l'étudiant" className="w-full bg-transparent text-sm outline-none" />
        </label>
        {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
        <div className="mt-3 flex-1 space-y-1 overflow-y-auto">
          {students.map((student) => (
            <button
              key={student.id}
              type="button"
              disabled={busyId !== null}
              onClick={() => pick(student.id)}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-brand/5 disabled:opacity-50"
            >
              <UserAvatar name={`${student.prenom} ${student.nom}`} src={student.avatarUrl} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-dark">{student.prenom} {student.nom}</span>
                <span className="block truncate text-[11px] text-muted">{student.email}{student.phone ? ` · ${student.phone}` : ""}</span>
              </span>
              {busyId === student.id && <span className="text-[11px] text-brand">...</span>}
            </button>
          ))}
          {!students.length && <p className="py-6 text-center text-xs text-muted">Aucun étudiant trouvé.</p>}
        </div>
      </div>
    </div>
  );
}

/* ─── Modale admin : réattribuer la conversation à un sales ───────────── */
function AssignOwnerModal({
  currentOwnerId,
  onClose,
  onPick
}: {
  currentOwnerId: string | null;
  onClose: () => void;
  onPick: (salesId: string | null) => Promise<void>;
}) {
  const [sales, setSales] = useState<BoardSales[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchAssignmentBoard()
      .then((board) => setSales(board.sales.filter((item) => item.isActive)))
      .catch((err) => setError(err instanceof Error ? err.message : "Erreur."));
  }, []);

  async function pick(salesId: string | null) {
    setBusy(true);
    setError("");
    try {
      await onPick(salesId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex max-h-[80vh] w-full max-w-sm flex-col rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-dark">
            <UserCog className="h-5 w-5 text-brand" /> Conseiller(ère) commercial(e)
          </h3>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-muted hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        {error && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">{error}</p>}
        <div className="mt-4 flex-1 space-y-1 overflow-y-auto">
          {sales.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={busy}
              onClick={() => pick(item.id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-brand/5 disabled:opacity-50",
                item.id === currentOwnerId && "bg-brand/10"
              )}
            >
              <UserAvatar name={`${item.prenom} ${item.nom}`} size="sm" />
              <span className="flex-1 truncate text-sm font-semibold text-dark">{item.prenom} {item.nom}</span>
              {item.id === currentOwnerId && <Check className="h-4 w-4 text-brand" />}
            </button>
          ))}
          <button
            type="button"
            disabled={busy}
            onClick={() => pick(null)}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-muted transition hover:bg-slate-100 disabled:opacity-50"
          >
            Laisser non attribuée
          </button>
        </div>
      </div>
    </div>
  );
}

// Boîte de réception WhatsApp (remplit toute la hauteur de la carte qui la
// contient, voir pages/WhatsAppPage).
export default function WhatsAppInbox({ segment }: { segment: WhatsAppSegment }) {
  const me = getSession()?.user;
  const isAdmin = me?.role === "ADMIN";

  const [conversations, setConversations] = useState<WhatsAppConversation[]>([]);
  const [listLoaded, setListLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "unread" | "unassigned" | "blocked">("all");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mobileChat, setMobileChat] = useState(false);

  const [thread, setThread] = useState<WhatsAppMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState("");
  // Fichier en cours d'envoi (image ou document) : le texte devient sa légende.
  const [attachment, setAttachment] = useState<{ file: File; previewUrl: string | null } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [threadLoaded, setThreadLoaded] = useState(false);
  const [quickReplies, setQuickReplies] = useState<Array<{ shortcut: string; text: string }>>([]);
  const [quickIndex, setQuickIndex] = useState(0);
  const [error, setError] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [hideTarget, setHideTarget] = useState<WhatsAppMessage | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [diagnosticOpen, setDiagnosticOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const lastMessageIdRef = useRef<string | null>(null);
  // Dernier message reçu de la conversation ouverte : un son part quand un nouveau arrive pendant qu'on la regarde.
  const lastInboundIdRef = useRef<string | null | undefined>(undefined);
  const preserveScrollRef = useRef<number | null>(null);

  const navigate = useNavigate();
  // Lien direct (?open=<id>, depuis le Dashboard) : ouvre cette conversation une
  // fois la liste chargée, puis nettoie l'adresse.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get("open");
  useEffect(() => {
    if (!requestedId || !listLoaded) return;
    const target = conversations.find((item) => item.id === requestedId && segmentOf(item) === segment);
    if (target) {
      setActiveId(target.id);
      setMobileChat(true);
    }
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedId, listLoaded, conversations.length]);

  // Lien direct par numéro (?openPhone=<chiffres>, depuis un bouton WhatsApp d'une
  // fiche ou d'une liste) : ouvre la conversation de ce contact. Si elle vit dans
  // l'autre messagerie (inscrits ↔ prospects), on y bascule automatiquement. Si
  // aucune conversation n'existe, on reste sur la messagerie (ouverte quand même).
  const requestedPhone = searchParams.get("openPhone");
  useEffect(() => {
    if (!requestedPhone || !listLoaded) return;
    const want = requestedPhone.replace(/\D/g, "");
    const matches = (a: string, b: string) =>
      a === b || (a.length >= 8 && b.length >= 8 && (a.endsWith(b.slice(-8)) || b.endsWith(a.slice(-8))));
    const target = want.length >= 6
      ? conversations.find((item) => matches(item.phone.replace(/\D/g, ""), want))
      : undefined;
    if (target && segmentOf(target) !== segment) {
      const path = WHATSAPP_SEGMENTS.find((s) => s.id === segmentOf(target))?.path;
      if (path) {
        navigate(`/whatsapp/${path}?openPhone=${want}`, { replace: true });
        return;
      }
    }
    if (target) {
      setActiveId(target.id);
      setMobileChat(true);
    }
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedPhone, listLoaded, conversations.length, segment]);

  // La conversation ouverte doit appartenir à la messagerie affichée.
  const active = conversations.find((item) => item.id === activeId && segmentOf(item) === segment) || null;

  // Changer de messagerie referme la conversation ouverte — sauf si un lien direct
  // (?open / ?openPhone) est en cours de résolution : il ouvrira la bonne conversation.
  useEffect(() => {
    if (searchParams.get("open") || searchParams.get("openPhone")) return;
    setActiveId(null);
    setMobileChat(false);
    setFilter("all");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segment]);

  const loadList = useCallback(async () => {
    try {
      setConversations(await fetchWhatsAppConversations(search));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les conversations.");
    } finally {
      setListLoaded(true);
    }
  }, [search]);

  useEffect(() => {
    const timer = window.setTimeout(loadList, 250);
    // Onglet caché : liste en pause, rechargée au retour.
    const stop = startPolling(loadList, LIST_POLL_MS);
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [loadList]);

  const loadThread = useCallback(async (contactId: string) => {
    try {
      const data = await fetchWhatsAppMessages(contactId);
      const lastInbound = [...data.messages].reverse().find((item) => item.direction === "in")?.id || null;
      if (lastInboundIdRef.current !== undefined && lastInbound && lastInbound !== lastInboundIdRef.current) playWhatsAppSound();
      lastInboundIdRef.current = lastInbound;
      setThread((previous) => {
        // Les messages plus anciens déjà chargés (pagination) sont conservés.
        const olderKept = previous.filter((item) => data.messages.length && item.createdAt < data.messages[0].createdAt);
        return [...olderKept, ...data.messages];
      });
      setHasMore((previous) => previous || data.hasMore);
      setConversations((previous) => previous.map((item) => (item.id === contactId ? { ...item, unread: 0 } : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les messages.");
    } finally {
      setThreadLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!activeId) return;
    setThread([]);
    setThreadLoaded(false);
    setHasMore(false);
    lastMessageIdRef.current = null;
    lastInboundIdRef.current = undefined;
    loadThread(activeId);
    // Onglet caché : conversation en pause, rechargée au retour.
    return startPolling(() => loadThread(activeId), THREAD_POLL_MS);
  }, [activeId, loadThread]);

  // Défilement : en bas à chaque nouveau message, position conservée quand
  // on charge des messages plus anciens, rien du tout sur un simple polling.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (preserveScrollRef.current !== null) {
      el.scrollTop = el.scrollHeight - preserveScrollRef.current;
      preserveScrollRef.current = null;
      return;
    }
    const lastId = thread.length ? thread[thread.length - 1].id : null;
    if (lastId && lastId !== lastMessageIdRef.current) {
      el.scrollTop = el.scrollHeight;
    }
    lastMessageIdRef.current = lastId;
  }, [thread]);

  async function loadOlder() {
    if (!activeId || !thread.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const data = await fetchWhatsAppMessages(activeId, thread[0].createdAt);
      preserveScrollRef.current = scrollRef.current ? scrollRef.current.scrollHeight - scrollRef.current.scrollTop : null;
      setThread((previous) => [...data.messages, ...previous]);
      setHasMore(data.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setLoadingOlder(false);
    }
  }

  function openConversation(id: string) {
    setError("");
    setText("");
    clearAttachment();
    setActiveId(id);
    setMobileChat(true);
  }

  // Fichier à joindre (image ou document) : le texte saisi devient sa légende.
  function onPickFile(file: File | undefined) {
    if (!file) return;
    setError("");
    const isImage = /^image\/(jpeg|png)$/.test(file.type);
    const limit = isImage ? WA_MAX_IMAGE_BYTES : WA_MAX_DOCUMENT_BYTES;
    if (file.size > limit) {
      setError(`Fichier trop lourd : ${isImage ? "5 Mo" : "16 Mo"} au maximum pour ${isImage ? "une image" : "un document"}.`);
      return;
    }
    setAttachment({ file, previewUrl: isImage ? URL.createObjectURL(file) : null });
  }

  function clearAttachment() {
    setAttachment((current) => {
      if (current?.previewUrl) URL.revokeObjectURL(current.previewUrl);
      return null;
    });
  }

  useEffect(() => {
    fetchWhatsAppQuickReplies().then(setQuickReplies).catch(() => setQuickReplies([]));
  }, []);

  // « / » au début du message : propose les réponses rapides dont le raccourci commence par ce qui est tapé.
  const quickMatches = /^\/\S*$/.test(text)
    ? quickReplies.filter((reply) => reply.shortcut.startsWith(text.slice(1).toLowerCase())).slice(0, 6)
    : [];
  const quickActive = Math.min(quickIndex, Math.max(0, quickMatches.length - 1));

  function pickQuickReply(reply: { text: string }) {
    setText(reply.text.slice(0, MAX_LENGTH));
    setQuickIndex(0);
  }

  async function onSend() {
    const body = text.trim();
    if (!activeId || sending || (!body && !attachment)) return;
    setSending(true);
    setError("");
    try {
      let message: WhatsAppMessage;
      if (attachment) {
        const file = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error("Lecture du fichier impossible."));
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(attachment.file);
        });
        message = await sendWhatsAppMedia(activeId, { file, filename: attachment.file.name, caption: body });
        clearAttachment();
      } else {
        message = await sendWhatsAppMessage(activeId, body);
      }
      setText("");
      setThread((previous) => [...previous, message]);
      loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'envoi.");
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (quickMatches.length) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : quickMatches.length - 1;
        setQuickIndex((quickActive + step) % quickMatches.length);
        return;
      }
      if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey)) {
        event.preventDefault();
        pickQuickReply(quickMatches[quickActive]);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      onSend();
    }
  }

  async function onHide(message: WhatsAppMessage) {
    if (!activeId) return;
    await hideWhatsAppMessage(activeId, message.id);
    setThread((previous) => previous.map((m) => (m.id === message.id ? { ...m, hidden: true, body: "", hiddenByName: `${me?.prenom || ""} ${me?.nom || ""}`.trim() } : m)));
    setHideTarget(null);
    loadList();
  }

  async function onLink(studentId: string | null) {
    if (!activeId) return;
    await linkWhatsAppStudent(activeId, studentId);
    setLinkOpen(false);
    await loadList();
  }

  async function onClose(reason: ClosureReason, followUpOn?: string) {
    if (!active) return;
    const updated = await closeWhatsAppConversation(active.id, reason, followUpOn);
    setConversations((previous) => previous.map((item) => (item.id === active.id ? { ...item, closedAt: updated.closedAt, closedReason: updated.closedReason, closedFollowUpOn: updated.closedFollowUpOn } : item)));
    setCloseOpen(false);
  }

  async function onReopen() {
    if (!active) return;
    try {
      const updated = await reopenWhatsAppConversation(active.id);
      setConversations((previous) => previous.map((item) => (item.id === active.id ? { ...item, closedAt: updated.closedAt, closedReason: updated.closedReason, closedFollowUpOn: updated.closedFollowUpOn } : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    }
  }

  async function onToggleMute() {
    if (!active) return;
    try {
      const updated = await muteWhatsAppConversation(active.id, !active.muted);
      setConversations((previous) => previous.map((item) => (item.id === active.id ? { ...item, muted: updated.muted } : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    }
  }

  async function onToggleBlock() {
    if (!active) return;
    if (!active.blocked) {
      const confirmed = await confirmDialog(
        "Les nouveaux messages de ce numéro seront ignorés (ni enregistrés, ni comptés, ni attribués) et vous ne pourrez plus lui écrire. Vous pourrez le débloquer depuis l'onglet « Bloquées ».",
        { tone: "danger", title: "Bloquer ce contact ?", confirmLabel: "Bloquer" }
      );
      if (!confirmed) return;
    }
    try {
      const updated = await blockWhatsAppConversation(active.id, !active.blocked);
      setConversations((previous) => previous.map((item) => (item.id === active.id ? { ...item, blocked: updated.blocked } : item)));
      if (updated.blocked) setFilter("blocked");
      else if (filter === "blocked") setFilter("all");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    }
  }

  async function onAssign(salesId: string | null) {
    if (!activeId) return;
    await assignWhatsAppOwner(activeId, salesId);
    setAssignOpen(false);
    await loadList();
  }

  // Chaque messagerie ne montre que ses conversations : « inscrits » = liées à
  // un compte étudiant, « non inscrits » = les autres. Quand un prospect
  // s'inscrit avec son code, sa conversation passe toute seule côté inscrits.
  const inSegment = conversations.filter((item) => segmentOf(item) === segment);
  const otherUnread = conversations
    .filter((item) => segmentOf(item) !== segment && !item.muted && !item.blocked)
    .reduce((sum, item) => sum + item.unread, 0);
  const blockedCount = inSegment.filter((item) => item.blocked).length;

  const visible = inSegment.filter((item) => {
    if (filter === "blocked") return item.blocked;
    if (item.blocked) return false;
    if (filter === "unread") return item.unread > 0 && !item.muted;
    if (filter === "unassigned") return !item.ownerId;
    return true;
  });

  const filters = [
    { id: "all" as const, label: "Toutes" },
    { id: "unread" as const, label: "Non lues" },
    ...(isAdmin ? [{ id: "unassigned" as const, label: "Non attribuées" }] : []),
    { id: "blocked" as const, label: blockedCount ? `Bloquées (${blockedCount})` : "Bloquées" }
  ];

  // Admin, messagerie « inscrits » : les discussions sont regroupées par
  // conseiller(ère) commercial(e) (celui à qui l'étudiant est rattaché), « sans conseiller(ère) commercial(e) » à la fin.
  const groupByOwner = isAdmin && segment === "registered";
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggleGroup = (key: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  const groups = useMemo(() => {
    const map = new Map<string, { key: string; ownerId: string | null; name: string; items: WhatsAppConversation[]; unread: number }>();
    for (const item of visible) {
      const key = item.ownerId || "none";
      const group = map.get(key) || { key, ownerId: item.ownerId, name: item.ownerName || "Sans conseiller(ère) commercial(e)", items: [], unread: 0 };
      group.items.push(item);
      group.unread += item.unread;
      map.set(key, group);
    }
    return [...map.values()].sort((a, b) => (a.ownerId ? 0 : 1) - (b.ownerId ? 0 : 1) || a.name.localeCompare(b.name, "fr"));
  }, [visible]);

  const renderRow = (item: WhatsAppConversation) => (
    <button
      key={item.id}
      type="button"
      onClick={() => openConversation(item.id)}
      className={cn(
        "flex w-full items-center gap-3 border-b border-line/60 px-4 py-3 text-left transition hover:bg-emerald-50",
        item.id === activeId && "bg-emerald-50"
      )}
    >
      <UserAvatar name={displayName(item)} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className={cn("truncate text-sm", item.unread ? "font-extrabold text-dark" : "font-semibold text-mid")}>
            {displayName(item)}
          </span>
          <span className={cn("shrink-0 text-[11px]", item.unread ? "font-bold text-emerald-600" : "text-muted")}>
            {listTime(item.lastMessageAt)}
          </span>
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className={cn("block flex-1 truncate text-xs", item.unread ? "font-semibold text-dark" : "text-muted")}>
            {item.lastHidden ? (
              <span className="inline-flex items-center gap-1 italic"><EyeOff className="h-3 w-3" /> Message masqué</span>
            ) : (
              <>{item.lastDirection === "out" && "Vous : "}{item.lastBody}</>
            )}
          </span>
          {item.closedAt && <span title={`Terminée : ${closureReason(item.closedReason)?.label || ""}`} className="shrink-0 rounded-full bg-emerald-100 px-1.5 text-[10px] font-bold text-emerald-700">Terminée</span>}
          {item.muted && <BellOff className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="En sourdine" />}
          {item.blocked && <Ban className="h-3.5 w-3.5 shrink-0 text-red-500" aria-label="Bloquée" />}
          {item.unread > 0 && !item.muted && !item.blocked && (
            <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[10px] font-bold text-white">
              {item.unread}
            </span>
          )}
        </span>
        {!isAdmin && item.coverOwnerName && (
          <span className="mt-1 block truncate text-[10px] font-semibold text-orange-700">Remplacement de {item.coverOwnerName}</span>
        )}
        {/* En liste groupée, le conseiller(ère) commercial(e) est déjà dans l'en-tête du groupe. */}
        {isAdmin && !groupByOwner && (
          <span className={cn("mt-1 block truncate text-[10px] font-semibold", item.ownerName ? "text-brand/70" : "text-amber-600")}>
            {item.ownerName ? `→ ${item.ownerName}` : "Non attribuée"}
          </span>
        )}
      </span>
    </button>
  );

  if (!me) return null;

  return (
    <>
        <div className="flex h-full min-h-0 md:grid md:grid-cols-[340px_1fr]">
          {/* ── Liste des conversations ─────────────────────────────────── */}
          <aside className={cn("h-full w-full min-h-0 flex-col border-line bg-slate-50/70 md:flex md:w-auto md:border-r", mobileChat ? "hidden" : "flex")}>
            <div className="bg-[#008069] px-4 pb-3 pt-4 md:pb-4 md:pt-5">
              <div className="flex items-center justify-between gap-2">
                <h1 className="flex items-center gap-2 font-display text-xl font-extrabold text-white">
                  <MessageCircle className="h-5 w-5" /> WhatsApp
                </h1>
                {isAdmin && (
                  <button type="button" onClick={() => setDiagnosticOpen(true)} title="Diagnostic : pourquoi une réponse n'arrive pas ?" className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-white/25">
                    <Activity className="h-3.5 w-3.5" /> Diagnostic
                  </button>
                )}
              </div>
              {/* Bascule entre les deux messageries (en plus du menu de la barre de navigation). */}
              <div className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-black/15 p-1" role="tablist" aria-label="Messagerie WhatsApp">
                {WHATSAPP_SEGMENTS.map((item) => {
                  const selected = item.id === segment;
                  return (
                    <Link
                      key={item.id}
                      to={`/whatsapp/${item.path}`}
                      role="tab"
                      aria-selected={selected}
                      className={cn(
                        "flex items-center justify-center gap-1.5 rounded-full px-2 py-1.5 text-xs font-bold transition",
                        selected ? "bg-white text-emerald-700 shadow" : "text-white/85 hover:bg-white/15"
                      )}
                    >
                      {item.short}
                      {!selected && otherUnread > 0 && item.id !== segment && (
                        <span className="rounded-full bg-emerald-400 px-1.5 text-[10px] font-extrabold leading-4 text-white">{otherUnread}</span>
                      )}
                    </Link>
                  );
                })}
                <Link to="/whatsapp/terminees" role="tab" aria-selected={false} className="flex items-center justify-center gap-1.5 rounded-full px-2 py-1.5 text-xs font-bold text-white/85 transition hover:bg-white/15">
                  <CheckCheck className="h-3.5 w-3.5" /> Terminées
                </Link>
              </div>
              <label className="mt-3 flex items-center gap-2 rounded-full bg-white/15 px-3 py-2 backdrop-blur">
                <Search className="h-4 w-4 text-white/70" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Nom ou numéro"
                  className="w-full bg-transparent text-sm text-white outline-none placeholder:text-white/60"
                />
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                {filters.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-semibold transition",
                      filter === item.id ? "bg-white text-emerald-700 shadow" : "bg-white/15 text-white hover:bg-white/25"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {groupByOwner
                ? groups.map((group) => {
                    const open = !collapsed.has(group.key) || search.trim() !== "";
                    return (
                      <div key={group.key}>
                        {/* En-tête de conseiller(ère) commercial(e) : nom, nombre de discussions, non-lus. Un clic replie le groupe. */}
                        <button
                          type="button"
                          onClick={() => toggleGroup(group.key)}
                          aria-expanded={open}
                          className="sticky top-0 z-[1] flex w-full items-center gap-2 border-b border-line bg-slate-100/95 px-4 py-2 text-left backdrop-blur"
                        >
                          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", !open && "-rotate-90")} />
                          <UserAvatar name={group.name} size="sm" className="h-6 w-6 text-[9px]" />
                          <span className={cn("min-w-0 flex-1 truncate text-xs font-extrabold", group.ownerId ? "text-dark" : "text-amber-700")}>{group.name}</span>
                          <span className="shrink-0 text-[11px] font-semibold text-muted">
                            {group.items.length} discussion{group.items.length > 1 ? "s" : ""}
                          </span>
                          {group.unread > 0 && (
                            <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[10px] font-bold text-white">{group.unread}</span>
                          )}
                        </button>
                        {open && group.items.map(renderRow)}
                      </div>
                    );
                  })
                : visible.map(renderRow)}
              {!listLoaded && <SkeletonRows rows={7} flat className="px-4 py-4" />}
              {listLoaded && !visible.length && (
                <p className="px-5 py-10 text-center text-sm text-muted">
                  {inSegment.length
                    ? "Aucune conversation pour ce filtre."
                    : segment === "registered"
                      ? "Aucun étudiant inscrit n'a encore écrit sur WhatsApp."
                      : "Aucune conversation avec une personne non inscrite pour le moment."}
                </p>
              )}
            </div>
          </aside>

          {/* ── Conversation ouverte ────────────────────────────────────── */}
          <section className={cn("min-h-0 min-w-0 flex-1 flex-col bg-white md:flex", mobileChat ? "flex" : "hidden")}>
            {active ? (
              <>
                {/* En-tête : barre verte façon appli WhatsApp sur téléphone,
                    barre claire façon WhatsApp Web sur ordinateur. */}
                <div className="flex items-center gap-2 bg-[#008069] px-1.5 py-2 text-white md:gap-3 md:border-b md:border-line md:bg-[#f0f2f5] md:px-4 md:py-2.5 md:text-dark">
                  <button
                    type="button"
                    aria-label="Retour aux conversations"
                    className="rounded-full p-2 text-white transition hover:bg-white/15 md:hidden"
                    onClick={() => setMobileChat(false)}
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <UserAvatar name={displayName(active)} size="lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-[15px] font-bold md:text-sm">
                      {active.studentId ? (
                        <Link to={`/conseiller/etudiants/${active.studentId}`} className="hover:underline" title="Ouvrir le profil de l'étudiant">{displayName(active)}</Link>
                      ) : (
                        displayName(active)
                      )}
                    </p>
                    <p className="truncate text-xs text-white/80 md:text-muted">
                      {formatWhatsAppPhone(active.phone)}
                      {active.studentName && active.profileName && active.profileName !== active.studentName && ` · « ${active.profileName} »`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5 md:gap-1.5">
                    {active.studentId ? (
                      <>
                        <Link
                          to={`/conseiller/etudiants/${active.studentId}`}
                          title="Fiche étudiant"
                          className="inline-flex items-center gap-1 rounded-full p-2 text-white transition hover:bg-white/15 md:bg-brand-light md:px-3 md:py-1.5 md:text-[11px] md:font-bold md:text-brand md:hover:bg-brand md:hover:text-white"
                        >
                          <ExternalLink className="h-[18px] w-[18px] md:h-3 md:w-3" />
                          <span className="hidden md:inline">Fiche étudiant</span>
                        </Link>
                        <button
                          type="button"
                          title="Délier cet étudiant"
                          onClick={() => onLink(null).catch((err) => setError(err instanceof Error ? err.message : "Erreur."))}
                          className="rounded-full p-2 text-white transition hover:bg-white/15 md:p-1.5 md:text-muted md:hover:bg-red-50 md:hover:text-red-600"
                        >
                          <Link2Off className="h-[18px] w-[18px] md:h-4 md:w-4" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        title="Lier à un étudiant"
                        onClick={() => setLinkOpen(true)}
                        className="inline-flex items-center gap-1 rounded-full p-2 text-white transition hover:bg-white/15 md:bg-emerald-50 md:px-3 md:py-1.5 md:text-[11px] md:font-bold md:text-emerald-700 md:hover:bg-emerald-600 md:hover:text-white"
                      >
                        <Link2 className="h-[18px] w-[18px] md:h-3 md:w-3" />
                        <span className="hidden md:inline">Lier à un étudiant</span>
                      </button>
                    )}
                    <button
                      type="button"
                      title={active.closedAt ? "Rouvrir la conversation" : "Terminer la conversation"}
                      onClick={() => (active.closedAt ? onReopen() : setCloseOpen(true))}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full p-2 text-white transition hover:bg-white/15 md:p-1.5",
                        active.closedAt ? "md:bg-emerald-100 md:text-emerald-700 md:hover:bg-emerald-200" : "md:bg-emerald-600 md:px-3 md:text-[11px] md:font-bold md:text-white md:hover:bg-emerald-700"
                      )}
                    >
                      <CheckCheck className="h-[18px] w-[18px] md:h-3.5 md:w-3.5" />
                      <span className="hidden md:inline">{active.closedAt ? "Rouvrir" : "Terminer"}</span>
                    </button>
                    <button
                      type="button"
                      title={active.muted ? "Réactiver les notifications" : "Mettre en sourdine"}
                      aria-pressed={active.muted}
                      onClick={onToggleMute}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full p-2 text-white transition hover:bg-white/15 md:p-1.5 md:hover:bg-slate-200",
                        active.muted ? "md:bg-amber-100 md:text-amber-700" : "md:text-muted"
                      )}
                    >
                      {active.muted ? <BellOff className="h-[18px] w-[18px] md:h-4 md:w-4" /> : <Bell className="h-[18px] w-[18px] md:h-4 md:w-4" />}
                    </button>
                    <button
                      type="button"
                      title={active.blocked ? "Débloquer ce contact" : "Bloquer ce contact"}
                      onClick={onToggleBlock}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full p-2 text-white transition hover:bg-white/15 md:p-1.5",
                        active.blocked ? "md:bg-emerald-100 md:text-emerald-700 md:hover:bg-emerald-200" : "md:text-muted md:hover:bg-red-50 md:hover:text-red-600"
                      )}
                    >
                      {active.blocked ? <ShieldCheck className="h-[18px] w-[18px] md:h-4 md:w-4" /> : <Ban className="h-[18px] w-[18px] md:h-4 md:w-4" />}
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        title={`Conseiller(ère) commercial(e) : ${active.ownerName || "non attribuée"}`}
                        onClick={() => setAssignOpen(true)}
                        className="inline-flex items-center gap-1 rounded-full p-2 text-white transition hover:bg-white/15 md:border md:border-line md:bg-white md:px-3 md:py-1.5 md:text-[11px] md:font-bold md:text-mid md:hover:border-brand md:hover:text-brand"
                      >
                        <UserCog className="h-[18px] w-[18px] md:h-3 md:w-3" />
                        <span className="hidden md:inline">{active.ownerName || "Non attribuée"}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto bg-[#efeae2] px-3 py-4">
                  {hasMore && (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={loadOlder}
                        disabled={loadingOlder}
                        className="rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold text-muted shadow-sm hover:text-dark disabled:opacity-60"
                      >
                        {loadingOlder ? "Chargement..." : "Messages plus anciens"}
                      </button>
                    </div>
                  )}
                  {!threadLoaded && <SkeletonThread className="pt-2" />}
                  {thread.map((item, index) => {
                    const mine = item.direction === "out";
                    const previous = thread[index - 1];
                    const showDay = !previous || new Date(previous.createdAt).toDateString() !== new Date(item.createdAt).toDateString();
                    const isMedia = !TEXT_TYPES.includes(item.type);
                    return (
                      <div key={item.id}>
                        {showDay && (
                          <p className="my-3 text-center">
                            <span className="rounded-lg bg-white/90 px-3 py-1 text-[11px] font-medium text-muted shadow-sm">{dayLabel(item.createdAt)}</span>
                          </p>
                        )}
                        <div className={cn("group flex items-center gap-1", mine ? "justify-end" : "justify-start")}>
                          {/* Masquer : visible au survol sur ordinateur, toujours sur écran tactile. */}
                          {mine && !item.hidden && (
                            <button
                              type="button"
                              title="Masquer ce message ici"
                              aria-label="Masquer ce message ici"
                              onClick={() => setHideTarget(item)}
                              className="shrink-0 rounded-full p-1.5 text-[#667781] opacity-0 transition hover:bg-white/80 hover:text-amber-600 focus:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-60"
                            >
                              <EyeOff className="h-4 w-4" />
                            </button>
                          )}
                          {item.hidden ? (
                            <div className="max-w-[82%] rounded-lg rounded-tr-none border border-dashed border-[#8696a0]/60 bg-white/60 px-2.5 py-1.5 text-[13px] leading-5 text-[#667781] md:max-w-[70%]">
                              <p className="flex items-center gap-1.5 italic">
                                <EyeOff className="h-3.5 w-3.5 shrink-0" /> Message masqué ici
                              </p>
                              <p className="text-[11px]">
                                Toujours visible chez l'étudiant{item.hiddenByName ? ` · masqué par ${item.hiddenByName}` : ""}
                              </p>
                              <p className="-mb-0.5 mt-0.5 text-right text-[11px]">{clock(item.createdAt)}</p>
                            </div>
                          ) : (
                          <div
                            className={cn(
                              "max-w-[82%] px-2.5 py-1.5 text-[14.5px] leading-5 text-[#111b21] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] md:max-w-[70%]",
                              mine ? "rounded-lg rounded-tr-none bg-[#d9fdd3]" : "rounded-lg rounded-tl-none bg-white"
                            )}
                          >
                            {mine && item.senderName && !item.auto && (
                              <p className="mb-0.5 text-[11px] font-semibold text-[#008069]">
                                {item.senderName}
                                {item.sentByAdmin && <span className="ml-1 font-medium text-[#667781]">· envoyé par l'admin</span>}
                                {item.coverAuthorName && <span className="ml-1 font-medium text-[#667781]">· envoyé par {item.coverAuthorName} (remplacement)</span>}
                              </p>
                            )}
                            {item.auto && (
                              <p className="mb-0.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#8696a0]"><Bot className="h-3 w-3" aria-hidden /> Réponse automatique</p>
                            )}
                            {item.media && active ? (
                              <WhatsAppMedia contactId={active.id} message={item} />
                            ) : isMedia ? (
                              <p className="flex items-start gap-1.5 italic text-[#667781]">
                                <FileWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {item.body}
                              </p>
                            ) : (
                              <p className="whitespace-pre-wrap break-words">{withBold(item.body)}</p>
                            )}
                            <p className="-mb-0.5 mt-0.5 flex items-center justify-end gap-1 text-[11px] text-[#667781]">
                              {clock(item.createdAt)}
                              {mine && <StatusTicks message={item} />}
                            </p>
                            {mine && item.status === "failed" && item.error && (
                              <p className="mt-1 text-[11px] font-semibold text-red-600">Non délivré : {item.error}</p>
                            )}
                          </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* L'admin (ou le remplaçant pendant un congé) qui répond dans la discussion d'un conseiller(ère) commercial(e) écrit AU NOM de ce conseiller(ère) commercial(e). */}
                {(isAdmin || active.coverOwnerName) && active.ownerId && active.ownerId !== me.id && active.windowOpen && (
                  <div className="flex items-start gap-2 bg-emerald-50 px-4 py-1.5 text-[12px] leading-snug text-emerald-900">
                    <UserCog className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {active.coverOwnerName && !isAdmin ? "Remplacement pendant son congé : vous" : "Vous"} répondez au nom de <strong>{active.ownerName}</strong> : la discussion apparaîtra comme envoyée par ce conseiller(ère) commercial(e).
                    </span>
                  </div>
                )}
                {active.closedAt && closureReason(active.closedReason) && (
                  <div className="flex items-start gap-2 bg-emerald-50 px-4 py-1.5 text-[12px] leading-snug text-emerald-800">
                    <CheckCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 flex-1">
                      Conversation terminée : <strong>{closureReason(active.closedReason)?.label}</strong>
                      {active.closedFollowUpOn ? ` (rappel le ${new Date(`${active.closedFollowUpOn}T12:00:00`).toLocaleDateString("fr-FR")})` : ""}. Elle se rouvre si le client pose une vraie question.
                    </span>
                    <button type="button" onClick={onReopen} className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 shadow-sm hover:bg-emerald-100">Rouvrir</button>
                  </div>
                )}
                {active.muted && !active.blocked && (
                  <div className="flex items-start gap-2 bg-slate-100 px-4 py-1.5 text-[12px] leading-snug text-slate-700">
                    <BellOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>Conversation en sourdine : elle ne compte plus dans les non lus et ne déclenche plus d'alerte.</span>
                  </div>
                )}
                {!active.windowOpen && !active.blocked && (
                  <div className="flex items-start gap-2 bg-[#fff8e1] px-4 py-2 text-[12px] leading-snug text-amber-900">
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="font-bold">Fenêtre de 24 h fermée.</span> Envoyez un modèle : dès que le client répond, vous pourrez écrire normalement.
                    </span>
                    <button type="button" onClick={() => setTemplateOpen((value) => !value)} className="shrink-0 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-700">
                      Envoyer un modèle
                    </button>
                  </div>
                )}
                {templateOpen && !active.windowOpen && !active.blocked && (
                  <WhatsAppTemplatePicker
                    key={active.id}
                    contactId={active.id}
                    onClose={() => setTemplateOpen(false)}
                    onSent={(message) => {
                      setTemplateOpen(false);
                      setThread((previous) => [...previous, message]);
                      loadList();
                    }}
                  />
                )}
                {error && <p className="bg-[#f0f2f5] px-4 pt-2 text-xs text-red-500">{error}</p>}

                {active.blocked ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <span className="flex items-center gap-2 font-semibold">
                      <Ban className="h-4 w-4 shrink-0" /> Contact bloqué : ses nouveaux messages sont ignorés et vous ne pouvez plus lui écrire.
                    </span>
                    <button type="button" onClick={onToggleBlock} className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-emerald-700 shadow-sm transition hover:bg-emerald-600 hover:text-white">
                      <ShieldCheck className="h-3.5 w-3.5" /> Débloquer
                    </button>
                  </div>
                ) : (
                <div
                  className="flex items-end gap-2 bg-[#f0f2f5] px-2 pt-2 md:px-3"
                  style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={WA_ACCEPTED_FILES}
                    className="sr-only"
                    tabIndex={-1}
                    onChange={(event) => {
                      onPickFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Joindre une image ou un document"
                    title="Joindre une image ou un document"
                    disabled={!active.windowOpen || sending}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#54656f] transition hover:bg-black/5 disabled:opacity-40"
                  >
                    <Paperclip className="h-5 w-5" />
                  </button>
                  <div className="relative flex-1">
                    {attachment && (
                      <div className="mb-1.5 flex items-center gap-2.5 rounded-2xl bg-white px-3 py-2 shadow-sm">
                        {attachment.previewUrl ? (
                          <img src={attachment.previewUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                        ) : (
                          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#e7f8f3] text-[#00a884]"><FileText className="h-6 w-6" /></span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-[#111b21]">{attachment.file.name}</span>
                          <span className="block text-[11px] text-[#667781]">{attachment.file.size >= 1024 * 1024 ? `${(attachment.file.size / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(attachment.file.size / 1024))} Ko`} · le texte ci-dessous sera la légende</span>
                        </span>
                        <button type="button" onClick={clearAttachment} aria-label="Retirer le fichier" className="shrink-0 rounded-full p-1.5 text-[#667781] hover:bg-black/5"><X className="h-4 w-4" /></button>
                      </div>
                    )}
                    {quickMatches.length > 0 && active.windowOpen && (
                      <ul className="absolute bottom-full left-0 right-0 z-20 mb-2 overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
                        {quickMatches.map((reply, index) => (
                          <li key={reply.shortcut}>
                            <button
                              type="button"
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={() => pickQuickReply(reply)}
                              className={cn("block w-full px-3 py-2 text-left", index === quickActive ? "bg-emerald-50" : "hover:bg-slate-50")}
                            >
                              <span className="block text-xs font-bold text-emerald-700">/{reply.shortcut}</span>
                              <span dir="auto" className="block truncate text-[12px] text-[#667781]">{reply.text}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <textarea
                      value={text}
                      onChange={(event) => { setText(event.target.value.slice(0, MAX_LENGTH)); setQuickIndex(0); }}
                      onKeyDown={onKeyDown}
                      disabled={!active.windowOpen || sending}
                      rows={Math.min(5, Math.max(1, text.split("\n").length))}
                      placeholder={active.windowOpen ? (attachment ? "Ajouter une légende (facultatif)" : "Message") : "Réponse impossible pour l'instant"}
                      className="block w-full resize-none rounded-3xl border-0 bg-white px-4 py-2.5 text-[15px] text-[#111b21] shadow-sm outline-none placeholder:text-[#8696a0] disabled:cursor-not-allowed disabled:opacity-70"
                    />
                    {text.length > MAX_LENGTH - 200 && (
                      <span className="absolute bottom-1 right-3 text-[10px] text-muted">{text.length}/{MAX_LENGTH}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onSend}
                    aria-label="Envoyer"
                    disabled={!active.windowOpen || sending || (!text.trim() && !attachment)}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#00a884] text-white shadow-md transition hover:bg-[#008f6f] disabled:opacity-40"
                  >
                    <Send className="h-[18px] w-[18px]" />
                  </button>
                </div>
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center bg-[#f7f5f2] px-8 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                  <MessageCircle className="h-8 w-8" />
                </span>
                <p className="mt-4 font-display text-lg font-bold text-dark">WhatsApp de l'agence</p>
                <p className="mt-1 max-w-sm text-sm text-muted">
                  {isAdmin
                    ? "Toutes les conversations WhatsApp, réparties entre les conseillers(ères) commerciaux(ales). Sélectionnez-en une pour la lire."
                    : "Les conversations WhatsApp qui vous sont attribuées. Sélectionnez-en une pour répondre."}
                </p>
              </div>
            )}
          </section>
        </div>

      {closeOpen && active && <WhatsAppCloseModal name={displayName(active)} onClose={() => setCloseOpen(false)} onConfirm={onClose} />}
      {linkOpen && <LinkStudentModal onClose={() => setLinkOpen(false)} onPick={(studentId) => onLink(studentId)} />}
      {hideTarget && <HideMessageModal message={hideTarget} onClose={() => setHideTarget(null)} onConfirm={() => onHide(hideTarget)} />}
      {diagnosticOpen && <WhatsAppDiagnosticModal onClose={() => setDiagnosticOpen(false)} />}
      {assignOpen && active && (
        <AssignOwnerModal currentOwnerId={active.ownerId} onClose={() => setAssignOpen(false)} onPick={onAssign} />
      )}
    </>
  );
}
