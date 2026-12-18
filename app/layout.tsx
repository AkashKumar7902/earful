import type { ReactNode } from "react";

const about = "Someone sent you a long voice note. Earful lifts out the few seconds that need something from you, in their own voice, and you answer each with a thumb.";
export const metadata = { title: "Earful", description: about, openGraph: { title: "Earful", description: about, type: "website" } };
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#c9c5bd" };

export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preload" href="/fonts/SpecialGothic%5Bwdth%2Cwght%5D.ttf" as="font" type="font/ttf" crossOrigin="" />
        <link rel="preload" href="/fonts/Besley-Italic%5Bwght%5D.ttf" as="font" type="font/ttf" crossOrigin="" />
      </head>
      <body>{children}</body>
    </html>
  );
}
