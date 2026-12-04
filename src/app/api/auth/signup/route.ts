import { NextResponse } from "next/server";
import { z } from "zod";
import { signup } from "@/lib/auth";

const schema = z.object({
  name: z.string().min(1).max(60).optional(),
  email: z.string().email(),
  password: z.string().min(8, "Password needs at least 8 characters"),
});

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }
  try {
    const user = await signup(parsed.data.email, parsed.data.password, parsed.data.name || "");
    return NextResponse.json({ ok: true, user: { id: user.id, email: user.email } });
  } catch (e) {
    const msg = (e as Error).message === "EMAIL_TAKEN" ? "That email already has an account" : "Could not create account";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
