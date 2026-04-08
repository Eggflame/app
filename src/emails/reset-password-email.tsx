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

interface ResetPasswordEmailProps {
  url: string;
}

export const ResetPasswordEmail = ({ url }: ResetPasswordEmailProps) => {
  return (
    <Html>
      <Head />
      <Preview>Reset your password</Preview>
      <Tailwind>
        <Body className="bg-white my-auto mx-auto font-sans px-2">
          <Container className="border border-solid border-[#eaeaea] rounded my-10 mx-auto p-5 max-w-md">
            <Heading className="text-black text-[24px] font-normal text-center p-0 my-7.5 mx-0">
              Reset your password
            </Heading>
            <Text className="text-black text-[14px] leading-6">
              Click the button below to reset your password.
            </Text>
            <Button
              className="bg-[#000000] rounded text-white text-[12px] font-semibold no-underline text-center px-5 py-3 w-full my-4"
              href={url}
            >
              Reset Password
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
              This link expires in 1 hour. If you didn't request this link, you
              can safely ignore this email.
            </Text>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
};
