import type { ButtonHTMLAttributes, PropsWithChildren } from "react";
import styles from "./Button.module.css";

type Intent = "primary" | "secondary" | "danger";

export function Button({
  children,
  intent,
  className,
  ...props
}: PropsWithChildren<{ intent: Intent; className?: string } & ButtonHTMLAttributes<HTMLButtonElement>>) {
  return (
    <button
      {...props}
      className={[styles.button, styles[intent], props.disabled ? styles.disabled : "", className]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </button>
  );
}

