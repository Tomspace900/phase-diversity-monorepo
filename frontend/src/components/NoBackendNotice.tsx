import React from "react";

/** Banner of the hosted copy (Vercel), which has no backend and cannot compute */
export const NoBackendNotice: React.FC = () => {
  if (!import.meta.env.VITE_NO_BACKEND) return null;
  return (
    <div className="bg-warning/10 border-warning/30 border-b px-4 py-1.5 text-center text-xs">
      This online copy only shows the interface: uploads and computations are not available here. To
      use the app, install it on your machine:{" "}
      <code className="bg-muted rounded px-1">pip install phase-diversity-app</code>, then run{" "}
      <code className="bg-muted rounded px-1">phase-diversity-app</code>.
    </div>
  );
};
