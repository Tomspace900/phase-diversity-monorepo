import React from "react";
import { EmptyPanel } from "@/components/kit";

export const ViewerMessage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <EmptyPanel className="flex-1 text-[14px]">
    <p>{children}</p>
  </EmptyPanel>
);
