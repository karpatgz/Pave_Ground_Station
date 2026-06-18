"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface GlassPanelProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  hoverEffect?: boolean;
}

export function GlassPanel({ children, className, delay = 0, hoverEffect = false }: GlassPanelProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 15, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={
        hoverEffect
          ? {
              y: -2,
              backgroundColor: "rgba(255, 255, 255, 0.75)",
              boxShadow:
                "0 20px 40px -5px rgba(0, 0, 0, 0.1), inset 0 0 0 1px rgba(255, 255, 255, 0.5)",
            }
          : undefined
      }
      transition={{
        type: "spring",
        stiffness: 100,
        damping: 20,
        delay,
      }}
      className={cn("glass-panel p-6 overflow-hidden transition-colors duration-300", className)}
    >
      {children}
    </motion.div>
  );
}

