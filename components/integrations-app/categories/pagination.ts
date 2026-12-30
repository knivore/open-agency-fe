import { useState, useDeferredValue, useEffect } from 'react';
import { slugifyLabel } from '../connectors/format';
import {
  readCategorySearchQuery,
  readCategoryPage,
  persistCategoryPage,
  persistCategorySearchQuery,
} from './categoryState';

const CATEGORY_PAGE_SIZE = 12;

const CATEGORY_PAGINATION_THRESHOLD = 25;

export function paginateSectionCollections<T extends { providers: unknown[] }>(
  sections: T[],
  page: number
) {
  const totalItems = sections.reduce((sum, section) => sum + section.providers.length, 0);

  if (totalItems <= CATEGORY_PAGINATION_THRESHOLD) {
    return {
      sections,
      resolvedPage: 1,
      totalPages: 1,
      isPaginated: false,
      totalItems,
    };
  }

  const pages: T[][] = [];
  let currentPage: T[] = [];
  let currentCount = 0;

  sections.forEach((section) => {
    const sectionCount = section.providers.length;
    if (currentPage.length > 0 && currentCount + sectionCount > CATEGORY_PAGE_SIZE) {
      pages.push(currentPage);
      currentPage = [];
      currentCount = 0;
    }

    currentPage.push(section);
    currentCount += sectionCount;
  });

  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  const totalPages = Math.max(1, pages.length);
  const resolvedPage = Math.min(Math.max(page, 1), totalPages);

  return {
    sections: pages[resolvedPage - 1] ?? [],
    resolvedPage,
    totalPages,
    isPaginated: true,
    totalItems,
  };
}

export function sectionTargetPage<T extends { providers: unknown[] }>(
  sections: T[],
  sectionIndex: number
) {
  let targetPage = 1;
  let currentCount = 0;

  for (let index = 0; index <= sectionIndex; index += 1) {
    const sectionCount = sections[index]?.providers.length ?? 0;
    if (index > 0 && currentCount + sectionCount > CATEGORY_PAGE_SIZE) {
      targetPage += 1;
      currentCount = 0;
    }
    currentCount += sectionCount;
  }

  return targetPage;
}

export function paginationSummaryLabel(
  totalItems: number,
  visibleItems: number,
  startIndex: number
) {
  if (totalItems === 0 || visibleItems === 0 || startIndex <= 0) {
    return 'Showing 0 of 0';
  }

  const endIndex = Math.min(totalItems, startIndex + visibleItems - 1);
  return `Showing ${startIndex}-${endIndex} of ${totalItems}`;
}

export function categorySectionId(categoryId: string, sectionKey: string) {
  return `${categoryId}-section-${slugifyLabel(sectionKey)}`;
}

function scrollToCategorySection(sectionId: string) {
  const target = document.getElementById(sectionId);
  if (!target) {
    return;
  }

  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Keep per-category pagination and search in the URL when switching tabs.
export function useCategoryNavigation(categoryId: string) {
  const [searchQuery, setSearchQuery] = useState(() => readCategorySearchQuery(categoryId));
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [page, setPage] = useState(() => readCategoryPage(categoryId));
  const [pendingSectionId, setPendingSectionId] = useState<string | null>(null);
  const updatePage = (nextPage: number) => {
    const normalized = Math.max(1, nextPage);
    setPage(normalized);
    persistCategoryPage(categoryId, normalized);
  };

  const updateSearch = (nextSearch: string) => {
    setSearchQuery(nextSearch);
    persistCategorySearchQuery(categoryId, nextSearch);
    updatePage(1);
  };

  const jumpToSection = (sectionId: string, targetPage: number) => {
    updatePage(targetPage);
    setPendingSectionId(sectionId);
  };
  return {
    searchQuery,
    deferredSearchQuery,
    page,
    updatePage,
    updateSearch,
    jumpToSection,
    pendingSectionId,
    setPendingSectionId,
  };
}

export function useSectionScroll(
  pendingSectionId: string | null,
  setPendingSectionId: (value: string | null) => void,
  providerSections: readonly unknown[]
) {
  useEffect(() => {
    if (!pendingSectionId) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      scrollToCategorySection(pendingSectionId);
      setPendingSectionId(null);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [pendingSectionId, setPendingSectionId, providerSections]);
}
