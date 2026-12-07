import {
  BanknoteArrowDown,
  Building2,
  Clapperboard,
  FileText,
  Home,
  Workflow,
} from "lucide-react";
import type { NavGroup } from "@/components/shared/navigation/nav-main";

export const adminNavGroups: NavGroup[] = [
  { items: [{ title: "Home", url: "/admin", icon: Home }] },
  {
    title: "Work",
    items: [
      { title: "Campaigns", url: "/admin/campaigns", icon: Workflow },
      { title: "Brands", url: "/admin/brands", icon: Building2 },
      { title: "Creators", url: "/admin/creators", icon: Clapperboard },
    ],
  },
  {
    title: "Money",
    items: [
      { title: "Invoices", url: "/admin/invoices", icon: FileText },
      { title: "Payouts", url: "/admin/payouts", icon: BanknoteArrowDown },
    ],
  },
];
