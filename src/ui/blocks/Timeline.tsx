import type { SimEvent } from "../../types";
import { Clock, AlertCircle, History, CheckCircle, AlertTriangle, Info, User } from "lucide-react";
import clsx from "clsx";

type Props = {
  events: SimEvent[];
};

const severityStyles = {
  info: {
    bg: "bg-slate-100",
    border: "border-slate-200",
    icon: "text-slate-500",
    text: "text-slate-700",
  },
  success: {
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    icon: "text-emerald-500",
    text: "text-emerald-700",
  },
  warning: {
    bg: "bg-amber-50",
    border: "border-amber-200",
    icon: "text-amber-500",
    text: "text-amber-700",
  },
  error: {
    bg: "bg-red-50",
    border: "border-red-200",
    icon: "text-red-500",
    text: "text-red-700",
  },
};

const eventTypeIcons = {
  mission: Clock,
  detection: User,
  system: Info,
  error: AlertCircle,
};

function formatTime(ts: number): string {
  return new Date(ts * 1000).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

export function Timeline({ events }: Props) {
  // Sort events by timestamp descending (newest first)
  const sortedEvents = [...events].sort((a, b) => b.ts - a.ts);

  if (sortedEvents.length === 0) {
    return (
      <div className="h-full flex flex-col">
        <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
          <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-300 mb-3">
            <History size={20} />
          </div>
          <div className="text-xs font-bold text-slate-700 uppercase tracking-wide">Mission Log</div>
          <div className="text-[10px] text-slate-400 mt-1 max-w-[160px] leading-relaxed">
            Start a mission to see events here
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col px-4 pb-4">
      <div className="space-y-3">
        {sortedEvents.map((event, index) => {
          const styles = severityStyles[event.severity];
          const IconComponent = eventTypeIcons[event.eventType] || Info;

          return (
            <div
              key={`${event.ts}-${index}`}
              className={clsx(
                "p-4 rounded-2xl border transition-all duration-200",
                styles.bg,
                styles.border,
                "hover:shadow-md"
              )}
            >
              <div className="flex items-start gap-3">
                {/* Icon */}
                <div className={clsx(
                  "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
                  "bg-white/60 border border-white/80 shadow-sm",
                  styles.icon
                )}>
                  <IconComponent size={16} />
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className={clsx("font-bold text-sm", styles.text)}>
                      {event.title}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {formatTime(event.ts)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {event.description}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
