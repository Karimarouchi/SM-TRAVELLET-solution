import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Bell, FolderOpen, House, UserRound } from "lucide-react";
import { Link, useLocation } from "react-router-dom";

// Téléphone : barre de navigation fixe en bas de l'écran pour l'étudiant (à portée de pouce).
export default function StudentBottomNav() {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const items = [
    { to: "/espace", label: t("Espace", "Home"), icon: House },
    { to: "/documents", label: t("Documents", "Documents"), icon: FolderOpen },
    { to: "/profil", label: t("Profil", "Profile"), icon: UserRound },
    { to: "/notifications", label: t("Alertes", "Alerts"), icon: Bell }
  ];
  return (
    <nav
      aria-label={t("Navigation principale", "Main navigation")}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white pb-[env(safe-area-inset-bottom,0px)] sm:hidden"
    >
      <ul className="grid grid-cols-4">
        {items.map((item) => {
          const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
          return (
            <li key={item.to}>
              <Link
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={cn("flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold transition", active ? "text-brand" : "text-muted hover:text-dark")}
              >
                <span className={cn("flex h-8 w-12 items-center justify-center rounded-full transition", active && "bg-brand/10")}>
                  <item.icon className="h-5 w-5" aria-hidden />
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
