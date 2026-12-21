'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ArrowUpRight, BookOpen, Menu, Search, X } from 'lucide-react';
import { FaGithub } from 'react-icons/fa';
import { Input } from '@/components/library/shadcn/input';
import { Button } from '@/components/library/shadcn/button';
import styles from './docs.module.css';

type Entry = { title: string; href: string; section: string; terms: string };

// Render the handbook immediately, but enable client-only controls after hydration.
const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export default function DocsShell({
  children,
  navigation,
  entries,
}: {
  children: ReactNode;
  navigation: ReactNode;
  entries: Entry[];
}) {
  const search = useRef<HTMLDialogElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(0);
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  const router = useRouter();
  const workspace = !!useSession().data?.user;
  const ArticleContainer = workspace ? 'div' : 'main';
  function openSearch() {
    menu.current?.close();
    setQuery('');
    setFocus(0);
    search.current?.showModal();
    search.current?.querySelector('input')?.focus();
  }
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      // Leave Ctrl+K to the global command palette when both searches exist.
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === (workspace ? '/' : 'k')) {
        event.preventDefault();
        openSearch();
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [workspace]);
  const words = query.toLowerCase().trim().split(/\s+/);
  const hits = entries
    .filter((item) => words.every((word) => item.terms.includes(word)))
    .sort((a, b) => score(b) - score(a));
  function score(entry: Entry) {
    return words.filter((word) => entry.title.toLowerCase().includes(word)).length;
  }
  return (
    <div className={styles.site} data-workspace={workspace || undefined}>
      <a href="#article" className={styles.skip}>
        Skip to content
      </a>
      <header className={styles.bar}>
        <Button
          className={styles.mobile}
          variant="ghost"
          size="icon"
          aria-label={workspace ? 'Browse guides' : 'Open navigation'}
          disabled={!ready}
          onClick={() => menu.current?.showModal()}
        >
          {workspace ? (
            <>
              <BookOpen /> Browse guides
            </>
          ) : (
            <Menu />
          )}
        </Button>
        {!workspace && (
          <Link href="/docs" className={styles.brand}>
            <i aria-hidden="true" />
            Open Agency<span>Docs</span>
          </Link>
        )}
        <Button
          variant="outline"
          className={styles.search}
          onClick={openSearch}
          aria-label="Search documentation"
          disabled={!ready}
        >
          <Search />
          <span>{workspace ? 'Search docs' : 'Search documentation'}</span>
          <kbd>{workspace ? 'Ctrl /' : 'Ctrl K'}</kbd>
        </Button>
        <a href="https://github.com/knivore/open-agency" className={styles.github}>
          <FaGithub />
          GitHub
          <ArrowUpRight />
        </a>
        {!workspace && (
          <Link href="/" prefetch={false} className={styles.primary}>
            Open app <ArrowUpRight />
          </Link>
        )}
      </header>
      <div className={styles.frame}>
        {!workspace && <aside className={styles.sidebar}>{navigation}</aside>}
        <ArticleContainer id="article" className={styles.main}>
          {children}
        </ArticleContainer>
      </div>
      <dialog
        ref={menu}
        aria-label="Documentation menu"
        className={styles.drawer}
        onClick={(e) => {
          if (e.target === menu.current || (e.target as Element).closest('a'))
            menu.current?.close();
        }}
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close navigation"
          onClick={() => menu.current?.close()}
        >
          <X />
        </Button>
        {navigation}
      </dialog>
      <dialog
        ref={search}
        className={styles.dialog}
        aria-label="Search documentation"
        onClick={(e) => {
          if (e.target === search.current) search.current?.close();
        }}
      >
        <div>
          <div className={styles.box}>
            <Search />
            <Input
              type="search"
              role="combobox"
              aria-expanded={hits.length > 0}
              aria-controls="docs-results"
              aria-activedescendant={hits.length ? 'hit-' + focus : undefined}
              aria-label="Find a guide"
              placeholder="Find a guide…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setFocus(0);
              }}
              onKeyDown={(e) => {
                if (!hits.length) return;
                if (e.key === 'Enter') {
                  search.current?.close();
                  router.push(hits[focus].href);
                } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const next =
                    (focus + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
                  setFocus(next);
                  document.getElementById('hit-' + next)?.scrollIntoView({ block: 'nearest' });
                }
              }}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close search"
              onClick={() => search.current?.close()}
            >
              <X />
            </Button>
          </div>
          <div role="listbox" id="docs-results" aria-label="Guides">
            {hits.map((item, index) => (
              <Link
                key={item.href}
                prefetch={false}
                href={item.href}
                role="option"
                id={'hit-' + index}
                aria-selected={focus === index}
                onClick={() => search.current?.close()}
              >
                {item.title} <small>{item.section}</small>
              </Link>
            ))}
          </div>
          {!hits.length && <p role="status">No matching guides. Try “model” or “module”.</p>}
        </div>
      </dialog>
    </div>
  );
}
