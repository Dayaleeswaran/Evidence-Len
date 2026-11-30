import type { Metadata } from "next";
import "./globals.css";
import "./ui.css";

export const metadata: Metadata = {
  title: "EvidenceLens — Trace every claim",
  description: "Inspect research claims, source passages, and the limits of the evidence.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
    >
      <body>{children}</body>
    </html>
  );
}
