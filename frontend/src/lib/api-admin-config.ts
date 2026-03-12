import { API_BASE_URL, ApiRequestError, type ApiError, type ApiOk, fetchWithSession } from "./api";

export type AdminConfig = {
  commissionFree: number;
  commissionPro: number;
  commissionBusiness: number;
  listingFee: number;
  minBidIncrement: number;
  antiSnipingWindowMinutes: number;
  antiSnipingExtendMinutes: number;
  paymentDeadlineHours: number;
  reserveDecisionHours: number;
  escrowReleaseHours: number;
  disputeWindowHours: number;
  maintenanceMode: boolean;
  maintenanceMessage: string;
};

export async function fetchAdminConfig(): Promise<AdminConfig> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/config`, { cache: "no-store" });
  const payload = (await response.json()) as ApiOk<AdminConfig> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to load config", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}

export async function updateAdminConfig(input: Partial<AdminConfig>): Promise<AdminConfig> {
  const response = await fetchWithSession(`${API_BASE_URL}/admin/config`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as ApiOk<AdminConfig> | ApiError;
  if (!response.ok || payload.status === "error") {
    throw new ApiRequestError(payload.message ?? "Failed to update config", response.status, payload.status === "error" ? payload.data : undefined);
  }
  return payload.data;
}
