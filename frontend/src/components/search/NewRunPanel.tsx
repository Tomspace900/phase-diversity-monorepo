import React, { useState } from "react";
import { Checkbox, Field, PanelHeader, SelectField, TextButton } from "@/components/kit";
import { focusRingInset } from "@/components/kit/styles";
import {
  FIT_FLAGS,
  INITIAL_START,
  PRESETS,
  presetOf,
  type NewRunCheck,
  type NewRunForm,
} from "@/lib/newRun";
import { runWfeNm } from "@/lib/runMetrics";
import type { StartCheck } from "@/lib/runStart";
import { flattenRunTree, type RunNode } from "@/lib/runUtils";
import { cn } from "@/lib/utils";

const wfeText = (node: RunNode): string => {
  const wfe = runWfeNm(node.run);
  return wfe === null ? "—" : wfe.toFixed(1);
};

const rootOf = (node: RunNode): RunNode => (node.parent ? rootOf(node.parent) : node);

const TreeLine: React.FC<{
  name: string;
  value: string;
  depth: number;
  isOpen: boolean;
  onOpen: () => void;
}> = ({ name, value, depth, isOpen, onOpen }) => (
  <button
    type="button"
    aria-pressed={isOpen}
    onClick={onOpen}
    style={{ paddingLeft: 16 + Math.min(depth, 9) * 14 }}
    className={cn(
      "flex h-6 w-full cursor-pointer items-center justify-between gap-2 pr-4 text-left text-[13px] whitespace-nowrap",
      focusRingInset,
      isOpen
        ? "bg-primary text-primary-foreground focus-visible:outline-primary-foreground font-semibold"
        : "hover:bg-muted"
    )}
  >
    <span>{name}</span>
    <span className={cn("font-mono text-[12px] font-normal", !isOpen && "text-muted-foreground")}>
      {value}
    </span>
  </button>
);

const Note: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-muted-foreground pt-0.5 pb-1.5 text-[12px] leading-[17px]">{children}</p>
);

/** What starting from this run does to the values typed in Configure */
const StartNotice: React.FC<{
  check: StartCheck;
  runNumber: number;
  nextNumber: number;
  imageCount: number;
  onStartFromSetup: () => void;
}> = ({ check, runNumber, nextNumber, imageCount, onStartFromSetup }) => {
  const { replaced, basis, unknownBasis, imageCount: runImages } = check;
  const lines: string[] = [];
  if (runImages !== null)
    lines.push(
      `Run ${runNumber} was fitted on ${runImages} images, the session has ${imageCount}: run ${nextNumber} cannot start from it.`
    );
  else if (unknownBasis)
    lines.push(
      `Run ${runNumber} was computed by an old version: run ${nextNumber} cannot start from it.`
    );
  else if (basis.length > 0)
    lines.push(
      `Setup changed since run ${runNumber}: ${basis.join(", ")}. Its modes belong to another basis: run ${nextNumber} cannot start from it.`
    );
  if (replaced.length > 0)
    lines.push(
      `Not used from Configure: ${replaced.join(", ")}. Run ${nextNumber} starts with the values of run ${runNumber}.`
    );
  if (lines.length === 0) return null;

  return (
    <div role="status" className="border-error mt-2.5 border-l-2 pl-2.5 text-[12px] leading-[17px]">
      {lines.map((line) => (
        <p key={line} className="mb-1.5">
          {line}
        </p>
      ))}
      <TextButton onClick={onStartFromSetup} className="text-[12px]">
        Start from the initial setup
      </TextButton>
    </div>
  );
};

interface NewRunPanelProps {
  nodes: RunNode[];
  /** Run it starts from, null = initial setup */
  start: RunNode | null;
  /** Displayed run: the start, except while a run is computed. null = initial setup */
  openId: string | null;
  startCheck: StartCheck | null;
  imageCount: number;
  /** null = initial setup */
  onOpen: (id: string | null) => void;
  form: NewRunForm;
  onFormChange: (change: (form: NewRunForm) => NewRunForm) => void;
  check: NewRunCheck;
  runNumber: number;
  isRunning: boolean;
}

export const NewRunPanel: React.FC<NewRunPanelProps> = ({
  nodes,
  start,
  openId,
  startCheck,
  imageCount,
  onOpen,
  form,
  onFormChange,
  check,
  runNumber,
  isRunning,
}) => {
  const [treeOpen, setTreeOpen] = useState(false);
  const preset = presetOf(form.fitted);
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
            {!start
              ? "zero phase"
              : runWfeNm(start.run) === null
                ? "phase not fitted"
                : `${wfeText(start)} nm rms`}
          </span>
        </div>
        {nodes.length > 0 && (
          <TextButton
            aria-expanded={treeOpen}
            onClick={() => setTreeOpen(!treeOpen)}
            className="pt-1 text-[12px]"
          >
            {treeOpen ? "Hide run tree" : "Choose in run tree"}
          </TextButton>
        )}
        {treeOpen && nodes.length > 0 && (
          <div role="group" aria-label="Runs" className="-mx-4 mt-2">
            <TreeLine
              name="Initial setup"
              value="nm rms"
              depth={0}
              isOpen={openId === null}
              onOpen={() => onOpen(null)}
            />
            {flattenRunTree(nodes).map((node) => (
              <TreeLine
                key={node.run.id}
                name={`Run ${node.runNumber}${node.origin === "deleted" ? ", parent deleted" : ""}`}
                value={wfeText(node)}
                depth={node.depth + (rootOf(node).origin === "deleted" ? 0 : 1)}
                isOpen={node.run.id === openId}
                onOpen={() => onOpen(node.run.id)}
              />
            ))}
          </div>
        )}
        {start && startCheck && !isRunning && (
          <StartNotice
            check={startCheck}
            runNumber={start.runNumber}
            nextNumber={runNumber}
            imageCount={imageCount}
            onStartFromSetup={() => onOpen(null)}
          />
        )}
      </div>

      <PanelHeader title="Fitted parameters" />
      <div className="shrink-0 px-4 pb-2">
        <SelectField
          label="Preset"
          value={preset ?? ""}
          options={[
            ...(preset ? [] : [{ value: "", label: "Custom" }]),
            ...PRESETS.map((p) => ({ value: p.name, label: p.name })),
          ]}
          onChange={(name) => {
            const chosen = PRESETS.find((p) => p.name === name);
            if (chosen) onFormChange((f) => ({ ...f, fitted: chosen.fitted }));
          }}
          disabled={isRunning}
          className="mb-1 min-h-7"
        />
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
