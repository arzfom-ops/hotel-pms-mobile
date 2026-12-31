"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, ChevronDown, Loader2, MapPin } from "lucide-react";
import { switchActiveProperty } from "@/app/actions/property";
import { subscriptionStatusLabel } from "@/lib/billing";
import type { MyProperty } from "@/lib/properties";

/**
 * Branch switcher shown next to the hotel name once an account belongs to two or
 * more properties. Selecting a branch calls the server action, which rewrites the
 * active property, then refreshes every server component in place.
 */
export function PropertySwitcher({
  properties,
  variant = "mobile",
}: {
  properties: MyProperty[];
  variant?: "mobile" | "desktop" | "billing";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);

  const current = properties.find((item) => item.isCurrent) ?? properties[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!current) return null;

  const select = (property: MyProperty) => {
    if (property.isCurrent || isPending) {
      setOpen(false);
      return;
    }

    setError(null);
    setPendingId(property.propertyId);
    startTransition(async () => {
      const result = await switchActiveProperty(property.propertyId);
      setPendingId(null);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setOpen(false);
      router.refresh();
    });
  };

  const triggerClass =
    variant === "billing"
      ? "inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-surface-container-low px-4 text-label-md text-on-surface transition hover:bg-surface-container"
      : variant === "desktop"
        ? "inline-flex h-9 max-w-[240px] items-center gap-1.5 rounded-lg bg-surface-container-low px-2.5 text-label-sm text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface"
        : "inline-flex max-w-[190px] items-center gap-1 rounded-full bg-surface-container-low px-2 py-0.5 text-label-sm text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Ganti properti aktif"
        className={triggerClass}
      >
        <Building2 className="h-3.5 w-3.5 flex-shrink-0" strokeWidth={2} />
        <span className="truncate">{current.name}</span>
        <ChevronDown className={`h-3.5 w-3.5 flex-shrink-0 transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="Daftar properti"
          className="absolute left-0 z-[70] mt-1.5 w-72 overflow-hidden rounded-xl bg-surface-container-lowest shadow-xl ring-1 ring-outline-variant/40"
        >
          <p className="border-b border-surface-container px-3 py-2 text-label-sm uppercase tracking-wider text-on-surface-variant">
            Properti Anda ({properties.length})
          </p>
          <ul className="max-h-72 overflow-y-auto py-1">
            {properties.map((property) => {
              const busy = isPending && pendingId === property.propertyId;
              return (
                <li key={property.propertyId}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={property.isCurrent}
                    onClick={() => select(property)}
                    disabled={isPending}
                    className={`flex w-full items-start gap-2 px-3 py-2 text-left transition disabled:opacity-70 ${
                      property.isCurrent ? "bg-primary-soft/60" : "hover:bg-surface-container-low"
                    }`}
                  >
                    <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center">
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                      ) : property.isCurrent ? (
                        <Check className="h-4 w-4 text-primary" strokeWidth={2.4} />
                      ) : (
                        <Building2 className="h-3.5 w-3.5 text-on-surface-variant" strokeWidth={1.9} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-label-md font-semibold text-on-surface">
                          {property.name}
                        </span>
                        {property.isCurrent ? (
                          <span className="rounded bg-primary-container px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-on-primary">
                            Aktif
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1 text-label-sm text-on-surface-variant">
                        <MapPin className="h-3 w-3 flex-shrink-0" strokeWidth={1.9} />
                        <span className="truncate">
                          {property.city ?? "Kota belum diisi"} · {property.roleName}
                        </span>
                      </span>
                      {property.subscriptionStatus !== "ACTIVE" ? (
                        <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-wide text-error">
                          Langganan {subscriptionStatusLabel(property.subscriptionStatus)}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {error ? (
            <p className="border-t border-surface-container bg-error-container px-3 py-2 text-label-sm text-on-error-container">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
