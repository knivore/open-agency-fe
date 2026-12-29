import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pages } from './catalog';

export const handbook = () =>
  Promise.all(
    pages.map(async (page) => ({
      ...page,
      // FAQ answers have their own search entries and expandable view.
      text:
        page.slug === 'faq'
          ? ''
          : await readFile(join(process.cwd(), 'content', 'docs', page.slug + '.md'), 'utf8'),
    }))
  );
