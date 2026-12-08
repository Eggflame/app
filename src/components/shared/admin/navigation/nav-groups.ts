import {
  BrandsIcon,
  CampaignsIcon,
  CreatorsIcon,
  HomeIcon,
  InvoicesIcon,
  PayoutsIcon,
} from "@/components/icons";
import type { NavGroup } from "@/components/shared/navigation/nav-main";

export const adminNavGroups: NavGroup[] = [
  { items: [{ title: "Home", url: "/admin", icon: HomeIcon }] },
  {
    title: "Work",
    items: [
      { title: "Campaigns", url: "/admin/campaigns", icon: CampaignsIcon },
      { title: "Brands", url: "/admin/brands", icon: BrandsIcon },
      { title: "Creators", url: "/admin/creators", icon: CreatorsIcon },
    ],
  },
  {
    title: "Money",
    items: [
      { title: "Invoices", url: "/admin/invoices", icon: InvoicesIcon },
      { title: "Payouts", url: "/admin/payouts", icon: PayoutsIcon },
    ],
  },
];
