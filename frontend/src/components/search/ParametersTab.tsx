import React, { useState } from "react";
import { KeyValue, TextButton } from "@/components/kit";
import { useSession } from "@/contexts/SessionContext";
import { exportCoefficientsCSV, exportRunJSON } from "@/lib/exportRun";
import { compact, defocusMm, fixed, plural } from "@/lib/format";
import { FIT_FLAGS, formatTolerance } from "@/lib/newRun";
import { fittedModes } from "@/lib/runChanges";
import { mapStats } from "@/lib/runMaps";
import {
  CHI2_TOOLTIP,
  CORE_NORMALISED_MODES,
  formatChi2,
  modeName,
  modeNmRms,
} from "@/lib/runMetrics";
import { originText, type RunNode } from "@/lib/runUtils";
import { cn } from "@/lib/utils";

const Section: React.FC<{ title: string; note?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  note,
  children,
}) => (
  <section className="border-border border-b py-2">
    <h3 className="px-4 py-1.5 text-[13px] font-semibold">{title}</h3>
    {children}
    {note && (
      <p className="text-muted-foreground px-4 pt-1 pb-1.5 text-[12px] leading-[17px]">{note}</p>
    )}
  </section>
);

const Values: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="px-4">{children}</div>
);

const Table: React.FC<{ head: string[]; rows: React.ReactNode[][] }> = ({ head, rows }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-[13px]">
      <thead>
        <tr>
          {head.map((title, i) => (
            <th
              key={i}
              scope="col"
              className={cn(
                "text-muted-foreground h-7 px-2 text-[12px] font-normal whitespace-nowrap first:pl-4 last:pr-4",
                i === 0 ? "text-left" : "text-right"
              )}
            >
              {title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, r) => (
          <tr key={r}>
            {row.map((cell, i) =>
              i === 0 ? (
                <th
                  key={i}
                  scope="row"
                  className="h-[26px] px-2 text-left font-normal whitespace-nowrap first:pl-4"
                >
                  {cell}
                </th>
              ) : (
                <td
                  key={i}
                  className="h-[26px] px-2 text-right font-mono whitespace-nowrap last:pr-4"
                >
                  {cell}
                </td>
              )
            )}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const PUPIL_TYPES = ["disk", "polygon", "ELT"];

interface ParametersTabProps {
  node: RunNode;
  runCount: number;
  isRunning: boolean;
}

/** Everything measured by the run and its settings, in short sections */
export const ParametersTab: React.FC<ParametersTabProps> = ({ node, runCount, isRunning }) => {
  const { currentSession, deleteRun } = useSession();
  const [isDeleting, setIsDeleting] = useState(false);
  const [showsCoefficients, setShowsCoefficients] = useState(false);

  const { run, runNumber } = node;
  const { results, config_info: info, warnings = [], duration_ms } = run.response;
  const { rms_stats: rms, tiptilt_defocus_stats: ttd, fit_criterion: fit, saturation } = results;
  const nm = modeNmRms(results);
  const modes = fittedModes(run);
  const limit = saturation?.limit ?? run.flags.saturation_limit ?? null;
  const fitted = FIT_FLAGS.filter((f) => run.flags[f.key]).map((f) => f.label.toLowerCase());
  const basisSize = info.basis_size ?? info.phase_modes;

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {warnings.length > 0 && (
          <Section title={`Warnings of the core (${warnings.length})`}>
            <ul className="space-y-2 px-4 pb-1 text-[13px]">
              {warnings.map((warning, i) => (
                <li key={i} className="border-error border-l-2 pl-2.5 whitespace-pre-wrap">
                  {warning}
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title="Fit criterion">
          <Values>
            {fit ? (
              <div title={CHI2_TOOLTIP}>
                <KeyValue
                  label="χ²/nfree"
                  value={fit.reduced_chi2 === null ? "n/a" : formatChi2(fit.reduced_chi2)}
                />
                <KeyValue label="χ² = Σ w·(observed − model)²" value={formatChi2(fit.chi2)} />
                <KeyValue
                  label="nfree = valid pixels − fitted values"
                  value={`${fit.nfree} (${fit.nfit} fitted)`}
                />
                <KeyValue
                  label="Weights"
                  value={fit.uniform_weights ? "uniform, w = 1" : "1/variance, SNR estimated"}
                />
              </div>
            ) : (
              <KeyValue label="χ²/nfree" value="n/a, run of an old version" />
            )}
          </Values>
        </Section>

        <Section title="Phase statistics, nm rms">
          <Table
            head={["", "weighted", "raw"]}
            rows={[
              ["Phase", fixed(rms.weighted, 1), fixed(rms.raw, 1)],
              ["Without tip, tilt", fixed(rms.weighted_notilt, 1), fixed(rms.raw_notilt, 1)],
              [
                "Without tip, tilt, defocus",
                fixed(rms.weighted_notiltdef, 1),
                fixed(rms.raw_notiltdef, 1),
              ],
            ]}
          />
        </Section>

        <Section title="Tip, tilt, defocus of the phase" note="Zernike normalisation of the core.">
          <Table
            head={["", "nm rms", "λ/D", "pixels", "mm"]}
            rows={[
              [
                "Tip (horizontal)",
                fixed(ttd.tip.nm_rms, 1),
                fixed(ttd.tip.lambda_D, 3),
                fixed(ttd.tip.pixels, 3),
                fixed(ttd.tip.mm, 4),
              ],
              [
                "Tilt (vertical)",
                fixed(ttd.tilt.nm_rms, 1),
                fixed(ttd.tilt.lambda_D, 3),
                fixed(ttd.tilt.pixels, 3),
                fixed(ttd.tilt.mm, 4),
              ],
              [
                "Defocus",
                fixed(ttd.defocus.nm_rms, 1),
                "",
                fixed(ttd.defocus.pixels, 3),
                fixed(ttd.defocus.mm, 4),
              ],
            ]}
          />
        </Section>

        <Section
          title="Images"
          note={
            limit === null
              ? "No saturation limit: every pixel is used."
              : `Pixels above ${compact(limit, 6)} ADU are excluded from the fit.`
          }
        >
          <Table
            head={[
              "Defocus, mm",
              "Amplitude",
              "Background, ADU",
              "Optical axis x, y, px",
              ...(saturation && limit !== null ? ["Excluded px"] : []),
            ]}
            rows={results.defoc_z.map((z, i) => [
              <span key="defocus" className="font-mono">
                {defocusMm(z)}
              </span>,
              compact(results.amplitude[i], 6),
              compact(results.background[i], 4),
              results.optax_pixels
                ? `${fixed(results.optax_pixels.x[i], 2)}, ${fixed(results.optax_pixels.y[i], 2)}`
                : "n/a",
              ...(saturation && limit !== null ? [saturation.saturated_pixels[i]] : []),
            ])}
          />
        </Section>

        <Section title="Observed − model, ADU">
          <Table
            head={["Defocus, mm", "rms", "max"]}
            rows={results.image_differences.map((difference, i) => [
              <span key="defocus" className="font-mono">
                {defocusMm(results.defoc_z[i])}
              </span>,
              compact(mapStats(difference).rms),
              compact(mapStats(difference).peak),
            ])}
          />
        </Section>

        <Section title="Global values">
          <Values>
            <KeyValue label="Focal scale" value={fixed(results.focscale, 4)} />
            <KeyValue
              label="Object size, FWHM"
              value={fixed(results.object_fwhm_pix, 3)}
              unit="px"
            />
            <KeyValue
              label="Illumination"
              value={results.illum.map((v) => fixed(v, 3)).join(", ")}
            />
          </Values>
        </Section>

        <Section
          title="Coefficients"
          note={
            showsCoefficients &&
            (nm ? (
              <>
                Modes 1–3: values of the core, Zernike normalisation. Modes 4 and above: rms of the
                mode over the pupil, weighted by the illumination, with the sign of the coefficient.
                Coefficient: what the next run starts from.
              </>
            ) : (
              "No nm rms per mode: zonal basis, or run of an old version."
            ))
          }
        >
          <div className="px-4 pb-1">
            <TextButton
              aria-expanded={showsCoefficients}
              onClick={() => setShowsCoefficients(!showsCoefficients)}
            >
              {showsCoefficients ? "Hide" : "Show"} {plural(results.phase.length, "coefficient")}
            </TextButton>
          </div>
          {showsCoefficients && (
            <Table
              head={["Mode", "nm rms", "Normalisation", "Coefficient, basis units"]}
              rows={results.phase.map((c, i) => [
                <span key="mode">
                  <span className="font-mono">{i + 1}</span> {modeName(i + 1, info.basis_type)}
                </span>,
                nm ? fixed(nm[i], 1) : "n/a",
                <span key="normalisation" className="font-sans">
                  {nm ? (i < CORE_NORMALISED_MODES ? "Zernike" : "weighted") : ""}
                </span>,
                c.toExponential(3).replace(/-/g, "−"),
              ])}
            />
          )}
        </Section>

        <Section title="Settings of the run">
          <Values>
            <KeyValue label="Started" value={originText(node)} />
            <KeyValue
              label="Date"
              value={new Date(run.timestamp).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "medium",
              })}
            />
            <KeyValue label="Duration" value={(duration_ms / 1000).toFixed(2)} unit="s" />
            <KeyValue
              label="Fitted"
              value={
                <span className="font-sans whitespace-normal">
                  {fitted.join(", ") || "nothing"}
                </span>
              }
              className="items-start py-1 [&>span:last-child]:flex-[3]"
            />
            <KeyValue
              label="Fitted modes"
              value={modes === null ? "every pupil point" : `${modes} of ${basisSize}`}
            />
            <KeyValue label="Tolerance" value={formatTolerance(run.flags.tolerance)} />
            <KeyValue label="Estimate SNR" value={run.flags.estimate_snr ? "yes" : "no"} />
            <KeyValue
              label="Saturation limit"
              value={limit === null ? "none" : compact(limit, 6)}
              unit={limit === null ? undefined : "ADU"}
            />
          </Values>
        </Section>

        <Section title="Setup of the run">
          <Values>
            <KeyValue label="Wavelength" value={compact(run.config.wvl * 1e9, 6)} unit="nm" />
            <KeyValue label="f-ratio" value={`f/${compact(run.config.fratio, 5)}`} />
            <KeyValue label="Pixel size" value={compact(run.config.pixelSize * 1e6, 5)} unit="µm" />
            <KeyValue label="Pupil" value={PUPIL_TYPES[run.config.pupilType] ?? "n/a"} />
            <KeyValue label="Obscuration" value={compact(run.config.obscuration, 4)} />
            <KeyValue label="Pupil diameter" value={info.pdiam.toFixed(1)} unit="px" />
            <KeyValue label="Phase points" value={info.nphi} />
            <KeyValue
              label="Sampling"
              value={info.sampling_factor.toFixed(2)}
              unit="px per λ·f/D"
            />
            <KeyValue label="Phase basis" value={`${info.basis_type}, ${basisSize} modes`} />
            <KeyValue
              label="Computation, data"
              value={`${info.computation_format}, ${info.data_format}`}
            />
          </Values>
        </Section>
      </div>

      <div className="border-border flex h-10 shrink-0 items-center gap-5 border-t px-4">
        {isDeleting ? (
          <>
            <span className="min-w-0 flex-1 truncate text-[13px]">
              Delete run {runNumber} for good?
              {runNumber < runCount && " The next runs are renumbered."}
            </span>
            <TextButton
              variant="danger"
              disabled={isRunning}
              onClick={() => {
                setIsDeleting(false);
                deleteRun(run.id);
              }}
            >
              Delete
            </TextButton>
            <TextButton variant="muted" onClick={() => setIsDeleting(false)}>
              Cancel
            </TextButton>
          </>
        ) : (
          <>
            <TextButton
              title="Setup, settings and fitted values"
              onClick={() => exportRunJSON(run, currentSession)}
            >
              Export JSON
            </TextButton>
            <TextButton
              title="Coefficients of the modes"
              onClick={() => exportCoefficientsCSV(run, currentSession)}
            >
              Export CSV
            </TextButton>
            <TextButton
              variant="muted"
              disabled={isRunning}
              title={isRunning ? "Not during a run" : undefined}
              onClick={() => setIsDeleting(true)}
              className="ml-auto"
            >
              Delete run
            </TextButton>
          </>
        )}
      </div>
    </>
  );
};
