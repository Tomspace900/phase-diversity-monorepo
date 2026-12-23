import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Draws its content once it comes near the screen: dozens of runs × all their images are never all drawn */
export const LazyMap: React.FC<{ className?: string; children: () => React.ReactNode }> = ({
  className,
  children,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [isNear, setIsNear] = useState(false);

  useEffect(() => {
    if (!ref.current || isNear) return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && setIsNear(true),
      { rootMargin: "200px" }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [isNear]);

  return (
    <div ref={ref} className={cn("aspect-square", className)}>
      {isNear && children()}
    </div>
  );
};
