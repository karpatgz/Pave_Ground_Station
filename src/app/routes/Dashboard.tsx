import type { AppModel, SimEvent, ROIConfig, ROIGridCell, ROIVictimCounts } from "../../types";
import { KpiRow } from "../../ui/blocks/KpiRow";
import { VictimFeed } from "../../ui/blocks/VictimFeed";
import { Timeline } from "../../ui/blocks/Timeline";
import { ROIPanel } from "../../ui/blocks/ROIPanel";
import { Activity, Radio, Grid3x3 } from "lucide-react";
import clsx from "clsx";
import { useState } from "react";

type Props = {
  model: AppModel;
  connected: boolean;
  fps: number;
  events: SimEvent[];
  /** ROI configuration state */
  roiConfig: ROIConfig;
  /** Whether ROI draw mode is active on map */
  roiDrawMode: boolean;
  /** Computed grid cells with density levels */
  roiGridCells: ROIGridCell[];
  /** Victim count per grid cell */
  roiVictimCounts: ROIVictimCounts;
  /** Total victims within the ROI bounds */
  totalVictimsInROI: number;
  /** Callback when ROI configuration changes (accepts partial updates) */
  onRoiConfigChange: (config: Partial<ROIConfig>) => void;
  /** Callback to clear the ROI bounds */
  onClearROI: () => void;
  /** Request entering ROI draw mode on map */
  onStartDrawROI: () => void;
  /** Cancel ROI draw mode */
  onCancelDrawROI: () => void;
  /** Selected ROI cell id (for inspection) */
  selectedRoiCellId: string | null;
  /** Callback when user selects a cell */
  onSelectRoiCell: (cellId: string | null) => void;
  /** Request map to center on a cell */
  onFocusRoiCell: (cellId: string) => void;
};

export function Dashboard({
  model,
  connected,
  fps,
  events,
  roiConfig,
  roiDrawMode,
  roiGridCells,
  roiVictimCounts,
  totalVictimsInROI,
  onRoiConfigChange,
  onClearROI,
  onStartDrawROI,
  onCancelDrawROI,
  selectedRoiCellId,
  onSelectRoiCell,
  onFocusRoiCell,
}: Props) {
  const [activeTab, setActiveTab] = useState<'feed' | 'timeline' | 'roi'>('feed');

  return (
    <div className="h-full flex flex-col pointer-events-none p-0 md:p-2">
      
      {/* Tactical Glass Slate - Left Panel */}
      <div className="w-full md:w-[400px] lg:w-[480px] h-full pointer-events-auto flex flex-col bg-white/45 backdrop-blur-[32px] saturate-[180%] shadow-[0_8px_32px_0_rgba(31,38,135,0.07)] border border-white/40 rounded-[24px] md:rounded-[32px] overflow-hidden transition-all duration-700 ease-out-expo hover:shadow-[0_40px_80px_-20px_rgba(0,0,0,0.15)] relative group">
         
         {/* Decorative Shine and Texture */}
         <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/80 to-transparent opacity-50 z-20" />
         <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.4),transparent)] opacity-60" />

         {/* Header Section */}
         <div className="p-4 md:p-8 pb-4 md:pb-6 shrink-0 z-10">
            <div className="flex items-start justify-between mb-4 md:mb-8">
               <div>
                  <div className="flex items-center gap-2 mb-2">
                     <span className={clsx("w-2 h-2 rounded-full", connected ? "bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.6)] animate-pulse" : "bg-slate-300")} />
                     <span className="font-mono text-[8px] md:text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                        {connected ? "System Online" : "Offline"}
                     </span>
                  </div>
                  <h2 className="text-xl md:text-3xl font-black text-slate-800 tracking-tight leading-none font-sans">Mission Control</h2>
               </div>
               
               {/* Connection Indicator */}
               <div className="flex items-center gap-2 bg-white/40 border border-white/50 px-2 md:px-3 py-1 md:py-1.5 rounded-full backdrop-blur-md shadow-sm">
                  <Radio size={12} className={connected ? "text-emerald-600" : "text-slate-400"} />
                  <span className={clsx("font-mono text-[10px] md:text-xs font-bold", connected ? "text-emerald-600" : "text-slate-400")}>
                     {connected ? "LoRa" : "Offline"}
                  </span>
               </div>
            </div>

            {/* Tactical Toggle Switch */}
            <div className="flex bg-slate-200/30 p-1 md:p-1.5 rounded-[16px] md:rounded-[20px] mb-4 md:mb-8 border border-white/40 backdrop-blur-xl relative shadow-inner">
               <button 
                 onClick={() => setActiveTab('feed')}
                 className={clsx(
                   "flex-1 flex items-center justify-center gap-1 md:gap-2 py-2 md:py-3 rounded-[12px] md:rounded-[16px] text-[10px] md:text-xs font-bold uppercase tracking-wide transition-all duration-300", 
                   activeTab === 'feed' ? "bg-white/90 text-slate-900 shadow-xl shadow-slate-200/50 scale-[1.02] backdrop-blur-sm" : "text-slate-500 hover:text-slate-700 hover:bg-white/30"
                 )}
               >
                 <Radio size={14} className={activeTab === 'feed' ? "text-emerald-500" : ""} />
                 <span className="hidden sm:inline">Live Feed</span>
                 <span className="sm:hidden">Feed</span>
               </button>
               <button
                 onClick={() => setActiveTab('timeline')}
                 className={clsx(
                   "flex-1 flex items-center justify-center gap-1 md:gap-2 py-2 md:py-3 rounded-[12px] md:rounded-[16px] text-[10px] md:text-xs font-bold uppercase tracking-wide transition-all duration-300",
                   activeTab === 'timeline' ? "bg-white/90 text-slate-900 shadow-xl shadow-slate-200/50 scale-[1.02] backdrop-blur-sm" : "text-slate-500 hover:text-slate-700 hover:bg-white/30"
                 )}
               >
                 <Activity size={14} className={activeTab === 'timeline' ? "text-indigo-500" : ""} />
                 <span className="hidden sm:inline">Timeline</span>
                 <span className="sm:hidden">Logs</span>
               </button>
               <button
                 onClick={() => setActiveTab('roi')}
                 className={clsx(
                   "flex-1 flex items-center justify-center gap-1 md:gap-2 py-2 md:py-3 rounded-[12px] md:rounded-[16px] text-[10px] md:text-xs font-bold uppercase tracking-wide transition-all duration-300",
                   activeTab === 'roi' ? "bg-white/90 text-slate-900 shadow-xl shadow-slate-200/50 scale-[1.02] backdrop-blur-sm" : "text-slate-500 hover:text-slate-700 hover:bg-white/30"
                 )}
               >
                 <Grid3x3 size={14} className={activeTab === 'roi' ? "text-indigo-500" : ""} />
                 <span className="hidden sm:inline">ROI Grid</span>
                 <span className="sm:hidden">ROI</span>
               </button>
            </div>

            {/* KPI Data Grid */}
            <div className="bg-white/45 backdrop-blur-2xl rounded-[24px] p-1 shadow-sm border border-white/50 relative overflow-hidden">
               <div className="absolute inset-0 bg-gradient-to-br from-white/40 via-transparent to-transparent" />
               <div className="relative z-10">
                  <KpiRow model={model} variant="compact" />
               </div>
            </div>
         </div>

         {/* Scrollable Content Area */}
         <div className="flex-1 overflow-y-auto min-h-0 relative z-10 scroll-smooth">
            <div className="px-2 pt-4">
               {activeTab === 'feed' && (
                  <VictimFeed model={model} />
               )}
               {activeTab === 'timeline' && (
                  <Timeline events={events} />
               )}
               {activeTab === 'roi' && (
                  <ROIPanel
                    roiConfig={roiConfig}
                    gridCells={roiGridCells}
                    victimCounts={roiVictimCounts}
                    totalVictimsInROI={totalVictimsInROI}
                    onConfigChange={onRoiConfigChange}
                    onClearROI={onClearROI}
                    onStartDrawROI={onStartDrawROI}
                    roiDrawMode={roiDrawMode}
                    selectedCellId={selectedRoiCellId}
                    onSelectCell={onSelectRoiCell}
                    onFocusCell={onFocusRoiCell}
                    onCancelDrawROI={onCancelDrawROI}
                  />
               )}
            </div>
         </div>

         {/* Footer Status Bar */}
         <div className="p-4 bg-white/30 backdrop-blur-2xl border-t border-white/40 flex items-center justify-end shrink-0 text-[10px] font-mono font-bold text-slate-500">
            {connected && fps > 0 && (
               <span className="text-emerald-600 bg-emerald-500/10 backdrop-blur-md px-2 py-1 rounded-lg border border-emerald-500/20 shadow-sm">
                  {fps.toFixed(0)} FPS
               </span>
            )}
         </div>
      </div>

    </div>
  );
}
