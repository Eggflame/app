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
} from "react-email";
import { APP_NAME, appUrl } from "@/config/app";
import {
  emailColors,
  emailFallbackFonts,
  emailFontSizes,
  emailFontStack,
  emailFontUrl,
} from "../tokens";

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
                brand: emailColors.primary,
                "brand-text": emailColors.primaryText,
                "brand-foreground": emailColors.primaryForeground,
                foreground: emailColors.foreground,
                muted: emailColors.mutedForeground,
                border: emailColors.border,
                canvas: emailColors.background,
                card: emailColors.card,
              },
              fontFamily: {
                sans: [emailFontStack],
              },
              fontSize: emailFontSizes,
            },
          },
        }}
      >
        <Head>
          <Font
            fontFamily="Inter"
            fallbackFontFamily={[...emailFallbackFonts]}
            webFont={{
              url: emailFontUrl,
              format: "woff2",
            }}
            fontWeight={400}
            fontStyle="normal"
          />
        </Head>
        <Preview>{previewText}</Preview>
        <Body className="bg-canvas font-sans py-10">
          <Container className="max-w-[560px] mx-auto">
            <Section className="px-6 py-5">
              <Img
                src={`${baseURL}/static/logo.png`}
                alt={APP_NAME}
                width="150"
                height="36"
              />
            </Section>
            <Section className="bg-card rounded-md border border-solid border-border px-10 py-8">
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
