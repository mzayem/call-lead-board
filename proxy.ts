import { auth } from "@/lib/auth/server";

// Everything requires a Neon Auth session except the carrier-facing pages and machine endpoints.
export default auth.middleware({
  loginUrl: "/auth/sign-in",
  publicRoutes: [
    "/offer",
    "/sign",
    "/api/public",
    "/api/cron",
    "/manifest.webmanifest",
    "/icon.svg",
    "/apple-icon.png",
    "/icons",
    "/splash",
  ],
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
