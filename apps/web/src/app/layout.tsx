import type { Metadata } from "next";

import "./globals.css";
import "./teacher.css";
import "./landing.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://bujhchi.com"),
  title: {
    default: "Bujhchi | Fast rubric grading for O/A-Level teachers",
    template: "%s | Bujhchi",
  },
  description:
    "Grade handwritten O/A-Level assignments one question at a time with reusable mark-scheme rubrics, then see exactly what each batch needs retaught.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Bujhchi | Fast rubric grading for O/A-Level teachers",
    description:
      "Grade handwritten CIE and Edexcel assignments with reusable mark-scheme rubrics. Publish feedback and see class weaknesses for every batch.",
    url: "https://bujhchi.com",
    siteName: "Bujhchi",
    locale: "en_GB",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
