export const POLL_INTERVAL_MS = 3000;

/**
 * Stop polling after ~20 minutes. Without a cap a wedged job polls every 3s for
 * the life of the tab; the backend's own watchdog is the real stop, this is just
 * so the UI gives up honestly instead of spinning forever.
 */
export const MAX_POLL_ATTEMPTS = (20 * 60 * 1000) / POLL_INTERVAL_MS;

export const ACCEPTED_EXTENSIONS = [".xlsx", ".csv"];

/** Mirrors MAX_UPLOAD_BYTES on the API, so we can reject before the round-trip. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const STAGE_LABELS: Record<string, string> = {
  starting: "Starting up",
  gofan: "Searching GoFan",
  website: "Reading school websites",
  writing: "Writing your file",
  done: "Finished",
};
