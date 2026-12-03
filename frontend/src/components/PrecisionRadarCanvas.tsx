import { useEffect, useRef } from "react";

export function PrecisionRadarCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduceMotion = motionQuery.matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let isVisible = true;
    let rafId = 0;
    let pointerX = 0;
    let pointerY = 0;
    let targetX = 0;
    let targetY = 0;

    const blips = [
      { angle: 0.65, radiusRatio: 0.56, phase: 0.4 },
      { angle: 2.35, radiusRatio: 0.78, phase: 1.9 },
      { angle: 4.1, radiusRatio: 0.64, phase: 3.3 },
      { angle: 5.4, radiusRatio: 0.88, phase: 4.7 },
    ];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
    };

    const drawFrame = (timeMs: number) => {
      if (!width || !height) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const t = timeMs * 0.001;
      pointerX += (targetX - pointerX) * 0.05;
      pointerY += (targetY - pointerY) * 0.05;

      const cx = width * 0.5 + pointerX * 14;
      const cy = height * 0.5 + pointerY * 10;
      const maxR = Math.min(Math.max(width * 0.36, 220), 420);

      // Subtle architectural crosshairs
      ctx.strokeStyle = "rgba(185, 187, 198, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - maxR * 1.15, cy);
      ctx.lineTo(cx + maxR * 1.15, cy);
      ctx.moveTo(cx, cy - maxR * 1.05);
      ctx.lineTo(cx, cy + maxR * 1.05);
      ctx.stroke();

      // Concentric Mist rings
      const ringRatios = [0.45, 0.72, 1];
      ringRatios.forEach((ratio, idx) => {
        const r = maxR * ratio;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle =
          idx === 1 ? "rgba(185, 187, 198, 0.42)" : "rgba(185, 187, 198, 0.28)";
        ctx.lineWidth = 1;
        if (idx === 0) ctx.setLineDash([4, 6]);
        else ctx.setLineDash([]);
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // Precision degree tick marks on outer ring
      const tickCount = 48;
      ctx.strokeStyle = "rgba(185, 187, 198, 0.45)";
      ctx.lineWidth = 1;
      for (let i = 0; i < tickCount; i++) {
        const a = (i / tickCount) * Math.PI * 2;
        const inner = i % 4 === 0 ? maxR - 8 : maxR - 4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
        ctx.stroke();
      }

      // Single Ember radar sweep
      if (!reduceMotion) {
        const sweepAngle = t * 0.32;
        const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, maxR);
        grad.addColorStop(0, "rgba(255, 89, 0, 0.08)");
        grad.addColorStop(1, "rgba(255, 89, 0, 0)");

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, maxR, sweepAngle - 0.38, sweepAngle);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(
          cx + Math.cos(sweepAngle) * maxR,
          cy + Math.sin(sweepAngle) * maxR,
        );
        ctx.strokeStyle = "rgba(255, 89, 0, 0.32)";
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.restore();
      }

      // Minimal Ember data blips
      for (const blip of blips) {
        const bx = cx + Math.cos(blip.angle) * (maxR * blip.radiusRatio);
        const by = cy + Math.sin(blip.angle) * (maxR * blip.radiusRatio);
        const pulse = reduceMotion ? 0.55 : 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2 + blip.phase));

        ctx.beginPath();
        ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 89, 0, ${pulse.toFixed(2)})`;
        ctx.fill();
      }
    };

    const loop = (now: number) => {
      if (!isVisible || reduceMotion) return;
      drawFrame(now);
      rafId = window.requestAnimationFrame(loop);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (reduceMotion) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      targetY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible && !reduceMotion) {
          cancelAnimationFrame(rafId);
          rafId = window.requestAnimationFrame(loop);
        } else {
          cancelAnimationFrame(rafId);
        }
      },
      { threshold: 0.05 },
    );

    const onMotionChange = () => {
      reduceMotion = motionQuery.matches;
      cancelAnimationFrame(rafId);
      drawFrame(performance.now());
      if (!reduceMotion && isVisible) {
        rafId = window.requestAnimationFrame(loop);
      }
    };

    resize();
    drawFrame(performance.now());
    if (!reduceMotion) {
      rafId = window.requestAnimationFrame(loop);
    }

    observer.observe(canvas);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    motionQuery.addEventListener("change", onMotionChange);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full"
    />
  );
}
