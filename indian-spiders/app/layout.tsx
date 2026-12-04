import type { Metadata } from "next";
import { Darker_Grotesque, Karla } from "next/font/google";
import { Shell } from "@/shared/ui/Shell";
import "./globals.css";

const display = Darker_Grotesque({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const body = Karla({ subsets: ["latin"], variable: "--font-body", display: "swap" });

const SITE_TITLE = "Arachnida Indica — Spiders of India in Real-Time 3D";
const SITE_DESCRIPTION =
  "Six iconic spiders of the Indian subcontinent—from the Gooty Sapphire Tarantula to the Wayanad Jewel Jumper and Kans Sorting-Hat Spider—simulated in real-time 3D on WebGPU.";
const DEFAULT_OG_IMAGE = "/3d/indian-spiders/posters/01-metallica.jpg";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.piyushbodaa.com"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  alternates: {
    canonical: "/3d/indian-spiders"
  },
  icons: {
    icon: [
      { url: "https://www.piyushbodaa.com/favicon.ico", sizes: "32x32" },
      { url: "https://www.piyushbodaa.com/assets/favicon.svg", type: "image/svg+xml" }
    ],
    apple: [{ url: "https://www.piyushbodaa.com/assets/apple-touch-icon.png" }]
  },
  openGraph: {
    type: "website",
    siteName: "Piyush Bodaa",
    locale: "en_IN",
    url: "/3d/indian-spiders",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [{ url: DEFAULT_OG_IMAGE, alt: SITE_TITLE }]
  },
  twitter: {
    card: "summary_large_image",
    creator: "@piyushbodaa",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE]
  }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <div className="cv-root">
          <Shell>{children}</Shell>
        </div>
      </body>
    </html>
  );
}
