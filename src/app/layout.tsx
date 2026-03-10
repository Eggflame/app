import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { Toaster } from "sonner";
import { ImpersonationBanner } from "@/features/auth/components/admin/impersonation-banner";
import "./globals.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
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
    <html lang="en" className="dark">
      <body className={`${inter.variable} antialiased`}>
        <NuqsAdapter>
          <ImpersonationBanner />
          {children}
          <Toaster />
        </NuqsAdapter>
      </body>
    </html>
  );
}
