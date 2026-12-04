import { NextResponse } from "next/server";
import { authenticate } from "@/lib/auth";

export async function v1Auth(req: Request) {
  const user = await authenticate(req);
  if (!user) {
    return {
      user: null,
      error: NextResponse.json(
        { error: { code: "unauthorized", message: "Provide Authorization: Bearer <api key> or a session cookie" } },
        { status: 401 },
      ),
    };
  }
  return { user, error: null };
}

export const ok = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const fail = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status });
