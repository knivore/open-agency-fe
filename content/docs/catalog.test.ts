import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pages } from './catalog';
import { faqEntries, faqGroups } from './faq';

const articles = pages.filter((page) => page.slug !== 'faq');

describe('public handbook', () => {
  it('explains how to name the main agent during setup', () => {
    for (const slug of ['agents', 'installation']) {
      const article = readFileSync('content/docs/' + slug + '.md', 'utf8');
      expect(article).toContain('**Agent name**');
      expect(article).not.toMatch(/\bjarvis\b/i);
    }
  });
  it('omits the retired tutorials from navigation and search', () => {
    for (const slug of ['voice', 'sensors', 'integrations', 'devices']) {
      expect(pages.some((page) => page.slug === slug)).toBe(false);
    }
  });
  it('links every local article exactly once in navigation', () => {
    expect(articles.map((page) => page.slug + '.md').sort()).toEqual(
      readdirSync('content/docs')
        .filter((name) => name.endsWith('.md'))
        .sort()
    );
  });
  it('indexes every FAQ answer once with a stable link and a related guide', () => {
    expect(pages.filter((page) => page.href === '/docs/faq')).toHaveLength(1);
    const answers = faqGroups.flatMap((group) => group.items);
    expect(answers).toHaveLength(15);
    expect(new Set(faqEntries.map((item) => item.href)).size).toBe(answers.length);
    for (const item of answers) {
      expect(articles).toContain(item.guide);
      expect(faqEntries.find((entry) => entry.href === '/docs/faq#' + item.id)?.terms).toContain(
        item.answer.toLowerCase()
      );
    }
  });

  it.each(articles)('$slug has unique sections and valid local links', ({ slug }) => {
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
