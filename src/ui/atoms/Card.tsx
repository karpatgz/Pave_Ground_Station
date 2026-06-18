import type { PropsWithChildren } from "react";
import clsx from "clsx";

export function Card({ children, className }: PropsWithChildren<{ className?: string }>) {
  return (
    <div 
      className={clsx(
        "bg-white border border-slate-100 shadow-sm rounded-xl transition-all duration-300 hover:shadow-md hover:border-slate-200", 
        className
      )}
    >
      {children}
    </div>
  );
}

