import type maplibregl from "maplibre-gl";
import type { LngLatBoundsLike } from "maplibre-gl";
import { Plus, Minus, Scan, Navigation } from "lucide-react";
import clsx from "clsx";

type MapControlsProps = {
  map: maplibregl.Map | null;
  missionBounds: LngLatBoundsLike | null;
  leftUiOffset?: number; // Pixels of UI on left side to offset centering
  onLocateMe?: () => void;
  isLocating?: boolean;
};

export function MapControls({ map, missionBounds, leftUiOffset = 0, onLocateMe, isLocating }: MapControlsProps) {
  if (!map) return null;

  const handleZoomIn = () => map.zoomIn({ duration: 200 });
  const handleZoomOut = () => map.zoomOut({ duration: 200 });
  const handleFitToMission = () => {
    if (!missionBounds) return;
    map.fitBounds(missionBounds, {
      padding: {
        top: 60,
        right: 60,
        bottom: 60,
        left: leftUiOffset + 60
      },
      duration: 500
    });
  };

  const btnClass = "p-2.5 bg-white/90 hover:bg-white text-slate-600 hover:text-slate-900 transition-all rounded-full shadow-lg border border-white/50 active:scale-90 disabled:opacity-50";

  return (
    <div className="absolute bottom-6 right-6 flex flex-col gap-2 z-20 animate-in fade-in slide-in-from-right-4 duration-1000">
      <div className="flex flex-col bg-white/40 backdrop-blur-xl p-1.5 rounded-full border border-white/40 shadow-2xl gap-1.5">
        <button onClick={handleZoomIn} title="Zoom in" className={btnClass}>
          <Plus size={18} strokeWidth={2.5} />
        </button>
        <button onClick={handleZoomOut} title="Zoom out" className={btnClass}>
          <Minus size={18} strokeWidth={2.5} />
        </button>
      </div>

      <button
        onClick={handleFitToMission}
        title="Fit to mission area"
        disabled={!missionBounds}
        className={btnClass}
      >
        <Scan size={18} strokeWidth={2.5} />
      </button>

      {onLocateMe && (
        <button
          onClick={onLocateMe}
          title="My location"
          disabled={isLocating}
          className={clsx(btnClass, isLocating && "text-accent bg-white")}
        >
          <Navigation size={18} strokeWidth={2.5} className={clsx(isLocating && "animate-pulse")} />
        </button>
      )}
    </div>
  );
}
