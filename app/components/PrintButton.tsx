"use client";

import type { ReactNode } from "react";

/** Opens the browser's print dialog (which can also save the page as PDF). */
export default function PrintButton({
  className = "sd-btn sd-btn--gold",
  children = "Print / Save PDF",
}: {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <button type="button" className={className} onClick={() => window.print()}>
      {children}
    </button>
  );
}
