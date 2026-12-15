export function csvCell(value: string | number | undefined): string {
  const renderedValue = String(value ?? "");
  const formulaPrefix = /^[=+\-@]/;
  const safeValue = formulaPrefix.test(renderedValue) ? `'${renderedValue}` : renderedValue;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
