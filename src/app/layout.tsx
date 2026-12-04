import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "faceless.studio — AI faceless video, self-hosted",
  description:
    "Research a niche, write the script, voice it, caption it, edit it and auto-post it to 7 platforms. Zero paid APIs: run the whole pipeline on free and open source services.",
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased grain">{children}</body>
    </html>
  );
}
