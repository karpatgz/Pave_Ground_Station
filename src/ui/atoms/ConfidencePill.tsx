import clsx from "clsx";

function tone(confidence: number) {
  if (confidence >= 0.9) return "good";
  if (confidence >= 0.8) return "warn";
  return "bad";
}

export function ConfidencePill({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const t = tone(value);
  
  return (
    <span className={clsx(
      "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border font-mono tracking-tight shadow-sm",
      t === "good" ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 shadow-emerald-900/10" :
      t === "warn" ? "bg-amber-500/10 text-amber-600 border-amber-500/20 shadow-amber-900/10" :
      "bg-rose-500/10 text-rose-600 border-rose-500/20 shadow-rose-900/10"
    )}>
      {pct}%
      <span className={clsx(
        "w-1.5 h-1.5 rounded-full animate-pulse",
        t === "good" ? "bg-emerald-500" :
        t === "warn" ? "bg-amber-500" :
        "bg-rose-500"
      )} />
    </span>
  );
}

