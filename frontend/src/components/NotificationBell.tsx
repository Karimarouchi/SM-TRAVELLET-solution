import { NotificationIcon, notificationTime } from "@/components/notification-visual";
import { startPolling } from "@/lib/polling";
import { SkeletonRows } from "@/components/ui/skeleton";
import {
  NOTIFICATIONS_CHANGED,
  emitNotificationsChanged,
  fetchNotificationUnread,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationAreaOf,
  type AppNotification
} from "@/lib/notifications";
import { getSession } from "@/lib/auth";
import { isStaffRole, playNotificationSound } from "@/lib/sounds";
import { cn, notificationHref } from "@/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import { Bell, CheckCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

const POLL_MS = 15_000;
const HIDDEN_POLL_MS = 30_000;

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  const previousUnread = useRef<number | null>(null);
  const role = getSession()?.user.role;
  const staff = isStaffRole(role);
  // Admin : la cloche ne montre que l'espace ouvert (RH ou Clients).
  const area = notificationAreaOf(role, location.pathname);

  const refreshCount = useCallback(() => {
    fetchNotificationUnread(area)
      .then((count) => {
        // Son uniquement quand une nouvelle notification arrive (pas au premier chargement) et seulement pour l'équipe SM.
        if (staff && previousUnread.current !== null && count > previousUnread.current) playNotificationSound();
        previousUnread.current = count;
        setUnread(count);
      })
      .catch(() => undefined);
  }, [staff, area]);

  // Changement d'espace : le compteur repart de zéro, sans son.
  useEffect(() => {
    previousUnread.current = null;
  }, [area]);

  useEffect(() => {
    refreshCount();
    // Onglet caché : on continue toutes les 30 s (avec le son), pour ne rater aucune notification.
    const stop = startPolling(refreshCount, POLL_MS, HIDDEN_POLL_MS);
    window.addEventListener(NOTIFICATIONS_CHANGED, refreshCount);
    return () => {
      stop();
      window.removeEventListener(NOTIFICATIONS_CHANGED, refreshCount);
    };
  }, [refreshCount]);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    fetchNotifications({ limit: 40, area })
      .then((data) => setItems(data.notifications.filter((n) => !n.read).slice(0, 8)))
      .catch(() => undefined)
      .finally(() => setLoading(false));

    function onClickOutside(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open]);

  async function onOpenItem(item: AppNotification) {
    if (!item.read) {
      setItems((current) => current.filter((n) => n.id !== item.id));
      setUnread((count) => Math.max(0, count - 1));
      await markNotificationRead(item.id).catch(() => undefined);
      emitNotificationsChanged();
    }
    setOpen(false);
    navigate(notificationHref(item.link, item.type, role));
  }

  async function onReadAll() {
    setItems([]);
    setUnread(0);
    await markAllNotificationsRead(area).catch(() => undefined);
    emitNotificationsChanged();
  }

  return (
    // Sur téléphone, pas de "relative" ici : le panneau se cale sur toute la
    // largeur de la barre de navigation au lieu de déborder à gauche de la cloche.
    <div ref={rootRef} className="sm:relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        title="Notifications"
        aria-label={unread ? `${unread} notification(s) non lue(s)` : "Notifications"}
        className={cn(
          "relative inline-flex h-9 w-9 items-center justify-center rounded-full border bg-white transition hover:border-brand hover:text-brand",
          open ? "border-brand text-brand" : "border-line text-gray-900"
        )}
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="absolute inset-x-0 top-full z-50 mt-3 overflow-hidden rounded-3xl border border-line bg-white shadow-[0_20px_50px_rgba(15,23,42,0.18)] sm:inset-x-auto sm:right-0 sm:w-[380px] sm:rounded-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <p className="shrink-0 font-display text-base font-bold text-dark sm:text-sm">
                Notifications {unread > 0 && <span className="ml-1 text-brand">({unread})</span>}
              </p>
              {unread > 0 && (
                <button type="button" onClick={onReadAll} className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-3 py-1.5 text-xs font-semibold text-brand transition hover:bg-brand hover:text-white sm:bg-transparent sm:px-0 sm:py-0 sm:text-[11px] sm:hover:bg-transparent sm:hover:text-brand sm:hover:underline">
                  <CheckCheck className="h-3.5 w-3.5" /> <span className="sm:hidden">Tout lire</span><span className="hidden sm:inline">Tout marquer comme lu</span>
                </button>
              )}
            </div>

            <div className="max-h-[65dvh] overflow-y-auto overscroll-contain sm:max-h-[60vh]">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenItem(item)}
                  className={cn(
                    "flex w-full items-start gap-3 border-b border-line/60 px-4 py-3.5 text-left transition hover:bg-slate-50",
                    !item.read && "bg-brand/[0.04]"
                  )}
                >
                  <NotificationIcon type={item.type} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm leading-snug sm:text-[13px]", item.read ? "font-medium text-mid" : "font-bold text-dark")}>
                      {item.title}
                    </span>
                    {item.body && <span className="mt-1 line-clamp-3 block break-words text-[13px] leading-snug text-muted sm:line-clamp-2 sm:text-xs">{item.body}</span>}
                    <span className="mt-1 block text-[11px] text-muted">{notificationTime(item.createdAt)}</span>
                  </span>
                  {!item.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" />}
                </button>
              ))}
              {!loading && !items.length && (
                <div className="px-6 py-10 text-center">
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                    <Bell className="h-5 w-5" />
                  </span>
                  <p className="mt-3 text-sm font-semibold text-dark">Aucune notification</p>
                  <p className="mt-1 text-xs text-muted">Vous serez prévenu ici des nouveautés de vos dossiers.</p>
                </div>
              )}
              {loading && !items.length && <SkeletonRows rows={3} flat className="px-4 py-4" />}
            </div>

            <Link to={area === "hr" ? "/admin/rh/notifications" : "/notifications"} className="block border-t border-line px-4 py-3 text-center text-sm font-bold text-brand transition hover:bg-brand/5 sm:py-2.5 sm:text-xs">
              Voir toutes les notifications
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
