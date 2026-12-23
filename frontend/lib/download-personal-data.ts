const ISO_DATE_SUBSTRING_LENGTH = 10;
const JSON_INDENTATION_SPACES = 2;

export function downloadPersonalData(exportData: unknown): void {
  const jsonBlob = new Blob([JSON.stringify(exportData, null, JSON_INDENTATION_SPACES)], { type: "application/json" });
  const objectUrl = URL.createObjectURL(jsonBlob);
  const currentDateStamp = new Date().toISOString().slice(0, ISO_DATE_SUBSTRING_LENGTH);
  const downloadAnchor = document.createElement("a");
  downloadAnchor.href = objectUrl;
  downloadAnchor.download = `hittiguess-data-export-${currentDateStamp}.json`;
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  document.body.removeChild(downloadAnchor);
  URL.revokeObjectURL(objectUrl);
}
