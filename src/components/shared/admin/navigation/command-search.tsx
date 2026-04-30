"use client";

import {
  BanknoteArrowDown,
  Building2,
  FileText,
  Home,
  Plus,
  Search,
  Settings,
  Users,
  Workflow,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useEntityModal } from "@/components/shared/entity-modal/entity-modal-provider";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";

const NAV_ITEMS = [
  { label: "Home", icon: Home, href: "/admin" },
  { label: "Brands", icon: Building2, href: "/admin/brands" },
  { label: "Creators", icon: Building2, href: "/admin/creators" },
  { label: "Users", icon: Users, href: "/admin/users" },
  { label: "Campaigns", icon: Workflow, href: "/admin/campaigns" },
  { label: "Invoices", icon: FileText, href: "/admin/invoices" },
  { label: "Payouts", icon: BanknoteArrowDown, href: "/admin/payouts" },
  { label: "Settings", icon: Settings, href: "/admin/settings" },
];

export function CommandSearch() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { openModal } = useEntityModal();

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

  const create = useCallback(
    (type: "invoice") => {
      setOpen(false);
      openModal(type);
    },
    [openModal],
  );

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="h-8 w-56 justify-start gap-2 text-muted-foreground text-sm font-normal"
        onClick={() => setOpen(true)}
      >
        <Search className="h-3.5 w-3.5" />
        <span>Search...</span>
        <kbd className="ml-auto pointer-events-none select-none rounded border border-border/60 bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
          ⌘K
        </kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Type a command or search..." />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          <CommandGroup heading="Navigation">
            {NAV_ITEMS.map((item) => (
              <CommandItem key={item.href} onSelect={() => navigate(item.href)}>
                <item.icon className="mr-2 h-4 w-4 text-muted-foreground" />
                {item.label}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Quick Actions">
            <CommandItem onSelect={() => navigate("/admin/brands/new")}>
              <Plus className="mr-2 h-4 w-4 text-muted-foreground" />
              New Brand
            </CommandItem>
            <CommandItem onSelect={() => navigate("/admin/creators/new")}>
              <Plus className="mr-2 h-4 w-4 text-muted-foreground" />
              New Creator
            </CommandItem>
            <CommandItem onSelect={() => navigate("/admin/campaigns/new")}>
              <Plus className="mr-2 h-4 w-4 text-muted-foreground" />
              New Campaign
            </CommandItem>
            <CommandItem onSelect={() => create("invoice")}>
              <Plus className="mr-2 h-4 w-4 text-muted-foreground" />
              New Invoice
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
