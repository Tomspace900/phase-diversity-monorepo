import {
  type PreviewConfigResponse,
  type SearchPhaseResponse,
  type DatasetStats,
  type ImageInfo,
  type OpticalConfig,
} from "./types/session";

// Same-origin requests: the app is served by the backend; in dev, the Vite server
// proxies them to it.

interface ValidationErrorItem {
  loc?: (string | number)[];
  msg?: string;
}

// FastAPI errors: { detail: string } or, for 422, { detail: [{ loc, msg, ... }] }
const formatErrorDetail = (detail: unknown): string | null => {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item: ValidationErrorItem) => {
        const loc = (item.loc ?? []).filter((part) => part !== "body").join(".");
        const msg = item.msg ?? JSON.stringify(item);
        return loc ? `${loc}: ${msg}` : msg;
      })
      .join("; ");
  }
  return detail === undefined || detail === null ? null : JSON.stringify(detail);
};

/** API error with the backend's structured fields (code, warnings) when present */
export class ApiError extends Error {
  status: number;
  code?: string; // e.g. "confirmation_required" (409), "memory_limit" (400)
  warnings: string[];
  detail: string; // the backend's own message, without prefix; empty if it sent none

  constructor(
    message: string,
    status: number,
    code?: string,
    warnings: string[] = [],
    detail: string = ""
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.warnings = warnings;
    this.detail = detail;
  }
}

// Error bodies may not be JSON (e.g. a plain-text 500 from a proxy)
const throwApiError = async (response: Response, fallback: string): Promise<never> => {
  const body = await response.text();
  let message: string | null;
  let code: string | undefined;
  let warnings: string[] = [];
  try {
    const json = JSON.parse(body);
    message = formatErrorDetail(json.detail);
    if (typeof json.code === "string") code = json.code;
    if (Array.isArray(json.warnings)) warnings = json.warnings.map(String);
  } catch {
    message = body.trim().slice(0, 300) || null;
  }
  throw new ApiError(
    `${fallback} (HTTP ${response.status})${message ? `: ${message}` : ""}`,
    response.status,
    code,
    warnings,
    message ?? ""
  );
};

export interface PreviewConfigRequest {
  images: number[][][];
  config: OpticalConfig;
}

export interface SearchPhaseRequest {
  images: number[][][];
  config: OpticalConfig;
  defoc_z_flag: boolean;
  focscale_flag: boolean;
  optax_flag: boolean;
  amplitude_flag: boolean;
  background_flag: boolean;
  phase_flag: boolean;
  illum_flag: boolean;
  objsize_flag: boolean;
  estimate_snr: boolean;
  saturation_limit?: number | null;
  nb_modes?: number | null;
  force?: boolean; // answer "yes" to the algorithm's confirmation prompts (after a 409)
  job_id?: string; // client-chosen id, used to cancel the computation
  verbose: boolean;
  tolerance: number;
}

export interface ParseImagesResponse {
  images: number[][][];
  stats: DatasetStats;
  image_info: Omit<ImageInfo, "file_id" | "dtype">[];
}

export const parseImages = async (formData: FormData): Promise<ParseImagesResponse> => {
  const response = await fetch("/api/parse-images", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    await throwApiError(response, "Image parsing failed");
  }

  return response.json();
};

export const previewConfig = async (
  request: PreviewConfigRequest,
  signal?: AbortSignal
): Promise<PreviewConfigResponse> => {
  const response = await fetch("/api/preview-config", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(request),
    signal,
  });

  if (!response.ok) {
    await throwApiError(response, "Config preview failed");
  }

  return response.json();
};

export const searchPhase = async (request: SearchPhaseRequest): Promise<SearchPhaseResponse> => {
  const response = await fetch("/api/search-phase", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    await throwApiError(response, "Phase search failed");
  }

  return response.json();
};

/** Cancel a running computation: its pending request then fails with code "cancelled" */
export const cancelJob = async (jobId: string): Promise<void> => {
  const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: "POST",
  });
  // 404: the job already finished, or its request is still being received (the backend then
  // cancels it on arrival)
  if (!response.ok && response.status !== 404) {
    await throwApiError(response, "Cancel failed");
  }
};

export const connectLogsWebSocket = (onMessage: (message: string) => void): WebSocket => {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${protocol}//${window.location.host}/ws/logs`);

  ws.onmessage = (event: MessageEvent): void => {
    onMessage(event.data);
  };

  return ws;
};

/** False when phase-diversity-app is stopped; in dev, the Vite proxy answers 500 in its place */
export const isAppAnswering = (): Promise<boolean> =>
  fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(5000) }).then(
    (response) => response.ok,
    () => false
  );

export interface VersionInfo {
  app: string;
  core: string;
  /** Latest phase-diversity-app release on PyPI, null if unknown */
  latest_app: string | null;
  /** disabled: the app was started with --no-update-check */
  update_check: "ok" | "unreachable" | "disabled";
  /** Command that updates this installation (pip, pipx or uv) */
  update_command: string;
}

/** PyPI is asked once per start of the server, and again with `refresh` */
export const getVersionInfo = async (refresh = false): Promise<VersionInfo> => {
  const response = await fetch(`/api/version${refresh ? "?refresh=true" : ""}`);
  if (!response.ok) {
    await throwApiError(response, "Version check failed");
  }
  return response.json();
};

/** true if version a > version b (numeric comparison of the dot-separated parts) */
export const isNewerVersion = (a: string, b: string): boolean => {
  const pa = a.split(".").map((x) => parseInt(x, 10) || 0);
  const pb = b.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
};
