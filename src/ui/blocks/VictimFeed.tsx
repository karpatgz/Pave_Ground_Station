import type { AppModel } from "../../types";
import { ConfidencePill } from "../atoms/ConfidencePill";
import clsx from "clsx";
import { User, Clock, MapPin, Radio, AlertCircle } from "lucide-react";

export function VictimFeed({ model }: { model: AppModel }) {
  const items = model.victims.slice().sort((a, b) => b.detectedAt.getTime() - a.detectedAt.getTime());
  
  return (
    <div className="h-full flex flex-col">
      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
          <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-300 mb-3 animate-pulse">
             <Radio size={20} />
          </div>
          <div className="text-xs font-bold text-slate-700 uppercase tracking-wide">Scanning Area</div>
          <div className="text-[10px] text-slate-400 mt-1 max-w-[160px] leading-relaxed">
            Awaiting visual confirmation from aerial units...
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto scrollbar-none pb-8 px-6">
          <div className="flex flex-col gap-3">
            {items.map((v) => (
              <div
                key={v.victimId}
                data-testid={
                  v.trackId !== undefined ? `victim-row-${v.trackId}` : `victim-row-${v.victimId}`
                }
                className="group relative bg-white/50 hover:bg-white border border-white/60 hover:border-white shadow-sm hover:shadow-md rounded-2xl p-4 transition-all duration-200 cursor-pointer backdrop-blur-sm"
              >
                <div className="flex items-start justify-between gap-4">
                   <div className="flex gap-3">
                      {/* Status Dot */}
                      <div className={clsx(
                        "mt-1.5 w-2 h-2 rounded-full shrink-0 shadow-sm",
                        v.status === "CONFIRMED" ? "bg-blue-500 shadow-blue-500/40" :
                        v.status === "RESCUED" ? "bg-emerald-500 shadow-emerald-500/40" :
                        v.isNewPrediction ? "bg-orange-500 shadow-orange-500/40" : "bg-green-500 shadow-green-500/40"
                      )} />
                      
                      <div>
                         <div className="flex items-center gap-2 mb-1">
                            <span className="font-bold text-sm text-slate-800 leading-none">
                               {v.trackId !== undefined ? `Track #${v.trackId}` : `Detection #${v.victimId.slice(-4)}`}
                            </span>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-md">
                               {v.status}
                            </span>
                         </div>
                         
                         <div className="flex flex-col gap-0.5 text-[11px] text-slate-500 font-mono font-medium">
                            <span className="flex items-center gap-1.5">
                               <Clock size={10} className="text-slate-400" />
                               {v.detectedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                            </span>
                            <span className="flex items-center gap-1.5">
                               <MapPin size={10} className="text-slate-400" />
                               {v.lat.toFixed(6)}, {v.lon.toFixed(6)}
                            </span>
                         </div>
                      </div>
                   </div>
                   
                   <div className="shrink-0 flex flex-col items-end gap-2">
                      <ConfidencePill value={v.confidence} />
                   </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
