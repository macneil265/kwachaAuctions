import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Arimo, DM_Sans, Montserrat } from "next/font/google";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { AppToaster } from "@/components/ui/app-toaster";
import "./globals.css";
import { cn } from "@/lib/utils";

const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", weight: ["400", "500", "600", "700"] });
const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat", weight: ["500", "600", "700", "800"] });
const arimo = Arimo({ subsets: ["latin"], variable: "--font-arimo", weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "KwachaAuctions",
  description: "Malawi-focused online auction marketplace",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const themeCookieStore = await cookies();
  const theme = themeCookieStore.get("kwacha-theme")?.value === "dark" ? "dark" : "light";

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("font-sans", dmSans.variable, montserrat.variable, arimo.variable, theme === "dark" ? "dark" : undefined)}
      style={{ colorScheme: theme }}
    >
      <body suppressHydrationWarning className="antialiased">
        <div className="min-h-screen">
          <SiteHeader />
          <main>{children}</main>
          <SiteFooter />
        </div>
        <AppToaster />
      </body>
    </html>
  );
}
