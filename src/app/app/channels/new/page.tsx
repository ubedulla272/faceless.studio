import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ChannelWizard } from "@/components/channel-wizard";

export default function NewChannelPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <Link href="/app/channels" className="mb-5 inline-flex items-center gap-1 text-[12.5px] text-white/40 hover:text-white">
        <ChevronLeft size={14} /> Channels
      </Link>
      <div className="mb-8">
        <h1 className="text-[26px] font-semibold tracking-tight">New channel</h1>
        <p className="mt-1 text-[13px] text-white/40">One-time setup. Everything after this is generated.</p>
      </div>
      <ChannelWizard />
    </div>
  );
}
