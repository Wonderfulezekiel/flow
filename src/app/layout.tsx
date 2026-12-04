import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  style: ["normal"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
  adjustFontFallback: true,
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#000000",
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: "FLOW Community | Where Africa's next generation of builders is made",
  description:
    "A talent development and entrepreneurship community building Africa's next generation of founders, innovators, and problem solvers.",
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "FLOW Community | Where Africa's next generation of builders is made",
    description:
      "An environment built to sharpen entrepreneurship, technology, leadership, creativity, and execution across Africa.",
    type: "website",
    locale: "en_US",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "FLOW Community: Where Africa's next generation of builders is made",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "FLOW Community | Where Africa's next generation of builders is made",
    description:
      "Enter your email to join ambitious young Africans building real products and enduring companies.",
    images: ["/og.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${archivo.variable} antialiased`}>
      <body className="min-h-dvh bg-[#000000] text-[#FFFFFF] font-sans selection:bg-[#FFFFFF] selection:text-[#000000]">
        <a
          href="#main-content"
          className="visually-hidden fixed left-4 top-4 z-[100] rounded-full border border-[#FFFFFF] bg-[#000000] px-4 py-2 text-sm font-semibold text-[#FFFFFF]"
        >
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
