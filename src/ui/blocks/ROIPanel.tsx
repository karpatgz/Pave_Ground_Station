import { Grid3X3, X, MapPin, Target, Activity, AlertTriangle, LocateFixed } from "lucide-react";
import { SectionHeader } from "../atoms/SectionHeader";
import clsx from "clsx";
import type { ROIConfig, ROIGridCell, ROIVictimCounts } from "../../types";

// =========================================
// Component Props
// =========================================

interface ROIPanelProps {
  roiConfig: ROIConfig;
  gridCells: ROIGridCell[];
  victimCounts: ROIVictimCounts;
  totalVictimsInROI: number;
  onConfigChange: (config: Partial<ROIConfig>) => void;
  onClearROI: () => void;
  onStartDrawROI: () => void;
  roiDrawMode?: boolean;
  selectedCellId?: string | null;
  onSelectCell?: (cellId: string | null) => void;
  onFocusCell?: (cellId: string) => void;
  onCancelDrawROI?: () => void;
}

// =========================================
// Helper Components
// =========================================

/** Density color mapping for visual indicators */
function getDensityColor(level: ROIGridCell['densityLevel']): string {
  switch (level) {
    case 'critical': return 'bg-red-500';
    case 'high': return 'bg-orange-500';
    case 'medium': return 'bg-amber-500';
    case 'low': return 'bg-emerald-500';
    default: return 'bg-slate-300';
  }
}

/** Density bar background color */
function getDensityBarBg(level: ROIGridCell['densityLevel']): string {
  switch (level) {
    case 'critical': return 'bg-red-500/20';
    case 'high': return 'bg-orange-500/20';
    case 'medium': return 'bg-amber-500/20';
    case 'low': return 'bg-emerald-500/20';
    default: return 'bg-slate-200';
  }
}

// =========================================
// Main Component
// =========================================

export function ROIPanel({
  roiConfig,
  gridCells,
  victimCounts,
  totalVictimsInROI,
  onConfigChange,
  onClearROI,
  onStartDrawROI,
  roiDrawMode = false,
  selectedCellId = null,
  onSelectCell,
  onFocusCell,
  onCancelDrawROI,
}: ROIPanelProps) {
  const { enabled, bounds, grid } = roiConfig;

  // Calculate statistics
  const totalCells = grid.rows * grid.cols;
  const cellsWithVictims = Object.values(victimCounts).filter(c => c > 0).length;
  const maxVictimCount = Math.max(...Object.values(victimCounts), 1);

  // Sort cells by victim count (descending) and take top 10
  const topCells = [...gridCells]
    .filter(cell => cell.victimCount > 0)
    .sort((a, b) => b.victimCount - a.victimCount)
    .slice(0, 10);

  // Find hottest cell
  const hottestCell = topCells[0];

  // Handle grid size change
  const handleRowsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rows = parseInt(e.target.value, 10);
    onConfigChange({ grid: { ...grid, rows } });
  };

  const handleColsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cols = parseInt(e.target.value, 10);
    onConfigChange({ grid: { ...grid, cols } });
  };

  // Handle enable toggle
  const handleToggle = () => {
    if (!enabled && !bounds) {
      onStartDrawROI();
      return;
    }
    onConfigChange({ enabled: !enabled });
    if (enabled) onSelectCell?.(null);
  };

  const selectedCell = selectedCellId ? gridCells.find((c) => c.id === selectedCellId) : undefined;

  return (
    <div className="h-full flex flex-col">
      {/* Header with Toggle */}
      <div className="px-6 pt-2 pb-4 shrink-0">
        <div className="flex items-center justify-between mb-4">
          <SectionHeader title="ROI Grid Analysis" />

          {/* Enable/Disable Toggle */}
          <button
            onClick={handleToggle}
            className={clsx(
              "relative w-12 h-6 rounded-full transition-colors duration-300",
              enabled ? "bg-emerald-500" : "bg-slate-300"
            )}
            aria-label={enabled ? "Disable ROI" : "Enable ROI"}
          >
            <span
              className={clsx(
                "absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow-md transition-transform duration-300",
                enabled && "translate-x-6"
              )}
            />
          </button>
        </div>

        {/* ROI Status Indicator */}
        <div className="bg-white/50 backdrop-blur-xl border border-white/60 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center gap-3 mb-3">
            <div className={clsx(
              "w-2.5 h-2.5 rounded-full shadow-sm",
              enabled && (bounds || roiDrawMode)
                ? "bg-emerald-500 shadow-emerald-500/40 animate-pulse"
                : "bg-slate-300"
            )} />
            <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
              {enabled && roiDrawMode
                ? "Drawing ROI"
                : enabled && bounds
                  ? "ROI Active"
                  : enabled
                    ? "Draw ROI on Map"
                    : "ROI Disabled"}
            </span>
          </div>

          {enabled && roiDrawMode && (
            <div className="flex items-center justify-between gap-3">
              <div className="text-[11px] text-slate-500">
                Drag on the map to draw. Release to set. Press Esc to cancel.
              </div>
              <button
                onClick={onCancelDrawROI}
                className="px-3 py-1.5 rounded-xl bg-white/70 text-slate-700 text-[11px] font-bold border border-white/70 shadow-sm hover:bg-white transition-colors"
              >
                Cancel
              </button>
            </div>
          )}

          {enabled && !bounds && !roiDrawMode && (
            <div className="flex items-center justify-between gap-3">
              <div className="text-[11px] text-slate-500">
                Select your analysis region on the map.
              </div>
              <button
                onClick={onStartDrawROI}
                className="px-3 py-1.5 rounded-xl bg-indigo-600/90 text-white text-[11px] font-bold shadow-sm hover:bg-indigo-600 transition-colors"
              >
                Draw ROI
              </button>
            </div>
          )}

          {/* Bounds Display */}
          {bounds && (
            <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-slate-500">
              <div className="flex items-center gap-1.5">
                <MapPin size={10} className="text-slate-400" />
                <span>NW: {bounds.north.toFixed(4)}°, {bounds.west.toFixed(4)}°</span>
              </div>
              <div className="flex items-center gap-1.5">
                <MapPin size={10} className="text-slate-400" />
                <span>SE: {bounds.south.toFixed(4)}°, {bounds.east.toFixed(4)}°</span>
              </div>
            </div>
          )}

          {enabled && bounds && (
            <div className="mt-3 flex items-center justify-end">
              <button
                onClick={onStartDrawROI}
                className="px-3 py-1.5 rounded-xl bg-white/70 text-slate-700 text-[11px] font-bold border border-white/70 shadow-sm hover:bg-white transition-colors"
              >
                Redraw ROI
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Grid Configuration Section */}
      <div className="px-6 pb-4 shrink-0">
        <div className="bg-white/50 backdrop-blur-xl border border-white/60 rounded-2xl p-4 shadow-sm">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-600 mb-4 flex items-center gap-2">
            <Grid3X3 size={12} className="text-indigo-500" />
            Grid Configuration
          </div>

          {/* Rows Slider */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className="text-[11px] font-medium text-slate-500">Rows</label>
              <span className="text-xs font-bold font-mono text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                {grid.rows}
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={20}
              value={grid.rows}
              onChange={handleRowsChange}
              disabled={!enabled}
              className={clsx(
                "w-full h-2 rounded-full appearance-none cursor-pointer transition-all",
                enabled
                  ? "bg-slate-200 accent-indigo-500 hover:accent-indigo-600"
                  : "bg-slate-100 opacity-50 cursor-not-allowed"
              )}
            />
          </div>

          {/* Columns Slider */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-[11px] font-medium text-slate-500">Columns</label>
              <span className="text-xs font-bold font-mono text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                {grid.cols}
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={20}
              value={grid.cols}
              onChange={handleColsChange}
              disabled={!enabled}
              className={clsx(
                "w-full h-2 rounded-full appearance-none cursor-pointer transition-all",
                enabled
                  ? "bg-slate-200 accent-indigo-500 hover:accent-indigo-600"
                  : "bg-slate-100 opacity-50 cursor-not-allowed"
              )}
            />
          </div>
        </div>
      </div>

      {/* Statistics Card */}
      <div className="px-6 pb-4 shrink-0">
        <div className="bg-white/50 backdrop-blur-xl border border-white/60 rounded-2xl p-4 shadow-sm">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-600 mb-3 flex items-center gap-2">
            <Activity size={12} className="text-emerald-500" />
            Grid Statistics
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Total Cells */}
            <div className="bg-slate-50/50 rounded-xl p-3">
              <div className="text-[10px] font-medium text-slate-400 uppercase tracking-wide mb-1">
                Total Cells
              </div>
              <div className="text-lg font-bold text-slate-800 font-mono">
                {totalCells}
              </div>
            </div>

            {/* Victims in ROI */}
            <div className="bg-emerald-50/50 rounded-xl p-3">
              <div className="text-[10px] font-medium text-emerald-600 uppercase tracking-wide mb-1">
                Victims in ROI
              </div>
              <div className="text-lg font-bold text-emerald-700 font-mono">
                {totalVictimsInROI}
              </div>
            </div>

            {/* Hottest Cell */}
            {hottestCell && (
              <div className="col-span-2 bg-red-50/50 rounded-xl p-3">
                <div className="text-[10px] font-medium text-red-600 uppercase tracking-wide mb-1 flex items-center gap-1.5">
                  <AlertTriangle size={10} />
                  Hottest Cell
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-red-700 font-mono">
                    Cell {hottestCell.id}
                  </span>
                  <span className="text-xs font-bold text-red-600 bg-red-100 px-2 py-0.5 rounded-full">
                    {hottestCell.victimCount} victims
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dense Cells List (Scrollable) */}
      <div className="flex-1 overflow-y-auto min-h-0 px-6 pb-4">
        <div className="text-xs font-bold uppercase tracking-wide text-slate-600 mb-3 flex items-center gap-2">
          <Target size={12} className="text-orange-500" />
          Top Cells by Density
        </div>

        {enabled && bounds && selectedCell && (
          <div className="bg-white/60 backdrop-blur-xl border border-white/70 rounded-2xl p-4 shadow-sm mb-3">
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-600 mb-2 flex items-center justify-between">
              <span>Selected Cell</span>
              <button
                onClick={() => onSelectCell?.(null)}
                className="text-[10px] font-bold text-slate-500 hover:text-slate-700 transition-colors"
                title="Clear selection"
              >
                Clear
              </button>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className={clsx("w-2 h-2 rounded-full", getDensityColor(selectedCell.densityLevel))} />
                <div className="text-xs font-bold text-slate-800 font-mono">Cell {selectedCell.id}</div>
                <div className="text-[10px] text-slate-400 font-mono">({selectedCell.row}, {selectedCell.col})</div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  {selectedCell.victimCount} {selectedCell.victimCount === 1 ? "victim" : "victims"}
                </span>
                <button
                  onClick={() => onFocusCell?.(selectedCell.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-indigo-600/90 text-white text-[11px] font-bold shadow-sm hover:bg-indigo-600 transition-colors disabled:opacity-50"
                  disabled={!onFocusCell}
                  title="Center this cell on the map"
                >
                  <LocateFixed size={12} />
                  Center
                </button>
              </div>
            </div>
          </div>
        )}

        {topCells.length === 0 ? (
          <div className="bg-white/50 backdrop-blur-xl border border-white/60 rounded-2xl p-6 text-center">
            <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3">
              <Grid3X3 size={18} className="text-slate-400" />
            </div>
            <div className="text-xs font-medium text-slate-500">
              {enabled && bounds
                ? "No victims detected in ROI"
                : "Enable ROI and draw a region to analyze"}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {topCells.map((cell) => (
              <div
                key={cell.id}
                onClick={() => onSelectCell?.(cell.id === selectedCellId ? null : cell.id)}
                className={clsx(
                  "group bg-white/50 hover:bg-white border border-white/60 hover:border-white rounded-xl p-3 transition-all duration-200 cursor-pointer backdrop-blur-sm",
                  cell.id === selectedCellId && "ring-2 ring-indigo-400/60 border-white"
                )}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className={clsx(
                      "w-2 h-2 rounded-full",
                      getDensityColor(cell.densityLevel)
                    )} />
                    <span className="text-xs font-bold text-slate-700 font-mono">
                      Cell {cell.id}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      ({cell.row}, {cell.col})
                    </span>
                  </div>
                  <span className={clsx(
                    "text-[10px] font-bold px-2 py-0.5 rounded-full",
                    cell.densityLevel === 'critical' && "bg-red-100 text-red-700",
                    cell.densityLevel === 'high' && "bg-orange-100 text-orange-700",
                    cell.densityLevel === 'medium' && "bg-amber-100 text-amber-700",
                    cell.densityLevel === 'low' && "bg-emerald-100 text-emerald-700",
                    cell.densityLevel === 'none' && "bg-slate-100 text-slate-600"
                  )}>
                    {cell.victimCount} {cell.victimCount === 1 ? 'victim' : 'victims'}
                  </span>
                </div>

                {/* Density Bar */}
                <div className={clsx(
                  "h-1.5 rounded-full overflow-hidden",
                  getDensityBarBg(cell.densityLevel)
                )}>
                  <div
                    className={clsx(
                      "h-full rounded-full transition-all duration-500",
                      getDensityColor(cell.densityLevel)
                    )}
                    style={{ width: `${(cell.victimCount / maxVictimCount) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Clear ROI Button */}
      {enabled && bounds && (
        <div className="px-6 py-4 shrink-0 border-t border-white/30">
          <button
            onClick={() => {
              onSelectCell?.(null);
              onClearROI();
            }}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 hover:border-red-500/30 text-red-600 text-xs font-bold uppercase tracking-wide transition-all duration-200"
          >
            <X size={14} />
            Clear ROI
          </button>
        </div>
      )}
    </div>
  );
}
