import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pages } from './catalog';

describe('public handbook', () => {
  it('links every local article exactly once in navigation', () => {
    expect(pages.map((page) => page.slug + '.md').sort()).toEqual(
      readdirSync('content/docs')
        .filter((name) => name.endsWith('.md'))
        .sort()
    );
  });
  it.each(pages)('$slug has unique sections and valid local links', ({ slug }) => {
    const article = readFileSync('content/docs/' + slug + '.md', 'utf8');
    const headings = [...article.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
    expect(headings.length).toBeGreaterThan(1);
    expect(new Set(headings).size).toBe(headings.length);
    for (const [, href] of article.matchAll(/\]\((\/[^)#?]*)/g)) {
      if (href === '/docs' || href === '/') continue;
      if (href.startsWith('/docs/'))
        expect(
          pages.some((page) => page.href === href),
          href
        ).toBe(true);
      else
        expect(
          ['app', 'app/(protected)', 'app/(auth)'].some((base) =>
            existsSync(base + href + '/page.tsx')
          ),
          href
        ).toBe(true);
    }
  });
});
