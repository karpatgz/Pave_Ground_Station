import type { AppModel } from "../../types";
import type { DataSource } from "../../services/dataSource";
import { isTauriAvailable } from "../../services/loraSerial";
import { Card } from "../../ui/atoms/Card";
import { Settings as SettingsIcon, Shield, Database, Cpu, Radio, MonitorPlay } from "lucide-react";

type SettingsProps = {
  model: AppModel;
  dataSource: DataSource;
  onDataSourceChange: (source: DataSource) => void;
  loraError?: string | null;
};

export function Settings({ model: _model, dataSource, onDataSourceChange, loraError }: SettingsProps) {
  const loraNeedsDesktop = dataSource === "lora" && !isTauriAvailable();

  return (
    <div className="h-full flex flex-col pointer-events-none p-0 md:p-2">
      <div className="w-full md:w-[600px] h-full pointer-events-auto flex flex-col bg-white/45 backdrop-blur-[32px] saturate-[180%] shadow-[0_8px_32px_0_rgba(31,38,135,0.07)] border border-white/40 rounded-[24px] md:rounded-[32px] overflow-hidden transition-all duration-700 ease-out-expo hover:shadow-[0_40px_80px_-20px_rgba(0,0,0,0.15)] relative group">
        
        {/* Decorative Shine and Texture */}
        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/80 to-transparent opacity-50 z-20" />
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.4),transparent)] opacity-60" />

        <div className="p-8 flex flex-col h-full relative z-10">
          <div className="flex items-center gap-4 mb-8">
            <div className="p-3 rounded-2xl bg-white/45 backdrop-blur-xl border border-white/40 shadow-sm text-slate-700">
               <SettingsIcon size={24} />
            </div>
            <div>
              <h1 className="text-3xl font-black text-slate-800 tracking-tight leading-none">Settings</h1>
              <p className="text-sm text-slate-500 font-medium mt-2">Operator preferences and system configuration</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <Card className="p-6 bg-white/30 backdrop-blur-md border border-white/40 shadow-inner rounded-2xl md:col-span-2">
              <div className="flex items-center gap-3 mb-6">
                <Radio className="text-amber-600" size={20} />
                <h2 className="text-lg font-bold text-slate-800 tracking-tight">Detection Source</h2>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed mb-5">
                Choose where live victim detections come from. Simulation streams them from the
                WebSocket video processor; LoRa reads them directly from the SX1268 radio over the
                serial port.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Detection source">
                <button
                  type="button"
                  role="radio"
                  aria-checked={dataSource === "simulation"}
                  onClick={() => onDataSourceChange("simulation")}
                  className={[
                    "flex items-start gap-3 p-4 rounded-xl border text-left transition-all duration-300",
                    dataSource === "simulation"
                      ? "bg-white/70 border-indigo-300 shadow-sm ring-1 ring-indigo-200"
                      : "bg-white/40 border-white/60 hover:bg-white/55",
                  ].join(" ")}
                >
                  <MonitorPlay
                    size={18}
                    className={dataSource === "simulation" ? "text-indigo-600 mt-0.5" : "text-slate-400 mt-0.5"}
                  />
                  <span>
                    <span className="block text-sm font-bold text-slate-800">Simulation (WebSocket)</span>
                    <span className="block text-xs text-slate-500 mt-1 leading-relaxed">
                      ws://localhost:8765 — pre-recorded UAV video processed by the edge model.
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={dataSource === "lora"}
                  onClick={() => onDataSourceChange("lora")}
                  className={[
                    "flex items-start gap-3 p-4 rounded-xl border text-left transition-all duration-300",
                    dataSource === "lora"
                      ? "bg-white/70 border-amber-300 shadow-sm ring-1 ring-amber-200"
                      : "bg-white/40 border-white/60 hover:bg-white/55",
                  ].join(" ")}
                >
                  <Radio
                    size={18}
                    className={dataSource === "lora" ? "text-amber-600 mt-0.5" : "text-slate-400 mt-0.5"}
                  />
                  <span>
                    <span className="block text-sm font-bold text-slate-800">LoRa (Serial)</span>
                    <span className="block text-xs text-slate-500 mt-1 leading-relaxed">
                      /dev/ttyS0 @ 9600 — real packets received over the SX1268 433 MHz HAT.
                    </span>
                  </span>
                </button>
              </div>
              {loraNeedsDesktop && (
                <p className="text-xs text-amber-700 bg-amber-50/70 border border-amber-200/70 rounded-lg px-3 py-2 mt-4 leading-relaxed">
                  LoRa input requires the PAVE desktop app. In a browser the serial port is
                  unavailable, so no detections will arrive until you run the native app.
                </p>
              )}
              {loraError && dataSource === "lora" && !loraNeedsDesktop && (
                <p className="text-xs text-red-700 bg-red-50/70 border border-red-200/70 rounded-lg px-3 py-2 mt-4 leading-relaxed font-mono">
                  ⚠ Serial error: {loraError}
                </p>
              )}
            </Card>

            <Card className="p-6 bg-white/30 backdrop-blur-md border border-white/40 shadow-inner rounded-2xl">
              <div className="flex items-center gap-3 mb-6">
                <Shield className="text-indigo-600" size={20} />
                <h2 className="text-lg font-bold text-slate-800 tracking-tight">Mission Security</h2>
              </div>
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-white/40 border border-white/60">
                  <div className="text-sm font-bold text-slate-800">Privacy-first Mode</div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">No raw images are displayed by default; only data and derived overlays are transmitted over LoRa.</p>
                </div>
                <div className="p-4 rounded-xl bg-white/40 border border-white/60">
                  <div className="text-sm font-bold text-slate-800">Fail-safe Comms</div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">Transmission logs highlight ACK timeouts and retries at low bandwidth (915MHz LoRa).</p>
                </div>
              </div>
            </Card>

            <Card className="p-6 bg-white/30 backdrop-blur-md border border-white/40 shadow-inner rounded-2xl">
              <div className="flex items-center gap-3 mb-6">
                <Database className="text-emerald-600" size={20} />
                <h2 className="text-lg font-bold text-slate-800 tracking-tight">Data Management</h2>
              </div>
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-white/40 border border-white/60">
                  <div className="text-sm font-bold text-slate-800">LoRa Link Mode</div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">System is optimized for data-only transmission. Video review requires wired post-mission retrieval.</p>
                </div>
                <div className="p-4 rounded-xl bg-white/40 border border-white/60">
                  <div className="text-sm font-bold text-slate-800">Telemetry Storage</div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">Real-time telemetry is cached locally and synced with the ground station database.</p>
                </div>
              </div>
            </Card>

            <Card className="p-6 bg-white/30 backdrop-blur-md border border-white/40 shadow-inner rounded-2xl md:col-span-2">
              <div className="flex items-center gap-3 mb-6">
                <Cpu className="text-blue-600" size={20} />
                <h2 className="text-lg font-bold text-slate-800 tracking-tight">System Architecture</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-white/40 border border-white/60 flex items-start gap-3">
                  <div className="mt-1 w-2 h-2 rounded-full bg-blue-500" />
                  <div>
                    <div className="text-sm font-bold text-slate-800">Ingestion Pipeline</div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">LoRa data → RF Receiver → Serial/USB → PAVE Ground Station Service → UI Store.</p>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-white/40 border border-white/60 flex items-start gap-3">
                  <div className="mt-1 w-2 h-2 rounded-full bg-emerald-500" />
                  <div>
                    <div className="text-sm font-bold text-slate-800">Processing Node</div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">YOLOv8 Edge → Victim Centroids → Coordinate Projection → Telemetry Packetizing.</p>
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
