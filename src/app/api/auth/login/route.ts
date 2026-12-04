import { NextResponse } from "next/server";
import { login } from "@/lib/auth";

export async function POST(req: Request) {
  const { email, password } = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  if (!email || !password) return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
  try {
    await login(email, password);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Wrong email or password" }, { status: 401 });
  }
}
