"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useCallback, useEffect, useState } from "react";
import {
  AccountIcon,
  AddIcon,
  BrandsIcon,
  CampaignsIcon,
  CreatorsIcon,
  HomeIcon,
  InvoicesIcon,
  LegalEntityIcon,
  MembersIcon,
  PayoutsIcon,
  SearchIcon,
} from "@/components/icons";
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
  { label: "Home", icon: HomeIcon, href: "/admin" },
  { label: "Brands", icon: BrandsIcon, href: "/admin/brands" },
  { label: "Creators", icon: CreatorsIcon, href: "/admin/creators" },
  { label: "Campaigns", icon: CampaignsIcon, href: "/admin/campaigns" },
  { label: "Invoices", icon: InvoicesIcon, href: "/admin/invoices" },
  { label: "Payouts", icon: PayoutsIcon, href: "/admin/payouts" },
  { label: "Account", icon: AccountIcon, href: "/admin/settings/account" },
  {
    label: "Legal entity",
    icon: LegalEntityIcon,
    href: "/admin/settings/legal-entity",
  },
  { label: "Members", icon: MembersIcon, href: "/admin/settings/members" },
];

const RECORD_GROUPS = [
  { key: "brands", heading: "Brands", icon: BrandsIcon },
  { key: "creators", heading: "Creators", icon: CreatorsIcon },
  { key: "campaigns", heading: "Campaigns", icon: CampaignsIcon },
  { key: "invoices", heading: "Invoices", icon: InvoicesIcon },
] as const;

export function CommandSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const { execute, result, input, isPending, reset } = useAction(
    adminSearchRecordsAction,
  );
  const trimmed = query.trim();
  const searchable = trimmed.length >= 2;
  const settled = !isPending && input?.query === trimmed;
  const hits = searchable ? result.data : undefined;

  useEffect(() => {
    if (!searchable) return;
    const timer = setTimeout(() => execute({ query: trimmed }), 200);
    return () => clearTimeout(timer);
  }, [searchable, trimmed, execute]);

  useEffect(() => {
    if (open) return;
    setQuery("");
    reset();
  }, [open, reset]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const navigate = useCallback(
    (href: string) => {
      setOpen(false);
      router.push(href);
    },
    [router],
  );

  return (
    <>
      <SidebarMenuButton
        tooltip="Search"
        onClick={() => setOpen(true)}
        className="border border-input bg-transparent text-muted-foreground shadow-xs dark:bg-input/11 group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:shadow-none"
      >
        <SearchIcon />
        <span>Search…</span>
      </SidebarMenuButton>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput
          placeholder="Search records or go to a page…"
          value={query}
          onValueChange={setQuery}
          maxLength={100}
        />
        <CommandList>
          <CommandEmpty>
            {searchable && !settled ? "Searching…" : "No results found."}
          </CommandEmpty>
          {hits &&
            RECORD_GROUPS.map(
              (group) =>
                hits[group.key].length > 0 && (
                  <CommandGroup key={group.key} heading={group.heading}>
                    {hits[group.key].map((hit) => (
                      <CommandItem
                        key={hit.href}
                        value={`${hit.label} ${hit.detail ?? ""} ${hit.href}`}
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
              <AddIcon className="mr-2 size-4 text-muted-foreground" />
              New Brand
            </CommandItem>
            <CommandItem onSelect={() => navigate("/admin/creators?new=1")}>
              <AddIcon className="mr-2 size-4 text-muted-foreground" />
              New Creator
            </CommandItem>
            <CommandItem onSelect={() => navigate("/admin/campaigns/new")}>
              <AddIcon className="mr-2 size-4 text-muted-foreground" />
              New Campaign
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
