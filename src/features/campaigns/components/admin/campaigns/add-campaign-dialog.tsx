"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { adminCreateCampaignAction } from "@/features/campaigns/actions/admin/campaigns";

interface AddCampaignDialogProps {
  /** The brand org ID that owns the campaign */
  organizationId: string;
  /** When adding from a creator page, pre-fill the creator */
  creatorId?: string;
  /** Available brands to select from (only needed when adding from creator page) */
  brands?: { id: string; name: string }[];
  children: React.ReactNode;
}

export function AddCampaignDialog({
  organizationId,
  creatorId,
  brands,
  children,
}: AddCampaignDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [brandId, setBrandId] = useState(organizationId);
  const [budget, setBudget] = useState("");
  const [status, setStatus] = useState<"draft" | "active" | "completed">(
    "draft",
  );

  const { executeAsync, isPending } = useAction(adminCreateCampaignAction);

  function reset() {
    setName("");
    setBrandId(organizationId);
    setBudget("");
    setStatus("draft");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name) return;

    const effectiveOrgId = brands ? brandId : organizationId;

    const result = await executeAsync({
      organizationId: effectiveOrgId,
      name,
      budget: budget ? Number(budget) : undefined,
      status,
      creatorId,
    });

    if (result?.serverError) {
      toast.error(result.serverError || "Failed to create campaign");
    } else {
      toast.success("Campaign created");
      reset();
      setOpen(false);
      router.refresh();
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{children}</SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>New Campaign</SheetTitle>
          <SheetDescription>Create a new campaign.</SheetDescription>
        </SheetHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4 px-4 flex-1">
          <div className="space-y-2">
            <Label>Name</Label>
            <Input
              placeholder="Campaign name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          {brands && brands.length > 0 && (
            <div className="space-y-2">
              <Label>Brand</Label>
              <Select value={brandId} onValueChange={setBrandId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select brand" />
                </SelectTrigger>
                <SelectContent>
                  {brands.map((brand) => (
                    <SelectItem key={brand.id} value={brand.id}>
                      {brand.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label>Budget (€)</Label>
            <Input
              type="number"
              placeholder="0"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label>Status</Label>
            <Select
              value={status}
              onValueChange={(v) =>
                setStatus(v as "draft" | "active" | "completed")
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </form>
        <SheetFooter>
          <Button onClick={onSubmit} disabled={isPending || !name}>
            {isPending ? "Creating…" : "Create Campaign"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
