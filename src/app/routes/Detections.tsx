import type { AppModel } from "../../types";
import { Card } from "../../ui/atoms/Card";
import { ConfidencePill } from "../../ui/atoms/ConfidencePill";
import { Activity, Search, AlertCircle } from "lucide-react";

export function Detections({ model }: { model: AppModel }) {
  // Filter to show only real WebSocket detections (victim IDs starting with "sim-")
  const realDetections = model.victims.filter((v) => v.victimId.startsWith("sim-"));

  return (
    <div className="h-full flex flex-col pointer-events-none p-0 md:p-2">
      <div className="w-full md:w-[600px] lg:w-[800px] h-full pointer-events-auto flex flex-col bg-white/45 backdrop-blur-[32px] saturate-[180%] shadow-[0_8px_32px_0_rgba(31,38,135,0.07)] border border-white/40 rounded-[24px] md:rounded-[32px] overflow-hidden transition-all duration-700 ease-out-expo hover:shadow-[0_40px_80px_-20px_rgba(0,0,0,0.15)] relative group">
        
        {/* Decorative Shine and Texture */}
        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/80 to-transparent opacity-50 z-20" />
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.4),transparent)] opacity-60" />

        <div className="p-4 md:p-8 flex flex-col h-full relative z-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
            <div className="flex items-center gap-4">
              <div className="p-2 md:p-3 rounded-2xl bg-white/45 backdrop-blur-xl border border-white/40 shadow-sm text-orange-600">
                 <Activity size={20} className="md:w-6 md:h-6" />
              </div>
              <div>
                <h1 className="text-xl md:text-3xl font-black text-slate-800 tracking-tight leading-none">Active Detections</h1>
                <p className="text-xs md:text-sm text-slate-500 font-medium mt-1 md:mt-2">Verified victims from PAVE Edge</p>
              </div>
            </div>

            <div className="relative group/search w-full md:w-auto">
               <div className="absolute inset-0 bg-white/45 backdrop-blur-xl rounded-2xl shadow-sm border border-white/40 transition-all group-hover/search:bg-white/60 group-focus-within/search:ring-2 ring-orange-500/20" />
               <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within/search:text-orange-500 transition-colors" />
               <input 
                 type="text" 
                 placeholder="Search ID..." 
                 className="relative pl-12 pr-6 py-3 md:py-4 rounded-2xl bg-transparent border-none text-sm focus:outline-none transition-all w-full md:w-72 placeholder:text-slate-400 font-medium text-slate-700"
               />
            </div>
          </div>

          <div className="flex-1 overflow-hidden flex flex-col bg-white/30 backdrop-blur-md rounded-[20px] md:rounded-[24px] border border-white/40 shadow-inner">
            {realDetections.length > 0 ? (
              <div className="flex-1 overflow-auto scrollbar-thin scrollbar-thumb-slate-200">
                <table className="w-full text-left border-separate border-spacing-0">
                  <thead className="sticky top-0 bg-white/40 backdrop-blur-2xl z-20 shadow-sm">
                    <tr>
                      <th className="p-3 md:p-5 text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-white/40">Time</th>
                      <th className="p-3 md:p-5 text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-white/40">Victim ID</th>
                      <th className="hidden sm:table-cell p-3 md:p-5 text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-white/40">Coordinates</th>
                      <th className="p-3 md:p-5 text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-white/40">Conf.</th>
                      <th className="hidden md:table-cell p-3 md:p-5 text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-white/40">Status</th>
                      <th className="hidden lg:table-cell p-3 md:p-5 text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-white/40">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/20">
                    {realDetections.map((v) => (
                      <tr key={v.victimId} className="hover:bg-white/40 transition-colors group/row">
                        <td className="p-3 md:p-5 text-[11px] md:text-sm font-mono text-slate-500">{v.detectedAt.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</td>
                        <td className="p-3 md:p-5 text-[11px] md:text-sm font-bold text-slate-900">{v.victimId.slice(-6)}</td>
                        <td className="hidden sm:table-cell p-3 md:p-5 text-[11px] md:text-sm font-mono text-slate-600">
                          {v.lat.toFixed(4)}, {v.lon.toFixed(4)}
                        </td>
                        <td className="p-3 md:p-5">
                          <ConfidencePill value={v.confidence} />
                        </td>
                        <td className="hidden md:table-cell p-3 md:p-5">
                          <span className="px-2 py-0.5 rounded-md bg-white/50 backdrop-blur-sm text-[9px] font-bold uppercase tracking-wider text-slate-600 border border-white/60 shadow-sm">
                            {v.status}
                          </span>
                        </td>
                        <td className="hidden lg:table-cell p-3 md:p-5 text-[11px] md:text-sm text-slate-500">{v.sourceVehicleId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-12">
                <div className="w-20 h-20 rounded-full bg-white/45 backdrop-blur-xl border border-white/40 flex items-center justify-center text-slate-300 mb-6 shadow-xl">
                  <AlertCircle size={40} />
                </div>
                <div className="text-2xl font-black text-slate-800 tracking-tight">No active detections</div>
                <div className="text-slate-500 max-w-sm mt-3 font-medium">
                  Connect to a video processor to begin identifying victims in the mission area.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
