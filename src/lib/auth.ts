import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { prisma } from "./db";
import { JWT_SECRET, SESSION_COOKIE } from "./config";

const secret = new TextEncoder().encode(JWT_SECRET);
const MAX_AGE = 60 * 60 * 24 * 30;

export type SessionUser = { id: string; email: string; name: string; plan: string; credits: number };

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10);
}
export async function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

export async function createSession(userId: string) {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
  return token;
}

export async function destroySession() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return userFromToken(token);
}

export async function userFromToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, secret);
    const id = payload.sub;
    if (!id) return null;
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, plan: true, credits: true },
    });
    return user;
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/* ------------------------------------------------------------------ API keys */

export function newApiKey() {
  const raw = `fl_live_${crypto.randomBytes(24).toString("base64url")}`;
  return { raw, prefix: raw.slice(0, 14), hash: sha256(raw) };
}

export function sha256(s: string) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

/** Supports `Authorization: Bearer <api key>` and the session cookie. */
export async function authenticate(req: Request): Promise<SessionUser | null> {
  const header = req.headers.get("authorization") || "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (bearer) {
    const key = await prisma.apiKey.findUnique({ where: { keyHash: sha256(bearer) } });
    if (!key) return null;
    await prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
    return prisma.user.findUnique({
      where: { id: key.userId },
      select: { id: true, email: true, name: true, plan: true, credits: true },
    });
  }
  return getSessionUser();
}

export async function signup(email: string, password: string, name: string) {
  const exists = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (exists) throw new Error("EMAIL_TAKEN");
  const user = await prisma.user.create({
    data: {
      email: email.toLowerCase(),
      name: name || email.split("@")[0],
      passwordHash: await hashPassword(password),
      plan: "free",
      credits: 50,
      creditLedger: { create: { delta: 50, reason: "Welcome credits", balanceAfter: 50 } },
    },
  });
  await createSession(user.id);
  return user;
}

export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) throw new Error("BAD_CREDENTIALS");
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) throw new Error("BAD_CREDENTIALS");
  await createSession(user.id);
  return user;
}
