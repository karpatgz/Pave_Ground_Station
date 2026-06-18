import { useEffect, useState, type ReactNode } from "react";
import type { AppModel, AppRoute, ROIBounds } from "../../types";
import { MapPanel } from "../blocks/MapPanel";
import { BackgroundBlobs } from "./BackgroundBlobs";
import {
  LayoutGrid,
  Activity,
  FileText,
  Settings,
  Bell,
  Radio
} from "lucide-react";
import clsx from "clsx";
import type { GeoJSON } from "geojson";

interface NavItem {
  key: AppRoute;
  label: string;
  icon: React.ElementType;
}

const navItems: NavItem[] = [
  { key: "dashboard", label: "Mission Control", icon: LayoutGrid },
  { key: "detections", label: "Live Detections", icon: Activity },
  { key: "logs", label: "System Logs", icon: FileText },
  { key: "settings", label: "Configuration", icon: Settings },
];

export function AppShell({
  model,
  route,
  connected,
  onRouteChange,
  roiEnabled,
  roiBounds,
  roiDrawMode,
  roiGridGeoJSON,
  selectedRoiCellId,
  onRoiCellSelect,
  roiCellFocusRequest,
  onRoiBoundsChange,
  onRoiDrawCancel,
  children
}: {
  model: AppModel;
  route: AppRoute;
  connected: boolean;
  onRouteChange: (r: AppRoute) => void;
  roiEnabled?: boolean;
  roiBounds?: ROIBounds | null;
  roiDrawMode?: boolean;
  roiGridGeoJSON?: GeoJSON.FeatureCollection;
  selectedRoiCellId?: string | null;
  onRoiCellSelect?: (cellId: string | null) => void;
  roiCellFocusRequest?: { cellId: string; nonce: number } | null;
  onRoiBoundsChange?: (bounds: ROIBounds) => void;
  onRoiDrawCancel?: () => void;
  children: ReactNode;
}) {
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1200);
  const [isMinimized, setIsMinimized] = useState(false);

  useEffect(() => {
    document.documentElement.classList.remove("dark");
    document.documentElement.setAttribute("data-theme", "light");

    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isMobile = windowWidth < 768;
  const isTablet = windowWidth >= 768 && windowWidth < 1024;

  // Test override: `?showMarkers=1` forces MapPanel to render victim detection
  // markers on the global map background. Production default stays
  // `showVictimMarkers={false}` to keep the dashboard uncluttered; system
  // tests opt-in so they can assert on `data-victim-id` markers.
  const showVictimMarkersOverride =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("showMarkers") === "1";
  
  // Calculate offsets for map framing
  let leftUiOffset = 0;
  let bottomUiOffset = 0;

  if (windowWidth >= 1024) { // Desktop
    leftUiOffset = 88 + 24 + 480 + 24; // nav + gap + panel + padding
  } else if (isTablet) {
    leftUiOffset = isMinimized ? 88 + 24 : 88 + 24 + 400 + 24;
  } else if (isMobile) {
    bottomUiOffset = isMinimized ? 0 : 350; // Mobile bottom panel height
  }

  return (
     <div className="relative h-screen w-full bg-slate-50 overflow-hidden font-sans text-slate-600 antialiased selection:bg-indigo-500 selection:text-white">

        {/*
          ARIA-live region announcing edge-link status to assistive tech AND
          providing a stable selector for system tests (`data-testid="ws-connection-status"`).
          Visually hidden via the `sr-only` Tailwind utility; kept in the live DOM so
          tests can assert connection state without depending on the floating LoRaStatus
          component (which is mounted only on certain routes).
        */}
        <div
          role="status"
          aria-live="polite"
          data-testid="ws-connection-status"
          data-connected={connected ? "true" : "false"}
          style={{
            position: "absolute",
            width: 1,
            height: 1,
            padding: 0,
            margin: -1,
            overflow: "hidden",
            clip: "rect(0,0,0,0)",
            whiteSpace: "nowrap",
            border: 0,
          }}
        >
          {connected ? "Connected" : "Disconnected"}
        </div>

        {/* Layer 0: Global Map Background */}
        <div className="absolute inset-0 z-0 pointer-events-auto transition-transform duration-[2s] ease-in-out">
           <MapPanel
             model={model}
             roiEnabled={roiEnabled}
             roiBounds={roiBounds ?? null}
             roiDrawMode={roiDrawMode}
             roiGridGeoJSON={roiGridGeoJSON}
             selectedRoiCellId={selectedRoiCellId}
             onRoiCellSelect={onRoiCellSelect}
             roiCellFocusRequest={roiCellFocusRequest}
             onRoiBoundsChange={onRoiBoundsChange}
             onRoiDrawCancel={onRoiDrawCancel}
             showVictimMarkers={showVictimMarkersOverride}
             leftUiOffset={leftUiOffset}
             bottomUiOffset={bottomUiOffset}
           />
           <BackgroundBlobs />
           {/* Cinematic Vignette */}
           <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_50%,transparent_20%,rgba(15,23,42,0.15)_100%)]" />
           {/* Grainy Texture Overlay */}
           <div className="absolute inset-0 pointer-events-none opacity-[0.03] mix-blend-overlay bg-[url('data:image/svg+xml,%3Csvg viewBox=%220 0 200 200%22 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cfilter id=%22noiseFilter%22%3E%3CfeTurbulence type=%22fractalNoise%22 baseFrequency=%220.65%22 numOctaves=%223%22 stitchTiles=%22stitch%22/%3E%3C/filter%3E%3Crect width=%22100%25%22 height=%22100%25%22 filter=%22url(%23noiseFilter)%22/%3E%3C/svg%3E')]" />
        </div>

        {/* Layer 1: Floating Interface */}
        <div className={clsx(
          "absolute inset-0 z-10 pointer-events-none p-3 md:p-6 flex flex-col md:flex-row gap-3 md:gap-6",
          isMobile && !isMinimized && "justify-end"
        )}>
           
           <div className="flex flex-row md:flex-col gap-3 md:gap-6 h-auto md:h-full">
              {/* Component: Floating Dock Navigation */}
              <nav className="pointer-events-auto flex flex-row md:flex-col justify-between p-2 md:py-5 md:px-3 bg-white/45 backdrop-blur-[32px] saturate-[180%] border border-white/40 shadow-[0_8px_32px_0_rgba(31,38,135,0.07)] rounded-[20px] md:rounded-[24px] w-full md:w-[88px] transition-all hover:bg-white/55 hover:shadow-slate-900/10 duration-500 ease-out-expo relative overflow-hidden">
                 {/* Inner Glow */}
                 <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.5),transparent)] opacity-50" />
                 
                 {/* Brand / Logo - Hidden on tiny mobile to save space */}
                 <div className="hidden md:flex flex-col items-center gap-4 relative z-10">
                   <div className="w-12 h-12 rounded-2xl bg-slate-900 flex items-center justify-center text-white shadow-lg shadow-slate-900/20 shrink-0 relative overflow-hidden group-hover/dock:scale-105 transition-transform duration-500">
                      <div className="absolute inset-0 bg-gradient-to-tr from-indigo-500 to-purple-500 opacity-0 group-hover/dock:opacity-100 transition-opacity duration-500" />
                      <img src="/logo.png" alt="Logo" className="h-6 w-auto brightness-0 invert relative z-10" onError={(e) => e.currentTarget.style.display = 'none'} />
                   </div>
                 </div>

                 {/* Navigation Items */}
                 <div className="flex flex-row md:flex-col items-center gap-2 md:gap-3 flex-1 md:flex-none justify-around md:justify-center">
                    {navItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = item.key === route;
                      return (
                        <button
                          key={item.key}
                          onClick={() => onRouteChange(item.key)}
                          className={clsx(
                            "relative p-2.5 md:p-3.5 rounded-xl md:rounded-2xl transition-all duration-300 ease-out group/btn",
                            isActive 
                              ? "bg-white text-slate-900 shadow-xl shadow-slate-200/50 scale-105 ring-1 ring-slate-100" 
                              : "text-slate-400 hover:text-slate-800 hover:bg-white/50 hover:scale-105"
                          )}
                        >
                          <Icon size={isMobile ? 20 : 24} strokeWidth={isActive ? 2 : 1.5} className="relative z-10" />
                          {isActive && (
                            <div className="absolute inset-0 bg-gradient-to-tr from-white to-slate-50 rounded-xl md:rounded-2xl opacity-50 blur-sm -z-0" />
                          )}
                        </button>
                      );
                    })}
                 </div>

                 {/* Minimize / Toggle button for mobile/tablet */}
                 <div className="flex md:hidden items-center px-2">
                    <button 
                      onClick={() => setIsMinimized(!isMinimized)}
                      className="p-2.5 rounded-xl bg-slate-900 text-white shadow-lg"
                    >
                       <LayoutGrid size={20} />
                    </button>
                 </div>

                 {/* Bottom Actions - Hidden on mobile */}
                 <div className="hidden md:flex flex-col items-center gap-4">
                    <button className="p-3 text-slate-400 hover:text-slate-900 hover:bg-white/50 rounded-2xl transition-all">
                       <Bell size={22} strokeWidth={1.5} />
                    </button>
                    
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-slate-100 to-white ring-1 ring-white shadow-md p-0.5 cursor-pointer hover:ring-2 hover:ring-indigo-100 transition-all">
                       <div className="w-full h-full rounded-full bg-slate-200 flex items-center justify-center overflow-hidden">
                          <span className="text-xs font-bold text-slate-600">{model.operator.name.charAt(0)}</span>
                       </div>
                    </div>
                 </div>
              </nav>
           </div>

           {/* Main Content Viewport */}
           <main className={clsx(
             "flex-1 min-w-0 relative transition-all duration-500 ease-out-expo",
             isMobile ? "h-[350px] w-full" : "h-full",
             isMinimized && "translate-y-full md:translate-y-0 md:-translate-x-[calc(100%+48px)] opacity-0 pointer-events-none"
           )}>
              {/* Show/Hide handle for minimized state */}
              {isMinimized && (
                <button
                  onClick={() => setIsMinimized(false)}
                  className="absolute bottom-6 left-1/2 -translate-x-1/2 md:left-0 md:translate-x-0 md:top-1/2 md:-translate-y-1/2 pointer-events-auto p-4 bg-slate-900 text-white rounded-2xl shadow-2xl flex items-center gap-3 animate-bounce-horizontal"
                >
                   <LayoutGrid size={24} />
                   <span className="font-bold text-sm pr-2">Open Tactical Panel</span>
                </button>
              )}

              <div className="w-full h-full animate-fade-in-up">
                 {children}
              </div>
           </main>

        </div>
     </div>
  );
}
