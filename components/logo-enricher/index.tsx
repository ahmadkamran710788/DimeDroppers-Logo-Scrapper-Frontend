"use client";

import Button from "@/components/common/Button";
import FileUpload from "@/components/common/FileUpload";
import GenericTable, { Column } from "@/components/common/GenericTable";
import Loader from "@/components/common/Loader";
import { config } from "@/config";
import apiCall from "@/utils/api-call";
import { DownloadFormat, routes } from "@/utils/routes";
import { validateAndSetErrors } from "@/utils/validation";
import { Download, ExternalLink, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  MAX_CONSECUTIVE_POLL_FAILURES,
  MAX_POLL_ATTEMPTS,
  POLL_INTERVAL_MS,
  STAGE_LABELS,
} from "./constants";
import { uploadSchema } from "./schema";

type JobStatus = "idle" | "running" | "done" | "error";

interface Counts {
  rows: number;
  gofan_matched: number;
  gofan_logos: number;
  website_logos: number;
}

interface CreateJobResponse {
  job_id: string;
  status: string;
  row_count: number;
}

interface StatusResponse {
  status: "running" | "done" | "error";
  progress: { stage: string | null; done: number; total: number };
  counts: Counts | null;
  error: string | null;
}

type ResultRow = Record<string, unknown>;

interface ResultsResponse {
  rows: ResultRow[];
  counts: Counts;
}

const GOFAN_LOGO = "gofan logo url";
const GOFAN_URL = "gofan url";
const WEBSITE_LOGO = "official website logo";

const linkCell = (value: unknown, label: string) => {
  const url = typeof value === "string" ? value : "";
  if (!url) return <span className="text-neutral-400">—</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-blue-600 hover:underline"
    >
      {label}
      <ExternalLink className="h-3 w-3" />
    </a>
  );
};

const logoCell = (value: unknown) => {
  const url = typeof value === "string" ? value : "";
  if (!url) return <span className="text-neutral-400">—</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-block">
      {/* Remote logos come from arbitrary school CDNs, so next/image would need
          every host allow-listed up front. A plain img keeps any sheet working. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        className="h-9 w-9 rounded border border-neutral-200 bg-white object-contain"
        loading="lazy"
      />
    </a>
  );
};

const columns: Column<ResultRow>[] = [
  {
    key: "School Name",
    header: "School",
    className: "min-w-[15rem]",
    render: (row) => <span className="font-medium">{String(row["School Name"] ?? "")}</span>,
  },
  { key: GOFAN_LOGO, header: "GoFan logo", render: (row) => logoCell(row[GOFAN_LOGO]) },
  { key: GOFAN_URL, header: "GoFan page", render: (row) => linkCell(row[GOFAN_URL], "Open") },
  {
    key: WEBSITE_LOGO,
    header: "Website logo",
    render: (row) => logoCell(row[WEBSITE_LOGO]),
  },
];

function LogoEnricher() {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const [status, setStatus] = useState<JobStatus>("idle");
  const [jobId, setJobId] = useState<string | null>(null);
  const [progress, setProgress] = useState<StatusResponse["progress"] | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [rows, setRows] = useState<ResultRow[]>([]);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const attemptsRef = useRef(0);
  const failuresRef = useRef(0);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const loadResults = useCallback(async (id: string) => {
    const res = await apiCall<ResultsResponse>({
      endpoint: routes.api.jobResults(id),
      method: "GET",
      skipCache: true,
    });
    if (res.success && res.data) setRows(res.data.rows);
  }, []);

  useEffect(() => {
    if (status !== "running" || !jobId) return;
    attemptsRef.current = 0;
    failuresRef.current = 0;

    const fail = (message: string) => {
      stopPolling();
      setStatus("error");
      toast.error(message);
    };

    const tick = async () => {
      attemptsRef.current += 1;
      if (attemptsRef.current > MAX_POLL_ATTEMPTS) {
        fail("This is taking longer than expected. Check the server and try again.");
        return;
      }

      const res = await apiCall<StatusResponse>({
        endpoint: routes.api.jobStatus(jobId),
        method: "GET",
        skipCache: true, // status changes server-side; a cached value never updates
        silent: true, // we own the messaging here; see the 404 branch below
      });

      if (!res.success || !res.data) {
        // A 404 is terminal, not a blip: the job is gone from the server and no
        // amount of polling brings it back. Previously this branch just returned,
        // so a restarted API left the UI spinning and toasting every few seconds.
        if (res.status === 404) {
          fail("This job is no longer on the server — it was probably restarted. Press Start enrichment to run it again.");
          return;
        }
        // Anything else (a dropped request, a redeploy blip) may well recover, so
        // tolerate a few in a row before giving up on a job that might be fine.
        failuresRef.current += 1;
        if (failuresRef.current >= MAX_CONSECUTIVE_POLL_FAILURES) {
          fail(res.message || "Lost contact with the server. Please try again.");
        }
        return;
      }

      failuresRef.current = 0;
      setProgress(res.data.progress);

      if (res.data.status === "done") {
        stopPolling();
        setCounts(res.data.counts);
        setStatus("done");
        await loadResults(jobId);
        toast.success("Enrichment complete");
      } else if (res.data.status === "error") {
        fail(res.data.error || "The job failed");
      }
    };

    tick();
    pollRef.current = setInterval(tick, POLL_INTERVAL_MS);
    return stopPolling;
  }, [status, jobId, loadResults, stopPolling]);

  const handleSubmit = async () => {
    if (status === "running") return; // guard double-submit; the API 429s on a second job
    if (!(await validateAndSetErrors(uploadSchema, { file }, (errs) => setFileError(errs.file)))) {
      return;
    }
    if (!file) return;

    // Clear the previous id before flipping to "running". The poll effect keys on
    // [status, jobId] and fires the moment status changes, so a retry after a
    // failure would otherwise poll the OLD dead job, 404, and terminate the run
    // we just started. The `!jobId` guard holds polling until the new id lands.
    setJobId(null);
    setStatus("running");
    setRows([]);
    setCounts(null);
    setProgress(null);

    const form = new FormData();
    form.append("file", file);

    const res = await apiCall<CreateJobResponse>({
      endpoint: routes.api.createJob,
      method: "POST",
      data: form,
    });

    if (res.success && res.data) {
      setJobId(res.data.job_id);
    } else {
      setStatus("error");
    }
  };

  const reset = () => {
    stopPolling();
    setFile(null);
    setFileError(undefined);
    setJobId(null);
    setStatus("idle");
    setRows([]);
    setCounts(null);
    setProgress(null);
  };

  const downloadUrl = (format: DownloadFormat) =>
    `${config.apiUrl ?? ""}${routes.api.jobDownload(jobId ?? "", format)}`;

  const stageLabel = progress?.stage ? STAGE_LABELS[progress.stage] ?? progress.stage : "Starting up";
  const isXlsx = !!file && file.name.toLowerCase().endsWith(".xlsx");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-12">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-neutral-900">School Logo Enricher</h1>
        <p className="text-sm text-neutral-600">
          Upload a school directory. Each school is matched on GoFan by name, city and state, then
          the GoFan logo, GoFan page link and the logo from its official website are added as three
          new columns.
        </p>
      </header>

      <section className="flex flex-col gap-4">
        <FileUpload
          label="Directory spreadsheet"
          onFile={(picked) => {
            setFile(picked);
            setFileError(undefined); // clear the error on change, don't wait for resubmit
          }}
          onClear={() => setFile(null)}
          disabled={status === "running"}
          error={fileError}
          helperText="Needs a “School Name” and “Address” column. .xlsx or .csv, max 10 MB."
        />

        <div className="flex items-center gap-3">
          <Button
            onClick={handleSubmit}
            isLoading={status === "running"}
            variant={!file || status === "running" ? "disabled" : "primary"}
          >
            <Upload className="h-4 w-4" />
            {status === "running" ? "Enriching…" : "Start enrichment"}
          </Button>
          {(status === "done" || status === "error") && (
            <Button variant="outline" onClick={reset}>
              Start over
            </Button>
          )}
        </div>
      </section>

      {status === "error" && (
        <section className="rounded-lg border border-red-200 bg-red-50 px-4 py-3">
          <p className="text-sm text-red-700">
            The run stopped. Your file is still selected — press{" "}
            <span className="font-medium">Start enrichment</span> to try again.
          </p>
        </section>
      )}

      {status === "running" && (
        <section className="flex flex-col items-center gap-3 rounded-lg border border-neutral-200 bg-white py-10">
          <Loader />
          <p className="text-sm font-medium text-neutral-900">{stageLabel}</p>
          {progress && progress.total > 0 && (
            <>
              <div className="h-1.5 w-64 overflow-hidden rounded-full bg-neutral-200">
                <div
                  className="h-full rounded-full bg-black transition-all duration-500"
                  style={{ width: `${Math.min(100, (progress.done / progress.total) * 100)}%` }}
                />
              </div>
              <p className="text-xs text-neutral-500">
                {progress.done} of {progress.total} rows
              </p>
            </>
          )}
          <p className="text-xs text-neutral-500">
            Reading school websites needs a real browser, so this can take a few minutes.
          </p>
        </section>
      )}

      {status === "done" && counts && (
        <section className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Rows", value: counts.rows },
              { label: "Matched on GoFan", value: `${counts.gofan_matched}/${counts.rows}` },
              { label: "GoFan logos", value: counts.gofan_logos },
              { label: "Website logos", value: counts.website_logos },
            ].map((s) => (
              <div key={s.label} className="rounded-lg border border-neutral-200 bg-white p-4">
                <p className="text-xs text-neutral-500">{s.label}</p>
                <p className="text-lg font-semibold text-neutral-900">{s.value}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3">
            {isXlsx && (
              <a href={downloadUrl("xlsx")}>
                <Button variant="primary">
                  <Download className="h-4 w-4" />
                  Download .xlsx
                </Button>
              </a>
            )}
            <a href={downloadUrl("csv")}>
              <Button variant="outline">
                <Download className="h-4 w-4" />
                Download .csv
              </Button>
            </a>
          </div>

          <GenericTable columns={columns} data={rows} emptyMessage="No rows returned." />
        </section>
      )}
    </div>
  );
}

export default LogoEnricher;
