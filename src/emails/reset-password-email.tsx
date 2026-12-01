import { Button, Heading, Link, Text } from "@react-email/components";
import { EmailLayout } from "./components/email-layout";

interface ResetPasswordEmailProps {
  url: string;
}

export const ResetPasswordEmail = ({ url }: ResetPasswordEmailProps) => {
  return (
    <EmailLayout previewText="Reset your password">
      <Heading className="text-[22px] font-semibold text-foreground m-0 mb-4">
        Reset your password
      </Heading>
      <Text className="text-[15px] leading-6 text-foreground m-0 mb-6">
        Click the button below to reset your password.
      </Text>
      <Button
        className="bg-brand rounded-md text-brand-foreground text-[15px] font-semibold no-underline text-center px-6 py-3 w-full box-border"
        href={url}
      >
        Reset Password
      </Button>
      <Text className="text-[14px] leading-6 text-foreground m-0 mt-6">
        Or copy and paste this link:{" "}
        <Link href={url} className="text-brand-text underline break-all">
          {url}
        </Link>
      </Text>
      <Text className="text-[13px] leading-5 text-muted m-0 mt-6">
        This link expires in 1 hour. If you didn&apos;t request this link, you
        can safely ignore this email.
      </Text>
    </EmailLayout>
  );
};

ResetPasswordEmail.PreviewProps = {
  url: "https://app.eggflame.com/reset-password?token=abc123",
} satisfies ResetPasswordEmailProps;

export default ResetPasswordEmail;
