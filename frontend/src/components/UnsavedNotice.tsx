import React from "react";
import { StatusTag } from "@/components/kit";
import { useSession } from "@/contexts/SessionContext";

export const UnsavedNotice: React.FC = () => {
  const { isUnsaved } = useSession();
  if (!isUnsaved) return null;
  return (
    <p
      role="alert"
      className="border-rule flex shrink-0 items-center gap-3 border-b px-4 py-1.5 text-[13px]"
    >
      <StatusTag tone="error">Session not saved</StatusTag>
      <span>
        The browser refused to store the last changes, probably for lack of space: they will be lost
        when this page is closed. Export the runs to keep (Search, Parameters), or delete some.
      </span>
    </p>
  );
};
