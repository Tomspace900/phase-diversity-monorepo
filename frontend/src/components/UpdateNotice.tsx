import React from "react";
import { isNewerVersion } from "@/api";
import { useVersionInfo } from "@/hooks/useVersionInfo";

/** Thin banner shown when a newer phase-diversity-app is available on PyPI */
export const UpdateNotice: React.FC = () => {
  const info = useVersionInfo();
  if (!info?.latest_app || !isNewerVersion(info.latest_app, info.app)) return null;
  return (
    <div className="bg-primary/10 border-primary/20 border-b px-4 py-1.5 text-center text-xs">
      phase-diversity-app {info.latest_app} is available (installed: {info.app}). Update with{" "}
      <code className="bg-muted rounded px-1">pip install -U phase-diversity-app</code> (or{" "}
      <code className="bg-muted rounded px-1">pipx upgrade phase-diversity-app</code>), then restart
      the app.
    </div>
  );
};
