import { clampProgress, pageAtProgress } from '@yomu/core';

export { clampProgress, pageAtProgress };

export function comicGrid(width: number, fontScale = 1) {
  const padding = 14;
  const gap = 10;
  const minimumWidth = fontScale > 1.25 ? 140 : 98;
  const fittingColumns = Math.max(
    1,
    Math.min(6, Math.floor((width - padding * 2 + gap) / (minimumWidth + gap))),
  );
  // Keep comic shelves in groups of three; drop a partial extra column so
  // medium widths do not create an uneven four- or five-column grid.
  const columns =
    fittingColumns >= 6 ? 6 : fittingColumns >= 3 ? 3 : fittingColumns;
  return {
    columns,
    gap,
    padding,
    cardWidth: (width - padding * 2 - gap * (columns - 1)) / columns,
  };
}
