import styles from "./BackgroundBlobs.module.css";

export function BackgroundBlobs() {
  return (
    <div className={styles.container}>
      <div className={[styles.blob, styles.blob2].join(" ")} />
      <div className={[styles.blob, styles.blob3].join(" ")} />
    </div>
  );
}
