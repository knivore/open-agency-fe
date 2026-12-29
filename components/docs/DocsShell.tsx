'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ArrowUpRight, BookOpen, ChevronDown, Menu, Search, X } from 'lucide-react';
import { FaGithub } from 'react-icons/fa';
import { AgencyWordmark, PublicThemeToggle } from '@/components/app-shell/PublicBrand';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/library/shadcn/popover';
import { Input } from '@/components/library/shadcn/input';
import { Button } from '@/components/library/shadcn/button';
import styles from './docs.module.css';

type Entry = { title: string; href: string; section: string; terms: string };

// Render the handbook immediately, but enable client-only controls after hydration.
const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

// Each article mounts a new shell. Reveal deep links inside the guide list
// without scrolling the article or moving keyboard focus out of it.
function revealGuide(list: HTMLElement | null) {
  const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
  if (!list || !current) return;
  if (current.offsetTop + current.offsetHeight > list.clientHeight) {
    list.scrollTop = current.offsetTop - (list.clientHeight - current.offsetHeight) / 2;
  }
}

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
  const [guidesOpen, setGuidesOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(0);
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  const router = useRouter();
  const workspace = !!useSession().data?.user;
  const ArticleContainer = workspace ? 'div' : 'main';
  function openSearch() {
    setGuidesOpen(false);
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
    .filter((item) => query.trim() || !item.href.includes('#'))
    .filter((item) => words.every((word) => item.terms.includes(word)))
    .sort((a, b) => score(b) - score(a));
  function selectResult(href: string) {
    search.current?.close();
    // Next.js client navigation does not emit hashchange for an in-page answer.
    const [path, hash] = href.split('#');
    if (hash && path === window.location.pathname) {
      if (window.location.hash === '#' + hash) {
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      } else {
        window.location.hash = hash;
      }
    } else {
      router.push(href);
    }
  }
  function score(entry: Entry) {
    return words.filter((word) => entry.title.toLowerCase().includes(word)).length;
  }
  const github = (
    <a href="https://github.com/knivore/open-agency" className={styles.github}>
      <FaGithub aria-hidden="true" />
      GitHub
      <ArrowUpRight aria-hidden="true" />
    </a>
  );
  const openApp = (
    <Link href="/" prefetch={false} className={styles.primary}>
      Open app <ArrowUpRight aria-hidden="true" />
    </Link>
  );
  return (
    <div className={styles.site} data-workspace={workspace || undefined}>
      <a href="#article" className={styles.skip}>
        Skip to content
      </a>
      <header className={styles.bar}>
        {workspace ? (
          <>
            <div className={styles.guidesTitle}>
              <BookOpen aria-hidden="true" /> All guides
            </div>
            <Popover open={guidesOpen} onOpenChange={setGuidesOpen}>
              <PopoverTrigger asChild>
                <Button className={styles.guidesTrigger} variant="outline" disabled={!ready}>
                  <BookOpen aria-hidden="true" /> All guides <ChevronDown aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                collisionPadding={12}
                className={styles.guideMenu}
                aria-label="All guides"
                onOpenAutoFocus={(event) => {
                  const current = (event.currentTarget as HTMLElement).querySelector<HTMLElement>(
                    '[aria-current="page"]'
                  );
                  if (current) {
                    event.preventDefault();
                    current.focus({ preventScroll: true });
                    // Radix measures the available height after mounting the menu.
                    requestAnimationFrame(() => current.scrollIntoView({ block: 'nearest' }));
                  }
                }}
                onClick={(event) => {
                  if ((event.target as Element).closest('a')) setGuidesOpen(false);
                }}
              >
                <div className={styles.workspaceGuides}>{navigation}</div>
              </PopoverContent>
            </Popover>
          </>
        ) : (
          <Button
            className={styles.mobile}
            variant="ghost"
            size="icon"
            aria-label="Open navigation"
            disabled={!ready}
            onClick={() => menu.current?.showModal()}
          >
            <Menu />
          </Button>
        )}
        {!workspace && (
          <Link href="/docs" className={styles.brand} aria-label="Open Agency Docs">
            <AgencyWordmark />
            <span className={styles.brandLabel}>Docs</span>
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
        {github}
        {!workspace && <PublicThemeToggle />}
        {!workspace && openApp}
      </header>
      <div className={styles.frame}>
        {workspace ? (
          <aside className={styles.guideRail} ref={revealGuide}>
            <div className={styles.workspaceGuides}>{navigation}</div>
          </aside>
        ) : (
          <aside className={styles.sidebar}>{navigation}</aside>
        )}
        <ArticleContainer id="article" className={styles.main}>
          {children}
        </ArticleContainer>
      </div>
      {!workspace && (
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
          <div className={styles.drawerActions}>
            {openApp}
            {github}
          </div>
          {navigation}
        </dialog>
      )}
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
              placeholder="Find a guide or answer…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setFocus(0);
              }}
              onKeyDown={(e) => {
                if (!hits.length) return;
                if (e.key === 'Enter') {
                  // Closing the dialog restores focus before the browser handles Enter.
                  e.preventDefault();
                  selectResult(hits[focus].href);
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
                onNavigate={(event) => {
                  event.preventDefault();
                  selectResult(item.href);
                }}
              >
                {item.title} <small>{item.section}</small>
              </Link>
            ))}
          </div>
          {!hits.length && (
            <p role="status">No matching guides or answers. Try “model” or “module”.</p>
          )}
        </div>
      </dialog>
    </div>
  );
}
