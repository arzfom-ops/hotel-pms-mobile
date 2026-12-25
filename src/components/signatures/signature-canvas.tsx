"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

export interface SignaturePadHandle {
  clear: () => void;
  isEmpty: () => boolean;
  toPngDataUrl: () => string | null;
}

interface Point {
  x: number;
  y: number;
}

const INK_COLOR = "#0b1c30";
const INK_WIDTH = 2.4;
const EXPORT_WIDTH = 640;

/**
 * Lightweight HTML5 canvas signature pad: pointer events cover mouse, pen and
 * touch. Points are stored normalised so rotation/resize never clips a stroke.
 */
export const SignatureCanvas = forwardRef<
  SignaturePadHandle,
  {
    height?: number;
    disabled?: boolean;
    onChange?: (hasInk: boolean) => void;
  }
>(function SignatureCanvas({ height = 200, disabled = false, onChange }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Point[][]>([]);
  const drawingRef = useRef(false);
  const sizeRef = useRef({ width: 1, height: 1, dpr: 1 });
  const [hasInk, setHasInk] = useState(false);

  const notify = useCallback(
    (value: boolean) => {
      setHasInk(value);
      onChange?.(value);
    },
    [onChange],
  );

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const { width, height: cssHeight, dpr } = sizeRef.current;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, cssHeight);
    context.lineWidth = INK_WIDTH;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = INK_COLOR;

    for (const stroke of strokesRef.current) {
      if (stroke.length === 0) continue;
      if (stroke.length === 1) {
        const point = stroke[0];
        context.beginPath();
        context.arc(point.x * width, point.y * cssHeight, INK_WIDTH / 2, 0, Math.PI * 2);
        context.fillStyle = INK_COLOR;
        context.fill();
        continue;
      }

      context.beginPath();
      context.moveTo(stroke[0].x * width, stroke[0].y * cssHeight);
      for (let index = 1; index < stroke.length - 1; index += 1) {
        const current = stroke[index];
        const next = stroke[index + 1];
        const midX = ((current.x + next.x) / 2) * width;
        const midY = ((current.y + next.y) / 2) * cssHeight;
        context.quadraticCurveTo(current.x * width, current.y * cssHeight, midX, midY);
      }
      const last = stroke[stroke.length - 1];
      context.lineTo(last.x * width, last.y * cssHeight);
      context.stroke();
    }
  }, []);

  const resize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cssWidth = Math.max(1, rect.width);
    const cssHeight = Math.max(1, rect.height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    sizeRef.current = { width: cssWidth, height: cssHeight, dpr };
    redraw();
  }, [redraw]);

  useEffect(() => {
    resize();
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => resize());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [resize]);

  useImperativeHandle(
    ref,
    () => ({
      clear() {
        strokesRef.current = [];
        redraw();
        notify(false);
      },
      isEmpty() {
        return strokesRef.current.length === 0;
      },
      toPngDataUrl() {
        const canvas = canvasRef.current;
        if (!canvas || strokesRef.current.length === 0) return null;

        // Export a downscaled white-background PNG (~10–25 KB) so the bucket
        // stays well under its 200 KB cap.
        const ratio = canvas.height / Math.max(1, canvas.width);
        const exportCanvas = document.createElement("canvas");
        exportCanvas.width = EXPORT_WIDTH;
        exportCanvas.height = Math.max(1, Math.round(EXPORT_WIDTH * ratio));
        const context = exportCanvas.getContext("2d");
        if (!context) return null;
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
        context.drawImage(canvas, 0, 0, exportCanvas.width, exportCanvas.height);
        return exportCanvas.toDataURL("image/png");
      },
    }),
    [notify, redraw],
  );

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / Math.max(1, rect.width),
      y: (event.clientY - rect.top) / Math.max(1, rect.height),
    };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    strokesRef.current.push([pointFromEvent(event)]);
    redraw();
    notify(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled || !drawingRef.current) return;
    event.preventDefault();
    const stroke = strokesRef.current[strokesRef.current.length - 1];
    if (!stroke) return;
    const point = pointFromEvent(event);
    const previous = stroke[stroke.length - 1];
    if (previous && Math.hypot(previous.x - point.x, previous.y - point.y) < 0.002) return;
    stroke.push(point);
    redraw();
  };

  const endStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-outline-variant bg-white">
      <canvas
        ref={canvasRef}
        aria-label="Area tanda tangan"
        role="img"
        style={{ height, touchAction: "none" }}
        className={`block w-full ${disabled ? "opacity-60" : "cursor-crosshair"}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
        onPointerLeave={endStroke}
      />
      {!hasInk ? (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-label-md text-outline">
          Tanda tangan di sini
        </span>
      ) : null}
      <span className="pointer-events-none absolute bottom-3 left-4 right-4 border-t border-dashed border-outline-variant" />
    </div>
  );
});
