import type { Metadata, Viewport } from "next";
import "./globals.css";
import { FieldHintEnhancer } from "@/components/field-hint-enhancer";
import { getPublicAppSettings } from "@/lib/app-settings";
import { PwaRegister } from "@/components/pwa-register";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1B2332",
};

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getPublicAppSettings();
  return {
    title: settings.app_name,
    description: "Construction project management, cost tracking, and billing.",
    manifest: "/manifest.webmanifest",
    applicationName: settings.app_name,
    icons: {
      icon: [{ url: "/favicon.png", sizes: "64x64", type: "image/png" }],
      apple: [
        { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      ],
    },
    appleWebApp: {
      title: settings.app_name,
      capable: true,
      statusBarStyle: "default",
    },
    other: {
      "mobile-web-app-capable": "yes",
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="theme-future">
        <PwaRegister />
        <FieldHintEnhancer />
        {children}
      </body>
    </html>
  );
}
