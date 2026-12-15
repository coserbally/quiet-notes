// Shared by the editor preview and the published issue. The source is never cropped.
export function coverRatio(shape: string, width: number, height: number) {
  if (shape === 'wide') return 1.5;
  if (shape === 'square') return 1;
  if (shape === 'portrait') return 0.8;
  return Math.max(0.72, Math.min(1.85, width / height || 1));
}
export function cropStyle(x: number, y: number, zoom: number) {
  return `object-position:${x}% ${y}%;transform-origin:${x}% ${y}%;transform:scale(${zoom / 100})`;
}
