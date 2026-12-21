/**
 * Export helpers for analysis runs (reproducibility / papers).
 *
 * - JSON: optical config + search flags + scalar results + source file names
 *   (no image data), enough to re-run or cite the analysis.
 * - CSV: modal coefficients, one row per mode.
 */
import type { AnalysisRun, Session } from "../types/session";
import { CORE_NORMALISED_MODES, modeName, modeNmRms } from "./runMetrics";

const download = (content: string, filename: string, mime: string): void => {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

const baseName = (run: AnalysisRun, session: Session | null): string => {
  const stamp = run.timestamp.replace(/[:.]/g, "-");
  const name = (session?.name || "session").replace(/[^\w-]+/g, "_");
  return `phasediv_${name}_${stamp}`;
};

export const exportRunJSON = (run: AnalysisRun, session: Session | null): void => {
  const r = run.response.results;
  const payload = {
    format: "phase-diversity-run/v1",
    exported_at: new Date().toISOString(),
    session: session?.name ?? null,
    source_files: session?.images?.image_info.map((info) => ({
      file: info.source_file,
      hdu: info.source_hdu_index,
    })),
    run: {
      id: run.id,
      timestamp: run.timestamp,
      parent_run_id: run.parent_run_id ?? null,
      duration_ms: run.response.duration_ms,
      warnings: run.response.warnings,
    },
    config: run.config,
    flags: run.flags,
    config_info: run.response.config_info,
    results: {
      phase_coefficients_basis_units: r.phase,
      // Signed RMS (nm) of each mode over the pupil: weighted by the pupil illumination (the core's
      // "Weighted" RMS, as rms_nm.weighted_*; the value shown in the UI) and raw (np.std)
      phase_coefficients_nm_rms: r.phase_nm_rms ?? null,
      // nm rms per mode as shown in the UI: modes 1-3 = core's Zernike-normalised tip/tilt/defocus
      // (tiptilt_defocus), modes >= 4 = weighted
      phase_coefficients_nm_rms_displayed: modeNmRms(r),
      // Criterion minimised by search_phase: chi2 = Σ w·(observed − model)², reduced_chi2 = chi2/nfree
      fit_criterion: r.fit_criterion ?? null,
      rms_nm: r.rms_stats,
      tiptilt_defocus: r.tiptilt_defocus_stats,
      defoc_z_m: r.defoc_z,
      focscale: r.focscale,
      optax_x: r.optax_x,
      optax_y: r.optax_y,
      optax_pixels: r.optax_pixels,
      amplitude: r.amplitude,
      background: r.background,
      illum: r.illum,
      object_fwhm_pix: r.object_fwhm_pix,
      saturation: r.saturation,
    },
  };
  download(JSON.stringify(payload, null, 2), `${baseName(run, session)}.json`, "application/json");
};

export const exportCoefficientsCSV = (run: AnalysisRun, session: Session | null): void => {
  // nm_rms: value shown in the UI (modes 1-3 = core's Zernike-normalised tip/tilt/defocus,
  // modes >= 4 = weighted); nm_rms_weighted / nm_rms_raw: signed RMS of the mode's phase over the
  // pupil for every mode (weighted by the pupil illumination / np.std). Empty for runs computed
  // before they existed or for the zonal basis.
  const results = run.response.results;
  const shown = modeNmRms(results);
  const nmRms = results.phase_nm_rms;
  const basis = run.response.config_info.basis_type;
  const lines = [
    "mode,name,nm_rms,nm_rms_normalisation,nm_rms_weighted,nm_rms_raw,coefficient_basis_units",
  ];
  results.phase.forEach((c, i) => {
    const norm = shown ? (i < CORE_NORMALISED_MODES ? "core_zernike" : "weighted") : "";
    lines.push(
      `${i + 1},"${modeName(i + 1, basis)}",${shown?.[i] ?? ""},${norm},${nmRms?.weighted[i] ?? ""},${nmRms?.raw[i] ?? ""},${c}`
    );
  });
  download(lines.join("\n") + "\n", `${baseName(run, session)}_coefficients.csv`, "text/csv");
};
