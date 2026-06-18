import type { Data } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import "leaflet/dist/leaflet.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const data: Data = {
  title: "PAVE | Ground Station Control",
  description: "Advanced UAV Victim Detection Dashboard",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full w-full">
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} antialiased h-full w-full overflow-hidden`}
      >
        {children}
      </body>
    </html>
  );
}

