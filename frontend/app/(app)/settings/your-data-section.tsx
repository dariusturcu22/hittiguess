"use client";

import * as React from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { exportPersonalData } from "@/hooks/generated/user-management/user-management";
import { downloadPersonalData } from "@/lib/download-personal-data";
import { extractErrorMessage } from "@/lib/extract-error-message";

const EXPORT_FALLBACK_ERROR = "Couldn't download your data.";

export function YourDataSection() {
  const [isExporting, setIsExporting] = React.useState(false);
  const [exportErrorMessage, setExportErrorMessage] = React.useState<string | null>(null);

  async function handleExportPersonalData() {
    setExportErrorMessage(null);
    setIsExporting(true);

    try {
      downloadPersonalData(await exportPersonalData());
      toast.success("Downloaded");
    } catch (error) {
      const message = extractErrorMessage(error, EXPORT_FALLBACK_ERROR);
      setExportErrorMessage(message);
      toast.error(message);
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <section className="set-seat set-data" aria-label="Your data">
      <span className="set-disc set-disc-data">
        <Download className="set-disc-icon" aria-hidden="true" />
      </span>
      <span className="set-seat-label">Your data</span>
      <button
        type="button"
        onClick={handleExportPersonalData}
        disabled={isExporting}
        className="lib-btn lib-btn-secondary set-seat-btn"
      >
        {isExporting ? "Preparing..." : "Download"}
      </button>
      {exportErrorMessage ? (
        <p role="alert" className="set-field-error set-prose">
          {exportErrorMessage}
        </p>
      ) : null}
    </section>
  );
}
