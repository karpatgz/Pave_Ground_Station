"use client";

import { motion } from "framer-motion";

export function BackgroundDecoration() {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-0 opacity-40 mix-blend-multiply">
      {/* Top Left Gradient Blob */}
      <motion.div
        animate={{
          scale: [1, 1.1, 1],
          x: [0, 20, 0],
          y: [0, -20, 0],
        }}
        transition={{
          duration: 20,
          repeat: Infinity,
          repeatType: "reverse",
        }}
        className="absolute -top-[10%] -left-[10%] w-[50vw] h-[50vw] rounded-full bg-gradient-to-br from-brand-pink/30 to-transparent blur-3xl"
      />

      {/* Bottom Right Gradient Blob */}
      <motion.div
        animate={{
          scale: [1, 1.2, 1],
          x: [0, -30, 0],
          y: [0, 30, 0],
        }}
        transition={{
          duration: 25,
          repeat: Infinity,
          repeatType: "reverse",
        }}
        className="absolute -bottom-[10%] -right-[10%] w-[40vw] h-[40vw] rounded-full bg-gradient-to-tl from-brand-pink/20 to-transparent blur-3xl"
      />

      {/* Center Accent */}
      <motion.div
        animate={{
          opacity: [0.3, 0.5, 0.3],
          scale: [1, 1.05, 1],
        }}
        transition={{
          duration: 15,
          repeat: Infinity,
          repeatType: "reverse",
        }}
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[60vw] h-[60vw] rounded-full bg-brand-pink/5 blur-[100px]"
      />
    </div>
  );
}

