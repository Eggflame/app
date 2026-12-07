"use client";

import type { PaginationState, Updater } from "@tanstack/react-table";
import {
  parseAsInteger,
  parseAsString,
  type UseQueryStateOptions,
  useQueryState,
} from "nuqs";
import * as React from "react";

import { useDeferredUrlWrite } from "@/hooks/use-deferred-url-write";

interface UseTableQueryStateProps {
  pageKey: string;
  perPageKey: string;
  searchKey: string;
  queryStateOptions: Omit<UseQueryStateOptions<string>, "parse">;
  debounceMs: number;
  initialPageSize?: number;
}

export function useTableQueryState({
  pageKey,
  perPageKey,
  searchKey,
  queryStateOptions,
  debounceMs,
  initialPageSize = 10,
}: UseTableQueryStateProps) {
  const [page, setPage] = useQueryState(
    pageKey,
    parseAsInteger.withOptions(queryStateOptions).withDefault(1),
  );
  const [perPage, setPerPage] = useQueryState(
    perPageKey,
    parseAsInteger.withOptions(queryStateOptions).withDefault(initialPageSize),
  );

  const pagination: PaginationState = React.useMemo(
    () => ({ pageIndex: page - 1, pageSize: perPage }),
    [page, perPage],
  );

  const onPaginationChange = React.useCallback(
    (updaterOrValue: Updater<PaginationState>) => {
      const next =
        typeof updaterOrValue === "function"
          ? updaterOrValue(pagination)
          : updaterOrValue;
      if (next.pageIndex !== pagination.pageIndex) {
        void setPage(next.pageIndex + 1);
      }
      if (next.pageSize !== pagination.pageSize) {
        void setPerPage(next.pageSize);
      }
    },
    [pagination, setPage, setPerPage],
  );

  const [searchValue] = useQueryState(
    searchKey,
    parseAsString.withOptions(queryStateOptions),
  );

  const [globalFilter, setGlobalFilterState] = React.useState<string>(
    searchValue ?? "",
  );

  const writeUrl = useDeferredUrlWrite(debounceMs);

  const onGlobalFilterChange = React.useCallback(
    (updaterOrValue: Updater<string>) => {
      setGlobalFilterState((prev) => {
        const raw =
          typeof updaterOrValue === "function"
            ? (updaterOrValue as (old: string) => string)(prev)
            : updaterOrValue;
        const next = raw ?? "";
        writeUrl({ [searchKey]: next || null, [pageKey]: null });
        return next;
      });
    },
    [writeUrl, searchKey, pageKey],
  );

  return {
    pagination,
    onPaginationChange,
    globalFilter,
    onGlobalFilterChange,
    setPage,
  };
}
