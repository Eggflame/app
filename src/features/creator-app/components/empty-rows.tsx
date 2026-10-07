export function EmptyRows({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center gap-1 border-t py-10 text-center">
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
