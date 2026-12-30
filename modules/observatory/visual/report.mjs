// The report stays local and works offline, including when opened via file://.
const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const list = (messages) =>
  messages.length
    ? '<ul>' +
      messages.map((m) => '<li>' + escape(m) + '</li>').join('') +
      '</ul>'
    : '';

function picture(file, label) {
  return `<figure><figcaption>${escape(label)}</figcaption><a href="${escape(file)}"><img loading="lazy" src="${escape(file)}" alt="${escape(label)}"></a></figure>`;
}
function frame(caption, capture) {
  return (
    (capture.baseline
      ? picture(capture.baseline, 'Reviewed · ' + caption)
      : '') +
    picture(capture.file, caption) +
    (capture.diff ? picture(capture.diff, 'Changed pixels · ' + caption) : '')
  );
}
function roomTable(rooms) {
  return `<table><thead><tr><th>Room</th><th>Walkable tiles</th><th>Furnished tiles</th><th>In centre</th></tr></thead>
 <tbody>${rooms.map((r) => `<tr><th>${escape(r.name)}</th><td>${r.open}</td><td>${r.filled}</td><td>${r.central ?? 0}</td></tr>`).join('')}</tbody></table>`;
}

export function reviewPage({
  reports,
  captures,
  catalogue,
  failures,
  errors,
  warnings,
  preview,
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
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Observatory visual review</title>
 <style>
 body{font:16px/1.55 system-ui,sans-serif;background:#f4f6f7;color:#192c3b;max-width:1350px;margin:auto;padding:2vw}
 a{color:#075c81}nav{display:flex;flex-wrap:wrap;gap:.35em 1em}h1,h2,figure{margin:0}section{background:white;margin:1.2em 0;padding:1.4em;border:1px solid #ced9df;border-radius:8px}
 div{display:grid;gap:1em;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}figcaption,summary{font-weight:600}
 img{width:100%;height:auto}table{width:100%;font-size:.9em;border-collapse:collapse}td,th{padding:.4em;text-align:right;border-bottom:1px solid #dbe3e9}th:first-child{text-align:left}
 ol{columns:18em;overflow-wrap:anywhere}ul{color:#893410}section:target{outline:2px solid #075c81}
 </style><body><h1>Observatory visual review</h1>
 <p><strong>${summary}</strong> · ${reports.length} floors · ${catalogue.length} catalogue entries · <a href="review.json">JSON</a></p>
 ${list(problems)}${list(warnings)}
 <p>Open any image to inspect it at full resolution. Pink pixels mark differences.</p>
 <nav>${captures
   .filter((c) => !c.name.endsWith('-occupied'))
   .map((c) => `<a href="#${escape(c.name)}">${escape(c.name)}</a>`)
   .join('')}</nav>
 ${sections.join('')}</body></html>`;
}
