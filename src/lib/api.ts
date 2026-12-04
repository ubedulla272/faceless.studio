import { NextResponse } from "next/server";
import { authenticate, type SessionUser } from "./auth";

export async function requireAuth(req: Request): Promise<SessionUser> {
  const user = await authenticate(req);
  if (!user) throw new HttpError(401, "Not authenticated");
  return user;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function handleError(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  const msg = (e as Error).message || "Something went wrong";
  if (msg === "INSUFFICIENT_CREDITS") return NextResponse.json({ error: "Not enough credits — top up in Settings" }, { status: 402 });
  console.error("[api]", e);
  return NextResponse.json({ error: msg }, { status: 400 });
}

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
