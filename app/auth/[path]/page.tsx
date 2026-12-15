"use client";
import { Logo } from "@/components/app/logo";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function AuthPage({ params }: { params: Promise<{ path: string }> }) {
  const { path } = use(params);
  const signUp = path === "sign-up";
  const router = useRouter();
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const r = signUp
        ? await authClient.signUp.email({ email, password, name: name || email.split("@")[0] })
        : await authClient.signIn.email({ email, password });
      if (r.error) { setErr(r.error.message || (signUp ? "Could not sign up" : "Invalid email or password")); return; }
      if (name) { try { const s = JSON.parse(localStorage.getItem("dd:settings") || "{}"); if (!s.userName) localStorage.setItem("dd:settings", JSON.stringify({ ...s, userName: name })); } catch {} }
      router.replace("/dashboard"); router.refresh();
    } catch (x) { setErr(x instanceof Error ? x.message : "Something went wrong"); }
    finally { setBusy(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-6">
        <div><Logo className="text-xl" /><p className="text-sm text-muted-foreground">{signUp ? "Create your account" : "Sign in to your account"}</p></div>
        {signUp && <label className="block space-y-1 text-sm">Your name<Input value={name} onChange={e => setName(e.target.value)} autoComplete="name" required /></label>}
        <label className="block space-y-1 text-sm">Email<Input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required /></label>
        <label className="block space-y-1 text-sm">Password<Input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={signUp ? "new-password" : "current-password"} minLength={8} required /></label>
        {err && <p role="alert" className="text-sm text-red-500">{err}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? "Please wait…" : signUp ? "Sign up" : "Sign in"}</Button>
        <p className="text-center text-sm text-muted-foreground">{signUp ? <>Have an account? <Link className="text-primary underline" href="/auth/sign-in">Sign in</Link></> : <>New here? <Link className="text-primary underline" href="/auth/sign-up">Create an account</Link></>}</p>
      </form>
    </main>
  );
}
