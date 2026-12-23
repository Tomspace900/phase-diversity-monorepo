import React from "react";
import { Link, useLocation } from "react-router-dom";
import { focusRingInset } from "@/components/kit/styles";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { UnitsSwitcher } from "@/components/UnitsSwitcher";
import { useSession } from "@/contexts/SessionContext";
import { useSetup } from "@/contexts/SetupContext";
import { MIN_IMAGES } from "@/lib/dataset";
import { toCorrect } from "@/lib/setupFields";
import { cn } from "@/lib/utils";

const itemClass = cn(
  "flex shrink-0 cursor-pointer items-center px-4 font-medium whitespace-nowrap hover:bg-muted",
  focusRingInset
);
const activeClass =
  "bg-primary text-primary-foreground hover:bg-primary focus-visible:-outline-offset-4 focus-visible:outline-primary-foreground";

const STEPS = [
  { path: "/", label: "Sessions" },
  { path: "/upload", label: "Upload" },
  { path: "/setup", label: "Configure" },
  { path: "/search", label: "Search" },
];

export const Header: React.FC = () => {
  const { pathname } = useLocation();
  const { currentSession } = useSession();
  const { check } = useSetup();

  /** Why a step cannot be opened, null if it can */
  const blockedBy = (path: string): string | null => {
    if (path === "/") return null;
    if (!currentSession) return "Open a session first";
    if (path === "/upload") return null;
    if ((currentSession.images?.images.length ?? 0) < MIN_IMAGES)
      return `${MIN_IMAGES} images needed at least`;
    if (path === "/search" && check && check.refusedCount > 0)
      return `${toCorrect(check.refusedCount)} in Configure`;
    return null;
  };

  return (
    <header className="border-rule bg-background flex h-14 shrink-0 items-stretch border-b text-[14px] leading-[1.4]">
      <h1 className="font-display flex w-[264px] min-w-fit items-center px-4 text-[20px] font-bold tracking-[-0.01em] whitespace-nowrap">
        Phase Diversity
      </h1>

      <nav aria-label="Steps" className="flex shrink-0 items-stretch">
        {STEPS.map(({ path, label }) => {
          const isCurrent = path === pathname;
          const reason = isCurrent ? null : blockedBy(path);

          return reason === null ? (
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
              title={reason}
              className="text-disabled flex shrink-0 items-center px-[22px] font-medium"
            >
              {label}
            </span>
          );
        })}
      </nav>

      <div className="flex min-w-0 flex-1 items-center justify-end gap-5 px-4">
        {currentSession && (
          <span className="text-muted-foreground truncate" title={currentSession.name}>
            Session: {currentSession.name}
          </span>
        )}
        {currentSession && <UnitsSwitcher />}
      </div>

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
