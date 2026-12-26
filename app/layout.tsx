import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { SPLASH } from "@/lib/splash";
import NextTopLoader from "nextjs-toploader";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Dispatch Desk",
  description: "Carriers outreach CRM for truck dispatchers",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Dispatch Desk", startupImage: SPLASH },
};
// viewportFit lets the app use the whole iPhone screen; the shell pads for the notch and home bar
export const viewport: Viewport = { themeColor: "#0e1016", viewportFit: "cover" };

// "cream" is the old name of the light theme
const themeScript = `try{var t=JSON.parse(localStorage.getItem('dd:settings')||'{}').theme;document.documentElement.classList.toggle('dark',t!=='light'&&t!=='cream')}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "h-full",
        "dark",
        "antialiased",
        geistSans.variable,
        geistMono.variable,
        "font-sans",
        inter.variable,
      )}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <NextTopLoader color="var(--primary)" showSpinner={false} />
        {children}
      </body>
    </html>
  );
}
