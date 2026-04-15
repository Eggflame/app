import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout } from "./components/email-layout";

interface PayoutReleasedEmailProps {
  campaignName: string;
  amount: string;
  dashboardUrl: string;
}

export const PayoutReleasedEmail = ({
  campaignName,
  amount,
  dashboardUrl,
}: PayoutReleasedEmailProps) => {
  return (
    <EmailLayout previewText={`Payout of ${amount} has been released`}>
      <Heading className="text-[22px] font-semibold text-foreground m-0 mb-4">
        Your payout has been released
      </Heading>
      <Text className="text-[15px] leading-6 text-foreground m-0 mb-2">
        A payout of <strong>{amount}</strong> for the campaign{" "}
        <strong>{campaignName}</strong> has been released to your account.
      </Text>
      <Text className="text-[15px] leading-6 text-foreground m-0 mb-6">
        It may take a few business days to arrive in your bank account.
      </Text>
      <Button
        className="bg-brand rounded-md text-white text-[15px] font-semibold no-underline text-center px-6 py-3 w-full box-border"
        href={dashboardUrl}
      >
        View Dashboard
      </Button>
    </EmailLayout>
  );
};

PayoutReleasedEmail.PreviewProps = {
  campaignName: "Summer Campaign 2026",
  amount: "€500.00",
  dashboardUrl: "https://app.eggflame.com/dashboard",
} satisfies PayoutReleasedEmailProps;

export default PayoutReleasedEmail;
