import { API_BASE_URL, ApiRequestError, fetchWithSession } from "./api";

function parseContentDisposition(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/filename\*?=(?:UTF-8''|\")?([^;\"]+)(?:"|;|$)/i);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function downloadDatabaseBackup(): Promise<{ blob: Blob; fileName: string | null }> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/database/backup`, { method: "GET" });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message = payload?.message ?? "Failed to stream backup";
    throw new ApiRequestError(message, response.status, payload?.data);
  }

  const blob = await response.blob();
  const fileName = parseContentDisposition(response.headers.get("content-disposition"));
  return { blob, fileName };
}

export async function restoreDatabaseBackup(file: File): Promise<void> {
  const form = new FormData();
  form.append("database", file, file.name);
  const response = await fetchWithSession(`${API_BASE_URL}/admin/database/restore`, {
    method: "POST",
    body: form,
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok || payload?.status === "error") {
    const message = payload?.message ?? "Unable to restore backup";
    throw new ApiRequestError(message, response.status, payload?.data);
  }
}
