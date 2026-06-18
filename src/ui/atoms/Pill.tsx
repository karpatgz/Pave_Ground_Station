import type { PropsWithChildren } from "react";
import styles from "./Pill.module.css";

type Tone = "neutral" | "good" | "warn" | "bad";

export function Pill({ children, tone = "neutral" }: PropsWithChildren<{ tone?: Tone }>) {
  return <span className={[styles.pill, styles[tone]].filter(Boolean).join(" ")}>{children}</span>;
}

