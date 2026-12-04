import Link from "next/link";
import { Clapperboard } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { PricingTable } from "@/components/pricing-table";

export const metadata = { title: "Pricing — faceless.studio" };

export default async function PricingPage() {
  const user = await getSessionUser();
  return (
    <div className="min-h-screen">
      <header className="border-b border-white/5">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2.5 text-[15px] font-semibold">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#c8f751] text-[#07080b]">
              <Clapperboard size={17} strokeWidth={2.4} />
            </span>
            faceless.studio
          </Link>
          <div className="flex items-center gap-3 text-[13px]">
            <Link href={user ? "/app" : "/login"} className="text-white/60 hover:text-white">
              {user ? "Dashboard" : "Log in"}
            </Link>
            <Link href={user ? "/app" : "/signup"} className="rounded-xl bg-[#c8f751] px-4 py-2 font-medium text-[#07080b]">
              {user ? "Open studio" : "Start free"}
            </Link>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-5 py-16">
        <div className="mb-12 text-center">
          <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c8f751]">Pricing</div>
          <h1 className="text-[38px] font-semibold tracking-tight md:text-[46px]">One channel or fifty, the unit is a render.</h1>
          <p className="mx-auto mt-4 max-w-xl text-[14.5px] leading-relaxed text-white/45">
            Credits cover voice, B-roll, captions and encoding. Failed renders are refunded. Cancel any time — the whole stack is yours to self-host anyway.
          </p>
        </div>
        <PricingTable signedIn={Boolean(user)} />
      </div>
    </div>
  );
}
