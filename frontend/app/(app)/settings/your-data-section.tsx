"use client";

import * as React from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { exportPersonalData } from "@/hooks/generated/user-management/user-management";
import { extractErrorMessage } from "./settings-errors";

const ISO_DATE_SUBSTRING_LENGTH = 10;
const JSON_INDENTATION_SPACES = 2;
const EXPORT_FALLBACK_ERROR = "Couldn't download your data.";

export function YourDataSection() {
  const [isExporting, setIsExporting] = React.useState(false);
  const [exportErrorMessage, setExportErrorMessage] = React.useState<string | null>(null);

  async function handleExportPersonalData() {
    setExportErrorMessage(null);
    setIsExporting(true);

    try {
      const exportData = await exportPersonalData();
      const exportJsonString = JSON.stringify(exportData, null, JSON_INDENTATION_SPACES);
      const jsonBlob = new Blob([exportJsonString], { type: "application/json" });
      const objectUrl = URL.createObjectURL(jsonBlob);
      const currentDateStamp = new Date().toISOString().slice(0, ISO_DATE_SUBSTRING_LENGTH);
      const downloadAnchor = document.createElement("a");
      downloadAnchor.href = objectUrl;
      downloadAnchor.download = `hittiguess-data-export-${currentDateStamp}.json`;
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      document.body.removeChild(downloadAnchor);
      URL.revokeObjectURL(objectUrl);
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
