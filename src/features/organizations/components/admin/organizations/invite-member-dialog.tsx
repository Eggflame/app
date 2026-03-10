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
import { adminInviteMemberAction } from "@/features/organizations/actions/admin/members";

interface InviteMemberDialogProps {
  organizationId: string;
  children: React.ReactNode;
}

export function InviteMemberDialog({
  organizationId,
  children,
}: InviteMemberDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"member" | "owner">("member");

  const { executeAsync, isPending } = useAction(adminInviteMemberAction);

  function reset() {
    setEmail("");
    setName("");
    setRole("member");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email || !name) return;

    const result = await executeAsync({
      organizationId,
      email,
      name,
      role,
    });

    if (result?.serverError) {
      toast.error(result.serverError || "Failed to invite member");
    } else {
      toast.success("Member invited — a sign-in OTP has been sent");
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
          <SheetTitle>Invite Member</SheetTitle>
          <SheetDescription>
            Add a new member and send them a sign-in invitation.
          </SheetDescription>
        </SheetHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4 px-4 flex-1">
          <div className="space-y-2">
            <Label>Name</Label>
            <Input
              placeholder="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>Email</Label>
            <Input
              type="email"
              placeholder="email@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>Role</Label>
            <Select
              value={role}
              onValueChange={(v) => setRole(v as "member" | "owner")}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="member">Member</SelectItem>
                <SelectItem value="owner">Owner</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </form>
        <SheetFooter>
          <Button onClick={onSubmit} disabled={isPending || !email || !name}>
            {isPending ? "Inviting…" : "Invite Member"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
