import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Manrope, Onest, Unbounded } from "next/font/google";

import { PwaInstallPrompt } from "@/components/pwa/pwa-install-prompt";
import { PwaRegistration } from "@/components/pwa/pwa-registration";
import { StructuredData } from "@/components/seo/structured-data";
import {
  defaultOgImage,
  defaultOgImageAlt,
  getSiteUrl,
  indexRobots,
  organizationJsonLd,
} from "@/lib/seo";
import { companyName, siteDescription } from "@/lib/site-config";

import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "cyrillic"],
});

// Шрифт сайта для покупателей («Тёмный орех»).
const onest = Onest({
  variable: "--font-onest",
  subsets: ["latin", "cyrillic"],
});

const unbounded = Unbounded({
  variable: "--font-unbounded",
  subsets: ["latin"],
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500"],
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: `${companyName} | Материалы и сервис для мебельных проектов`,
    template: `%s | ${companyName}`,
  },
  description: siteDescription,
  applicationName: companyName,
  creator: companyName,
  publisher: companyName,
  // canonical задаёт каждая страница сама (createSeoMetadata). Общий
  // canonical "/" здесь делал «Политику» и другие страницы копией главной.
  robots: indexRobots,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  appleWebApp: {
    capable: true,
    title: companyName,
    statusBarStyle: "black",
  },
  openGraph: {
    title: `${companyName} | Материалы и сервис для мебельных проектов`,
    description: siteDescription,
    url: "/",
    siteName: companyName,
    locale: "ru_KG",
    type: "website",
    images: [
      {
        url: defaultOgImage,
        width: 1200,
        height: 630,
        alt: defaultOgImageAlt,
        type: "image/jpeg",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${companyName} | Материалы и сервис для мебельных проектов`,
    description: siteDescription,
    images: [defaultOgImage],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light",
  themeColor: "#171613",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ru"
      className={`${manrope.variable} ${onest.variable} ${unbounded.variable} ${ibmPlexMono.variable} h-full scroll-smooth antialiased`}
    >
      <body className="bg-background text-foreground min-h-full">
        <a href="#main-content" className="skip-link">
          Перейти к основному контенту
        </a>
        <StructuredData data={organizationJsonLd()} />
        {children}
        <PwaInstallPrompt />
        <PwaRegistration />
      </body>
    </html>
  );
}
