import { API_URL, getSession, request } from "@/lib/auth";

export type MailFolder = "inbox" | "sent";
export type MailAddress = { name: string; address: string; /** Étudiant inscrit avec cette adresse. */ studentId?: string; studentName?: string };
export type MailRecipient = { id: string; name: string; email: string };

/** Mail envoyé à un étudiant depuis la page Mail. */
export type StudentMail = {
  id: string;
  subject: string;
  body: string;
  attachments: Array<{ filename: string; size: number }>;
  sentAt: string;
  senderName: string;
  read: boolean;
  /** Équipe seulement : date d'ouverture par l'étudiant. */
  readAt?: string | null;
};

export type MailStatus = {
  configured: boolean;
  ok: boolean;
  address: string;
  host?: string;
  hasSentFolder?: boolean;
  unread?: number;
  error?: string;
  /** Employé dont la boîte personnelle n'est pas encore connectée. */
  needsConnection?: boolean;
};

/** Boîte d'un employé, listée pour l'admin. */
export type StaffMailbox = { userId: string; name: string; email: string };

export type MailListItem = {
  uid: number;
  from: MailAddress | null;
  to: MailAddress[];
  subject: string;
  date: string | null;
  seen: boolean;
  hasAttachments: boolean;
};

export type MailList = { items: MailListItem[]; total: number; page: number; pageSize: number; folderMissing?: boolean };

export type MailAttachment = { index: number; filename: string; contentType: string; size: number };

export type MailMessage = {
  uid: number;
  folder: MailFolder;
  from: MailAddress | null;
  to: MailAddress[];
  cc: MailAddress[];
  subject: string;
  date: string | null;
  messageId: string | null;
  references: string[];
  text: string;
  html: string;
  attachments: MailAttachment[];
};

export type OutgoingAttachment = { filename: string; contentType: string; content: string };

export type SendMailPayload = {
  to: string;
  cc?: string;
  subject: string;
  text: string;
  attachments?: OutgoingAttachment[];
  inReplyTo?: string;
  references?: string[];
  mailbox?: string;
};

export const fetchMailRecipients = (q: string) => request<MailRecipient[]>(`/api/mail/recipients?q=${encodeURIComponent(q.trim())}`);
export const fetchMyMails = () => request<StudentMail[]>("/api/students/me/mails");
export const fetchMyMailsUnread = () => request<{ unread: number }>("/api/students/me/mails/unread-count");
export const markMyMailRead = (id: string) => request<{ id: string }>(`/api/students/me/mails/${id}/read`, { method: "PATCH" });
export const fetchStudentMails = (studentId: string) => request<StudentMail[]>(`/api/students/${studentId}/mails`);
const mailboxQuery = (mailbox?: string, prefix = "?") => (mailbox ? `${prefix}mailbox=${encodeURIComponent(mailbox)}` : "");

export const fetchMailStatus = (mailbox?: string) => request<MailStatus>(`/api/mail/status${mailboxQuery(mailbox)}`);
export const fetchStaffMailboxes = () => request<StaffMailbox[]>("/api/mail/mailboxes");
export const connectMyMailbox = (email: string, password: string) => request<{ email: string }>("/api/mail/mailbox", { method: "PUT", body: JSON.stringify({ email, password }) });
export const disconnectMyMailbox = () => request<{ ok: boolean }>("/api/mail/mailbox", { method: "DELETE" });
export const fetchMailUnread = () => request<{ unread: number }>("/api/mail/unread-count");

export function fetchMailList(folder: MailFolder, page: number, q: string, mailbox?: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ folder, page: String(page) });
  if (q.trim()) params.set("q", q.trim());
  if (mailbox) params.set("mailbox", mailbox);
  return request<MailList>(`/api/mail/messages?${params.toString()}`, { signal });
}

export const fetchMailMessage = (folder: MailFolder, uid: number, mailbox?: string) => request<MailMessage>(`/api/mail/messages/${folder}/${uid}${mailboxQuery(mailbox)}`);

export const sendMail = (payload: SendMailPayload) => request<{ ok: boolean }>("/api/mail/send", { method: "POST", body: JSON.stringify(payload) });

// Pièce jointe reçue : téléchargée avec la session (jamais en lien public).
export async function downloadMailAttachment(folder: MailFolder, uid: number, attachment: MailAttachment, mailbox?: string) {
  const session = getSession();
  const response = await fetch(`${API_URL}/api/mail/messages/${folder}/${uid}/attachments/${attachment.index}${mailboxQuery(mailbox)}`, {
    headers: session?.token ? { Authorization: `Bearer ${session.token}` } : {}
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Impossible de télécharger cette pièce jointe.");
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = attachment.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export const formatBytes = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`);
