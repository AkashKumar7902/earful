import type { ReactNode } from "react";

export const metadata = { title: "Earful" };
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
