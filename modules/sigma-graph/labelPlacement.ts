export type LabelBox = { left: number; top: number; right: number; bottom: number };

// Sigma can force labels outside its density grid. Reserve the actual text plates
// in CSS pixels so backing-store scaling and long run names cannot cause overlap.
export function createLabelPlacement(
  width: number,
  height: number,
  obstacles: readonly LabelBox[] = []
) {
  const placed = [...obstacles];
  return (x: number, y: number, radius: number, textWidth: number, fontSize: number) => {
    const halfHeight = fontSize / 2 + 6;
    const top = y - halfHeight;
    const bottom = y + halfHeight;
    if (top < 0 || bottom > height || x < 0 || x > width) return;
    for (const labelX of [x + radius + 8, x - radius - 8 - textWidth]) {
      const left = labelX - 7;
      const right = labelX + textWidth + 7;
      if (left < 0 || right > width) continue;
      if (
        placed.some(
          (box) => left < box.right && right > box.left && top < box.bottom && bottom > box.top
        )
      )
        continue;
      placed.push({ left, top, right, bottom });
      return labelX;
    }
  };
}
