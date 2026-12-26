import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { ThemeProvider } from "@/components/theme-provider";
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
};
export const viewport: Viewport = { themeColor: "#f97316" };

const themeScript = `try{var s=JSON.parse(localStorage.getItem('dd:settings')||'{}');var c=document.documentElement.classList;if(s.theme==='cream'){c.add('cream');c.remove('dark')}else{c.add('dark');c.remove('cream')}}catch(e){}`;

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
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          disableTransitionOnChange
        >
          <NextTopLoader color="#F54A00" showSpinner={false} />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
