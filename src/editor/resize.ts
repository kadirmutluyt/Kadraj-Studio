export function resizeValue(start: number, delta: number, min: number, max: number, reverse = false) {
  return Math.max(min, Math.min(max, start + delta * (reverse ? -1 : 1)));
}
