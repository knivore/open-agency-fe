'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { assistantProviderMetadata } from '@/lib/assistant/providerManifest';
import { registerEmbeddedPage } from '@/lib/assistant/visiblePage';
import {
  resolveAssistantRouteContext,
  type AssistantPageSurface,
  type AssistantSuggestedPrompt,
} from '@/lib/assistant/pageContextCatalog';
import type { JsonObject } from '@/types/api';

export type { AssistantPageSurface, AssistantSuggestedPrompt };

export interface AssistantPageEntity extends JsonObject {
  type: string;
  id: string;
  name?: string | null;
}

export interface AssistantPageSelection extends JsonObject {
  tab?: string | null;
  mode?: string | null;
  conversationId?: string | null;
  messageId?: string | null;
  approvalRequestId?: string | null;
  workflowId?: string | null;
  taskId?: string | null;
  agentId?: string | null;
  toolId?: string | null;
  toolIds?: string[];
  memoryId?: string | null;
  edgeId?: string | null;
  runId?: string | null;
}

export interface AssistantPageContextSnapshot extends JsonObject {
  surface: AssistantPageSurface;
  route: string;
  pathname: string;
  title?: string | null;
  description?: string | null;
  entities?: AssistantPageEntity[];
  selection?: AssistantPageSelection;
  summary?: JsonObject;
  allowedActions?: string[];
  suggestedPrompts?: AssistantSuggestedPrompt[];
  recentRoutes?: string[];
  updatedAt: string;
}

export interface AssistantPageContextInput extends JsonObject {
  surface: AssistantPageSurface;
  route?: string;
  pathname?: string;
  title?: string | null;
  description?: string | null;
  entities?: AssistantPageEntity[];
  selection?: AssistantPageSelection;
  summary?: JsonObject;
  allowedActions?: string[];
  suggestedPrompts?: AssistantSuggestedPrompt[];
  recentRoutes?: string[];
}

interface AssistantPageContextValue {
  pageContext: AssistantPageContextSnapshot;
  setPageContext: (context: AssistantPageContextInput) => void;
  resetPageContext: () => void;
}

const AssistantPageContext = createContext<AssistantPageContextValue | null>(null);

function compactJsonObject(value: JsonObject | undefined) {
  if (!value) {
    return undefined;
  }

  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  ) as JsonObject;
}

function compactContext(context: AssistantPageContextSnapshot): AssistantPageContextSnapshot {
  return {
    ...context,
    entities: context.entities?.length ? context.entities : undefined,
    selection: compactJsonObject(context.selection),
    summary: compactJsonObject(context.summary),
    allowedActions: context.allowedActions?.length ? context.allowedActions : undefined,
    suggestedPrompts: context.suggestedPrompts?.length ? context.suggestedPrompts : undefined,
    recentRoutes: context.recentRoutes?.length ? context.recentRoutes : undefined,
  };
}

function routeFrom(pathname: string, searchParams: { toString: () => string }) {
  const query = searchParams.toString();
  return query ? `${pathname}?${query}` : pathname;
}

function defaultPageContext(pathname: string, searchParams: { toString: () => string }) {
  const routeContext = resolveAssistantRouteContext(pathname);
  return compactContext({
    ...routeContext,
    route: routeFrom(pathname, searchParams),
    pathname,
    updatedAt: new Date().toISOString(),
  });
}

function mergeUniqueStrings(...values: Array<string[] | undefined>) {
  const merged = new Set<string>();
  values.forEach((items) => items?.forEach((item) => merged.add(item)));
  return merged.size > 0 ? Array.from(merged) : undefined;
}

export function AssistantPageContextProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const route = routeFrom(pathname, searchParams);
  const [registeredContext, setRegisteredContext] = useState<AssistantPageContextInput | null>(
    null
  );
  const effectiveRegisteredContext =
    registeredContext?.pathname === pathname ? registeredContext : null;
  const recentRoutes = useMemo(() => [route], [route]);

  const pageContext = useMemo(() => {
    const routeContext = defaultPageContext(pathname, searchParams);
    if (!effectiveRegisteredContext) {
      return compactContext({
        ...routeContext,
        recentRoutes,
      });
    }

    return compactContext({
      ...routeContext,
      ...effectiveRegisteredContext,
      route: effectiveRegisteredContext.route ?? route,
      pathname: effectiveRegisteredContext.pathname ?? pathname,
      allowedActions: mergeUniqueStrings(
        routeContext.allowedActions,
        effectiveRegisteredContext.allowedActions
      ),
      suggestedPrompts:
        effectiveRegisteredContext.suggestedPrompts ?? routeContext.suggestedPrompts,
      recentRoutes,
      updatedAt: new Date().toISOString(),
    });
  }, [effectiveRegisteredContext, pathname, recentRoutes, route, searchParams]);
  const setPageContext = useCallback(
    (context: AssistantPageContextInput) => {
      setRegisteredContext({ ...context, pathname: context.pathname ?? pathname });
    },
    [pathname]
  );
  const resetPageContext = useCallback(() => {
    setRegisteredContext(null);
  }, []);

  useEffect(() => {
    if (window.parent !== window) return registerEmbeddedPage(document, pageContext);
  }, [pageContext]);

  const value = useMemo<AssistantPageContextValue>(
    () => ({
      pageContext,
      setPageContext,
      resetPageContext,
    }),
    [pageContext, resetPageContext, setPageContext]
  );

  return <AssistantPageContext.Provider value={value}>{children}</AssistantPageContext.Provider>;
}
export function useRegisterAssistantPageContext(context: AssistantPageContextInput) {
  const assistantContext = useContext(AssistantPageContext);
  const setPageContext = assistantContext?.setPageContext;
  const resetPageContext = assistantContext?.resetPageContext;
  const contextSignature = JSON.stringify(context);

  useEffect(() => {
    if (!setPageContext) {
      return;
    }

    setPageContext(context);
    // Use the serialized signature so equivalent inline context objects do not re-register.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextSignature, setPageContext]);

  useEffect(() => {
    if (!resetPageContext) {
      return;
    }

    return resetPageContext;
  }, [resetPageContext]);
}

export function useAssistantPageContextMetadata() {
  const assistantContext = useContext(AssistantPageContext);
  const pageContext = assistantContext?.pageContext;
  return useCallback(
    () =>
      pageContext
        ? {
            page_context: pageContext,
            ...assistantProviderMetadata(pageContext),
          }
        : {},
    [pageContext]
  );
}
