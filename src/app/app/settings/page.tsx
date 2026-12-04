import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { SettingsPanels } from "@/components/settings-panels";
import { providerStatus } from "@/lib/config";
import { LLM_PROVIDERS } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  const [keys, invoices] = await Promise.all([
    prisma.apiKey.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
    prisma.invoice.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 6 }),
  ]);
  const status = providerStatus();
  const llm = LLM_PROVIDERS()[0];

  const providers = [
    {
      label: "Script writer",
      value: status.llm.label,
      live: status.llm.live,
      env: "GROQ_API_KEY / GEMINI_API_KEY / OPENROUTER_API_KEY",
      where: llm ? "" : "console.groq.com/keys · aistudio.google.com/apikey",
    },
    { label: "Voiceover", value: "Edge neural TTS (free, no key)", live: true, env: "EDGE_TTS_PYTHON", where: "pip install edge-tts" },
    {
      label: "B-roll",
      value: status.broll.provider === "bundled" ? "Bundled CC0 plates" : status.broll.provider,
      live: status.broll.live,
      env: "PEXELS_API_KEY / PIXABAY_API_KEY",
      where: "pexels.com/api · pixabay.com/api/docs",
    },
    { label: "Renderer", value: "FFmpeg 6.x · libass · libx264", live: true, env: "system binary" },
    {
      label: "Billing",
      value: status.billing.live ? "Stripe test mode" : "Mock payments",
      live: status.billing.live,
      env: "STRIPE_SECRET_KEY + STRIPE_PRICE_*",
      where: "dashboard.stripe.com/test/apikeys",
    },
    { label: "Publishing", value: `${status.publishing.filter((p) => p.live).length}/7 platforms configured`, live: true, env: "see .env.example" },
  ];

  return (
    <div className="mx-auto max-w-4xl px-5 py-8">
      <div className="mb-6">
        <h1 className="text-[26px] font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-[13px] text-white/40">
          {user.name} · {user.email}
        </p>
      </div>
      <SettingsPanels
        plan={user.plan}
        credits={user.credits}
        keys={keys.map((k) => ({ id: k.id, name: k.name, prefix: k.prefix, createdAt: k.createdAt.toISOString(), lastUsedAt: k.lastUsedAt?.toISOString() || null }))}
        invoices={invoices.map((i) => ({
          id: i.id,
          plan: i.plan,
          interval: i.interval,
          amountCents: i.amountCents,
          status: i.status,
          provider: i.provider,
          createdAt: i.createdAt.toISOString(),
        }))}
        providers={providers}
      />
    </div>
  );
}
