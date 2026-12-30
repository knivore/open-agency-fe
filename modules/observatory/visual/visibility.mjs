// Check local pixel contribution, not just the scene graph. Hidden layers still
// exist in Phaser even when a desk or an opaque crop covers every pixel.
export function invisible(before, after, width, regions) {
  const missing = [];
  for (const r of regions) {
    let n = 0;
    for (
      let y = Math.max(0, Math.floor(r.y));
      y < Math.min(before.length / width, r.y + r.height);
      y++
    )
      for (
        let x = Math.max(0, Math.floor(r.x));
        x < Math.min(width, r.x + r.width);
        x++
      )
        if (before[y * width + x] !== after[y * width + x]) n++;
    if (n < Math.min(12, Math.ceil((r.width * r.height) / 100)))
      missing.push(r.id);
  }
  return missing;
}
