export type NormalizedRect = { x: number; y: number; width: number; height: number };

const MIN_SIZE = 0.04;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function moveNormalizedRect(rect: NormalizedRect, dx: number, dy: number): NormalizedRect {
  return {
    ...rect,
    x: clamp(rect.x + dx, 0, 1 - rect.width),
    y: clamp(rect.y + dy, 0, 1 - rect.height),
  };
}

export function resizeNormalizedRect(rect: NormalizedRect, dx: number, dy: number): NormalizedRect {
  return {
    ...rect,
    width: clamp(rect.width + dx, MIN_SIZE, 1 - rect.x),
    height: clamp(rect.height + dy, MIN_SIZE, 1 - rect.y),
  };
}
