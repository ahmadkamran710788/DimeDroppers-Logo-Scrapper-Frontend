"use client";

import Button from "@/components/common/Button";
import { cn } from "@/utils/cn";
import { CloudUpload, FileSpreadsheet, X } from "lucide-react";
import { useRef, useState } from "react";

interface FileUploadProps {
  label?: string;
  helperText?: string;
  accept?: string;
  onFile: (file: File) => void;
  onClear?: () => void;
  disabled?: boolean;
  error?: string;
  className?: string;
}

const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

function FileUpload({
  label,
  helperText = "Supports .xlsx and .csv",
  accept = ".xlsx,.csv",
  onFile,
  onClear,
  disabled = false,
  error,
  className,
}: FileUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  const handleFile = (picked: File) => {
    setFile(picked);
    onFile(picked);
  };

  const handleClear = () => {
    setFile(null);
    // Without this, re-picking the same filename fires no change event.
    if (inputRef.current) inputRef.current.value = "";
    onClear?.();
  };

  const open = () => {
    if (!disabled) inputRef.current?.click();
  };

  if (file) {
    return (
      <div className={cn("flex flex-col gap-2", className)}>
        {label && <span className="text-sm font-medium text-neutral-900">{label}</span>}
        <div className="flex items-center justify-between gap-4 rounded-lg border border-neutral-300 bg-white px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <FileSpreadsheet className="h-8 w-8 shrink-0 text-emerald-600" />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium text-neutral-900">{file.name}</span>
              <span className="text-xs text-neutral-500">{formatSize(file.size)}</span>
            </div>
          </div>
          <Button
            variant="outline"
            onClick={handleClear}
            disabled={disabled}
            aria-label="Remove file"
            className="shrink-0 px-3 py-2"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {label && <span className="text-sm font-medium text-neutral-900">{label}</span>}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (disabled) return;
          const dropped = e.dataTransfer.files[0];
          if (dropped) handleFile(dropped);
        }}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open();
          }
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors",
          dragging ? "border-black bg-neutral-50" : "border-neutral-300 bg-white",
          error && "border-red-500",
          disabled && "cursor-not-allowed opacity-60"
        )}
      >
        <CloudUpload className="h-8 w-8 text-neutral-400" />
        <span className="text-sm font-medium text-neutral-900">
          Drag &amp; drop your spreadsheet here, or click to browse
        </span>
        <span className="text-xs text-neutral-500">{helperText}</span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) handleFile(picked);
        }}
      />

      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  );
}

export default FileUpload;
