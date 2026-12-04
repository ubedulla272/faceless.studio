import Link from "next/link";
import { Play, Clock } from "lucide-react";
import { Badge } from "./ui";

export function VideoCard({
  video,
  href,
  compact,
}: {
  video: {
    id: string;
    title: string;
    thumbPath?: string | null;
    durationSec: number;
    status: string;
    createdAt: Date | string;
    channel?: { name: string } | null;
  };
  href?: string;
  compact?: boolean;
}) {
  const statusTone = video.status === "ready" ? "good" : video.status === "rendering" ? "info" : video.status === "failed" ? "bad" : "neutral";
  return (
    <Link
      href={href || `/app/videos/${video.id}`}
      className="group relative overflow-hidden rounded-xl border border-[#20242e] bg-[#0c0e13] transition hover:border-white/20"
    >
      <div className="relative aspect-[9/16] w-full overflow-hidden bg-[#0a0c10]">
        {video.thumbPath ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={video.thumbPath}
            alt={video.title}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-white/15">
            <Play size={28} />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
        <div className="absolute left-2 top-2 flex gap-1">
          <Badge tone={statusTone as "good"}>{video.status}</Badge>
        </div>
        <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[10.5px] text-white/80">
          <Clock size={10} /> {Math.round(video.durationSec)}s
        </div>
        {!compact && (
          <div className="absolute inset-x-0 bottom-0 p-3">
            <p className="line-clamp-2 text-[12.5px] font-medium leading-snug text-white">{video.title}</p>
            <p className="mt-0.5 truncate text-[10.5px] text-white/45">{video.channel?.name}</p>
          </div>
        )}
      </div>
      {compact && (
        <div className="p-2.5">
          <p className="line-clamp-2 text-[12px] font-medium leading-snug">{video.title}</p>
        </div>
      )}
    </Link>
  );
}
