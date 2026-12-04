import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";

const schema = z.object({
  channelId: z.string(),
  name: z.string().default("Default schedule"),
  daysOfWeek: z.array(z.number().min(0).max(6)).min(1),
  times: z.array(z.string().regex(/^\d{1,2}:\d{2}$/)).min(1),
  timezone: z.string().default("America/New_York"),
  platforms: z.array(z.string()).min(1),
  requireApproval: z.boolean().default(true),
});

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const schedules = await prisma.schedule.findMany({ where: { userId: user.id }, include: { channel: { select: { name: true } } } });
    return json({ schedules });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const b = schema.parse(await req.json());
    await prisma.channel.findFirstOrThrow({ where: { id: b.channelId, userId: user.id } });
    const schedule = await prisma.schedule.create({
      data: {
        userId: user.id,
        channelId: b.channelId,
        name: b.name,
        daysOfWeek: b.daysOfWeek.sort().join(","),
        timesUtc: [...b.times].sort().join(","),
        timezone: b.timezone,
        platforms: b.platforms.join(","),
        requireApproval: b.requireApproval,
      },
    });
    await prisma.channel.update({ where: { id: b.channelId }, data: { platforms: b.platforms.join(",") } });
    return json({ schedule }, 201);
  } catch (e) {
    return handleError(e);
  }
}
