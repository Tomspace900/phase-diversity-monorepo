import React from "react";

/** Banner of the hosted copy (Vercel), which has no backend and cannot compute */
export const NoBackendNotice: React.FC = () => {
  if (!import.meta.env.VITE_NO_BACKEND) return null;
  return (
    <div className="bg-muted border-rule border-b px-4 py-2 text-[13px]">
      This online copy only shows the interface: uploads and computations are not available here. To
      use the app, install it on your machine:{" "}
      <code className="font-mono">pip install phase-diversity-app</code>, then run{" "}
      <code className="font-mono">phase-diversity-app</code>.
    </div>
  );
};
