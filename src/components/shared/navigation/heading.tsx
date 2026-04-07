type Props = {
  title: string;
  description?: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
};

export function Heading({ title, description, badge, action }: Props) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pb-1">
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {badge}
        </div>
        {description && (
          <p className="text-muted-foreground text-sm mt-0.5">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}
