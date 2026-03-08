export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-MW", {
    style: "currency",
    currency: "MWK",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDate(value: string | null): string {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-MW", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
