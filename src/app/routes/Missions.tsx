import { useMemo, useState } from "react";
import type { AppModel, MissionStatus } from "../../types";
import { Card } from "../../ui/atoms/Card";
import { Button } from "../../ui/atoms/Button";
import { Pill } from "../../ui/atoms/Pill";
import { LayoutGrid, Shield, Database, Zap } from "lucide-react";

function nextStatus(current: MissionStatus, action: "start" | "pause" | "resume" | "end"): MissionStatus {
  if (action === "start") return "STARTED";
  if (action === "pause") return "PAUSED";
  if (action === "resume") return "STARTED";
  return "ENDED";
}

export function Missions({ model }: { model: AppModel }) {
  const active = model.mission;
  const [status, setStatus] = useState<MissionStatus>(active.status);
  const statusLabel = useMemo(() => {
    if (status === "CREATED") return { tone: "neutral" as const, text: "Created" };
    if (status === "STARTED") return { tone: "good" as const, text: "In Progress" };
    if (status === "PAUSED") return { tone: "warn" as const, text: "Paused" };
    return { tone: "bad" as const, text: "Ended" };
  }, [status]);

  return (
    <div className="h-full flex flex-col p-2">
      <div className="flex-1 flex flex-col bg-white/45 backdrop-blur-[32px] saturate-[180%] shadow-[0_8px_32px_0_rgba(31,38_135,0.07)] border border-white/40 rounded-[32px] overflow-hidden relative group">
        
        {/* Decorative Shine and Texture */}
        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/80 to-transparent opacity-50 z-20" />
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.4),transparent)] opacity-60" />

        <div className="p-8 flex flex-col h-full relative z-10">
          <div className="flex items-center gap-4 mb-8">
            <div className="p-3 rounded-2xl bg-white/45 backdrop-blur-xl border border-white/40 shadow-sm text-indigo-600">
               <LayoutGrid size={24} />
            </div>
            <div>
              <h1 className="text-3xl font-black text-slate-800 tracking-tight leading-none">Mission Control</h1>
              <p className="text-sm text-slate-500 font-medium mt-2">Manage lifecycle and parameters for active rescue missions</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 flex-1 overflow-auto pr-2 scrollbar-thin scrollbar-thumb-slate-200">
            <Card className="p-8 bg-white/30 backdrop-blur-md border border-white/40 shadow-inner rounded-3xl flex flex-col">
              <div className="flex items-center justify-between mb-8">
                <div>
                  <h2 className="text-2xl font-black text-slate-800 tracking-tight">{active.name}</h2>
                  <p className="text-sm text-slate-500 font-medium mt-1">{active.areaLabel}</p>
                </div>
                <Pill tone={statusLabel.tone}>{statusLabel.text}</Pill>
              </div>

              <div className="grid grid-cols-2 gap-6 p-6 rounded-2xl bg-white/40 border border-white/60 shadow-sm mb-8">
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Start Time</div>
                  <div className="text-sm font-mono font-bold text-slate-700 mt-1">{active.startTime.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">End Time</div>
                  <div className="text-sm font-mono font-bold text-slate-700 mt-1">{active.endTime ? active.endTime.toLocaleString() : "—"}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Active Devices</div>
                  <div className="text-sm font-mono font-bold text-slate-700 mt-1">{model.vehicles.length} Units</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Victims Found</div>
                  <div className="text-sm font-mono font-bold text-slate-700 mt-1">{model.victims.length} Detections</div>
                </div>
              </div>

              <div className="mt-auto grid grid-cols-2 gap-4">
                <Button
                  intent="primary"
                  className="py-4 rounded-xl shadow-lg shadow-indigo-500/20"
                  disabled={status !== "CREATED"}
                  onClick={() => setStatus(nextStatus(status, "start"))}
                >
                  <Zap size={16} />
                  Start Mission
                </Button>
                <div className="grid grid-cols-2 gap-3">
                  <Button 
                    intent="secondary" 
                    className="rounded-xl"
                    disabled={status !== "STARTED"} 
                    onClick={() => setStatus(nextStatus(status, "pause"))}
                  >
                    Pause
                  </Button>
                  <Button 
                    intent="secondary" 
                    className="rounded-xl"
                    disabled={status !== "PAUSED"} 
                    onClick={() => setStatus(nextStatus(status, "resume"))}
                  >
                    Resume
                  </Button>
                </div>
                <Button 
                  intent="danger" 
                  className="col-span-2 py-4 rounded-xl mt-2"
                  disabled={status === "ENDED"} 
                  onClick={() => setStatus(nextStatus(status, "end"))}
                >
                  End Mission Sequence
                </Button>
              </div>
            </Card>

            <Card className="p-8 bg-white/30 backdrop-blur-md border border-white/40 shadow-inner rounded-3xl">
              <h2 className="text-2xl font-black text-slate-800 tracking-tight mb-8">Mission Directives</h2>
              <div className="space-y-6">
                <div className="flex gap-5 p-5 rounded-2xl bg-white/40 border border-white/60 shadow-sm transition-all hover:bg-white/60 group/note">
                  <div className="p-3 rounded-xl bg-indigo-50 text-indigo-600 group-hover/note:scale-110 transition-transform">
                    <Shield size={20} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-800">Privacy Protocols</div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">Sensitive imagery is processed locally. Only sanitized telemetry and detection metadata is broadcast.</p>
                  </div>
                </div>

                <div className="flex gap-5 p-5 rounded-2xl bg-white/40 border border-white/60 shadow-sm transition-all hover:bg-white/60 group/note">
                  <div className="p-3 rounded-xl bg-emerald-50 text-emerald-600 group-hover/note:scale-110 transition-transform">
                    <Database size={20} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-800">LoRa Mesh Fidelity</div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">Bandwidth is prioritized for victim coordinates and link heartbeat. High-res snapshots are queued for wired retrieval.</p>
                  </div>
                </div>

                <div className="flex gap-5 p-5 rounded-2xl bg-white/40 border border-white/60 shadow-sm transition-all hover:bg-white/60 group/note">
                  <div className="p-3 rounded-xl bg-orange-50 text-orange-600 group-hover/note:scale-110 transition-transform">
                    <Zap size={20} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-800">Real-time Coordination</div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">Mission status is shared across the mesh network, allowing multiple ground stations to maintain synchronized tactical awareness.</p>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}