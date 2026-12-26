import { createContext, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Breadcrumbs = nav section from the URL + an optional detail label a page
 * registers (e.g. the subject or quiz name) via useCrumbLabel().
 */
export const CrumbContext = createContext({ label: null, setLabel: () => {} });

export function useCrumbState() {
  const [label, setLabel] = useState(null);
  return useMemo(() => ({ label, setLabel }), [label]);
}

export function useCrumbLabel(label) {
  const { setLabel } = useContext(CrumbContext);
  useEffect(() => {
    setLabel(label || null);
    return () => setLabel(null);
  }, [label, setLabel]);
}

export function useCrumbs(pathname, items) {
  const { label } = useContext(CrumbContext);
  const section = items.find((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));
  if (!section) return [];
  const crumbs = [{ to: section.to, label: section.label }];
  if (pathname !== section.to) crumbs.push({ to: pathname, label: label || 'Details' });
  return crumbs;
}
