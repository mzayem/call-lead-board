import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, verifyToken } from "@/lib/auth";

const PUBLIC = ["/login", "/offer", "/sign", "/api/public", "/api/cron", "/api/login", "/manifest.webmanifest", "/favicon.ico"];

export async function proxy(req: NextRequest) {
  const p = req.nextUrl.pathname;
  if (PUBLIC.some(x => p === x || p.startsWith(x + "/"))) return NextResponse.next();
  if (await verifyToken(req.cookies.get(COOKIE)?.value)) return NextResponse.next();
  if (p.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = req.nextUrl.clone(); url.pathname = "/login"; url.search = "";
  return NextResponse.redirect(url);
}
export const config = { matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|svg|ico|webp)$).*)"] };
