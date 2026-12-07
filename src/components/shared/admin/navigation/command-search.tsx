"use client";

import {
  BanknoteArrowDown,
  Building2,
  Clapperboard,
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

const NAV_ITEMS = [
  { label: "Home", icon: Home, href: "/admin" },
  { label: "Brands", icon: Building2, href: "/admin/brands" },
  { label: "Creators", icon: Clapperboard, href: "/admin/creators" },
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

export function CommandSearch() {
  const [open, setOpen] = useState(false);
  const router = useRouter();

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
        className="border border-input bg-transparent text-muted-foreground shadow-xs dark:bg-input/30 group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:shadow-none"
      >
        <Search />
        <span>Search…</span>
      </SidebarMenuButton>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Type a command or search..." />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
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
