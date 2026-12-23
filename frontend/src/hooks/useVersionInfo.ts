import { useCallback, useEffect, useRef, useState } from "react";
import { getVersionInfo, type VersionInfo } from "@/api";

/** Installed versions (app + core) and the latest release on PyPI; null until known */
export const useVersionInfo = () => {
  const [versions, setVersions] = useState<VersionInfo | null>(null);
  const isActive = useRef(true);

  const ask = useCallback(async (refresh: boolean): Promise<VersionInfo> => {
    const answer = await getVersionInfo(refresh);
    if (isActive.current) setVersions(answer);
    return answer;
  }, []);

  useEffect(() => {
    isActive.current = true;
    if (!import.meta.env.VITE_NO_BACKEND)
      ask(false).catch(() => {
        // No version info: nothing to show
      });
    return () => {
      isActive.current = false;
    };
  }, [ask]);

  return { versions, refresh: useCallback(() => ask(true), [ask]) };
};
