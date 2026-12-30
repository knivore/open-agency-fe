// The report stays local and works offline, including when opened via file://.
const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const list = (messages) =>
  messages.length
    ? '<ul>' + messages.map((m) => '<li>' + escape(m) + '</li>').join('') + '</ul>'
    : '';

function picture(file, label) {
  return `<figure><figcaption>${escape(label)}</figcaption><a href="${escape(file)}"><img loading="lazy" src="${escape(file)}" alt="${escape(label)}"></a></figure>`;
}
function frame(caption, capture) {
  return (
    (capture.baseline ? picture(capture.baseline, 'Reviewed · ' + caption) : '') +
    picture(capture.file, caption) +
    (capture.diff ? picture(capture.diff, 'Changed pixels · ' + caption) : '')
  );
}
function roomTable(rooms) {
  return `<table><thead><tr><th>Room</th><th>Walkable tiles</th><th>Furnished tiles</th><th>In centre</th></tr></thead>
 <tbody>${rooms.map((r) => `<tr><th>${escape(r.name)}</th><td>${r.open}</td><td>${r.filled}</td><td>${r.central ?? 0}</td></tr>`).join('')}</tbody></table>`;
}

function shiftPanel(s) {
  if (!s) return '';
  const peak = s.movement[0]?.[1] || 1;
  const heat = s.movement
    .map(([tile, count]) => {
      const [x, y] = tile.split(',').map(Number);
      return (
        '<rect x="' +
        x +
        '" y="' +
        y +
        '" width="1" height="1" opacity="' +
        (0.15 + 0.85 * Math.sqrt(count / peak)) +
        '"><title>' +
        count +
        ' entries</title></rect>'
      );
    })
    .join('');
  const rooms = s.rooms
    .filter((r) => r.visits)
    .slice(0, 5)
    .map((r) => escape(r.name) + ' · ' + r.visits)
    .join(' &nbsp; ');
  return (
    '<details><summary>09:00–17:00 · ' +
    s.returned +
    '/' +
    s.people +
    ' returned · ' +
    s.visits +
    ' visits · ' +
    s.entries +
    ' tile entries</summary>' +
    '<p>Visits by destination · ' +
    rooms +
    '</p><svg role="img" aria-label="Movement by tile" style="max-height:280px;width:100%;background:#fff8eb;fill:#c34c0b" viewBox="0 0 ' +
    Number(s.width) +
    ' ' +
    Number(s.height) +
    '">' +
    heat +
    '</svg>' +
    '<p>Movement · Peak ' +
    peak +
    ' entries. Simulated trips on this floor only.</p>' +
    list(s.advice) +
    '</details>'
  );
}
function workdayTable(m) {
  return `${shiftPanel(m.shift)}<p>${escape(m.mode)} · ${m.steps} steps · ${m.waitPulses} waiting pulses · ${m.detours} detours · ${m.elapsedMs.toFixed(1)} ms replay</p>
 <p>${m.peak.walking} moving at recall · ${m.peak.returned} returned in ${m.peak.ticks} ticks (60 ms each)</p>
 <div class="roster"><table><thead><tr><th>Roster</th><th>Standing</th><th>Visitors</th><th>Peak simultaneous</th><th>Recall targets</th><th>Median pulse</th><th>Slowest pulse</th><th>Total</th></tr></thead>
 <tbody>${m.pressure.map((r) => `<tr><th>${r.placed}/${r.requested}</th><td>${r.overflow}</td><td>${r.movers}</td><td>${r.peak}</td><td>${r.home}/${r.placed}</td><td>${r.medianMs.toFixed(2)} ms</td><td>${r.maxMs.toFixed(2)} ms</td><td>${r.totalMs.toFixed(1)} ms</td></tr>`).join('')}</tbody></table></div>`;
}

// Reuse the lossless sheet at full resolution. Each row crops exactly one
// stop, keeping corresponding poses aligned across the comparison.
function sequence(c, index) {
  const { rows, stages } = c;
  const summary =
    escape(c.name) +
    ' · ' +
    rows.length +
    ' sequences · ' +
    rows.length * stages.length +
    ' frames';
  const row = (file, label, i) => {
    const offset = (100 * i) / rows.length;
    return `<figure><figcaption><a href="${escape(file)}">${label}</a></figcaption><div class="strip"><img loading="lazy" src="${escape(file)}" alt="${escape(rows[i].label)} · ${label}" style="transform:translateY(-${offset}%)"></div></figure>`;
  };
  const body = rows
    .map((item, i) => {
      const captions = (item.stages ?? stages)
        .map(
          (stage, k) =>
            `<span>${escape(item.home && k === stages.length - 1 ? 'Home' : stage)}</span>`
        )
        .join('');
      return `<article><h3>${i + 1} · ${escape(item.label)}</h3><div class="stages">${captions}</div>
  ${c.baseline && c.diff ? row(c.baseline, 'Reviewed', i) : ''}
  ${row(c.file, 'Current', i)}
  ${c.diff ? row(c.diff, 'Changed pixels', i) : ''}</article>`;
    })
    .join('');
  const resized =
    c.baseline && !c.diff ? `<a href="${escape(c.baseline)}">Reviewed sheet before resize</a>` : '';
  return `<section id="${escape(c.name)}"><details ${!index || c.baseline ? 'open' : ''}><summary>${summary}</summary>${resized}${c.metrics ? workdayTable(c.metrics) : ''}${body}</details></section>`;
}

export function reviewPage({
  reports,
  captures,
  catalogue,
  failures,
  errors,
  warnings,
  preview,
  motion,
  workday,
}) {
  const byName = new Map(captures.map((c) => [c.name, c]));
  const problems = errors.concat(failures);
  const summary = problems.length
    ? problems.length + (problems.length === 1 ? ' issue' : ' issues')
    : preview
      ? 'Preview only'
      : 'References matched';
  const sections = reports.map(
    (f) => `<section id="${escape(f.name)}">
 <h2>${escape(f.label)}</h2>
 <p>${f.reachable} of ${f.workstations} stations reachable · ${f.seats} seats</p>
 <div>${frame('Empty', byName.get(f.name))}${frame('Occupied', byName.get(f.name + '-occupied'))}</div>
 ${roomTable(f.rooms)}</section>`
  );
  for (const c of captures.filter((c) => /^(setups|fixtures)-/.test(c.name))) {
    sections.push(`<section id="${escape(c.name)}"><h2>${escape(c.name)}</h2><div>${frame('Catalogue', c)}</div>
   <details><summary>Items in reading order</summary><ol>${c.regions.map((r) => '<li>' + escape(r.name) + '</li>').join('')}</ol></details></section>`);
  }
  const title = workday
    ? 'Observatory workday review'
    : motion
      ? 'Observatory motion review'
      : 'Observatory visual review';
  if (motion) sections.push(...captures.map(sequence));
  const stats = motion
    ? captures.length +
      ' sheets · ' +
      captures.reduce((sum, c) => sum + c.rows.length * c.stages.length, 0) +
      ' frames'
    : reports.length + ' floors · ' + catalogue.length + ' catalogue entries';
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${title}</title>
 <style>
 body{font:16px/1.55 system-ui,sans-serif;background:#f4f6f7;color:#192c3b;max-width:1350px;margin:auto;padding:2vw}
 a{color:#075c81}nav{display:flex;flex-wrap:wrap;gap:.35em 1em}h1,h2,figure{margin:0}section{background:white;margin:1.2em 0;padding:1.4em;border:1px solid #ced9df;border-radius:8px}
 div{display:grid;gap:1em;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}figcaption,summary{font-weight:600}
 img{width:100%;height:auto}table{width:100%;font-size:.9em;border-collapse:collapse}td,th{padding:.4em;text-align:right;border-bottom:1px solid #dbe3e9}th:first-child{text-align:left}
 ol{columns:18em;overflow-wrap:anywhere}ul{color:#893410}section:target{outline:2px solid #075c81}
 .roster{display:block;overflow:auto} .strip{display:block;aspect-ratio:6;overflow:hidden;background:#eaf4f8}.strip img{display:block;image-rendering:pixelated}
 article{overflow:auto;content-visibility:auto;contain-intrinsic-size:auto 300px}article figure,.stages{min-width:630px}
 .stages{display:grid;grid-template-columns:repeat(6,1fr);gap:0;text-align:center;font-weight:600;color:#415369}
 article figcaption{font-size:.85em}summary{cursor:pointer}h3{font-size:1em}
 </style><body><h1>${title}</h1>
 <p><strong>${summary}</strong> · ${stats} · <a href="review.json">JSON</a></p>
 ${list(problems)}${list(warnings)}
 <p>Open the image or its caption to inspect the full sheet. Pink pixels mark differences.</p>
 <nav>${captures
   .filter((c) => !c.name.endsWith('-occupied'))
   .map((c) => `<a href="#${escape(c.name)}">${escape(c.name)}</a>`)
   .join('')}</nav>
 ${sections.join('')}</body></html>`;
}
