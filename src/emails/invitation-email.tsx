import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Preview,
  Tailwind,
  Text,
} from "@react-email/components";

interface InvitationEmailProps {
  url: string;
}

export const InvitationEmail = ({ url }: InvitationEmailProps) => {
  return (
    <Html>
      <Head />
      <Preview>You have been invited to Eggflame</Preview>
      <Tailwind>
        <Body className="bg-white my-auto mx-auto font-sans px-2">
          <Container className="border border-solid border-[#eaeaea] rounded my-10 mx-auto p-5 max-w-md">
            <Heading className="text-black text-[24px] font-normal text-center p-0 my-7.5 mx-0">
              You have been invited to Eggflame
            </Heading>
            <Text className="text-black text-[14px] leading-6">
              Click the button below to sign in to your Eggflame account.
            </Text>
            <Button
              className="bg-[#000000] rounded text-white text-[12px] font-semibold no-underline text-center px-5 py-3 w-full my-4"
              href={url}
            >
              Sign In to Eggflame
            </Button>
            <Text className="text-black text-[14px] leading-6">
              Or copy and paste this link:{" "}
              <Link
                href={url}
                className="text-blue-600 underline break-all"
              >
                {url}
              </Link>
            </Text>
            <Text className="text-gray-500 text-[12px] leading-5 text-center">
              This link expires in 10 minutes. If you didn't request this link,
              you can safely ignore this email.
            </Text>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
};
