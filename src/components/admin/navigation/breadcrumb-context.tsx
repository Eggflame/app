"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

type Overrides = Record<string, string>;

const BreadcrumbContext = createContext<{
  overrides: Overrides;
  setOverride: (segment: string, label: string) => void;
  removeOverride: (segment: string) => void;
}>({
  overrides: {},
  setOverride: () => {},
  removeOverride: () => {},
});

export function BreadcrumbProvider({ children }: { children: ReactNode }) {
  const [overrides, setOverrides] = useState<Overrides>({});

  const setOverride = useCallback((segment: string, label: string) => {
    setOverrides((prev) => ({ ...prev, [segment]: label }));
  }, []);

  const removeOverride = useCallback((segment: string) => {
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[segment];
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ overrides, setOverride, removeOverride }),
    [overrides, setOverride, removeOverride],
  );

  return (
    <BreadcrumbContext.Provider value={value}>
      {children}
    </BreadcrumbContext.Provider>
  );
}

export function useBreadcrumbOverrides() {
  return useContext(BreadcrumbContext);
}

/**
 * Drop this into any page to override a breadcrumb segment label.
 * Automatically cleans up on unmount.
 */
export function BreadcrumbOverride({
  segment,
  label,
}: {
  segment: string;
  label: string;
}) {
  const { setOverride, removeOverride } = useBreadcrumbOverrides();

  useEffect(() => {
    setOverride(segment, label);
    return () => removeOverride(segment);
  }, [segment, label, setOverride, removeOverride]);

  return null;
}
