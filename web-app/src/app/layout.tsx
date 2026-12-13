import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth-provider";
import packageInfo from "../../package.json";
import "./globals.css";

export const metadata: Metadata = {
  title: "RiverLab | AI Poker Dojo",
  description:
    "Review poker hand histories, train tournament decisions, and test strategy against customizable bot fields.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const currentYear = 2026;

  return (
    <html lang="en">
      <body>
        <div className="site-frame">
          <AuthProvider>{children}</AuthProvider>
          <footer className="site-footer">
            <span>&copy; 2025-{currentYear} RiverLab. All rights reserved.</span>
            <span>Version {packageInfo.version}</span>
          </footer>
        </div>
      </body>
    </html>
  );
}
