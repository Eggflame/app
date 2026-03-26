"use client";

import { Search as SearchIcon } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { Input } from "@/components/ui/input";

interface SearchProps {
  placeholder?: string;
  queryKey?: string;
  shallow?: boolean;
}

export function Search({
  placeholder = "Search...",
  queryKey = "q",
  shallow = false,
}: SearchProps) {
  const [search, setSearch] = useQueryState(
    queryKey,
    parseAsString.withDefault("").withOptions({ shallow }),
  );

  return (
    <div className="relative w-full max-w-sm">
      <SearchIcon className="text-muted-foreground pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4" />
      <Input
        placeholder={placeholder}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="pl-9"
      />
    </div>
  );
}
