import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import type { Viewport } from "next";
import { PageViewTracker } from "@/src/features/analytics/components/PageViewTracker";
import { CookieConsentProvider } from "@/src/features/cookie-consent/components/CookieConsentProvider";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  manifest: "/manifest.json",
  title: "Gains | Fitness Tracker",
  description: "Track your workouts with Gains",
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <CookieConsentProvider>
          <PageViewTracker />
          {children}
        </CookieConsentProvider>
      </body>
    </html>
  );
}
