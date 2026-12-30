import { afterEach, expect, it } from 'vitest';
import { capturePage, registerEmbeddedPage, visiblePage } from './visiblePage';

afterEach(() => document.body.replaceChildren());

it('uses only the focused window, restores its current page, and excludes search text', () => {
  document.body.innerHTML =
    '<main id="main-content"><h1>Parent</h1></main><iframe data-assistant-focused="true"></iframe>';
  const doc = document.querySelector('iframe')!.contentDocument!;
  doc.body.innerHTML = '<main id="main-content"><h1>Current floor</h1></main>';
  const release = registerEmbeddedPage(doc, {
    pathname: '/workspace',
    surface: 'workspace',
    title: 'Live office',
    summary: { floor: 'North', search: 'confidential' },
    route: '/private?query=confidential',
  });
  const captured = capturePage(
    { pathname: '/assistant', summary: { openWindows: ['Office'] } },
    true
  );
  expect(captured).toMatchObject({
    pathname: '/workspace',
    summary: { page: { floor: 'North' } },
    view: { headings: ['Current floor'] },
  });
  expect(JSON.stringify(captured)).not.toMatch(/confidential|Parent/);
  release();
  expect(capturePage({ pathname: '/assistant' }, true).pathname).toBe(
    '/assistant'
  );
});

it('filters and bounds both layers of a focused window summary', () => {
  document.body.innerHTML = '<iframe data-assistant-focused="true"></iframe>';
  const doc = document.querySelector('iframe')!.contentDocument!;
  registerEmbeddedPage(doc, { pathname: '/child', summary: { count: 6, query: 'hidden' } });
  const parent = { pathname: '/assistant', summary: {
    openWindows: ['Projects', 'api key: hidden'], draft: 'hidden', search: 'hidden',
  } };
  const result = capturePage(parent, true);
  expect(result.summary).toEqual({openWindows: ['Projects', ''], page: {count: 6}});
  const large = Object.fromEntries(Array.from({length: 20}, (_, i) =>
    ['group' + i, Array(8).fill('a short status label '.repeat(4))]));
  const bounded = capturePage({ pathname: '/assistant', summary: large }, true);
  expect(bounded.summary).toEqual({page: {count: 6}});
});

it('reads current semantics on demand without form values, hidden text, assistant content or links', () => {
  document.body.innerHTML = `<main id="main-content">
    <h1>Deployments <span hidden>private</span></h1>
    <div role="tab" aria-selected="true">Recent</div>
    <button aria-label="Retry"></button><button style="display:none">Hidden</button>
    <div data-assistant-private><h2>Token</h2></div>
    <div role="status">Connecting</div>
    <div contenteditable="true"><h3>My draft</h3></div>
    <input type="password" value="secret"><a href="?secret">Docs</a>
    <div data-assistant-ui><button>Approve</button></div></main>`;
  expect(visiblePage(document)).toMatchObject({
    headings: ['Deployments'],
    selected: ['Recent'],
    controls: ['Retry'],
    status: ['Connecting'],
  });
  document.querySelector('[role=status]')!.textContent = 'Feed delayed';
  expect(visiblePage(document)?.status).toEqual(['Feed delayed']);
  expect(JSON.stringify(visiblePage(document))).not.toMatch(
    /secret|private|Hidden|Token|draft|Approve/
  );
});

it('tracks the active panel through a tab switch even on a crowded page', () => {
  document.body.innerHTML = `<main id="main-content">
    ${Array.from({ length: 8 }, (_, i) => '<h3>Section ' + i + '</h3>').join('')}
    <button role="tab" aria-selected="true">Overview</button>
    <button role="tab" aria-selected="false">Documents</button>
    <section role="tabpanel"><h2>Identity</h2></section>
    <section role="tabpanel" hidden><h2>Agent documents</h2></section>
  </main>`;
  expect(visiblePage(document)?.activeTabs).toEqual(['Overview']);
  document.querySelectorAll('[role=tab]').forEach((el, i) =>
    el.setAttribute('aria-selected', String(i === 1))
  );
  document.querySelectorAll('[role=tabpanel]').forEach((el, i) =>
    el.toggleAttribute('hidden', i === 0)
  );
  const view = visiblePage(document);
  expect(view?.activeTabs).toEqual(['Documents']);
  expect(view?.headings).toContain('Agent documents');
  expect(view?.headings).not.toContain('Identity');
  expect(view?.headings.length).toBeLessThanOrEqual(6);
  expect(view?.controls).not.toContain('Documents');
});

it('prioritizes an open dialog over obscured controls and limits large views', () => {
  document.body.innerHTML =
    '<main id="main-content"><button>Behind</button></main>' +
    '<div role="dialog" aria-label="Schedule"><h2>Schedule</h2>' +
    Array.from(
      { length: 500 },
      (_, i) => '<button>Action ' + i + '</button>'
    ).join('') +
    '</div>';
  const view = visiblePage(document);
  expect(view?.headings).toEqual(['Schedule']);
  expect(view?.controls).toContain('Action 0');
  expect(view?.controls).not.toContain('Behind');
  expect(JSON.stringify(view).length).toBeLessThan(3000);
});
