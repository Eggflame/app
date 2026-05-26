import {
  Body,
  Container,
  Font,
  Head,
  Html,
  Img,
  Preview,
  pixelBasedPreset,
  Section,
  Tailwind,
  Text,
} from "@react-email/components";
import { APP_NAME, appUrl } from "@/config/app";

interface EmailLayoutProps {
  previewText: string;
  children: React.ReactNode;
}

const baseURL = appUrl;

export const EmailLayout = ({ previewText, children }: EmailLayoutProps) => {
  return (
    <Html lang="en">
      <Tailwind
        config={{
          presets: [pixelBasedPreset],
          theme: {
            extend: {
              colors: {
                brand: "#FF521B",
                foreground: "#191716",
                muted: "#71717a",
                border: "#e4e4e7",
              },
            },
          },
        }}
      >
        <Head>
          <Font
            fontFamily="Inter"
            fallbackFontFamily={["Helvetica", "Arial", "sans-serif"]}
            webFont={{
              url: "https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap",
              format: "woff2",
            }}
            fontWeight={400}
            fontStyle="normal"
          />
        </Head>
        <Preview>{previewText}</Preview>
        <Body className="bg-[#f4f4f5] font-sans py-10">
          <Container className="max-w-[560px] mx-auto">
            <Section className="px-6 py-5">
              <Img
                src={`${baseURL}/static/logo.png`}
                alt={APP_NAME}
                width="150"
                height="36"
              />
            </Section>
            <Section className="bg-white rounded-md border border-solid border-border px-10 py-8">
              {children}
            </Section>
            <Section className="px-6 pt-6">
              <Text className="text-[13px] leading-5 text-muted m-0">
                &copy; {new Date().getFullYear()} {APP_NAME}. All rights
                reserved.
              </Text>
            </Section>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
};
