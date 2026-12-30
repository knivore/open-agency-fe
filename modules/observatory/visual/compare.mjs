import sharp from 'sharp';

const pixels = (png) =>
  sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

// Compare decoded pixels so a different PNG compression level cannot move a baseline.
export async function compare(reference, current, regions) {
  const [before, after] = await Promise.all([reference, current].map(pixels));
  const { width, height } = after.info;
  if (before.info.width !== width || before.info.height !== height)
    return {
      resized: true,
      count: width * height,
      rooms: regions.map((r) => r.name),
    };
  const changed = new Set();
  let count = 0;
  for (let i = 0; i < after.data.length; i += 4) {
    if (after.data.readUInt32LE(i) === before.data.readUInt32LE(i)) {
      after.data[i + 3] = 80;
      continue;
    }
    count++;
    after.data.writeUInt32BE(0xff155eff, i);
    const x = (i / 4) % width,
      y = Math.floor(i / 4 / width);
    for (const r of regions)
      if (x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height)
        changed.add(r.name);
  }
  return {
    count,
    rooms: [...changed],
    diff: count
      ? await sharp(after.data, { raw: after.info }).png().toBuffer()
      : undefined,
  };
}
