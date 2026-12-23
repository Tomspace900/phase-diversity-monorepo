import React, { useState } from "react";
import { isNewerVersion, type VersionInfo } from "@/api";
import { Button, KeyValue, MapFrame, StatusTag } from "@/components/kit";
import { focusRing } from "@/components/kit/styles";
import { useVersionInfo } from "@/hooks/useVersionInfo";
import { cn } from "@/lib/utils";

const FIGURES = [
  { file: "observed-minus-10mm", kind: "image", caption: "Observed, defocus −10 mm" },
  { file: "observed-in-focus", kind: "image", caption: "Observed, in focus" },
  { file: "observed-plus-10mm", kind: "image", caption: "Observed, defocus +10 mm" },
  { file: "phase", kind: "map", caption: "Phase recovered in the pupil" },
] as const;

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="border-rule space-y-2.5 border-t pt-3.5 leading-[22px]">
    <h3 className="font-semibold">{title}</h3>
    {children}
  </section>
);

const ExternalLink: React.FC<{ href: string; children: React.ReactNode }> = ({
  href,
  children,
}) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className={cn("hover:text-ring break-words underline underline-offset-4", focusRing)}
  >
    {children}
  </a>
);

type Answer = VersionInfo | "checking" | "no answer" | null;

const UpdateAnswer: React.FC<{ answer: Answer }> = ({ answer }) => {
  if (answer === null || answer === "checking") return null;
  if (answer === "no answer")
    return (
      <>phase-diversity-app does not answer. Check that it is still running in the terminal.</>
    );
  if (answer.update_check === "disabled")
    return <>Not checked: the app was started with --no-update-check.</>;
  if (answer.update_check === "unreachable" || !answer.latest_app)
    return <>PyPI could not be reached. Check the network connection.</>;
  if (!isNewerVersion(answer.latest_app, answer.app))
    return <StatusTag tone="success">Up to date</StatusTag>;
  return (
    <>
      {answer.latest_app} is available. Stop the app, then update with
      <br />
      <code className="font-mono break-words">{answer.update_command}</code>
    </>
  );
};

const Versions: React.FC = () => {
  const { versions, refresh } = useVersionInfo();
  const [answer, setAnswer] = useState<Answer>(null);
  const isChecking = answer === "checking";

  if (import.meta.env.VITE_NO_BACKEND)
    return <p>Shown by the app installed on your machine, with a check for updates.</p>;

  const check = () => {
    setAnswer("checking");
    refresh().then(setAnswer, () => setAnswer("no answer"));
  };

  return (
    <>
      <div>
        <KeyValue label="phase-diversity-app" value={versions?.app ?? "—"} />
        <KeyValue label="phase-diversity" value={versions?.core ?? "—"} />
      </div>
      <p>
        <ExternalLink href="/docs">API documentation</ExternalLink>
      </p>
      <Button variant="outline" onClick={check} disabled={isChecking} className="mt-1">
        {isChecking ? "Checking PyPI…" : "Check for updates"}
      </Button>
      <p role="status" className="min-h-[52px] text-[13px] leading-5">
        <UpdateAnswer answer={answer} />
      </p>
    </>
  );
};

const AboutPage: React.FC = () => (
  <div className="flex h-full flex-col px-8 pt-7 pb-5 text-[14px] leading-[1.4]">
    <h2 className="font-display mb-6 shrink-0 text-[clamp(26px,4.4vh,42px)] leading-[1.2] font-medium tracking-[-0.02em] text-balance">
      Recover the wavefront aberrations of an optical system from a few defocused images
    </h2>

    {/* The figures take the height left by the texts, so that the page fits the window */}
    <div className="mb-7 grid min-h-[130px] grid-cols-4 grid-rows-[minmax(0,1fr)] gap-8">
      {FIGURES.map(({ file, kind, caption }) => (
        <div key={file} className="flex min-h-0 min-w-0 flex-col">
          <div className="[container-type:size] aspect-square min-h-0 w-full">
            <MapFrame kind={kind} className="w-[min(100cqw,100cqh)]">
              <img
                src={`/about/${file}.png`}
                alt=""
                className="size-full [image-rendering:pixelated]"
              />
            </MapFrame>
          </div>
          <p className="shrink-0 pt-2 text-[13px]">{caption}</p>
        </div>
      ))}
    </div>

    <div className="grid shrink-0 grid-cols-4 gap-8">
      <Section title="Method">
        <p>
          The phase coefficients are adjusted until the computed images match the observed ones, in
          a weighted least-squares sense. The minimisation uses the Levenberg-Marquardt algorithm.
        </p>
      </Section>
      <Section title="Algorithm">
        <p>Eric Gendron</p>
        <p>The core, a Python package. It can also be used on its own, without this interface.</p>
        <p>
          <ExternalLink href="https://github.com/ricogendron/phase-diversity">
            GitHub, ricogendron/phase-diversity
          </ExternalLink>
        </p>
      </Section>
      <Section title="Interface">
        <p>Thomas Gendron</p>
        <p>A research tool, made to experiment. It runs on your own machine.</p>
        <p>
          <ExternalLink href="https://github.com/Tomspace900/phase-diversity-monorepo">
            GitHub, Tomspace900/phase-diversity-monorepo
          </ExternalLink>
        </p>
      </Section>
      <Section title="Versions">
        <Versions />
      </Section>
    </div>
  </div>
);

export default AboutPage;
