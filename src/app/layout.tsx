import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const inter = localFont({
  src: "../../public/fonts/InterVariable.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

const mono = localFont({
  src: "../../public/fonts/JetBrainsMono.woff2",
  variable: "--font-mono-face",
  weight: "100 800",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "MediFlow — Pharmacy Operating System",
    template: "%s · MediFlow",
  },
  description:
    "Billing, batch-level inventory, GST purchases and double-entry accounting for modern Indian pharmacies.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable} h-full`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
