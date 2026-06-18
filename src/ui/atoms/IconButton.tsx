import type { ButtonHTMLAttributes, PropsWithChildren } from "react";
import styles from "./IconButton.module.css";

export function IconButton({
  children,
  className,
  ...props
}: PropsWithChildren<{ className?: string } & ButtonHTMLAttributes<HTMLButtonElement>>) {
  return (
    <button {...props} className={[styles.iconButton, className].filter(Boolean).join(" ")}>
      {children}
    </button>
  );
}

