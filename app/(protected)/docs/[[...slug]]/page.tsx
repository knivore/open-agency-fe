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
  CircleHelp,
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
import brand from '@/components/app-shell/publicBrand.module.css';
import styles from '@/components/docs/docs.module.css';
import { sections, pages } from '@/content/docs/catalog';
import { handbook } from '@/content/docs/handbook';
import { faqEntries } from '@/content/docs/faq';
import { FaqPage } from '@/components/help/HelpPages';

type Props = { params: Promise<{ slug?: string[] }> };
const icons = {
  faq: CircleHelp,
  installation: Download,
  'first-conversation': MessageSquare,
  models: Cpu,
  workflows: Layers,
  tools: Plug,
  voice: Video,
  sensors: HousePlug,
  integrations: Radio,
  devices: Home,
  workspace: Rocket,
  'behavior-profiles': Cpu,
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
    'Install Open Agency and start your first conversation.',
    'installation',
    Rocket,
  ],
  ['Tutorials', 'Build a workflow and connect your tools.', 'workflows', Layers],
  ['Concepts', 'Learn how agents, memory, and permissions work.', 'architecture', Network],
  ['Developer guides', 'Run the development stack and build modules.', 'development', CodeXml],
] as const;

function Overview() {
  return (
    <>
      <section className={`${styles.hero} ${brand.landscape}`}>
        <div>
          <h1>Open Agency docs</h1>
          <p>Set up your workspace, connect a model, and build your first workflow.</p>
          <Link href="/docs/installation" className={styles.primary}>
            Get started <ArrowRight />
          </Link>
        </div>
      </section>
      <h2>Explore the guides</h2>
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
        {(['models', 'workflows', 'modules', 'faq'] as const).map((slug) => {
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
    <DocsShell
      key={slug ?? 'overview'}
      navigation={navigation}
      entries={[...entries, ...faqEntries]}
    >
      {!guide ? (
        <Overview />
      ) : guide.slug === 'faq' ? (
        <FaqPage />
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
