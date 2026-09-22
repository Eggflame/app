export function WorkSection({ isVerified }: { isVerified: boolean }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[15px] font-semibold">Your work</h2>
      <div className="flex flex-col items-center gap-1 border-t py-10 text-center">
        <p className="text-sm font-medium">Nothing booked yet</p>
        <p className="text-xs text-muted-foreground">
          {isVerified
            ? "Campaigns you are booked on appear here."
            : "Campaigns appear here once your Stripe account is verified."}
        </p>
      </div>
    </section>
  );
}
