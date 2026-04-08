import type { Metadata } from "next";
import { Blinker, Geist_Mono, Inter } from "next/font/google";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { ThemeProvider } from "@/components/shared/providers/theme";
import { Toaster } from "@/components/ui/sonner";
import { ImpersonationBanner } from "@/features/auth/components/admin/impersonation-banner";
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
  title: { default: "Eggflame", template: "%s | Eggflame" },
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
            <ImpersonationBanner />
            {children}
            <Toaster />
          </ThemeProvider>
        </NuqsAdapter>
      </body>
    </html>
  );
}
