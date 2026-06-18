"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Battery,
  Clock,
  Cpu,
  Crosshair,
  MapPin,
  Navigation,
  ShieldCheck,
  Signal,
} from "lucide-react";
import { BackgroundDecoration } from "@/components/ui/BackgroundDecoration";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { cn } from "@/lib/utils";

// Dynamically import Map to avoid SSR issues with Leaflet
const Map = dynamic(() => import("@/components/dashboard/Map"), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-brand-beige animate-pulse" />,
});

export default function GroundStation() {
  const [telemetry, setTelemetry] = useState({
    battery: 84,
    rssi: -65,
    altitude: 42.5,
    speed: 12.8,
    lat: 39.92077,
    lng: 32.85411,
    temp: 45,
    power: 28.4,
  });

  const [detections, setDetections] = useState([
    { id: 1, type: "Person", confidence: 0.98, time: "12:45:02", location: "Sector 4-A" },
    { id: 2, type: "Person", confidence: 0.82, time: "12:48:15", location: "Sector 7-B" },
    { id: 3, type: "Person", confidence: 0.76, time: "12:52:10", location: "Sector 2-C" },
  ]);

  // Mock telemetry updates
  useEffect(() => {
    const interval = setInterval(() => {
      setTelemetry((prev) => ({
        ...prev,
        battery: Math.max(0, prev.battery - 0.01),
        altitude: prev.altitude + (Math.random() - 0.5) * 0.5,
        speed: Math.max(0, prev.speed + (Math.random() - 0.5)),
        power: 25 + Math.random() * 10,
      }));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-brand-beige text-brand-navy">
      <BackgroundDecoration />

      {/* Noise Texture Overlay */}
      <div className="bg-noise absolute inset-0 z-[1]" />

      {/* Background Map */}
      <div className="absolute inset-0 z-0 opacity-60">
        <Map lat={telemetry.lat} lng={telemetry.lng} detections={detections} />
      </div>

      {/* Main Grid Layout */}
      <div className="relative z-10 h-full w-full p-4 md:p-6 grid grid-rows-[auto_1fr_auto] gap-4 md:gap-6 pointer-events-none">
        {/* Header Section */}
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 pointer-events-auto">
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: "circOut" }}
            className="flex flex-col gap-2"
          >
            <GlassPanel className="py-2 px-4 md:py-3 md:px-5 flex items-center gap-4 !rounded-2xl !bg-white/70">
              <div className="w-8 h-8 md:w-10 md:h-10 bg-brand-navy rounded-xl flex items-center justify-center shadow-lg shadow-brand-navy/20">
                <ShieldCheck className="text-white w-4 h-4 md:w-5 md:h-5" />
              </div>
              <div>
                <h1 className="text-lg md:text-xl font-bold tracking-tight text-brand-navy uppercase font-mono leading-none">
                  PAVE <span className="text-brand-pink">Control</span>
                </h1>
                <div className="flex items-center gap-2 text-[8px] md:text-[10px] font-bold tracking-widest text-brand-navy/60 uppercase mt-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.6)]" />
                  Live Uplink
                </div>
              </div>
            </GlassPanel>
          </motion.div>

          <div className="flex gap-4 self-end md:self-auto">
            <GlassPanel className="py-2 px-4 md:px-6 flex items-center gap-6 md:gap-8 !rounded-2xl" delay={0.1}>
              <div className="flex flex-col items-center">
                <div className="flex items-center gap-2 text-brand-navy mb-0.5">
                  <Battery
                    className={cn(
                      "w-3 h-3 md:w-4 md:h-4",
                      telemetry.battery < 20 ? "text-red-500" : "text-brand-navy"
                    )}
                  />
                  <span className="text-sm md:text-lg font-mono font-bold tracking-tight">
                    {telemetry.battery.toFixed(0)}%
                  </span>
                </div>
                <span className="text-[8px] md:text-[9px] uppercase tracking-widest font-bold text-brand-navy/40">
                  Battery
                </span>
              </div>
              <div className="w-px h-6 md:h-8 bg-brand-navy/10" />
              <div className="flex flex-col items-center">
                <div className="flex items-center gap-2 text-brand-navy mb-0.5">
                  <Signal className="w-3 h-3 md:w-4 md:h-4" />
                  <span className="text-sm md:text-lg font-mono font-bold tracking-tight">{telemetry.rssi} dBm</span>
                </div>
                <span className="text-[8px] md:text-[9px] uppercase tracking-widest font-bold text-brand-navy/40">
                  Signal
                </span>
              </div>
            </GlassPanel>
          </div>
        </header>

        {/* Center - Empty for Map Visibility */}
        <div className="pointer-events-none min-h-[100px]" />

        {/* Bottom Dashboard Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 pointer-events-auto h-auto md:h-64">
          {/* Telemetry Panel (Left) */}
          <div className="col-span-1 md:col-span-4 lg:col-span-3 flex flex-col justify-end">
            <GlassPanel className="flex flex-col gap-3 md:gap-5 !bg-white/60" delay={0.2}>
              <div className="flex items-center justify-between border-b border-brand-navy/5 pb-2 md:pb-3">
                <h2 className="text-[10px] md:text-xs font-bold text-brand-navy uppercase tracking-widest flex items-center gap-2">
                  <Activity className="w-3 h-3 text-brand-pink" /> Flight Data
                </h2>
                <div className="px-1.5 py-0.5 rounded bg-brand-navy/5 text-[9px] font-mono font-bold text-brand-navy/60">
                  REALTIME
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-2 gap-3 md:gap-y-6 md:gap-x-4">
                <TelemetryStat
                  label="Altitude"
                  value={`${telemetry.altitude.toFixed(1)}`}
                  unit="m"
                  icon={<Navigation className="w-3.5 h-3.5" />}
                />
                <TelemetryStat
                  label="Ground Speed"
                  value={`${telemetry.speed.toFixed(1)}`}
                  unit="km/h"
                  icon={<Activity className="w-3.5 h-3.5" />}
                />
                <TelemetryStat
                  label="Board Temp"
                  value={`${telemetry.temp}`}
                  unit="°C"
                  icon={<Cpu className="w-3.5 h-3.5" />}
                />
                <TelemetryStat
                  label="Consumption"
                  value={`${telemetry.power.toFixed(1)}`}
                  unit="W"
                  icon={<Activity className="w-3.5 h-3.5" />}
                />
              </div>
            </GlassPanel>
          </div>

          {/* Spacer for Map Center visibility */}
          <div className="hidden md:block md:col-span-4 lg:col-span-5" />

          {/* Detections Panel (Right) */}
          <div className="col-span-1 md:col-span-4 lg:col-span-4 flex flex-col justify-end">
            <GlassPanel className="h-64 md:h-full flex flex-col !p-0 overflow-hidden" delay={0.3}>
              <div className="p-5 pb-3 flex justify-between items-center bg-white/20 backdrop-blur-sm border-b border-white/40">
                <h2 className="text-xs font-bold text-brand-navy uppercase tracking-widest flex items-center gap-2">
                  <Crosshair className="w-3 h-3 text-brand-pink" /> Targets
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-brand-pink/20 text-brand-pink text-[10px] font-mono font-bold">
                  {detections.length} ACTIVE
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
                <AnimatePresence mode="popLayout">
                  {detections.map((det) => (
                    <motion.div
                      key={det.id}
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      whileHover={{ scale: 1.02, backgroundColor: "rgba(255,255,255,0.4)" }}
                      className="group cursor-pointer bg-white/20 border border-white/40 rounded-xl p-3 flex justify-between items-center hover:shadow-sm transition-all"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-brand-pink/10 flex items-center justify-center text-brand-pink">
                          <MapPin className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-brand-navy flex items-center gap-2">
                            {det.type}
                            <span className="w-1 h-1 rounded-full bg-brand-pink" />
                            <span className="text-[9px] font-normal opacity-60">ID #{det.id}</span>
                          </div>
                          <div className="text-[10px] text-brand-navy/50 font-mono flex items-center gap-1 mt-0.5">
                            <Clock className="w-2.5 h-2.5" /> {det.time}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-mono text-brand-navy font-bold group-hover:text-brand-pink transition-colors">
                          {(det.confidence * 100).toFixed(0)}%
                        </div>
                        <div className="text-[8px] text-brand-navy/40 uppercase tracking-wider font-bold">
                          Confidence
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
                {detections.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center text-brand-navy/30 gap-2 py-8">
                    <Crosshair className="w-8 h-8 opacity-50" />
                    <span className="text-xs font-bold uppercase tracking-widest">No Targets</span>
                  </div>
                )}
              </div>
            </GlassPanel>
          </div>
        </div>
      </div>
    </main>
  );
}

function TelemetryStat({
  label,
  value,
  unit,
  icon,
}: {
  label: string;
  value: string;
  unit: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 p-2 rounded-lg hover:bg-white/20 transition-colors cursor-default">
      <div className="text-[9px] font-bold text-brand-navy/40 uppercase tracking-widest flex items-center gap-1.5">
        <span className="text-brand-pink">{icon}</span> {label}
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-2xl font-mono text-brand-navy font-bold tracking-tighter">{value}</span>
        <span className="text-xs font-bold text-brand-navy/40 font-mono">{unit}</span>
      </div>
    </div>
  );
}

