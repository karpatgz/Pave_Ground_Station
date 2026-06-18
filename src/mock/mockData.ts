import type { AppModel, Mission, MissionStatus, Transmission, Vehicle, Victim } from "../types";

const now = new Date();

function minutesAgo(m: number) {
  return new Date(now.getTime() - m * 60 * 1000);
}

function seeded(id: number) {
  let x = id * 9973;
  return () => {
    x = (x * 1664525 + 1013904223) % 4294967296;
    return x / 4294967296;
  };
}

// Güzelyurt/Kalkanli, North Cyprus - User's location area
const GUZELYURT = {
  center: { lat: 35.247, lon: 33.023 },
  // Victim positions spread across the mission area (~2km radius)
  victimPositions: [
    { lat: 35.249, lon: 33.018 }, // west of center
    { lat: 35.244, lon: 33.026 }, // southeast
    { lat: 35.252, lon: 33.021 }, // north
    { lat: 35.246, lon: 33.030 }, // east
    { lat: 35.241, lon: 33.019 }, // south
    { lat: 35.254, lon: 33.028 }, // northeast
    { lat: 35.248, lon: 33.014 }, // far west
    { lat: 35.243, lon: 33.033 }, // far east
    { lat: 35.239, lon: 33.024 }, // far south
    { lat: 35.256, lon: 33.017 }, // far north
    { lat: 35.247, lon: 33.023 }, // center (user location)
    { lat: 35.250, lon: 33.031 } // northeast boundary
  ],
  // UAV positions - patrolling around user
  uavPositions: [
    { lat: 35.255, lon: 33.015, heading: 135 }, // NW patrol heading SE
    { lat: 35.240, lon: 33.032, heading: 315 }, // SE coverage heading NW
    { lat: 35.247, lon: 33.010, heading: 90 } // west, heading east
  ]
};

export function createMockAppModel(): AppModel {
  const vehicles: Vehicle[] = [
    {
      id: "UAV-01",
      label: "Falcon-1",
      connected: true,
      linkQuality: 0.86,
      gpsHdop: 1.1,
      satellites: 14,
      battery: 0.72,
      altitudeM: 84,
      speedMps: 9.4,
      lat: GUZELYURT.uavPositions[0].lat,
      lon: GUZELYURT.uavPositions[0].lon,
      headingDeg: GUZELYURT.uavPositions[0].heading,
      lastSeenAt: minutesAgo(0)
    },
    {
      id: "UAV-02",
      label: "Falcon-2",
      connected: true,
      linkQuality: 0.73,
      gpsHdop: 1.6,
      satellites: 12,
      battery: 0.64,
      altitudeM: 91,
      speedMps: 8.7,
      lat: GUZELYURT.uavPositions[1].lat,
      lon: GUZELYURT.uavPositions[1].lon,
      headingDeg: GUZELYURT.uavPositions[1].heading,
      lastSeenAt: minutesAgo(0)
    },
    {
      id: "UAV-03",
      label: "Falcon-3",
      connected: false,
      linkQuality: 0.2,
      gpsHdop: 3.2,
      satellites: 7,
      battery: 0.39,
      altitudeM: 0,
      speedMps: 0,
      lat: GUZELYURT.uavPositions[2].lat,
      lon: GUZELYURT.uavPositions[2].lon,
      headingDeg: GUZELYURT.uavPositions[2].heading,
      lastSeenAt: minutesAgo(6)
    }
  ];

  const mission: Mission = {
    id: "MIS-2025-12-24-A",
    name: "Earthquake Response — Güzelyurt/Kalkanli",
    areaLabel: "Grid: 35.235–35.260, 33.005–33.040",
    status: "STARTED" satisfies MissionStatus,
    startTime: minutesAgo(18),
    endTime: null
  };

  const victims: Victim[] = [];

  const transmissions: Transmission[] = [];
  for (let i = 0; i < 26; i += 1) {
    const r = seeded(i + 20);
    const kind = r() > 0.65 ? "ACK" : r() > 0.12 ? "METADATA" : "RETRY";
    const status = r() > 0.08 ? "SUCCESS" : "ERROR";
    transmissions.push({
      id: `T-${i + 1}`,
      at: minutesAgo(20 - Math.floor(i * 0.7)),
      kind,
      vehicleId: r() > 0.45 ? "UAV-01" : "UAV-02",
      bytes: kind === "METADATA" ? Math.floor(120 + r() * 180) : Math.floor(18 + r() * 38),
      status,
      rttMs: kind === "ACK" ? Math.floor(180 + r() * 380) : null,
      note: status === "ERROR" ? "ACK timeout; queued retry" : kind === "RETRY" ? "Retry after backoff" : null
    });
  }

  const model: AppModel = {
    operator: { name: "Ground Station", role: "Rescue Coordinator" },
    mission,
    vehicles,
    victims,
    transmissions,
    camera: { label: "Thermal + RGB (edge)", status: "LIVE" },
    kpis: {
      victimsDetected: 0,
      victimsConfirmed: 0,
      victimsRescued: 0,
      avgConfidence: 0,
      linkQuality: (() => {
        const connected = vehicles.filter((v) => v.connected);
        if (connected.length === 0) return 0;
        return connected.reduce((acc, v) => acc + v.linkQuality, 0) / connected.length;
      })(),
      lastPacketSecondsAgo: 7
    }
  };

  return model;
}
