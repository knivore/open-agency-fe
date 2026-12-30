type SupportedCategoryTheme = {
  summaryPrimary: 'default' | 'primary' | 'success' | 'warning';
  summarySecondary: 'default' | 'primary' | 'success' | 'warning';
  cardShell: string;
  sectionHeader: string;
  title: string;
  description: string;
  panel: string;
  panelMuted: string;
};

export function supportedCategoryTheme(categoryId: string): SupportedCategoryTheme {
  const base: SupportedCategoryTheme = {
    summaryPrimary: 'primary',
    summarySecondary: 'success',
    cardShell:
      'dark:border-slate-300/14 dark:bg-[linear-gradient(180deg,rgba(15,23,42,0.96)_0%,rgba(8,16,29,0.98)_100%)]',
    sectionHeader:
      'dark:border-slate-300/14 dark:bg-[linear-gradient(135deg,rgba(15,23,42,0.92),rgba(8,16,29,0.96))]',
    title: 'dark:text-slate-100',
    description: 'dark:text-slate-300',
    panel: 'dark:border-white/10 dark:bg-slate-950/72',
    panelMuted: 'dark:border-white/10 dark:bg-white/4',
  };

  const themes: Record<string, SupportedCategoryTheme> = {
    'llm-models': {
      ...base,
      cardShell:
        'dark:border-violet-300/22 dark:bg-[linear-gradient(180deg,rgba(31,27,54,0.97)_0%,rgba(12,20,36,0.98)_100%)]',
      sectionHeader:
        'dark:border-violet-300/18 dark:bg-[radial-gradient(circle_at_top_left,rgba(139,92,246,0.18),transparent_34%),linear-gradient(135deg,rgba(21,18,38,0.96),rgba(9,18,32,0.98))]',
      title: 'dark:text-violet-50',
      description: 'dark:text-violet-100/80',
      panel: 'dark:border-violet-300/16 dark:bg-violet-500/8',
      panelMuted: 'dark:border-violet-300/14 dark:bg-violet-500/6',
    },
    custom: {
      ...base,
      summaryPrimary: 'success',
      summarySecondary: 'primary',
      cardShell:
        'dark:border-cyan-300/22 dark:bg-[linear-gradient(180deg,rgba(8,31,40,0.96)_0%,rgba(9,20,34,0.98)_100%)]',
      sectionHeader:
        'dark:border-cyan-300/18 dark:bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_34%),linear-gradient(135deg,rgba(8,31,40,0.96),rgba(9,18,32,0.98))]',
      title: 'dark:text-cyan-50',
      description: 'dark:text-cyan-100/78',
      panel: 'dark:border-cyan-300/16 dark:bg-cyan-500/[0.07]',
      panelMuted: 'dark:border-cyan-300/14 dark:bg-cyan-500/5',
    },
    communications: {
      ...base,
      cardShell:
        'dark:border-sky-300/22 dark:bg-[linear-gradient(180deg,rgba(11,31,55,0.97)_0%,rgba(8,18,33,0.98)_100%)]',
      sectionHeader:
        'dark:border-sky-300/18 dark:bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.16),transparent_34%),linear-gradient(135deg,rgba(11,31,55,0.96),rgba(8,18,33,0.98))]',
      title: 'dark:text-sky-50',
      description: 'dark:text-sky-100/78',
    },
    productivity: {
      ...base,
      summaryPrimary: 'warning',
      cardShell:
        'dark:border-amber-300/22 dark:bg-[linear-gradient(180deg,rgba(48,34,14,0.96)_0%,rgba(16,22,31,0.98)_100%)]',
      sectionHeader:
        'dark:border-amber-300/18 dark:bg-[radial-gradient(circle_at_top_left,rgba(245,158,11,0.16),transparent_34%),linear-gradient(135deg,rgba(48,34,14,0.94),rgba(10,18,31,0.98))]',
      title: 'dark:text-amber-50',
      description: 'dark:text-amber-100/78',
    },
    developer: {
      ...base,
      summaryPrimary: 'warning',
      cardShell:
        'dark:border-orange-300/22 dark:bg-[linear-gradient(180deg,rgba(52,26,15,0.96)_0%,rgba(14,20,31,0.98)_100%)]',
      sectionHeader:
        'dark:border-orange-300/18 dark:bg-[radial-gradient(circle_at_top_left,rgba(251,146,60,0.16),transparent_34%),linear-gradient(135deg,rgba(52,26,15,0.94),rgba(10,18,31,0.98))]',
      title: 'dark:text-orange-50',
      description: 'dark:text-orange-100/78',
    },
    'media-creative': {
      ...base,
      cardShell:
        'dark:border-fuchsia-300/20 dark:bg-[linear-gradient(180deg,rgba(45,21,48,0.96)_0%,rgba(12,18,32,0.98)_100%)]',
      sectionHeader:
        'dark:border-fuchsia-300/18 dark:bg-[radial-gradient(circle_at_top_left,rgba(217,70,239,0.15),transparent_34%),linear-gradient(135deg,rgba(45,21,48,0.94),rgba(10,18,31,0.98))]',
      title: 'dark:text-fuchsia-50',
      description: 'dark:text-fuchsia-100/78',
    },
    'home-tools': {
      ...base,
      summaryPrimary: 'success',
      cardShell:
        'dark:border-emerald-300/22 dark:bg-[linear-gradient(180deg,rgba(8,40,32,0.96)_0%,rgba(8,19,33,0.98)_100%)]',
      sectionHeader:
        'dark:border-emerald-300/18 dark:bg-[radial-gradient(circle_at_top_left,rgba(16,185,129,0.15),transparent_34%),linear-gradient(135deg,rgba(8,40,32,0.94),rgba(9,18,32,0.98))]',
      title: 'dark:text-emerald-50',
      description: 'dark:text-emerald-100/78',
    },
    'search-knowledge': {
      ...base,
      summaryPrimary: 'warning',
      cardShell:
        'dark:border-orange-300/22 dark:bg-[linear-gradient(180deg,rgba(47,30,13,0.96)_0%,rgba(10,18,31,0.98)_100%)]',
      sectionHeader:
        'dark:border-orange-300/18 dark:bg-[radial-gradient(circle_at_top_left,rgba(249,115,22,0.14),transparent_34%),linear-gradient(135deg,rgba(47,30,13,0.94),rgba(10,18,31,0.98))]',
      title: 'dark:text-orange-50',
      description: 'dark:text-orange-100/78',
    },
    storage: {
      ...base,
      cardShell:
        'dark:border-blue-300/22 dark:bg-[linear-gradient(180deg,rgba(12,31,58,0.96)_0%,rgba(8,18,33,0.98)_100%)]',
      sectionHeader:
        'dark:border-blue-300/18 dark:bg-[radial-gradient(circle_at_top_left,rgba(59,130,246,0.16),transparent_34%),linear-gradient(135deg,rgba(12,31,58,0.94),rgba(8,18,33,0.98))]',
      title: 'dark:text-blue-50',
      description: 'dark:text-blue-100/78',
    },
  };

  return themes[categoryId] ?? base;
}
