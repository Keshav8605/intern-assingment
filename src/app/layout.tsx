import "@fontsource-variable/inter";
import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "Prowider — Lead Generation & Automatic Distribution",
  description:
    "Transactional lead generation, deterministic multi-provider distribution, real-time dashboards, and HMAC-verified subscription webhooks.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f7f8fc] font-sans text-slate-900 antialiased">
        <Navbar />
        <main className="mx-auto max-w-[1220px] px-5 py-7 sm:px-8 sm:py-10">{children}</main>
      </body>
    </html>
  );
}
