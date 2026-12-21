import Link from 'next/link';
import { notFound } from 'next/navigation';
import Markdown from 'react-markdown';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bot,
  Boxes,
  Box,
  CodeXml,
  Cpu,
  Database,
  Download,
  Home,
  HousePlug,
  Layers,
  MessageSquare,
  Network,
  Plug,
  Radio,
  Rocket,
  Shield,
  Terminal,
  Video,
  Workflow,
  Wrench,
} from 'lucide-react';

import DocsShell from '@/components/docs/DocsShell';
import Stack from '@/components/docs/Stack';
import styles from '@/components/docs/docs.module.css';
import { handbook, sections, pages } from '@/content/docs/catalog';

type Props = { params: Promise<{ slug?: string[] }> };
const icons = {
  installation: Download,
  'first-conversation': MessageSquare,
  models: Cpu,
  workflows: Layers,
  tools: Plug,
  voice: Video,
  sensors: HousePlug,
  integrations: Radio,
  architecture: Network,
  agents: Bot,
  memory: Database,
  permissions: Shield,
  development: Terminal,
  api: CodeXml,
  authoring: Boxes,
  modules: Box,
  troubleshooting: Wrench,
  reference: BookOpen,
};

const paths = [
  [
    'Getting started',
    'Set up Open Agency and have your first conversation.',
    'installation',
    Rocket,
  ],
  ['Tutorials', 'Hands-on guides to build workflows and connect tools.', 'workflows', Layers],
  [
    'Design decisions',
    'Understand the core concepts and design trade-offs.',
    'architecture',
    Network,
  ],
  ['Developer guides', 'Build, extend and integrate with Open Agency.', 'development', CodeXml],
] as const;

function Overview() {
  return (
    <>
      <section className={styles.hero}>
        <div>
          <h1>Open Agency docs</h1>
          <p>Set up JARVIS, connect tools and build workflows you can inspect.</p>
          <Link href="/docs/installation" className={styles.primary}>
            Get started <ArrowRight />
          </Link>
        </div>
        <Stack />
      </section>
      <h2>Choose your path</h2>
      <div className={styles.grid}>
        {paths.map(([title, description, slug, Icon]) => (
          <Link href={'/docs/' + slug} key={slug}>
            <span>
              <Icon />
            </span>
            <div>
              <strong>{title}</strong>
              <p>{description}</p>
            </div>
            <ArrowUpRight />
          </Link>
        ))}
      </div>
      <h2>Popular guides</h2>
      <div className={styles.popular}>
        {(['models', 'workflows', 'modules'] as const).map((slug) => {
          const Icon = slug === 'workflows' ? Workflow : icons[slug];
          return (
            <Link key={slug} href={'/docs/' + slug}>
              <Icon />
              {pages.find((page) => page.slug === slug)?.title}
              <ArrowRight />
            </Link>
          );
        })}
      </div>
    </>
  );
}

function anchor(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-$/, '');
}

export async function generateMetadata({ params }: Props) {
  const slug = (await params).slug?.join('/');
  const page = pages.find((item) => item.slug === slug);
  return {
    title: page ? page.title + ' · Open Agency docs' : 'Open Agency docs',
    description:
      page?.description ??
      'Installation, tutorials, architecture and developer guides for Open Agency.',
  };
}

export default async function DocsPage({ params }: Props) {
  const slug = (await params).slug?.join('/');
  const guides = await handbook();
  const index = guides.findIndex((page) => page.slug === slug);
  if (slug && index === -1) notFound();
  const guide = guides[index];
  const previous = pages[index - 1] ?? { href: '/docs', title: 'Overview' };
  const next = pages[index + 1];
  const navigation = (
    <nav aria-label="Documentation guides">
      {sections.map(([title, items], i) => (
        <section key={title}>
          <h2>{title}</h2>
          {i === 0 && (
            <Link href="/docs" aria-current={!slug ? 'page' : undefined}>
              <Home />
              Overview
            </Link>
          )}
          {items.map(([key, label]) => {
            const Icon = icons[key];
            return (
              <Link
                key={key}
                prefetch={false}
                href={'/docs/' + key}
                aria-current={key === slug ? 'page' : undefined}
              >
                <Icon />
                {label}
              </Link>
            );
          })}
        </section>
      ))}
    </nav>
  );
  const entries = guides.map(({ title, href, text, section, description }) => ({
    title,
    href,
    section,
    terms: [title, description, section, text].join(' ').toLowerCase(),
  }));
  return (
    <DocsShell key={slug ?? 'overview'} navigation={navigation} entries={entries}>
      {!guide ? (
        <Overview />
      ) : (
        <div className={styles.reading}>
          <article>
            <Link href="/docs">Overview</Link> / {guide.section}
            <h1>{guide.title}</h1>
            <p className={styles.lead}>{guide.description}</p>
            <Markdown
              components={{
                h2: ({ children }) => <h2 id={anchor(String(children))}>{children}</h2>,
                a: ({ href, children }) =>
                  href?.startsWith('/') ? (
                    <Link prefetch={false} href={href}>
                      {children}
                    </Link>
                  ) : (
                    <a href={href}>{children}</a>
                  ),
              }}
            >
              {guide.text}
            </Markdown>
            <footer>
              <Link href={previous.href}>
                <ArrowLeft />
                {previous.title}
              </Link>
              {next && (
                <Link href={next.href}>
                  {next.title}
                  <ArrowRight />
                </Link>
              )}
            </footer>
          </article>
          <aside>
            <strong>On this page</strong>
            {Array.from(guide.text.matchAll(/^## (.+)$/gm), ([, title]) => (
              <a href={'#' + anchor(title)} key={title}>
                {title}
              </a>
            ))}
          </aside>
        </div>
      )}
    </DocsShell>
  );
}
