"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { smallButton } from "@/components/styles";
import { shiftSummaryText } from "@/lib/shift";
import type { Shift } from "@/lib/types";

export function ShiftSummaryButton({
  shift,
  propertyName,
  staffName,
  className = "",
}: {
  shift: Shift;
  propertyName: string;
  staffName: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copySummary() {
    const text = shiftSummaryText(shift, propertyName, staffName);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={copySummary}
      className={`${smallButton} flex-shrink-0 whitespace-nowrap ${className}`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-tertiary" strokeWidth={2.2} />
      ) : (
        <Copy className="h-3.5 w-3.5" strokeWidth={1.9} />
      )}
      {copied ? "Tersalin!" : "Salin Ringkasan WA"}
    </button>
  );
}
