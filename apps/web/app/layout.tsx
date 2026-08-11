import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hytrax GTM",
  description:
    "Evidence-grounded company intelligence and outreach orchestration.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
