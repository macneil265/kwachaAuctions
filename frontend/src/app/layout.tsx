import type { Metadata } from "next";
import { Arimo, DM_Sans, Montserrat } from "next/font/google";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import "./globals.css";
import { cn } from "@/lib/utils";

const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", weight: ["400", "500", "600", "700"] });
const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat", weight: ["500", "600", "700", "800"] });
const arimo = Arimo({ subsets: ["latin"], variable: "--font-arimo", weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "KwachaAuctions",
  description: "Malawi-focused online auction marketplace",
};

const themeInitScript = `
(function () {
  try {
    var key = 'kwacha-theme';
    var stored = localStorage.getItem(key);
    var resolved = stored === 'dark' ? 'dark' : 'light';
    var root = document.documentElement;
    if (resolved === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={cn("font-sans", dmSans.variable, montserrat.variable, arimo.variable)}>
      <body suppressHydrationWarning className="antialiased">
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <div className="min-h-screen">
          <SiteHeader />
          <main>{children}</main>
          <SiteFooter />
        </div>
      </body>
    </html>
  );
}
