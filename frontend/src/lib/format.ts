export function formatCurrency(value: number): string {
  const safeValue = Number.isFinite(value) ? value : 0;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeValue);
  return `MK${formatted}`;
}

export function formatDate(value: string | null): string {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-MW", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
