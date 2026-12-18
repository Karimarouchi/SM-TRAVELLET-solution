"use client";
import { startPolling } from "@/lib/polling";

import * as React from "react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { Mail, Menu, Settings, X } from "lucide-react";
import { endImpersonation, getSession, logout } from "@/lib/auth";
import { fetchWhatsAppUnread } from "@/lib/whatsapp";
import { fetchHrInbox, rhAttentionCount } from "@/lib/hr";
import { canSeeAnyRh, canSeePage, firstRhPath } from "@/lib/managerAccess";
import { fetchMailUnread, fetchMyMailsUnread } from "@/lib/mail";
import { useLanguage } from "@/lib/i18n";
import { VITRINE_URL } from "@/lib/site";
import { LogoOrnament } from "@/lib/seasonalTheme";
import { cn } from "@/lib/utils";
import NotificationBell from "@/components/NotificationBell";
import SoundToggle from "@/components/SoundToggle";
import { isStaffRole, playWhatsAppSound } from "@/lib/sounds";

type NavLinkItem = { label: string; href?: string; external?: boolean; children?: { label: string; href: string }[] };

const WHATSAPP_HREF = "/whatsapp";
const WHATSAPP_REGISTERED_HREF = "/whatsapp/inscrits";
const WHATSAPP_PROSPECTS_HREF = "/whatsapp/prospects";

const MAIL_HREF = "/mail";
const STUDENT_MAIL_HREF = "/mes-mails";

function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[10px] font-bold text-white">
      {count}
    </span>
  );
}

function switchAdminArea(navigate: (path: string) => void, path: string) {
  document.documentElement.dataset.area = path.startsWith("/admin/rh") ? "rh" : "clients";
  const go = () => navigate(path);
  const area = document.getElementById("admin-area");
  const start = (document as Document & { startViewTransition?: (callback: () => void) => { finished: Promise<void> } }).startViewTransition;
  if (!area || typeof start !== "function") {
    go();
    return;
  }
  area.style.viewTransitionName = "admin-area";
  const clear = () => {
    area.style.viewTransitionName = "none";
  };
  try {
    const transition = start.call(document, () => {
      flushSync(go);
    });
    transition.finished.then(clear, clear);
    window.setTimeout(clear, 500);
  } catch {
    clear();
    go();
  }
}

function AreaButton({ label, active, alert, tone, pillId, onClick }: { label: string; active: boolean; alert: boolean; tone: "brand" | "orange"; pillId: string; onClick: () => void }) {
  const dot = tone === "orange" ? "bg-orange-500" : "bg-brand";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={alert ? `${label}, demandes en attente` : label}
      className={cn(
        "relative rounded-full px-3 py-1.5 text-xs font-bold sm:px-4",
        active ? "text-white" : "text-mid hover:text-dark",
        alert && !active && (tone === "orange" ? "animate-pulse bg-orange-100 text-orange-700" : "animate-pulse bg-brand/15 text-brand")
      )}
    >
      {active && (
        <motion.span
          layoutId={pillId}
          className={cn("absolute inset-0 rounded-full shadow", tone === "orange" ? "bg-orange-500" : "bg-brand")}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        />
      )}
      <span className="relative z-10">{label}</span>
      {alert && (
        <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5" aria-hidden="true">
          <span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-75", dot)} />
          <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", dot)} />
        </span>
      )}
    </button>
  );
}

function linksForRole(role: string | undefined, permissions: string[], t: (fr: string, en: string) => string): NavLinkItem[] {
  // Deux messageries : les personnes déjà inscrites (compte créé avec un code)
  // et celles qui ne le sont pas encore.
  // Un seul lien : le passage « inscrits / non inscrits » se fait dans la messagerie.
  const whatsapp: NavLinkItem = { label: "WhatsApp", href: WHATSAPP_HREF };
  const visaDocs: NavLinkItem = { label: t("Documents visa", "Visa documents"), href: "/admin/visa-documents" };
  const hasVisaDocsPermission = permissions.includes("MANAGE_VISA_DOCUMENTS");
  if (role === "ADMIN") {
    // Un manager ne voit que les pages que l'admin lui a cochées.
    return [
      ...(canSeePage("dashboard") ? [{ label: t("Dashboard", "Dashboard"), href: "/admin" }] : []),
      ...(canSeePage("finance") ? [{ label: t("Finance", "Finance"), href: "/admin/finance" }] : []),
      ...(canSeePage("users") ? [{ label: t("Utilisateurs", "Users"), href: "/admin/users" }] : []),
      ...(canSeePage("vitrine")
        ? [{
            label: t("Vitrine", "Website"),
            children: [
              { label: t("Programmes", "Programs"), href: "/admin/programmes" },
              { label: t("Avis & Témoignages", "Reviews & Testimonials"), href: "/admin/avis" },
              { label: t("Événements", "Events"), href: "/admin/evenements" }
            ]
          }]
        : []),
      ...(canSeePage("archive") ? [{ label: t("Archive", "Archive"), href: "/archive" }] : []),
      ...(canSeePage("whatsapp") ? [whatsapp] : [])
    ];
  }
  if (role === "SALES") {
    return [
      { label: t("Mes étudiants", "My students"), href: "/conseiller" },
      { label: t("Codes", "Codes"), href: "/conseiller/codes" },
      { label: t("Archive", "Archive"), href: "/archive" },
      ...(hasVisaDocsPermission ? [visaDocs] : []),
      whatsapp,
      { label: t("Mon espace RH", "My HR space"), href: "/rh" }
    ];
  }
  if (role === "RDV") {
    // Un RDV gère toujours les documents visa des pays dont il est
    // responsable, sans permission explicite à accorder en plus — le lien
    // est donc toujours visible pour ce rôle (portée réelle filtrée côté
    // backend selon ses pays assignés, ou tous les pays s'il a en plus la
    // permission MANAGE_VISA_DOCUMENTS).
    return [
      { label: t("Inscriptions universités", "University applications"), href: "/rdv" },
      { label: t("Mes dossiers visa", "My visa files"), href: "/rdv/visas" },
      { label: t("Archive", "Archive"), href: "/archive" },
      visaDocs,
      { label: t("Mon espace RH", "My HR space"), href: "/rh" }
    ];
  }
  return [
    { label: t("Espace", "Dashboard"), href: "/espace" },
    { label: t("Profil", "Profile"), href: "/profil" },
    { label: t("Documents", "Documents"), href: "/documents" }
  ];
}

const Navbar1 = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [waUnread, setWaUnread] = useState({ registered: 0, prospects: 0 });
  const location = useLocation();
  const navigate = useNavigate();
  const role = getSession()?.user.role;
  const permissions = getSession()?.user.permissions || [];
  const { lang, setLang, t } = useLanguage();
  const rhMode = role === "ADMIN" && location.pathname.startsWith("/admin/rh");
  // Engrenage : paramètres de la plateforme pour l'admin (son compte y est aussi),
  // compte de connexion (e-mail, mot de passe) pour les conseillers et gestionnaires.
  const settingsHref = role === "ADMIN" ? (rhMode ? (canSeePage("rh_settings") ? "/admin/rh/parametres" : null) : canSeePage("settings") ? "/admin/settings" : "/compte") : role === "SALES" || role === "RDV" ? "/compte" : null;
  const settingsLabel = role === "ADMIN" ? (rhMode ? t("Paramètres RH", "HR settings") : t("Paramètres", "Settings")) : t("Mon compte", "My account");
  const links: NavLinkItem[] = rhMode
    ? [
        { label: t("Tableau de bord", "Dashboard"), href: "/admin/rh", page: "rh" as const },
        { label: t("Employés", "Employees"), href: "/admin/rh/employes", page: "rh_employees" as const },
        { label: t("Congés", "Leave"), href: "/admin/rh/conges", page: "rh_leave" as const },
        { label: t("Présences", "Attendance"), href: "/admin/rh/presences", page: "rh_attendance" as const },
        { label: t("Paie", "Payroll"), href: "/admin/rh/paie", page: "rh_payroll" as const },
        { label: t("Absences", "Absences"), href: "/admin/rh/absences", page: "rh_absences" as const }
      ].filter((link) => canSeePage(link.page)).map(({ label, href }) => ({ label, href }))
    : linksForRole(role, permissions, t);
  const currentPath = location.pathname + location.search;
  const childCount = (href: string) =>
    href === WHATSAPP_HREF ? waUnread.registered + waUnread.prospects : href === WHATSAPP_REGISTERED_HREF ? waUnread.registered : href === WHATSAPP_PROSPECTS_HREF ? waUnread.prospects : 0;

  // Mails non lus de la boîte commune (équipe SM), actualisés chaque minute.
  const [mailUnread, setMailUnread] = React.useState(0);
  React.useEffect(() => {
    if (role !== "ADMIN" && role !== "SALES" && role !== "RDV" && role !== "STUDENT") return;
    function refresh() {
      (role === "STUDENT" ? fetchMyMailsUnread() : fetchMailUnread()).then((data) => setMailUnread(data.unread)).catch(() => setMailUnread(0));
    }
    refresh();
    // Onglet caché : en pause, actualisé au retour.
    const stop = startPolling(refresh, 60000);
    window.addEventListener("student-mails-changed", refresh);
    return () => {
      stop();
      window.removeEventListener("student-mails-changed", refresh);
    };
  }, [role]);

  const [rhAttention, setRhAttention] = React.useState(0);
  React.useEffect(() => {
    if (role !== "ADMIN" || !canSeeAnyRh()) return;
    let cancelled = false;
    function refresh() {
      fetchHrInbox()
        .then((inbox) => { if (!cancelled) setRhAttention(rhAttentionCount(inbox)); })
        .catch(() => { if (!cancelled) setRhAttention(0); });
    }
    refresh();
    const stop = startPolling(refresh, 30000);
    return () => {
      cancelled = true;
      stop();
    };
  }, [role, location.pathname]);

  const clientAttention = waUnread.registered + waUnread.prospects + mailUnread;

  // Dernier total de messages WhatsApp non lus : un son part quand il augmente (jamais au premier chargement).
  const lastWaTotal = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (role !== "ADMIN" && role !== "SALES") return;
    if (role === "ADMIN" && !canSeePage("whatsapp")) return;
    function refresh() {
      fetchWhatsAppUnread()
        .then((data) => {
          const total = data.registered + data.prospects;
          if (lastWaTotal.current !== null && total > lastWaTotal.current) playWhatsAppSound();
          lastWaTotal.current = total;
          setWaUnread({ registered: data.registered, prospects: data.prospects });
        })
        .catch(() => undefined);
    }
    refresh();
    // Onglet caché : toutes les 30 s au lieu de 10, pour garder le son des nouveaux messages.
    return startPolling(refresh, 10000, 30000);
  }, [location.pathname, role]);

  const toggleMenu = () => setIsOpen((open) => !open);

  // Menu mobile : fermé à chaque changement de page, et la page derrière ne
  // défile pas tant qu'il est ouvert.
  React.useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  React.useEffect(() => {
    if (!isOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isOpen]);

  const mobileLinkClass = (href: string) =>
    cn("inline-flex items-center gap-2 text-base font-medium", currentPath === href || location.pathname === href || (href === WHATSAPP_HREF && location.pathname.startsWith(WHATSAPP_HREF)) ? "text-brand" : "text-gray-900");

  async function handleLogout() {
    // Déconnexion pendant « Se connecter en tant que » : on ferme seulement la session de l'employé
    // dans cet onglet et on revient au compte admin (l'admin, lui, reste connecté).
    if (getSession()?.user.impersonatedBy) {
      const back = endImpersonation();
      window.location.hash = `#${back || "/login"}`;
      window.location.reload();
      return;
    }
    await logout();
    navigate("/login");
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-[9999] flex justify-center px-4 pt-4">
      <div className="pointer-events-auto relative flex w-full max-w-7xl items-center justify-between gap-4 rounded-full border border-white/70 bg-white/85 px-6 py-3 shadow-[0_12px_40px_rgba(15,23,42,0.12)] backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-3">
          {role === "ADMIN" && canSeeAnyRh() && (
            <div className="inline-flex shrink-0 items-center rounded-full bg-slate-100 p-1" role="group" aria-label={t("Espace", "Area")}>
              <AreaButton label={t("Clients", "Clients")} active={!rhMode} alert={rhMode && clientAttention > 0} tone="brand" pillId="admin-area-pill" onClick={() => rhMode && switchAdminArea(navigate, "/admin")} />
              <AreaButton label="RH" active={rhMode} alert={!rhMode && rhAttention > 0} tone="orange" pillId="admin-area-pill" onClick={() => !rhMode && switchAdminArea(navigate, firstRhPath())} />
            </div>
          )}
          {(role !== "ADMIN" || !canSeeAnyRh()) && (
            <motion.a
              href={VITRINE_URL}
              className="flex shrink-0 items-center"
              initial={{ scale: 0.8 }}
              animate={{ scale: 1 }}
              whileHover={{ rotate: 4, scale: 1.04 }}
              transition={{ duration: 0.3 }}
            >
              <span className="relative inline-block">
                <LogoOrnament size={22} className="left-[-8px] top-[-13px]" />
                <img src={`${import.meta.env.BASE_URL}images/logo-color.png?v=2`} alt="SM Edu Travel" className="h-8 w-auto" />
              </span>
            </motion.a>
          )}
        </div>

        <nav className="hidden shrink-0 items-center gap-3 lg:flex xl:gap-5">
          {links.map((item) => {
            const active = !item.external && item.href && (item.href === WHATSAPP_HREF ? location.pathname.startsWith(WHATSAPP_HREF) : location.pathname === item.href);
            const isChildActive = item.children?.some(child => currentPath === child.href);
            const className = `text-[13px] font-medium transition-colors xl:text-sm ${
              active || isChildActive ? (rhMode ? "text-orange-600" : "text-brand") : "text-gray-900 hover:text-brand"
            }`;

            if (item.children) {
              const total = item.children.reduce((sum, child) => sum + childCount(child.href), 0);
              return (
                <div key={item.label} className="relative group">
                  <button className={`${className} inline-flex items-center gap-1 py-2`}>
                    {item.label}
                    <CountBadge count={total} />
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="transition-transform group-hover:rotate-180"><path d="m6 9 6 6 6-6"/></svg>
                  </button>
                  <div className="absolute left-1/2 top-full hidden w-56 -translate-x-1/2 pt-2 group-hover:flex">
                    <div className="flex w-full flex-col overflow-hidden rounded-2xl border border-line bg-white/95 p-2 shadow-xl backdrop-blur-xl">
                      {item.children.map(child => (
                        <Link
                          key={child.label}
                          to={child.href}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition hover:bg-brand/10 hover:text-brand",
                            currentPath === child.href ? "bg-brand/5 text-brand" : "text-gray-700"
                          )}
                        >
                          {child.label}
                          <CountBadge count={childCount(child.href)} />
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <motion.div
                key={item.label}
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                whileHover={{ scale: 1.05 }}
              >
                {item.external ? (
                  <a href={item.href!} className={className}>
                    {item.label}
                  </a>
                ) : (
                  <Link to={item.href!} className={`${className} inline-flex items-center gap-2 py-2`}>
                    {item.label}
                    <CountBadge count={childCount(item.href!)} />
                  </Link>
                )}
              </motion.div>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 xl:gap-3">
        {/* Espace RH : pas de boîte mail de l'agence (elle concerne les clients). */}
        {(isStaffRole(role) || role === "STUDENT") && !rhMode && (
          <Link
            to={role === "STUDENT" ? STUDENT_MAIL_HREF : MAIL_HREF}
            title={role === "STUDENT" ? t("Mes e-mails", "My emails") : t("Mail de l'agence", "Agency mail")}
            aria-label={role === "STUDENT" ? t("Mes e-mails", "My emails") : t("Mail de l'agence", "Agency mail")}
            className={cn(
              "relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white transition hover:border-brand hover:text-brand",
              location.pathname === (role === "STUDENT" ? STUDENT_MAIL_HREF : MAIL_HREF) ? "border-brand text-brand" : "text-gray-900"
            )}
          >
            <Mail className="h-4 w-4" />
            {mailUnread > 0 && (
              <span className="absolute -right-1 -top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[9px] font-bold leading-4 text-white">{mailUnread > 99 ? "99+" : mailUnread}</span>
            )}
          </Link>
        )}
        {isStaffRole(role) && <SoundToggle />}
        <NotificationBell />
        <div className="hidden items-center gap-3 lg:flex">
          {settingsHref && (
            <Link
              to={settingsHref}
              title={settingsLabel}
              aria-label={settingsLabel}
              className={cn(
                "inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white transition hover:border-brand hover:text-brand",
                location.pathname === settingsHref ? "border-brand text-brand" : "text-gray-900"
              )}
            >
              <Settings className="h-4 w-4" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setLang(lang === "fr" ? "en" : "fr")}
            title={t("Passer en anglais", "Switch to French")}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold text-mid transition hover:border-brand hover:text-brand"
          >
            <span className={cn(lang === "fr" && "text-brand")}>FR</span>
            <span className="text-line">/</span>
            <span className={cn(lang === "en" && "text-brand")}>EN</span>
          </button>
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3, delay: 0.2 }}
            whileHover={{ scale: 1.05 }}
          >
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center rounded-full bg-brand px-5 py-2 text-sm text-white transition-colors hover:bg-brand-dark"
            >
              {t("Déconnexion", "Log out")}
            </button>
          </motion.div>
        </div>

        <motion.button type="button" aria-label={t("Ouvrir le menu", "Open menu")} className="flex items-center lg:hidden" onClick={toggleMenu} whileTap={{ scale: 0.9 }}>
          <Menu className="h-6 w-6 text-gray-900" />
        </motion.button>
        </div>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="pointer-events-auto fixed inset-0 z-[10000] overflow-y-auto bg-white px-6 pb-10 pt-24 lg:hidden"
            initial={{ opacity: 0, x: "100%" }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: "100%" }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
          >
            <motion.button
              type="button"
              aria-label={t("Fermer le menu", "Close menu")}
              className="absolute right-6 top-6 p-2"
              onClick={toggleMenu}
              whileTap={{ scale: 0.9 }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.2 }}
            >
              <X className="h-6 w-6 text-gray-900" />
            </motion.button>
            <div className="flex flex-col space-y-6">
              {role === "ADMIN" && canSeeAnyRh() && (
                <div className="inline-flex w-max items-center rounded-full bg-slate-100 p-1">
                  <AreaButton label="Clients" active={!rhMode} alert={rhMode && clientAttention > 0} tone="brand" pillId="admin-area-pill-mobile" onClick={() => { switchAdminArea(navigate, "/admin"); toggleMenu(); }} />
                  <AreaButton label="RH" active={rhMode} alert={!rhMode && rhAttention > 0} tone="orange" pillId="admin-area-pill-mobile" onClick={() => { switchAdminArea(navigate, firstRhPath()); toggleMenu(); }} />
                </div>
              )}
              {settingsHref && (
                <Link to={settingsHref} className={mobileLinkClass(settingsHref)} onClick={toggleMenu}>
                  <Settings className="h-4 w-4" /> {settingsLabel}
                </Link>
              )}
              {links.map((item, i) => (
                <motion.div
                  key={item.label}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.1 + 0.1 }}
                  exit={{ opacity: 0, x: 20 }}
                >
                  {item.children ? (
                    <div className="flex flex-col space-y-4">
                      <span className="text-base font-bold text-brand uppercase tracking-wider text-sm">{item.label}</span>
                      <div className="flex flex-col pl-4 space-y-4 border-l-2 border-line">
                        {item.children.map(child => (
                          <Link key={child.label} to={child.href} className={mobileLinkClass(child.href)} onClick={toggleMenu}>
                            {child.label}
                            <CountBadge count={childCount(child.href)} />
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : item.external ? (
                    <a href={item.href!} className="text-base font-medium text-gray-900" onClick={toggleMenu}>
                      {item.label}
                    </a>
                  ) : (
                    <Link to={item.href!} className={mobileLinkClass(item.href!)} onClick={toggleMenu}>
                      {item.label}
                      <CountBadge count={childCount(item.href!)} />
                    </Link>
                  )}
                </motion.div>
              ))}

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.45 }}
                exit={{ opacity: 0, y: 20 }}
              >
                <button
                  type="button"
                  onClick={() => setLang(lang === "fr" ? "en" : "fr")}
                  className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-xs font-bold text-mid"
                >
                  <span className={cn(lang === "fr" && "text-brand")}>FR</span>
                  <span className="text-line">/</span>
                  <span className={cn(lang === "en" && "text-brand")}>EN</span>
                </button>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 }}
                exit={{ opacity: 0, y: 20 }}
                className="pt-6"
              >
                <button
                  type="button"
                  className="inline-flex w-full items-center justify-center rounded-full bg-brand px-5 py-3 text-base text-white transition-colors hover:bg-brand-dark"
                  onClick={() => {
                    toggleMenu();
                    handleLogout();
                  }}
                >
                  {t("Déconnexion", "Log out")}
                </button>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export { Navbar1 };
