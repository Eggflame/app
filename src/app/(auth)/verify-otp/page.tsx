import { VerifyOtpForm } from "@/features/auth/components/ui/verify-otp-form";

type Props = {
  searchParams: Promise<{ otp: string; email: string }>;
};

async function VerifyOtpPage({ searchParams }: Props) {
  const { otp, email } = await searchParams;

  return (
    <div className="bg-background flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10">
      <div className="w-full max-w-sm">
        <VerifyOtpForm otp={otp} email={email} />
      </div>
    </div>
  );
}

export default VerifyOtpPage;
