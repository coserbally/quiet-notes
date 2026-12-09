export function activeRecord(tops: number[], readingLine: number): number {
  let index = 0;
  for (let i = 0; i < tops.length; i++) {
    if (tops[i] > readingLine) break;
    index = i;
  }
  return index;
}

export function timelinePositions(
  desired: number[],
  active: number,
  activeY: number,
  height: number,
  large = 84,
  small = 44,
): number[] {
  if (!desired.length) return [];
  const clamp = (value: number) =>
    Math.max(large / 2, Math.min(height - large / 2, value));
  const positions = [...desired];
  positions[active] = clamp(activeY);
  for (let i = active - 1; i >= 0; i--) {
    const gap = (i + 1 === active ? large / 2 : small / 2) + small / 2 + 10;
    positions[i] = Math.min(clamp(desired[i]), positions[i + 1] - gap);
  }
  for (let i = active + 1; i < positions.length; i++) {
    const gap = (i - 1 === active ? large / 2 : small / 2) + small / 2 + 10;
    positions[i] = Math.max(clamp(desired[i]), positions[i - 1] + gap);
  }
  return positions;
}
