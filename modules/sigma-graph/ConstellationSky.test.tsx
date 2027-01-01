import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import SigmaGraphCanvas from './SigmaGraphCanvas';
import ForceGraph3DCanvas from './ForceGraph3DCanvas';

const document = { schemaVersion: '1', nodes: [], edges: [] };

it('leaves the default Sigma canvas clear of constellation decoration', () => {
  const html = renderToStaticMarkup(<SigmaGraphCanvas document={document} />);
  expect(html).not.toContain('<svg');
});

it.each(['light', 'dark'] as const)('shares a passive %s sky across both renderers', (theme) => {
  const flat = renderToStaticMarkup(
    <SigmaGraphCanvas appearance="constellation" theme={theme} document={document} />
  );
  const spatial = renderToStaticMarkup(<ForceGraph3DCanvas theme={theme} document={document} />);
  for (const html of [flat, spatial]) {
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('pointer-events:none');
    expect(html).toContain(theme === 'light' ? '#f8f7f2' : '#081929');
    expect(html).not.toContain('<animate');
  }
});
