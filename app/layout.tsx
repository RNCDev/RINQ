import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../design/system/tokens.css";
import "../design/system/components.css";
import "./app.css";

export const metadata: Metadata = { title: "RINQ", description: "Rink software for operators and guests" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&family=Space+Grotesk:wght@400;500&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
