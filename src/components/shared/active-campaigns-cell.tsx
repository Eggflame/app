export function ActiveCampaignsCell({ count }: { count: number }) {
  return (
    <span className="tabular-nums text-muted-foreground">
      {`${count} active`}
    </span>
  );
}
