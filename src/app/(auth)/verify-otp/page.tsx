import { redirect } from "next/navigation";
import { VerifyOtpForm } from "@/features/auth/components/ui/verify-otp-form";
import { checkEmailVerified } from "@/features/auth/db";

type Props = {
  searchParams: Promise<{ otp: string; email: string }>;
};

async function VerifyOtpPage({ searchParams }: Props) {
  const { otp, email } = await searchParams;

  if (email) {
    const verified = await checkEmailVerified(email);

    if (verified) {
      redirect("/dashboard");
    }
  }

  return (
    <div className="w-full max-w-lg">
      <VerifyOtpForm otp={otp} email={email} />
    </div>
  );
}

export default VerifyOtpPage;
