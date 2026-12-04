import { prisma } from "@/lib/db";
import { requireAuth, handleError, json } from "@/lib/api";
import { addCredits } from "@/lib/credits";
import { APP_URL } from "@/lib/config";
import { PLAN_MAP } from "@/lib/presets";

const PRICE_ENV: Record<string, string> = {
  "creator:monthly": "STRIPE_PRICE_CREATOR_MONTHLY",
  "creator:yearly": "STRIPE_PRICE_CREATOR_YEARLY",
  "studio:monthly": "STRIPE_PRICE_STUDIO_MONTHLY",
  "studio:yearly": "STRIPE_PRICE_STUDIO_YEARLY",
};

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const { plan, interval } = (await req.json()) as { plan?: string; interval?: "monthly" | "yearly" };
    const p = PLAN_MAP[plan || "creator"];
    if (!p || p.key === "free") throw new Error("Choose a paid plan");
    const cadence = interval === "yearly" ? "yearly" : "monthly";
    const amountCents = (cadence === "yearly" ? p.priceYearly : p.priceMonthly) * 100;

    const stripeKey = process.env.STRIPE_SECRET_KEY;
    const priceId = process.env[PRICE_ENV[`${p.key}:${cadence}`]];

    if (stripeKey && priceId) {
      const form = new URLSearchParams();
      form.set("mode", "subscription");
      form.set("line_items[0][price]", priceId);
      form.set("line_items[0][quantity]", "1");
      form.set("success_url", `${APP_URL}/app/settings?upgraded=1`);
      form.set("cancel_url", `${APP_URL}/pricing?cancelled=1`);
      form.set("customer_email", user.email);
      form.set("client_reference_id", user.id);
      form.set("metadata[plan]", p.key);
      form.set("metadata[interval]", cadence);
      const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: { Authorization: `Bearer ${stripeKey}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: form,
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: { message?: string } };
      if (!res.ok || !data.url) throw new Error(data.error?.message || "Stripe checkout failed");
      return json({ url: data.url, provider: "stripe" });
    }

    await prisma.invoice.create({
      data: { userId: user.id, plan: p.key, interval: cadence, amountCents, credits: p.credits, status: "paid", provider: "mock", externalId: `mock_${Date.now()}` },
    });
    await prisma.user.update({ where: { id: user.id }, data: { plan: p.key } });
    const updated = await addCredits(user.id, p.credits, `${p.name} plan — ${cadence} credits`);
    return json({ url: "/app/settings?upgraded=1", provider: "mock", credits: updated.credits });
  } catch (e) {
    return handleError(e);
  }
}
