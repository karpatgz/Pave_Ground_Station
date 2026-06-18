import type { AppModel, SimDetection, SimGpsUpdate } from "../../types";
import { ConfidencePill } from "../../ui/atoms/ConfidencePill";
import { FileText, Radio, WifiOff, Navigation } from "lucide-react";

type Props = {
  model: AppModel;
  detections: SimDetection[];
  gpsUpdates: SimGpsUpdate[];
  connected: boolean;
};

type LogRow =
  | { kind: "detection"; ts: number; detection: SimDetection }
  | { kind: "gps"; ts: number; gps: SimGpsUpdate };

export function Logs({ detections, gpsUpdates, connected }: Props) {
  // Format timestamp from Unix seconds
  const formatTime = (ts: number) => {
    return new Date(ts * 1000).toLocaleTimeString();
  };

  const rows: LogRow[] = [
    ...detections.map((d) => ({ kind: "detection" as const, ts: d.ts, detection: d })),
    ...gpsUpdates.map((g) => ({ kind: "gps" as const, ts: g.ts ?? 0, gps: g })),
  ]
    .filter((r) => r.ts > 0)
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 300);

  return (
    <div className="h-full flex flex-col pointer-events-none p-0 md:p-2">
      <div className="w-full md:w-[600px] lg:w-[800px] h-full pointer-events-auto flex flex-col bg-white/45 backdrop-blur-[32px] saturate-[180%] shadow-[0_8px_32px_0_rgba(31,38,135,0.07)] border border-white/40 rounded-[24px] md:rounded-[32px] overflow-hidden transition-all duration-700 ease-out-expo hover:shadow-[0_40px_80px_-20px_rgba(0,0,0,0.15)] relative group">
        
        {/* Decorative Shine and Texture */}
        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/80 to-transparent opacity-50 z-20" />
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.4),transparent)] opacity-60" />

        <div className="p-4 md:p-8 flex flex-col h-full relative z-10">
          <div className="flex items-center gap-4 mb-6 md:mb-8">
            <div className="p-2 md:p-3 rounded-2xl bg-white/45 backdrop-blur-xl border border-white/40 shadow-sm text-blue-600">
               <FileText size={20} className="md:w-6 md:h-6" />
            </div>
            <div>
              <h1 className="text-xl md:text-3xl font-black text-slate-800 tracking-tight leading-none">System Logs</h1>
              <p className="text-xs md:text-sm text-slate-500 font-medium mt-1 md:mt-2">Real-time telemetry and detection stream</p>
            </div>
          </div>

          <div className="flex-1 overflow-hidden flex flex-col bg-white/30 backdrop-blur-md rounded-[20px] md:rounded-[24px] border border-white/40 shadow-inner">
            {!connected ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 md:p-12">
                <div className="w-16 h-16 md:w-20 md:h-20 rounded-full bg-white/45 backdrop-blur-xl border border-white/40 flex items-center justify-center text-slate-400 mb-6 shadow-xl">
                  <WifiOff size={32} className="md:w-10 md:h-10" />
                </div>
                <div className="text-xl md:text-2xl font-black text-slate-800 tracking-tight">Connection Lost</div>
                <div className="text-slate-500 max-w-sm mt-2 md:mt-3 font-medium text-xs md:text-sm">
                  Waiting for PAVE Edge telemetry stream...
                </div>
                </div>
            ) : rows.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 md:p-12">
                <div className="w-16 h-16 md:w-20 md:h-20 rounded-full bg-white/45 backdrop-blur-xl border border-white/40 flex items-center justify-center text-slate-400 mb-6 shadow-xl animate-pulse">
                  <Radio size={32} className="md:w-10 md:h-10" />
                </div>
                <div className="text-xl md:text-2xl font-black text-slate-800 tracking-tight">Listening for Data</div>
                <div className="text-slate-500 max-w-sm mt-2 md:mt-3 font-medium text-xs md:text-sm">
                  Real-time events will appear here as they occur.
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-auto scrollbar-thin scrollbar-thumb-slate-200">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-white/40 backdrop-blur-2xl z-20 shadow-sm">
                    <tr>
                      <th className="p-3 md:p-5 text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-white/40">Time</th>
                      <th className="p-3 md:p-5 text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-white/40">Type</th>
                      <th className="hidden sm:table-cell p-3 md:p-5 text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-white/40">Frame</th>
                      <th className="hidden md:table-cell p-3 md:p-5 text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-white/40">Location</th>
                      <th className="p-3 md:p-5 text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-white/40">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/20">
                    {rows.map((row, i) => {
                      if (row.kind === "detection") {
                        const d = row.detection;
                        return (
                          <tr key={`det-${d.id}-${d.frame}-${i}`} className="hover:bg-white/40 transition-colors group/row">
                            <td className="p-3 md:p-5 text-[11px] md:text-sm font-mono text-slate-500">{formatTime(d.ts)}</td>
                            <td className="p-3 md:p-5 text-[11px] md:text-sm font-bold text-slate-900">Det #{d.id}</td>
                            <td className="hidden sm:table-cell p-3 md:p-5 text-[11px] md:text-sm font-mono text-slate-500">{d.frame}</td>
                            <td className="hidden md:table-cell p-3 md:p-5 text-[11px] md:text-sm font-mono text-slate-600">
                              {d.lat.toFixed(4)}, {d.lon.toFixed(4)}
                            </td>
                            <td className="p-3 md:p-5">
                              <ConfidencePill value={d.conf} />
                            </td>
                          </tr>
                        );
                      }

                      const g = row.gps;
                      return (
                        <tr key={`gps-${g.frame}-${i}`} className="hover:bg-white/40 transition-colors group/row">
                          <td className="p-3 md:p-5 text-[11px] md:text-sm font-mono text-slate-500">{formatTime(g.ts ?? row.ts)}</td>
                          <td className="p-3 md:p-5 text-[11px] md:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                            <Navigation size={12} className="text-indigo-600" />
                            GPS
                          </td>
                          <td className="hidden sm:table-cell p-3 md:p-5 text-[11px] md:text-sm font-mono text-slate-500">{g.frame}</td>
                          <td className="hidden md:table-cell p-3 md:p-5 text-[11px] md:text-sm font-mono text-slate-600">
                            {g.lat.toFixed(4)}, {g.lon.toFixed(4)}
                          </td>
                          <td className="p-3 md:p-5 text-[11px] md:text-sm font-mono text-slate-500">
                            {typeof g.hdg === "number" ? `hdg ${Math.round(g.hdg)}°` : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
