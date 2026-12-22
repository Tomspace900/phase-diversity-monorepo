import React, { useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Files dropped on its content. `isOver` tells the content that files are above it. */
export const DropZone: React.FC<{
  disabled: boolean;
  onFiles: (files: File[]) => void;
  className?: string;
  children: (isOver: boolean) => React.ReactNode;
}> = ({ disabled, onFiles, className, children }) => {
  const [isOver, setIsOver] = useState(false);
  // Entering a child fires a leave of its parent
  const depth = useRef(0);

  const end = () => {
    depth.current = 0;
    setIsOver(false);
  };

  return (
    <div
      onDragEnter={(e) => {
        e.preventDefault();
        depth.current++;
        if (!disabled) setIsOver(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        depth.current--;
        if (depth.current <= 0) end();
      }}
      onDrop={(e) => {
        e.preventDefault();
        end();
        if (!disabled && e.dataTransfer.files.length > 0) onFiles([...e.dataTransfer.files]);
      }}
      className={cn("flex", className)}
    >
      {children(isOver)}
    </div>
  );
};
