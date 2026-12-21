import { useEffect, useState } from "react";
import { getVersionInfo, type VersionInfo } from "@/api";

/** Installed versions (app + core) and the latest release on PyPI; null until known */
export const useVersionInfo = (): VersionInfo | null => {
  const [info, setInfo] = useState<VersionInfo | null>(null);
  useEffect(() => {
    let active = true;
    getVersionInfo()
      .then((v) => {
        if (active) setInfo(v);
      })
      .catch(() => {
        // No version info: nothing to show
      });
    return () => {
      active = false;
    };
  }, []);
  return info;
};
