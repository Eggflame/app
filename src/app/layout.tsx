import type { Metadata } from "next";
import { Blinker, Geist_Mono, Inter } from "next/font/google";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { HydrationMarker } from "@/components/shared/providers/hydration-marker";
import { ThemeProvider } from "@/components/shared/providers/theme";
import { Toaster } from "@/components/ui/sonner";
import { APP_NAME } from "@/config/app";
import "./globals.css";

export const dynamic = "force-dynamic";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

const blinker = Blinker({
  variable: "--font-brand",
  subsets: ["latin"],
  weight: "600",
});

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description:
    "Eggflame is a marketing agency that organizes influencer marketing campaigns for brands.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${geistMono.variable} ${blinker.variable} antialiased`}
      >
        <NuqsAdapter>
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            {children}
            <Toaster />
            <HydrationMarker />
          </ThemeProvider>
        </NuqsAdapter>
      </body>
    </html>
  );
}
