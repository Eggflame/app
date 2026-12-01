import { Button, Heading, Link, Text } from "@react-email/components";
import { EmailLayout } from "./components/email-layout";

interface InvitationEmailProps {
  url: string;
}

export const InvitationEmail = ({ url }: InvitationEmailProps) => {
  return (
    <EmailLayout previewText="You have been invited to Eggflame">
      <Heading className="text-[22px] font-semibold text-foreground m-0 mb-4">
        You have been invited to Eggflame
      </Heading>
      <Text className="text-[15px] leading-6 text-foreground m-0 mb-6">
        Click the button below to sign in to your Eggflame account.
      </Text>
      <Button
        className="bg-brand rounded-md text-brand-foreground text-[15px] font-semibold no-underline text-center px-6 py-3 w-full box-border"
        href={url}
      >
        Sign In to Eggflame
      </Button>
      <Text className="text-[14px] leading-6 text-foreground m-0 mt-6">
        Or copy and paste this link:{" "}
        <Link href={url} className="text-brand-text underline break-all">
          {url}
        </Link>
      </Text>
      <Text className="text-[13px] leading-5 text-muted m-0 mt-6">
        This link works for 7 days and only once. If you didn&apos;t request
        this link, you can safely ignore this email.
      </Text>
    </EmailLayout>
  );
};

InvitationEmail.PreviewProps = {
  url: "https://app.eggflame.com/magic-link-callback?token=abc123",
} satisfies InvitationEmailProps;

export default InvitationEmail;
