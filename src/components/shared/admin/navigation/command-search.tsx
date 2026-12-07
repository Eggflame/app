"use client";

import {
  BanknoteArrowDown,
  Building2,
  FileText,
  Home,
  Landmark,
  Plus,
  Search,
  UserRound,
  Users,
  Workflow,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useCallback, useEffect, useState } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { adminSearchRecordsAction } from "@/features/admins/actions";

const NAV_ITEMS = [
  { label: "Home", icon: Home, href: "/admin" },
  { label: "Brands", icon: Building2, href: "/admin/brands" },
  { label: "Creators", icon: Building2, href: "/admin/creators" },
  { label: "Campaigns", icon: Workflow, href: "/admin/campaigns" },
  { label: "Invoices", icon: FileText, href: "/admin/invoices" },
  { label: "Payouts", icon: BanknoteArrowDown, href: "/admin/payouts" },
  { label: "Account", icon: UserRound, href: "/admin/settings/account" },
  {
    label: "Legal entity",
    icon: Landmark,
    href: "/admin/settings/legal-entity",
  },
  { label: "Members", icon: Users, href: "/admin/settings/members" },
];

const RECORD_GROUPS = [
  { key: "brands", heading: "Brands", icon: Building2 },
  { key: "creators", heading: "Creators", icon: UserRound },
  { key: "campaigns", heading: "Campaigns", icon: Workflow },
  { key: "invoices", heading: "Invoices", icon: FileText },
] as const;

export function CommandSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const { execute, result, isPending } = useAction(adminSearchRecordsAction);
  const searchable = query.trim().length >= 2;
  const hits = searchable ? result.data : undefined;

  useEffect(() => {
    if (!searchable) return;
    const timer = setTimeout(() => execute({ query }), 200);
    return () => clearTimeout(timer);
  }, [searchable, query, execute]);

  const changeOpen = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => {
          if (prev) setQuery("");
          return !prev;
        });
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const navigate = useCallback(
    (href: string) => {
      changeOpen(false);
      router.push(href);
    },
    [router, changeOpen],
  );

  return (
    <>
      <SidebarMenuButton
        tooltip="Search"
        onClick={() => setOpen(true)}
        className="border border-input bg-transparent text-muted-foreground shadow-xs dark:bg-input/30 group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:shadow-none"
      >
        <Search />
        <span>Search…</span>
      </SidebarMenuButton>
      <CommandDialog open={open} onOpenChange={changeOpen}>
        <CommandInput
          placeholder="Search records or go to a page…"
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          <CommandEmpty>
            {searchable && isPending ? "Searching…" : "No results found."}
          </CommandEmpty>
          {hits &&
            RECORD_GROUPS.map(
              (group) =>
                hits[group.key].length > 0 && (
                  <CommandGroup key={group.key} heading={group.heading}>
                    {hits[group.key].map((hit) => (
                      <CommandItem
                        key={hit.href}
                        value={hit.href}
                        keywords={[query]}
                        onSelect={() => navigate(hit.href)}
                      >
                        <group.icon className="mr-2 size-4 text-muted-foreground" />
                        <span className="truncate">{hit.label}</span>
                        {hit.detail && (
                          <span className="ml-auto truncate text-xs text-muted-foreground">
                            {hit.detail}
                          </span>
                        )}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ),
            )}
          <CommandGroup heading="Navigation">
            {NAV_ITEMS.map((item) => (
              <CommandItem key={item.href} onSelect={() => navigate(item.href)}>
                <item.icon className="mr-2 size-4 text-muted-foreground" />
                {item.label}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Quick Actions">
            <CommandItem onSelect={() => navigate("/admin/brands/new")}>
              <Plus className="mr-2 size-4 text-muted-foreground" />
              New Brand
            </CommandItem>
            <CommandItem onSelect={() => navigate("/admin/creators?new=1")}>
              <Plus className="mr-2 size-4 text-muted-foreground" />
              New Creator
            </CommandItem>
            <CommandItem onSelect={() => navigate("/admin/campaigns/new")}>
              <Plus className="mr-2 size-4 text-muted-foreground" />
              New Campaign
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
