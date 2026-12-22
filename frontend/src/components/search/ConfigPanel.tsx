import {
  ArrowLeft01Icon,
  Cancel01Icon,
  PlayIcon,
  RotateClockwiseIcon,
} from "@hugeicons/core-free-icons";
import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../../api";
import { InvalidFieldsContext, useInvalidFields } from "../../contexts/InvalidFieldsContext";
import { useSession } from "../../contexts/SessionContext";
import { DEFAULT_SEARCH_FLAGS, type SearchFlags } from "../../types/session";
import { Alert } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { CardContent, CardHeader, CardTitle } from "../ui/card";
import { Label } from "../ui/label";
import { ScrollArea } from "../ui/scroll-area";
import { Switch } from "../ui/switch";
import { hasPupilChanged } from "../../lib/configUtils";
import { pairSplitWarning } from "../../lib/runMetrics";
import { defaultNbModes, validateNbModes, validateSaturationLimit } from "../../utils/validation";
import ParamInput from "../common/ParamInput";
import { LogScaleSlider } from "./LogScaleSlider";

type FitSwitches = Pick<
  SearchFlags,
  | "phase_flag"
  | "optax_flag"
  | "amplitude_flag"
  | "background_flag"
  | "defoc_z_flag"
  | "focscale_flag"
  | "illum_flag"
  | "objsize_flag"
>;

const NONE: FitSwitches = {
  phase_flag: false,
  optax_flag: false,
  amplitude_flag: false,
  background_flag: false,
  defoc_z_flag: false,
  focscale_flag: false,
  illum_flag: false,
  objsize_flag: false,
};

const PRESETS = {
  basic: { ...NONE, phase_flag: true, optax_flag: true, amplitude_flag: true },
  full: {
    phase_flag: true,
    optax_flag: true,
    amplitude_flag: true,
    background_flag: true,
    defoc_z_flag: true,
    focscale_flag: true,
    illum_flag: true,
    objsize_flag: true,
  },
  "phase-only": { ...NONE, phase_flag: true },
  illumination: {
    ...NONE,
    phase_flag: true,
    optax_flag: true,
    amplitude_flag: true,
    illum_flag: true,
  },
} satisfies Record<string, FitSwitches>;

interface ConfigPanelProps {
  hasContinuation: boolean;
}

export const ConfigPanel: React.FC<ConfigPanelProps> = ({ hasContinuation }) => {
  const navigate = useNavigate();
  const {
    currentSession,
    runAnalysis,
    cancelAnalysis,
    resetToInitialConfig,
    isAnalysisLoading: isLoading,
  } = useSession();
  const { hasInvalidFields, reportInvalidField } = useInvalidFields();
  const [flags, setFlags] = useState<SearchFlags>(DEFAULT_SEARCH_FLAGS);
  const [continuedNbModes, setContinuedNbModes] = useState<{
    runId: string | undefined;
    value: number | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The algorithm asked for a confirmation (HTTP 409): its warnings, until "Run anyway"
  const [confirmation, setConfirmation] = useState<string[] | null>(null);

  const images = currentSession?.images?.images;
  const config = currentSession?.currentConfig;

  // Basis size: from the last preview when it matches the current basis, else from Jmax
  const previewInfo = currentSession?.lastPreview?.preview.config_info;
  const basisSize =
    config?.basis === "zonal" || config?.basis === "eigenfull"
      ? previewInfo?.basis_type === config.basis
        ? (previewInfo.basis_size ?? previewInfo.phase_modes)
        : undefined
      : config
        ? config.basis === "zernike"
          ? config.Jmax - 1
          : config.Jmax
        : undefined;
  // A continued run keeps its modes by default; more can be added, starting at zero. The
  // number typed is tied to that run, so that continuing another one starts from its own.
  const continuedModes = config?.initial_phase?.length;
  const continuedRunId = config?.continued_from_run_id;
  const nbModes =
    continuedModes === undefined
      ? (flags.nb_modes ?? null)
      : continuedNbModes?.runId === continuedRunId
        ? (continuedNbModes?.value ?? null)
        : null;
  const nbModesValidation = useMemo(
    () => validateNbModes(nbModes, basisSize, config?.basis, continuedModes),
    [nbModes, basisSize, config?.basis, continuedModes]
  );

  const dataMax = useMemo(() => {
    if (!images) return undefined;
    let max = -Infinity;
    for (const img of images) for (const row of img) for (const v of row) if (v > max) max = v;
    return max;
  }, [images]);

  const saturationValidation = useMemo(() => {
    const limit = flags.saturation_limit;
    if (!images || limit === null || !(limit > 0)) {
      return validateSaturationLimit(limit, dataMax);
    }
    let above = 0;
    let total = 0;
    for (const img of images)
      for (const row of img) {
        total += row.length;
        for (const v of row) if (v > limit) above++;
      }
    return validateSaturationLimit(limit, dataMax, above, total);
  }, [images, dataMax, flags.saturation_limit]);

  const handleRunAnalysis = async (force = false) => {
    setError(null);
    setConfirmation(null);
    if (!saturationValidation.isValid) {
      setError(saturationValidation.error ?? "Invalid saturation limit");
      return;
    }
    if (!nbModesValidation.isValid) {
      setError(nbModesValidation.error ?? "Invalid number of modes");
      return;
    }
    try {
      await runAnalysis({ ...flags, nb_modes: nbModes }, { force });
    } catch (err) {
      if (err instanceof ApiError && err.code === "confirmation_required") {
        setConfirmation(err.warnings.length > 0 ? err.warnings : [err.message]);
      } else if (err instanceof ApiError && err.code === "cancelled") {
        setError("Analysis cancelled.");
      } else {
        setError(err instanceof Error ? err.message : "Analysis failed");
      }
    }
  };

  const handleReset = async () => {
    setError(null);
    try {
      await resetToInitialConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    }
  };

  const toggleFlag = (key: keyof SearchFlags) => {
    setFlags((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Quick presets: only the fitted-parameter switches; nb_modes, saturation limit and
  // tolerance are kept as set
  const applyPreset = (preset: keyof typeof PRESETS) => {
    setFlags((prev) => ({ ...prev, ...PRESETS[preset] }));
  };

  // Known only if the last preview was made with the current setup (the backend also warns
  // after the run)
  const lastPreview = currentSession?.lastPreview;
  const pairWarning = useMemo(
    () =>
      flags.phase_flag &&
      lastPreview &&
      config &&
      lastPreview.config.basis === config.basis &&
      !hasPupilChanged(lastPreview.config, config)
        ? pairSplitWarning(
            nbModes ?? continuedModes ?? defaultNbModes(basisSize),
            lastPreview.preview.config_info
          )
        : null,
    [flags.phase_flag, nbModes, continuedModes, basisSize, lastPreview, config]
  );

  // Contextual warnings
  const warnings = useMemo(() => {
    const activeFlags = Object.values(flags).filter((value) => value === true);
    return activeFlags.length > 6 ? ["Many flags active (>6) - may slow convergence"] : [];
  }, [flags]);

  return (
    <InvalidFieldsContext.Provider value={reportInvalidField}>
      <div className="flex h-full flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Configuration</CardTitle>
          {hasContinuation && (
            <Badge variant="secondary" className="mt-2 w-fit">
              Continuing from previous run
            </Badge>
          )}
        </CardHeader>

        <ScrollArea className="flex-1">
          <CardContent className="space-y-4">
            {/* Quick Presets */}
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Quick Presets</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => applyPreset("basic")}
                  disabled={isLoading}
                >
                  Basic
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => applyPreset("full")}
                  disabled={isLoading}
                >
                  Full
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => applyPreset("phase-only")}
                  disabled={isLoading}
                >
                  Phase Only
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => applyPreset("illumination")}
                  disabled={isLoading}
                >
                  Illumination
                </Button>
              </div>
            </div>

            {/* Tolerance Slider */}
            <LogScaleSlider
              value={flags.tolerance}
              onChange={(tolerance) => setFlags((prev) => ({ ...prev, tolerance }))}
              label="Convergence Tolerance"
              className="py-2"
            />

            {/* Search Flags */}
            <div className="space-y-3">
              <Label className="text-sm font-semibold">Search Flags</Label>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="phase_flag" className="cursor-pointer text-sm">
                    Phase Aberrations
                  </Label>
                  <Switch
                    id="phase_flag"
                    checked={flags.phase_flag}
                    onCheckedChange={() => toggleFlag("phase_flag")}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="optax_flag" className="cursor-pointer text-sm">
                    Optical Axis Shifts
                  </Label>
                  <Switch
                    id="optax_flag"
                    checked={flags.optax_flag}
                    onCheckedChange={() => toggleFlag("optax_flag")}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="illum_flag" className="cursor-pointer text-sm">
                    Illumination
                  </Label>
                  <Switch
                    id="illum_flag"
                    checked={flags.illum_flag}
                    onCheckedChange={() => toggleFlag("illum_flag")}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="defoc_z_flag" className="cursor-pointer text-sm">
                    Defocus Values
                  </Label>
                  <Switch
                    id="defoc_z_flag"
                    checked={flags.defoc_z_flag}
                    onCheckedChange={() => toggleFlag("defoc_z_flag")}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="amplitude_flag" className="cursor-pointer text-sm">
                    Amplitude Scaling
                  </Label>
                  <Switch
                    id="amplitude_flag"
                    checked={flags.amplitude_flag}
                    onCheckedChange={() => toggleFlag("amplitude_flag")}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="background_flag" className="cursor-pointer text-sm">
                    Background Level
                  </Label>
                  <Switch
                    id="background_flag"
                    checked={flags.background_flag}
                    onCheckedChange={() => toggleFlag("background_flag")}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="focscale_flag" className="cursor-pointer text-sm">
                    Focal Scale
                  </Label>
                  <Switch
                    id="focscale_flag"
                    checked={flags.focscale_flag}
                    onCheckedChange={() => toggleFlag("focscale_flag")}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="objsize_flag" className="cursor-pointer text-sm">
                    Object Size
                  </Label>
                  <Switch
                    id="objsize_flag"
                    checked={flags.objsize_flag}
                    onCheckedChange={() => toggleFlag("objsize_flag")}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="estimate_snr" className="cursor-pointer text-sm">
                    Estimate SNR
                  </Label>
                  <Switch
                    id="estimate_snr"
                    checked={flags.estimate_snr}
                    onCheckedChange={() => toggleFlag("estimate_snr")}
                  />
                </div>
              </div>
            </div>

            {/* Number of fitted modes (length of the core's phase vector) */}
            <ParamInput
              label="Fitted Phase Modes"
              value={nbModes ?? ""}
              optional
              disabled={!flags.phase_flag}
              onChange={(val) => {
                const value = typeof val === "number" ? val : null;
                if (continuedModes !== undefined) {
                  setContinuedNbModes({ runId: continuedRunId, value });
                } else {
                  setFlags((prev) => ({ ...prev, nb_modes: value }));
                }
              }}
              type="number"
              step={1}
              min={continuedModes ?? 3}
              max={basisSize}
              placeholder={
                continuedModes !== undefined
                  ? `${continuedModes} (continued run)`
                  : `${defaultNbModes(basisSize)} (default)`
              }
              tooltip="Number of phase modes fitted by the algorithm (the first three are tip, tilt and defocus). Leave empty for the core default (10, or the basis size if smaller), or for the number of modes of the run being continued: a larger number keeps its coefficients and adds modes starting at zero. Cannot exceed the basis size (Jmax, set in the setup)."
              validation={nbModesValidation}
            />
            {pairWarning && (
              <Alert variant="warning" size="sm">
                <p className="text-xs">{pairWarning}</p>
              </Alert>
            )}

            {/* Saturation management (core search_phase saturation_limit) */}
            <ParamInput
              label="Saturation Limit"
              value={flags.saturation_limit ?? ""}
              optional
              onChange={(val) =>
                setFlags((prev) => ({
                  ...prev,
                  saturation_limit: typeof val === "number" ? val : null,
                }))
              }
              unit="ADU"
              type="number"
              min={0}
              placeholder="No limit"
              tooltip="Raw pixel value above which pixels are considered saturated / non-linear and excluded from the fit (weight = 0). Leave empty to use all pixels."
              validation={saturationValidation}
            />

            {/* Contextual Warnings */}
            {warnings.length > 0 && (
              <Alert variant="info" size="sm">
                <div className="space-y-1">
                  {warnings.map((warning, idx) => (
                    <p key={idx} className="text-xs">
                      {warning}
                    </p>
                  ))}
                </div>
              </Alert>
            )}

            {confirmation && (
              <Alert variant="warning" title="The algorithm asks for a confirmation" size="sm">
                <div className="space-y-2">
                  {confirmation.map((message, idx) => (
                    <p key={idx} className="text-xs whitespace-pre-wrap">
                      {message}
                    </p>
                  ))}
                  <p className="text-xs">
                    Fix the setup, or run anyway if this configuration is intended.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      color="primary"
                      onClick={() => handleRunAnalysis(true)}
                      disabled={isLoading || hasInvalidFields}
                    >
                      Run anyway
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setConfirmation(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              </Alert>
            )}

            {error && (
              <Alert variant="error">
                <p className="text-sm">{error}</p>
              </Alert>
            )}
          </CardContent>
        </ScrollArea>

        {/* Action Buttons */}
        <div className="space-y-2 border-t p-4">
          {hasInvalidFields && (
            <p className="text-error text-xs">
              Correct the invalid field above to run the analysis.
            </p>
          )}
          <Button
            icon={PlayIcon}
            color="primary"
            size="lg"
            onClick={() => handleRunAnalysis()}
            disabled={isLoading || hasInvalidFields}
            loading={isLoading}
            className="w-full"
          >
            {isLoading ? "Running..." : "Run Analysis"}
          </Button>
          {isLoading && (
            <Button
              icon={Cancel01Icon}
              color="secondary"
              variant="outline"
              size="lg"
              onClick={() =>
                cancelAnalysis().catch((err) =>
                  setError(err instanceof Error ? err.message : "Cancel failed")
                )
              }
              className="w-full"
            >
              Cancel
            </Button>
          )}
          <Button
            icon={ArrowLeft01Icon}
            color="secondary"
            size="lg"
            onClick={() => navigate("/setup")}
            className="w-full"
          >
            Back to Setup
          </Button>

          {hasContinuation && (
            <Button
              icon={RotateClockwiseIcon}
              onClick={handleReset}
              variant="outline"
              disabled={isLoading}
              className="w-full"
              size="sm"
            >
              Reset to Initial Setup
            </Button>
          )}
        </div>
      </div>
    </InvalidFieldsContext.Provider>
  );
};
