import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Large File Transfer",
  description: "Share large files and project folders with a temporary secure link.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
