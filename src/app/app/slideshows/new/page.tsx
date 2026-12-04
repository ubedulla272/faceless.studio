import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { SlideshowBuilder } from "@/components/slideshow-builder";

export const dynamic = "force-dynamic";

export default async function NewSlideshowPage() {
  const user = await requireUser();
  const channels = await prisma.channel.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } });

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <Link href="/app/slideshows" className="mb-5 inline-flex items-center gap-1 text-[12.5px] text-white/40 hover:text-white">
        <ChevronLeft size={14} /> Slideshows
      </Link>
      <div className="mb-6">
        <h1 className="text-[26px] font-semibold tracking-tight">Slideshow studio</h1>
        <p className="mt-1 text-[13px] text-white/40">Text + images in, a narrated 1080×1920 carousel out.</p>
      </div>
      {channels.length ? (
        <SlideshowBuilder channels={channels} />
      ) : (
        <div className="panel p-10 text-center">
          <p className="text-[13px] text-white/50">Create a channel first — slideshows inherit its voice and caption style.</p>
          <Link href="/app/channels/new" className="mt-3 inline-block text-[12.5px] text-[#c8f751] hover:underline">Create a channel →</Link>
        </div>
      )}
    </div>
  );
}
