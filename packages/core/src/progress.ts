export function clampProgress(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

export function pageAtProgress(value: number, pageCount: number) {
  return Math.round(clampProgress(value) * Math.max(0, pageCount - 1));
}
