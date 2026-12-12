import { useEffect, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarClock, GraduationCap, MapPin, X } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type StageDrawerItem = {
  key: string;
  studentId: string;
  name: string;
  line: string;
  country?: string;
  detail?: string;
  badge?: string;
  badgeTone?: string;
};

export type StageDrawerData = {
  title: string;
  hint?: string;
  tone: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  items: StageDrawerItem[];
  profilePath: (studentId: string) => string;
};

/** Panneau latéral animé : liste des étudiants d'une étape (clic sur une carte KPI). */
export default function StageStudentsDrawer({ data, onClose }: { data: StageDrawerData | null; onClose: () => void }) {
  const { t } = useLanguage();

  useEffect(() => {
    if (!data) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [data, onClose]);

  return createPortal(
    <AnimatePresence>
      {data && (
        <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={data.title}>
          <motion.div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
          />
          <motion.aside
            className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
            initial={{ x: "100%", opacity: 0.6 }} animate={{ x: 0, opacity: 1 }} exit={{ x: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 30, stiffness: 320, mass: 0.9 }}
          >
            <header className="flex items-center gap-3 border-b border-line bg-white px-5 py-4">
              <motion.span
                initial={{ scale: 0.4, rotate: -20, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ delay: 0.12, type: "spring", stiffness: 420, damping: 18 }}
                className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl", data.tone)}
              >
                <data.icon className="h-5 w-5" aria-hidden />
              </motion.span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-display text-lg font-extrabold text-dark">{data.title}</h2>
                <p className="text-xs text-muted">
                  {data.items.length} {data.items.length > 1 ? t("étudiants", "students") : t("étudiant", "student")}
                  {data.hint ? ` · ${data.hint}` : ""}
                </p>
              </div>
              <button type="button" onClick={onClose} aria-label={t("Fermer", "Close")} className="rounded-full p-2 text-muted transition hover:rotate-90 hover:bg-slate-100 hover:text-dark">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto px-4 py-4">
              {data.items.length === 0 ? (
                <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="mt-10 text-center text-sm text-muted">
                  {t("Aucun étudiant à cette étape pour le moment.", "No student at this stage right now.")}
                </motion.p>
              ) : (
                <ul className="space-y-2">
                  {data.items.map((it, i) => (
                    <motion.li
                      key={it.key}
                      initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.12 + Math.min(i, 12) * 0.045, type: "spring", stiffness: 300, damping: 26 }}
                    >
                      <Link
                        to={data.profilePath(it.studentId)}
                        onClick={onClose}
                        className="group flex items-center gap-3.5 rounded-xl border border-line bg-white p-3.5 transition hover:border-brand/40 hover:bg-slate-50"
                      >
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-sm font-bold text-brand">
                          {(it.name.trim()[0] || "?").toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold capitalize leading-tight text-dark">{it.name.toLowerCase()}</span>
                          {it.line && (
                            <span className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                              <GraduationCap className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
                              <span className="truncate" title={it.line}>{it.line}</span>
                            </span>
                          )}
                          <span className="mt-2 flex flex-wrap items-center gap-1.5">
                            {it.country && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                                <MapPin className="h-3 w-3" aria-hidden /> {it.country}
                              </span>
                            )}
                            {it.detail && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                                <CalendarClock className="h-3 w-3" aria-hidden /> {it.detail}
                              </span>
                            )}
                            {it.badge && (
                              <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold", it.badgeTone || "bg-slate-100 text-slate-600")}>{it.badge}</span>
                            )}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center text-muted transition group-hover:text-brand">
                          <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden />
                        </span>
                      </Link>
                    </motion.li>
                  ))}
                </ul>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
