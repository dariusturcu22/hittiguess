"use client";

import * as React from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { exportPersonalData } from "@/hooks/generated/user-management/user-management";
import { downloadPersonalData } from "@/lib/download-personal-data";
import { extractErrorMessage } from "@/lib/extract-error-message";
import { AccountRow } from "./account-row";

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
    <div>
      <AccountRow icon={Download} title="Your data" detail="Get a copy">
        <button
          type="button"
          onClick={handleExportPersonalData}
          disabled={isExporting}
          className="lib-btn set-row-button"
        >
          {isExporting ? "Preparing..." : "Download"}
        </button>
      </AccountRow>
      {exportErrorMessage ? (
        <p role="alert" className="set-field-error set-row-error">
          {exportErrorMessage}
        </p>
      ) : null}
    </div>
  );
}
