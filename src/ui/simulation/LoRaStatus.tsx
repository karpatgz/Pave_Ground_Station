/**
 * LoRa connection status indicator showing bandwidth, latency, and packet loss.
 */
import type { LoRaStats } from "../../types";
import styles from "./LoRaStatus.module.css";

type Props = {
  stats: LoRaStats | null;
  className?: string;
  isReconnecting?: boolean;
  reconnectAttempts?: number;
};

function IconWifi() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M5 12.55a11 11 0 0 1 14.08 0" />
      <path d="M1.42 9a16 16 0 0 1 21.16 0" />
      <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
      <circle cx="12" cy="20" r="1" fill="currentColor" />
    </svg>
  );
}

function IconWifiOff() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="1" y1="1" x2="23" y2="23" />
      <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" />
      <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" />
      <path d="M10.71 5.05A16 16 0 0 1 22.58 9" />
      <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88" />
      <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
      <circle cx="12" cy="20" r="1" fill="currentColor" />
    </svg>
  );
}

function formatBandwidth(bps: number): string {
  if (bps >= 1000) {
    return `${(bps / 1000).toFixed(1)} kbps`;
  }
  return `${bps} bps`;
}

function getLatencyClass(ms: number): string {
  if (ms < 100) return styles.good;
  if (ms < 300) return styles.warn;
  return styles.bad;
}

function getPacketLossClass(percent: number): string {
  if (percent < 1) return styles.good;
  if (percent < 5) return styles.warn;
  return styles.bad;
}

export function LoRaStatus({ stats, className, isReconnecting = false, reconnectAttempts = 0 }: Props) {
  const isConnected = stats?.connected ?? false;

  // Determine connection state label
  let connectionLabel = "LoRa Disconnected";
  if (isReconnecting) {
    connectionLabel = reconnectAttempts > 0
      ? `Reconnecting... (attempt ${reconnectAttempts})`
      : "Reconnecting...";
  } else if (isConnected) {
    connectionLabel = "LoRa Connected";
  }

  return (
    <div
      className={[styles.status, isConnected ? styles.connected : styles.disconnected, className]
        .filter(Boolean)
        .join(" ")}
    >
      <div
        className={styles.connectionIndicator}
        data-testid="ws-connection-status"
        data-connected={isConnected ? "true" : "false"}
      >
        {isConnected ? <IconWifi /> : <IconWifiOff />}
        <span className={styles.connectionLabel}>{connectionLabel}</span>
      </div>

      {stats && isConnected && (
        <div className={styles.metrics}>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>BW</span>
            <span className={styles.metricValue}>{formatBandwidth(stats.bandwidthBps)}</span>
          </div>

          <div className={styles.divider} />

          <div className={styles.metric}>
            <span className={styles.metricLabel}>Latency</span>
            <span className={[styles.metricValue, getLatencyClass(stats.latencyMs)].join(" ")}>
              {stats.latencyMs}ms
            </span>
          </div>

          <div className={styles.divider} />

          <div className={styles.metric}>
            <span className={styles.metricLabel}>Loss</span>
            <span className={[styles.metricValue, getPacketLossClass(stats.packetLossPercent)].join(" ")}>
              {stats.packetLossPercent.toFixed(1)}%
            </span>
          </div>

          <div className={styles.divider} />

          <div className={styles.metric}>
            <span className={styles.metricLabel}>Msgs</span>
            <span className={styles.metricValue}>{stats.messagesReceived}</span>
          </div>
        </div>
      )}
    </div>
  );
}
