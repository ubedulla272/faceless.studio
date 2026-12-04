"use client";

import { useEffect, useState } from "react";

/** Renders a timestamp in the viewer's own timezone once hydrated. */
export function LocalTime({
  iso,
  mode = "datetime",
  className,
}: {
  iso: string;
  mode?: "datetime" | "time" | "date" | "short";
  className?: string;
}) {
  const opts: Intl.DateTimeFormatOptions =
    mode === "time"
      ? { hour: "numeric", minute: "2-digit" }
      : mode === "date"
        ? { month: "short", day: "numeric" }
        : mode === "short"
          ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
          : { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
  const [text, setText] = useState(() => new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC");
  useEffect(() => {
    setText(new Date(iso).toLocaleString("en-US", opts));
  }, [iso, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <time dateTime={iso} className={className} suppressHydrationWarning>
      {text}
    </time>
  );
}
