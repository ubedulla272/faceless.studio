import { prisma } from "./db";

export class InsufficientCredits extends Error {
  constructor(
    public needed: number,
    public balance: number,
  ) {
    super("INSUFFICIENT_CREDITS");
  }
}

/** Charges atomically; throws when the balance is too low. */
export async function charge(userId: string, amount: number, reason: string) {
  if (amount <= 0) return prisma.user.findUniqueOrThrow({ where: { id: userId } });
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.credits < amount) throw new InsufficientCredits(amount, user.credits);
    const balance = user.credits - amount;
    await tx.user.update({ where: { id: userId }, data: { credits: balance } });
    await tx.creditTransaction.create({ data: { userId, delta: -amount, reason, balanceAfter: balance } });
    return { ...user, credits: balance };
  });
}

export async function addCredits(userId: string, amount: number, reason: string) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    const balance = user.credits + amount;
    await tx.user.update({ where: { id: userId }, data: { credits: balance } });
    await tx.creditTransaction.create({ data: { userId, delta: amount, reason, balanceAfter: balance } });
    return { ...user, credits: balance };
  });
}
