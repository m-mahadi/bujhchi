import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Bujhchi",
  description: "Teacher-led AI assessment for O/A-Level batches",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
