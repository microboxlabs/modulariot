"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  Breadcrumb,
  type BreadcrumbProps,
} from "@/features/common/components/Breadcrumb/Breadcrumb";

/**
 * Lets any page inject its own "page-based" controls into the unified header's
 * actions strip (the left-most action group — e.g. the kanban visible-count
 * badge, the table/kanban view switcher).
 *
 * The header renders an outlet element and registers it here; a page renders
 * <HeaderPageActions> anywhere in its subtree and its children are portalled
 * into that outlet. A portal (rather than a shared ReactNode state slot) keeps
 * the page's own React context/handlers working and avoids the render loop a
 * "setNode(<jsx/>)" API would cause.
 */
interface HeaderPageActionsContextValue {
  outlet: HTMLElement | null;
  setOutlet: (el: HTMLElement | null) => void;
  /** Second outlet, right after the breadcrumb (page counters, status). */
  breadcrumbOutlet: HTMLElement | null;
  setBreadcrumbOutlet: (el: HTMLElement | null) => void;
  /** Slot that replaces the route breadcrumb when a page defines its own. */
  crumbOutlet: HTMLElement | null;
  setCrumbOutlet: (el: HTMLElement | null) => void;
  /** How many mounted <HeaderBreadcrumb>s currently override the route one. */
  crumbOverrides: number;
  setCrumbOverrides: (update: (n: number) => number) => void;
}

const HeaderPageActionsContext =
  createContext<HeaderPageActionsContextValue | null>(null);

export function HeaderPageActionsProvider({
  children,
}: Readonly<PropsWithChildren>) {
  const [outlet, setOutlet] = useState<HTMLElement | null>(null);
  const [breadcrumbOutlet, setBreadcrumbOutlet] = useState<HTMLElement | null>(
    null
  );

  const [crumbOutlet, setCrumbOutlet] = useState<HTMLElement | null>(null);
  const [crumbOverrides, setCrumbOverrides] = useState(0);

  const value = useMemo<HeaderPageActionsContextValue>(
    () => ({
      outlet,
      setOutlet,
      breadcrumbOutlet,
      setBreadcrumbOutlet,
      crumbOutlet,
      setCrumbOutlet,
      crumbOverrides,
      setCrumbOverrides,
    }),
    [outlet, breadcrumbOutlet, crumbOutlet, crumbOverrides]
  );

  return (
    <HeaderPageActionsContext.Provider value={value}>
      {children}
    </HeaderPageActionsContext.Provider>
  );
}

function useHeaderPageActionsContext(): HeaderPageActionsContextValue {
  const ctx = useContext(HeaderPageActionsContext);
  if (!ctx) {
    throw new Error(
      "useHeaderPageActionsContext must be used within a HeaderPageActionsProvider"
    );
  }
  return ctx;
}

/**
 * Callback ref for the header to mark where page actions should land.
 * Usage: <div ref={useHeaderPageActionsOutlet()} />
 */
export function useHeaderPageActionsOutlet(): (el: HTMLElement | null) => void {
  return useHeaderPageActionsContext().setOutlet;
}

/**
 * Rendered by a page (at any depth) to place controls in the header's
 * page-actions group. Renders nothing until the header outlet exists.
 */
export function HeaderPageActions({
  children,
}: Readonly<{ children: ReactNode }>) {
  const { outlet } = useHeaderPageActionsContext();
  if (!outlet) return null;
  return createPortal(children, outlet);
}

/** Callback ref for the header's slot right after the breadcrumb. */
export function useHeaderBreadcrumbAddonOutlet(): (
  el: HTMLElement | null
) => void {
  return useHeaderPageActionsContext().setBreadcrumbOutlet;
}

/**
 * Rendered by a page to place read-only context (counters, status pills)
 * right after the header breadcrumb. Renders nothing until the slot exists.
 */
export function HeaderBreadcrumbAddon({
  children,
}: Readonly<{ children: ReactNode }>) {
  const { breadcrumbOutlet } = useHeaderPageActionsContext();
  if (!breadcrumbOutlet) return null;
  return createPortal(children, breadcrumbOutlet);
}

/** Header side: where a page-defined breadcrumb lands, and whether one exists. */
export function useHeaderCrumbSlot(): {
  setOutlet: (el: HTMLElement | null) => void;
  overridden: boolean;
} {
  const ctx = useHeaderPageActionsContext();
  return { setOutlet: ctx.setCrumbOutlet, overridden: ctx.crumbOverrides > 0 };
}

/**
 * True inside the unified header's layout. Asks for the provider, not the
 * mounted slot: the slot only exists after the first client render, and until
 * then (server HTML included) pages would flash their in-page strip.
 */
export function useHasHeaderCrumbSlot(): boolean {
  return useContext(HeaderPageActionsContext) !== null;
}

/**
 * Rendered by a page to define the header breadcrumb's levels. It takes the
 * levels, not an element, so every trail is the same component. While mounted
 * it replaces the route-derived breadcrumb; when the page unmounts the route
 * one returns.
 */
export function HeaderBreadcrumb(props: Readonly<BreadcrumbProps>) {
  const { crumbOutlet, setCrumbOverrides } = useHeaderPageActionsContext();
  useEffect(() => {
    setCrumbOverrides((n) => n + 1);
    return () => setCrumbOverrides((n) => n - 1);
  }, [setCrumbOverrides]);
  if (!crumbOutlet) return null;
  return createPortal(<Breadcrumb {...props} />, crumbOutlet);
}

/** True when the header has its slot after the breadcrumb (page counters). */
export function useHasHeaderBreadcrumbAddon(): boolean {
  return Boolean(useContext(HeaderPageActionsContext)?.breadcrumbOutlet);
}
