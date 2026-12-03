import { useEffect, useRef } from "react";

interface Star {
  x: number;
  y: number;
  r: number;
  alpha: number;
  twinkleSpeed: number;
  phase: number;
  depth: number;
  tint: string;
}

export function CosmicRadarCanvas() {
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

    const tints = ["#babcd9", "#8891f2", "#ffffff", "#57f287"];
    const stars: Star[] = Array.from({ length: 64 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.8 + Math.random() * 1.6,
      alpha: 0.2 + Math.random() * 0.55,
      twinkleSpeed: 0.6 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      depth: 0.3 + Math.random() * 0.7,
      tint: i % 11 === 0 ? tints[3] : i % 3 === 0 ? tints[1] : tints[0],
    }));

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
      pointerX += (targetX - pointerX) * 0.06;
      pointerY += (targetY - pointerY) * 0.06;

      const cx = width * 0.5 + pointerX * 14;
      const cy = height * 0.5 + pointerY * 10;

      // Subtle concentric radar rings
      const radii = [160, 270, 390];
      radii.forEach((radius, idx) => {
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle =
          idx === 0 ? "rgba(88, 101, 242, 0.24)" : "rgba(186, 188, 217, 0.11)";
        ctx.lineWidth = 1;
        if (idx === 0) ctx.setLineDash([4, 8]);
        else ctx.setLineDash([]);
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // Rotating radar sweep sector
      if (!reduceMotion) {
        const angle = t * 0.35;
        const sweepRadius = 390;
        const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, sweepRadius);
        grad.addColorStop(0, "rgba(88, 101, 242, 0.16)");
        grad.addColorStop(1, "rgba(88, 101, 242, 0)");

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, sweepRadius, angle - 0.45, angle);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        // Leading sweep line
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(
          cx + Math.cos(angle) * sweepRadius,
          cy + Math.sin(angle) * sweepRadius,
        );
        ctx.strokeStyle = "rgba(136, 145, 242, 0.28)";
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.restore();
      }

      // Starfield with depth parallax
      for (const s of stars) {
        const sx = s.x * width + pointerX * 18 * s.depth;
        const sy = s.y * height + pointerY * 14 * s.depth;
        const twinkle = reduceMotion
          ? 1
          : 0.65 + 0.35 * Math.sin(t * s.twinkleSpeed + s.phase);

        ctx.globalAlpha = s.alpha * twinkle;
        ctx.fillStyle = s.tint;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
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
