import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = { title: "Prowider", description: "Lead generation and automatic distribution" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav>
          <strong>Prowider</strong>
          <Link href="/request-service">Request a service</Link>
          <Link href="/dashboard">Provider dashboard</Link>
          <Link href="/test-tools">Test tools</Link>
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}
