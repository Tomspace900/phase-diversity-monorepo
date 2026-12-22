import React, { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { EmptyPanel } from "@/components/kit";
import { focusRing } from "@/components/kit/styles";
import { useSession } from "@/contexts/SessionContext";
import { MIN_IMAGES } from "@/lib/dataset";
import type { ParsedImages, Session } from "@/types/session";

/** Content of a page that works on the images of the open session */
export const OpenSession: React.FC<{
  children: (session: Session, images: ParsedImages) => React.ReactNode;
}> = ({ children }) => {
  const navigate = useNavigate();
  const { currentSession, isLoading } = useSession();

  useEffect(() => {
    if (!isLoading && !currentSession) navigate("/");
  }, [currentSession, isLoading, navigate]);

  if (isLoading || !currentSession)
    return <EmptyPanel className="h-full">Loading the session…</EmptyPanel>;

  const { images } = currentSession;
  if (!images || images.images.length < MIN_IMAGES)
    return (
      <EmptyPanel className="h-full">
        <p>
          {MIN_IMAGES} images are needed at least.{" "}
          <Link to="/upload" className={`underline underline-offset-4 ${focusRing}`}>
            Go to Upload
          </Link>
        </p>
      </EmptyPanel>
    );

  return children(currentSession, images);
};
