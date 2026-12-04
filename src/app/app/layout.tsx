import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/app-shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const pendingCount = await prisma.post.count({ where: { userId: user.id, status: "needs_approval" } });

  return (
    <AppShell user={user} pendingCount={pendingCount}>
      {children}
    </AppShell>
  );
}
