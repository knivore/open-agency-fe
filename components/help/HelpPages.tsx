'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Bot,
  BotMessageSquare,
  BrainCog,
  Link2,
  PlugZap,
  Radar,
  Search,
  Workflow,
} from 'lucide-react';

import { faqGroups } from '@/content/docs/faq';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Input } from '@/components/library/shadcn/input';
import { Button } from '@/components/library/shadcn/button';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/library/shadcn/accordion';
import styles from './faq.module.css';

const quickStartSteps = [
  {
    description: 'Add one provider and confirm the model capabilities your workflow needs.',
    href: '/models',
    icon: BrainCog,
    label: 'Connect a model',
  },
  {
    description: 'Create a focused runtime role, or publish a persona-backed agent.',
    href: '/agents',
    icon: Bot,
    label: 'Choose an agent',
  },
  {
    description: 'Connect the steps, run a small test, and inspect the result in Runs.',
    href: '/workflows',
    icon: Workflow,
    label: 'Run a workflow',
  },
] as const;

const shortcuts = [
  {
    icon: BotMessageSquare,
    label: 'Ask Assistant',
    description: 'Let the Main Agent explain this screen or help you choose the next step.',
    href: '/assistant',
  },
  {
    icon: PlugZap,
    label: 'Set up integrations',
    description: 'Choose a connector, save its credential, and run its health test.',
    href: '/integrations',
  },
  {
    icon: Radar,
    label: 'Diagnostics',
    description: 'Check local backend health, readiness, and operational evidence.',
    href: '/operations/diagnostics',
  },
  {
    icon: Activity,
    label: 'Run history',
    description: 'Inspect the exact execution, events, artifacts, and approval state.',
    href: '/runs',
  },
];

export function FaqPage() {
  const [search, setSearch] = useState('');
  const [topic, setTopic] = useState('all');
  const [openQuestion, setOpenQuestion] = useState('');

  function clearFilters() {
    setSearch('');
    setTopic('all');
  }

  useEffect(() => {
    function readHash() {
      const id = window.location.hash.slice(1);
      if (!id || !faqGroups.some((group) => group.items.some((item) => item.id === id))) return;
      clearFilters();
      setOpenQuestion(id);
      // Filters may need to restore the linked question before it can be scrolled into view.
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
    }
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);

  const query = search.trim().toLowerCase();
  const groups = faqGroups
    .filter((group) => topic === 'all' || group.title === topic)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        [item.question, item.answer, item.guide.title].join(' ').toLowerCase().includes(query)
      ),
    }))
    .filter((group) => group.items.length);
  const count = groups.reduce((total, group) => total + group.items.length, 0);

  return (
    <article className={styles.faq}>
      <Link href="/docs">Overview</Link> / Getting started
      <h1>Frequently asked questions</h1>
      <p>
        Search or choose a topic. Open an answer to share its link or read the full guide. For help
        with your installation,{' '}
        <Link href="/assistant" prefetch={false}>
          ask Assistant
        </Link>
        .
      </p>
      <div className={styles.filters}>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 size-5" />
          <Input
            type="search"
            aria-label="Search questions and answers"
            placeholder="Search questions and answers"
            className="h-11 pl-10 text-base"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <NativeSelect
          aria-label="FAQ topic"
          className="h-11 text-base"
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
        >
          <option value="all">All topics</option>
          {faqGroups.map(({ title }) => (
            <option key={title}>{title}</option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex min-h-11 items-center justify-between gap-3 text-sm">
        <span role="status">
          {count} {count === 1 ? 'answer' : 'answers'}
        </span>
        {(search || topic !== 'all') && (
          <Button type="button" variant="link" className="h-11 px-1" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>
      {!count && <h2>No matching answers</h2>}
      {groups.map(({ title, items }) => (
        <section key={title}>
          <h2>{title}</h2>
          <Accordion type="single" collapsible value={openQuestion} onValueChange={setOpenQuestion}>
            {items.map(({ id, question, answer, guide }) => (
              <AccordionItem key={id} id={id} value={id} className={styles.question}>
                <AccordionTrigger className="text-left">{question}</AccordionTrigger>
                <AccordionContent className="text-base leading-7">
                  {answer}
                  <div className={styles.links}>
                    <Link href={guide.href} prefetch={false}>
                      {guide.title}
                      <ArrowRight aria-hidden="true" />
                    </Link>
                    <a href={'#' + id}>
                      <Link2 aria-hidden="true" />
                      Link to this answer
                    </a>
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      ))}
      <section>
        <h2>Fastest path to a working workflow</h2>
        <p>
          Start with the smallest useful setup. Add integrations only when the workflow needs them.
        </p>
        <ol className={styles.actions}>
          {quickStartSteps.map(({ href, label, description, icon: Icon }, index) => (
            <li key={href}>
              <Link href={href} prefetch={false}>
                <Icon aria-hidden="true" />
                {index + 1}. {label}
              </Link>
              <p>{description}</p>
            </li>
          ))}
        </ol>
      </section>
      <section>
        <h2>Helpful shortcuts</h2>
        <ul className={styles.actions}>
          {shortcuts.map(({ href, label, description, icon: Icon }) => (
            <li key={href}>
              <Link href={href} prefetch={false}>
                <Icon aria-hidden="true" />
                {label}
              </Link>
              <p>{description}</p>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
