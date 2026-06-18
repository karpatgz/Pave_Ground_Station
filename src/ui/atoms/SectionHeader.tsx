import styles from "./SectionHeader.module.css";

export function SectionHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className={styles.header}>
      <div className={styles.titleRow}>
        <div className={styles.title}>{title}</div>
      </div>
      {subtitle ? <div className={styles.subtitle}>{subtitle}</div> : null}
    </div>
  );
}

