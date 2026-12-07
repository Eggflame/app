import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { PageTitle } from "@/components/shared/page-title";
import { Button } from "@/components/ui/button";
import { FieldDescription } from "@/components/ui/field";

export function StepLayout({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-7">
      <div>
        <PageTitle>{title}</PageTitle>
        <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}

export function FieldHint({ children }: { children: ReactNode }) {
  return (
    <FieldDescription className="text-xs text-muted-foreground">
      {children}
    </FieldDescription>
  );
}

export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onClick}
      className="self-start text-muted-foreground"
    >
      <ChevronLeft />
      Back
    </Button>
  );
}
