import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pipkeep — Your recommendation library",
  description: "Keep recommendations from your people, with the original note close by.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
