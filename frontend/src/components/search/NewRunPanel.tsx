import React from "react";
import { Checkbox, Field, PanelHeader, TextButton } from "@/components/kit";
import { FIT_FLAGS, INITIAL_START, type NewRunCheck, type NewRunForm } from "@/lib/newRun";
import { runWfeNm } from "@/lib/runMetrics";
import type { RunNode } from "@/lib/runUtils";

const Note: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-muted-foreground pt-0.5 pb-1.5 text-[12px] leading-[17px]">{children}</p>
);

interface NewRunPanelProps {
  /** Run it starts from, null = initial setup */
  start: RunNode | null;
  /** What starting from this run does to the values typed in Configure */
  notice: string | null;
  onStartFromSetup: () => void;
  form: NewRunForm;
  onFormChange: (change: (form: NewRunForm) => NewRunForm) => void;
  check: NewRunCheck;
  runNumber: number;
  isRunning: boolean;
}

export const NewRunPanel: React.FC<NewRunPanelProps> = ({
  start,
  notice,
  onStartFromSetup,
  form,
  onFormChange,
  check,
  runNumber,
  isRunning,
}) => {
  const wfe = start && runWfeNm(start.run);
  const startKey = start?.run.id ?? INITIAL_START;
  const { errors, notes } = check;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PanelHeader
        bordered
        title={isRunning ? `Run ${runNumber} is running` : `New run, run ${runNumber}`}
      />

      <div className="border-border shrink-0 border-b px-4 pt-2.5 pb-3">
        <p className="text-muted-foreground text-[12px] leading-[17px]">
          {isRunning ? "Started from" : "Starts from"}
        </p>
        <div className="flex items-baseline justify-between gap-2">
          <strong className="font-display text-[20px] leading-7 font-bold whitespace-nowrap">
            {start ? `Run ${start.runNumber}` : "Initial setup"}
          </strong>
          <span className="font-mono text-[12px]">
            {!start ? "zero phase" : wfe === null ? "phase not fitted" : `${wfe.toFixed(1)} nm rms`}
          </span>
        </div>
        {start && !isRunning && (
          <>
            {notice && (
              <p
                role="status"
                className="border-error mt-1.5 mb-2 border-l-2 pl-2.5 text-[12px] leading-[17px]"
              >
                {notice}
              </p>
            )}
            <TextButton onClick={onStartFromSetup} className="text-[12px]">
              Start from the initial setup
            </TextButton>
          </>
        )}
      </div>

      <PanelHeader title="Fitted parameters" />
      <div className="shrink-0 px-4 pb-2">
        {FIT_FLAGS.map(({ key, label }) => (
          <Checkbox
            key={key}
            label={label}
            checked={form.fitted.includes(key)}
            onChange={(checked) =>
              onFormChange((f) => ({
                ...f,
                fitted: checked ? [...f.fitted, key] : f.fitted.filter((k) => k !== key),
              }))
            }
            disabled={isRunning}
          />
        ))}
        <Checkbox
          label="Estimate SNR"
          checked={form.estimateSnr}
          onChange={(estimateSnr) => onFormChange((f) => ({ ...f, estimateSnr }))}
          disabled={isRunning}
        />
        {notes.flags && <Note>{notes.flags}</Note>}
      </div>

      <div className="border-border shrink-0 border-t px-4 py-1.5">
        <Field
          label="Fitted modes"
          unit={false}
          value={check.modesDisabled ? "" : (form.modes[startKey] ?? "")}
          placeholder={check.modesPlaceholder}
          onChange={(text) =>
            onFormChange((f) => ({ ...f, modes: { ...f.modes, [startKey]: text } }))
          }
          error={errors.modes}
          disabled={isRunning || check.modesDisabled}
          inputClassName="w-14"
          title="Empty: the default of the core (10), or the modes of the run it starts from"
        />
        {notes.modes && <Note>{notes.modes}</Note>}
        <Field
          label="Tolerance"
          unit={false}
          value={form.tolerance}
          onChange={(tolerance) => onFormChange((f) => ({ ...f, tolerance }))}
          error={errors.tolerance}
          disabled={isRunning}
          inputClassName="w-14"
          title="The search stops when the progress of an iteration falls below this value"
        />
        <Field
          label="Saturation limit"
          unit="ADU"
          value={form.saturation}
          placeholder="none"
          onChange={(saturation) => onFormChange((f) => ({ ...f, saturation }))}
          error={errors.saturation}
          disabled={isRunning}
          inputClassName="w-14"
          title="Raw pixel value, background included: the pixels above it are excluded from the fit"
        />
        {notes.saturation && <Note>{notes.saturation}</Note>}
      </div>
    </div>
  );
};
