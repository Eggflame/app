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

interface OtpEmailProps {
  otp: string;
  type: "sign-in" | "email-verification" | "forget-password" | "change-email";
  validationLink?: string;
}

const typeConfig = {
  "sign-in": {
    preview: "You have been invited to Eggflame",
    heading: "You have been invited to Eggflame",
    description: "Use the code below to sign in to Eggflame.",
  },
  "email-verification": {
    preview: "Verify your email",
    heading: "Verify your email",
    description: "Use the code below to verify your email address.",
  },
  "forget-password": {
    preview: "Reset your password",
    heading: "Reset your password",
    description: "Use the code below to reset your password.",
  },
  "change-email": {
    preview: "Change your email",
    heading: "Change your email",
    description: "Use the code below to change your email address.",
  },
};

export const OtpEmail = ({ otp, type, validationLink }: OtpEmailProps) => {
  const config = typeConfig[type];

  return (
    <Html>
      <Head />
      <Preview>{config.preview}</Preview>
      <Tailwind>
        <Body className="bg-white my-auto mx-auto font-sans px-2">
          <Container className="border border-solid border-[#eaeaea] rounded my-10 mx-auto p-5 max-w-md">
            <Heading className="text-black text-[24px] font-normal text-center p-0 my-7.5 mx-0">
              {config.heading}
            </Heading>
            <Text className="text-black text-[14px] leading-6">
              {config.description}
            </Text>
            <Text className="text-center text-[32px] font-mono font-bold tracking-[0.3em] bg-gray-100 rounded-lg py-4 my-6">
              {otp}
            </Text>
            {validationLink && (
              <>
                <Button
                  className="bg-[#000000] rounded text-white text-[12px] font-semibold no-underline text-center px-5 py-3 w-full my-4"
                  href={validationLink}
                >
                  Verify Now
                </Button>
                <Text className="text-black text-[14px] leading-6">
                  Or copy and paste this link:{" "}
                  <Link
                    href={validationLink}
                    className="text-blue-600 underline break-all"
                  >
                    {validationLink}
                  </Link>
                </Text>
              </>
            )}
            <Text className="text-gray-500 text-[12px] leading-5 text-center">
              This code expires in 10 minutes. If you didn't request this code,
              you can safely ignore this email.
            </Text>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
};
