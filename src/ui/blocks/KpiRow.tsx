import type { AppModel } from "../../types";
import { Card } from "../atoms/Card";
import { Activity, Signal, Users, CheckCircle, AlertCircle, TrendingUp } from "lucide-react";
import clsx from "clsx";

function pct(x: number) {
  return `${Math.round(x * 100)}%`;
}

type Props = {
  model: AppModel;
  variant?: "default" | "compact";
};

export function KpiRow({ model, variant = "default" }: Props) {
  const k = model.kpis;

  if (variant === "compact") {
    return (
      <div className="flex items-center justify-between px-4 md:px-6 py-4 select-none flex-wrap gap-y-4">
        <div className="flex flex-col items-center min-w-[2.5rem] md:min-w-[3rem]">
           <div className="text-[8px] md:text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-1">Detected</div>
           <div className="text-lg md:text-xl font-bold text-slate-800 font-mono leading-none">{k.victimsDetected}</div>
        </div>

        <div className="w-px h-8 bg-slate-200/60 hidden sm:block" />

        <div className="flex flex-col items-center min-w-[2.5rem] md:min-w-[3rem]">
           <div className="text-[8px] md:text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-1">Confirmed</div>
           <div className="text-lg md:text-xl font-bold text-blue-600 font-mono leading-none">{k.victimsConfirmed}</div>
        </div>

        <div className="w-px h-8 bg-slate-200/60 hidden sm:block" />

        <div className="flex flex-col items-center min-w-[2.5rem] md:min-w-[3rem]">
           <div className="text-[8px] md:text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-1">Rescued</div>
           <div className="text-lg md:text-xl font-bold text-emerald-600 font-mono leading-none">{k.victimsRescued}</div>
        </div>

        <div className="w-px h-8 bg-slate-200/60 hidden sm:block" />

        <div className="flex flex-col items-center min-w-[2.5rem] md:min-w-[3rem]">
           <div className="text-[8px] md:text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-1">Signal</div>
           <div className="flex items-center gap-1.5">
             <div className={clsx("w-1.5 md:w-2 h-1.5 md:h-2 rounded-full", k.linkQuality > 0.8 ? "bg-emerald-500" : "bg-amber-500")} />
             <div className="text-lg md:text-xl font-bold text-slate-800 font-mono leading-none">{pct(k.linkQuality)}</div>
           </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
      <Card className="p-5 flex flex-col justify-between group cursor-default">
        <div className="flex justify-between items-start">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Detections</div>
            <Activity size={16} className="text-orange-500" />
        </div>
        <div>
           <div className="mt-3 text-3xl font-bold text-slate-900 font-mono tracking-tighter">{k.victimsDetected}</div>
        </div>
      </Card>

      <Card className="p-5 flex flex-col justify-between group cursor-default">
        <div className="flex justify-between items-start">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Confirmed</div>
            <Users size={16} className="text-blue-500" />
        </div>
        <div>
           <div className="mt-3 text-3xl font-bold text-slate-900 font-mono tracking-tighter">{k.victimsConfirmed}</div>
        </div>
      </Card>

      <Card className="p-5 flex flex-col justify-between group cursor-default">
        <div className="flex justify-between items-start">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Rescued</div>
            <CheckCircle size={16} className="text-emerald-500" />
        </div>
        <div>
           <div className="mt-3 text-3xl font-bold text-slate-900 font-mono tracking-tighter">{k.victimsRescued}</div>
        </div>
      </Card>

      <Card className="p-5 flex flex-col justify-between group cursor-default">
        <div className="flex justify-between items-start">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Confidence</div>
            <TrendingUp size={16} className="text-slate-400" />
        </div>
        <div>
           <div className="mt-3 text-3xl font-bold text-slate-900 font-mono tracking-tighter">{pct(k.avgConfidence)}</div>
        </div>
      </Card>

      <Card className="p-5 flex flex-col justify-between group cursor-default">
        <div className="flex justify-between items-start">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Signal Link</div>
            <Signal size={16} className={k.linkQuality > 0.8 ? "text-emerald-500" : "text-amber-500"} />
        </div>
        <div>
           <div className="mt-3 text-3xl font-bold text-slate-900 font-mono tracking-tighter">{pct(k.linkQuality)}</div>
        </div>
      </Card>
    </div>
  );
}
