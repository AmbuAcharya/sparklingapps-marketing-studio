import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sparkling Apps // Autonomous Marketing Command",
  description: "Autonomous AI agent & subagent marketing orchestration HUD for Sparkling Apps"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen font-sans antialiased selection:bg-cyan-500/30 selection:text-cyan-100">
        {children}
      </body>
    </html>
  );
}
