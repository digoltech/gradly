export const pageSize = 25;

export function pageNumber(value: unknown) {
  const page =
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : 1;
  return Number.isSafeInteger(page) ? Math.min(1000, Math.max(1, page)) : 1;
}
