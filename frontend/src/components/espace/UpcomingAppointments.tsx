import { formatMoney, type PaymentPlan, type StudentInterview, type UniversityApplication } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CalendarPlus, Download, ExternalLink, MapPin, Video } from "lucide-react";

// « Vos rendez-vous » : toutes les dates à venir du dossier au même endroit (entretiens, visa, échéances de paiement),
// chacune ajoutable à l'agenda du téléphone (Google Agenda ou fichier .ics pour iPhone / Outlook).

type Appointment = {
  id: string;
  title: string;
  /** Date et heure (rendez-vous) ou jour seul (échéance). */
  at: Date;
  allDay: boolean;
  where?: string | null;
  link?: string | null;
  online?: boolean;
  tone: "meeting" | "deadline";
};

const pad = (n: number) => String(n).padStart(2, "0");
const utcStamp = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
const dayStamp = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const nextDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
const icsText = (value: string) => value.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");

function googleLink(a: Appointment) {
  const dates = a.allDay ? `${dayStamp(a.at)}/${dayStamp(nextDay(a.at))}` : `${utcStamp(a.at)}/${utcStamp(new Date(a.at.getTime() + 60 * 60 * 1000))}`;
  const params = new URLSearchParams({ action: "TEMPLATE", text: a.title, dates, details: a.link ? `Lien : ${a.link}` : "SM Edu Travel", location: a.where || a.link || "" });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function downloadIcs(a: Appointment) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SM Edu Travel//Espace etudiant//FR",
    "BEGIN:VEVENT",
    `UID:${a.id}@smedutravel.com`,
    `DTSTAMP:${utcStamp(new Date())}`,
    a.allDay ? `DTSTART;VALUE=DATE:${dayStamp(a.at)}` : `DTSTART:${utcStamp(a.at)}`,
    a.allDay ? `DTEND;VALUE=DATE:${dayStamp(nextDay(a.at))}` : `DTEND:${utcStamp(new Date(a.at.getTime() + 60 * 60 * 1000))}`,
    `SUMMARY:${icsText(a.title)}`,
    a.where ? `LOCATION:${icsText(a.where)}` : "",
    a.link ? `URL:${a.link}` : "",
    `DESCRIPTION:${icsText(a.link ? `Lien : ${a.link}` : "SM Edu Travel")}`,
    "END:VEVENT",
    "END:VCALENDAR"
  ].filter(Boolean);
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${a.title.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function buildAppointments({ applications, interview, plans, t }: { applications: UniversityApplication[]; interview: StudentInterview | null; plans: PaymentPlan[]; t: (fr: string, en: string) => string }): Appointment[] {
  const list: Appointment[] = [];
  const day = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`);
  if (interview?.status === "SCHEDULED" && interview.scheduledAt) {
    list.push({ id: `orientation-${interview.id}`, title: t("Entretien d'orientation", "Orientation interview") + (interview.rdvName ? ` ${t("avec", "with")} ${interview.rdvName}` : ""), at: new Date(interview.scheduledAt), allDay: false, link: interview.meetLink, online: Boolean(interview.meetLink), tone: "meeting" });
  }
  for (const a of applications.filter((x) => x.status !== "CLOSED")) {
    if (a.interviewDate) {
      list.push({ id: `uni-${a.id}`, title: t(`Entretien avec ${a.universityName}`, `Interview with ${a.universityName}`), at: new Date(a.interviewDate), allDay: false, link: a.interviewLink, online: a.interviewType === "ONLINE", tone: "meeting" });
    }
    if (a.studyDate) {
      list.push({ id: `study-${a.id}`, title: t(`${a.universityName} étudie votre dossier`, `${a.universityName} reviews your file`), at: day(a.studyDate), allDay: true, tone: "deadline" });
    }
    if (a.visaPrepMeetingAt) {
      const online = a.visaPrepMeetingType === "ONLINE";
      list.push({ id: `prep-${a.id}`, title: t("Réunion de préparation du visa", "Visa preparation meeting"), at: new Date(a.visaPrepMeetingAt), allDay: false, where: online ? null : a.visaPrepMeetingLocation, link: online ? a.visaPrepMeetingLocation : null, online, tone: "meeting" });
    }
    if (a.visaEmbassyAppointmentAt) {
      list.push({ id: `embassy-${a.id}`, title: t(`Rendez-vous à l'ambassade (${a.countryName})`, `Embassy appointment (${a.countryName})`), at: new Date(a.visaEmbassyAppointmentAt), allDay: false, tone: "meeting" });
    }
  }
  for (const plan of plans) {
    if (!plan.tranche1.complete && plan.tranche1.deadline) {
      list.push({ id: `pay1-${plan.id}`, title: t(`Date limite, tranche inscription : ${formatMoney(plan.tranche1.remaining, plan.currency)}`, `Deadline, registration instalment: ${formatMoney(plan.tranche1.remaining, plan.currency)}`), at: day(plan.tranche1.deadline), allDay: true, tone: "deadline" });
    }
    if (plan.tranche2Due && !plan.tranche2.complete && plan.tranche2.deadline) {
      list.push({ id: `pay2-${plan.id}`, title: t(`Date limite, tranche visa : ${formatMoney(plan.tranche2.remaining, plan.currency)}`, `Deadline, visa instalment: ${formatMoney(plan.tranche2.remaining, plan.currency)}`), at: day(plan.tranche2.deadline), allDay: true, tone: "deadline" });
    }
  }
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return list.filter((a) => !Number.isNaN(a.at.getTime()) && a.at >= startOfToday).sort((a, b) => a.at.getTime() - b.at.getTime());
}

export default function UpcomingAppointments({ appointments }: { appointments: Appointment[] }) {
  const { t } = useLanguage();
  if (!appointments.length) return null;
  const today = new Date();
  const daysFrom = (d: Date) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000);
  return (
    <section aria-labelledby="appointments-title">
      <h2 id="appointments-title" className="font-voyage text-2xl font-semibold tracking-[-0.01em] text-dark">{t("Vos rendez-vous", "Your appointments")}</h2>
      <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-white">
        {appointments.slice(0, 6).map((a) => {
          const inDays = daysFrom(a.at);
          return (
            <li key={a.id} className="flex flex-wrap items-center gap-4 px-4 py-4 sm:flex-nowrap sm:px-5">
              {/* La date, lisible d'un coup d'œil. */}
              <div className={cn("flex w-14 shrink-0 flex-col items-center rounded-xl py-1.5", a.tone === "deadline" ? "bg-[#f5f3ff] text-brand" : "bg-brand-dark text-white")}>
                <span className="font-voyage text-2xl font-semibold leading-none">{a.at.getDate()}</span>
                <span className="mt-0.5 text-[11px] font-semibold">{a.at.toLocaleDateString("fr-FR", { month: "short" })}</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-dark">{a.title}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mid">
                  <span>
                    {inDays === 0 ? t("Aujourd'hui", "Today") : inDays === 1 ? t("Demain", "Tomorrow") : t(`Dans ${inDays} jours`, `In ${inDays} days`)}
                    {!a.allDay && `, ${a.at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`}
                  </span>
                  {a.where && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden /> {a.where}</span>}
                  {a.online && <span className="inline-flex items-center gap-1"><Video className="h-3.5 w-3.5" aria-hidden /> {t("En ligne", "Online")}</span>}
                </p>
              </div>
              <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:justify-end">
                {a.link && (
                  <a href={a.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white transition-transform duration-150 active:scale-[0.97]">
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden /> {t("Rejoindre", "Join")}
                  </a>
                )}
                <a href={googleLink(a)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand hover:bg-brand/10">
                  <CalendarPlus className="h-3.5 w-3.5" aria-hidden /> Google Agenda
                </a>
                <button type="button" onClick={() => downloadIcs(a)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand hover:bg-brand/10" title={t("Pour iPhone, Outlook et les autres agendas", "For iPhone, Outlook and other calendars")}>
                  <Download className="h-3.5 w-3.5" aria-hidden /> {t("Autre agenda", "Other calendar")}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
