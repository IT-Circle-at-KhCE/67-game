export interface CoverRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function coverRect(containerWidth: number, containerHeight: number, sourceAspect: number): CoverRect {
  if (containerWidth / containerHeight > sourceAspect) {
    const height = containerWidth / sourceAspect;
    return { x: 0, y: (containerHeight - height) / 2, width: containerWidth, height };
  }
  const width = containerHeight * sourceAspect;
  return { x: (containerWidth - width) / 2, y: 0, width, height: containerHeight };
}
