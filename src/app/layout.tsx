import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource/noto-sans-devanagari/400.css";
import "@fontsource/noto-sans-devanagari/500.css";
import "@fontsource/noto-sans-devanagari/600.css";
import "@fontsource/noto-sans-devanagari/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Sunil Store Manager",
    template: "%s · Sunil Store Manager",
  },
  description:
    "Sunil Provision Store, Jhansi — products, customers, customer-specific rates and daily operations in one simple app.",
  applicationName: "Sunil Store Manager",
};

export const viewport: Viewport = {
  themeColor: "#0b4d3a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
