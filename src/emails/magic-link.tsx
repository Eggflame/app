import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Tailwind,
  Text,
} from "@react-email/components";

interface MagicLinkEmailProps {
  actionUrl: string;
}

export const MagicLinkEmail = ({ actionUrl }: MagicLinkEmailProps) => {
  const previewText = "Complete your organization registration";

  return (
    <Html>
      <Head />
      <Preview>{previewText}</Preview>
      <Tailwind>
        <Body className="bg-white my-auto mx-auto font-sans px-2">
          <Container className="border border-solid border-[#eaeaea] rounded my-10 mx-auto p-5 max-w-md">
            <Heading className="text-black text-[24px] font-normal text-center p-0 my-7.5 mx-0">
              Complete your registration
            </Heading>
            <Text className="text-black text-[14px] leading-6">
              You have been invited to join Eggflame as an organization owner.
            </Text>
            <Section className="text-center mt-8 mb-8">
              <Button
                className="bg-[#000000] rounded text-white text-[12px] font-semibold no-underline text-center px-5 py-3"
                href={actionUrl}
              >
                Complete Registration
              </Button>
            </Section>
            <Text className="text-black text-[14px] leading-6">
              or copy and paste this URL into your browser:{" "}
              <a href={actionUrl} className="text-blue-600 no-underline">
                {actionUrl}
              </a>
            </Text>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
};
