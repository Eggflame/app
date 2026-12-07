import { PageTitle } from "@/components/shared/page-title";

type Props = {
  title: string;
  description?: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
};

export function Heading({ title, description, badge, action }: Props) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-2">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5">
          <PageTitle>{title}</PageTitle>
          {badge}
        </div>
        {description && (
          <p className="text-muted-foreground text-sm">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
