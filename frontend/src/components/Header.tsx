import React from "react";
import { Link, useLocation } from "react-router-dom";
import { getCurrentSessionStatus } from "@/components/common";
import { summarizeSession } from "@/lib/sessionSummary";
import { focusRingInset } from "@/components/kit/styles";
import { FavoritesManager } from "@/components/setup";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { WORKFLOW_ORDER, WORKFLOW_STEPS } from "@/constants/workflow";
import { useLogs } from "@/contexts/LogsContext";
import { useSession } from "@/contexts/SessionContext";
import { cn } from "@/lib/utils";

const itemClass = cn(
  "flex shrink-0 cursor-pointer items-center px-4 font-medium whitespace-nowrap hover:bg-muted",
  focusRingInset
);
const activeClass =
  "bg-primary text-primary-foreground hover:bg-primary focus-visible:-outline-offset-4 focus-visible:outline-primary-foreground";

export const Header: React.FC = () => {
  const { pathname } = useLocation();
  const { currentSession } = useSession();
  const { toggleDrawer, unreadCount } = useLogs();

  const canAccessStep = (path: string): boolean => {
    if (path === "/") return true;
    if (!currentSession) return false;
    const status = getCurrentSessionStatus(summarizeSession(currentSession));
    if (path === "/upload") return true;
    if (path === "/setup") return status !== "needs-images";
    if (path === "/search") return status !== "needs-images" && status !== "error";
    return false;
  };

  return (
    <header className="border-rule bg-background flex h-14 shrink-0 items-stretch border-b text-[14px] leading-[1.4]">
      <h1 className="font-display flex w-[264px] shrink-0 items-center px-4 text-[20px] font-bold tracking-[-0.01em] whitespace-nowrap">
        Phase Diversity
      </h1>

      <nav aria-label="Steps" className="flex shrink-0 items-stretch">
        {["/", ...WORKFLOW_ORDER].map((path) => {
          const label = WORKFLOW_STEPS[path].shortTitle;
          const isCurrent = path === pathname;

          return isCurrent || canAccessStep(path) ? (
            <Link
              key={path}
              to={path}
              aria-current={isCurrent ? "page" : undefined}
              className={cn(itemClass, "px-[22px]", isCurrent && activeClass)}
            >
              {label}
            </Link>
          ) : (
            <span
              key={path}
              role="link"
              aria-disabled="true"
              className="text-disabled flex shrink-0 items-center px-[22px] font-medium"
            >
              {label}
            </span>
          );
        })}
      </nav>

      <div className="flex min-w-0 flex-1 items-center justify-end px-4">
        {currentSession && (
          <span className="text-muted-foreground truncate" title={currentSession.name}>
            Session: {currentSession.name}
          </span>
        )}
      </div>

      <FavoritesManager triggerClassName={itemClass} />
      {/* The Search page has its own log */}
      {pathname !== "/search" && (
        <button type="button" onClick={toggleDrawer} className={itemClass}>
          Logs{unreadCount > 0 && ` (${unreadCount > 99 ? "99+" : unreadCount})`}
        </button>
      )}
      <Link
        to="/about"
        aria-current={pathname === "/about" ? "page" : undefined}
        className={cn(itemClass, pathname === "/about" && activeClass)}
      >
        About
      </Link>
      <ThemeSwitcher className={itemClass} />
    </header>
  );
};
