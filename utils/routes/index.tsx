export type DownloadFormat = "xlsx" | "csv";

export const routes = {
  ui: {
    indexRoute: "/",
  },

  api: {
    // Logo enrichment service (Render). Base URL is config.apiUrl (must end with "/"),
    // so these paths carry no leading slash.
    createJob: "jobs",
    jobStatus: (id: string) => `jobs/${id}`,
    jobResults: (id: string) => `jobs/${id}/results`,
    jobDownload: (id: string, format: DownloadFormat) => `jobs/${id}/download?format=${format}`,
    deleteJob: (id: string) => `jobs/${id}`,
    health: "health",
  },
};
