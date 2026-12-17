import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "New U Life Back Office", template: "%s · New U Life" },
  description: "Distributor back office prototype — commissions, orders, organization and rewards.",
  icons: { icon: "/assets/newulife-logomark-plain.svg" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FFFFFF" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light">
      <body>{children}</body>
    </html>
  );
}
