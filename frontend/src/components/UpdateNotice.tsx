import React from "react";
import { isNewerVersion } from "@/api";
import { useVersionInfo } from "@/hooks/useVersionInfo";

/** Thin banner shown when a newer phase-diversity-app is available on PyPI */
export const UpdateNotice: React.FC = () => {
  const { versions: info } = useVersionInfo();
  if (!info?.latest_app || !isNewerVersion(info.latest_app, info.app)) return null;
  return (
    <div className="bg-muted border-rule border-b px-4 py-2 text-[13px]">
      phase-diversity-app {info.latest_app} is available (installed: {info.app}). To update, stop
      the app and run <code className="font-mono">{info.update_command}</code>, then start it again.
    </div>
  );
};
