import { useEffect, useRef, useState } from "react";

export interface GlobeLocation {
  name: string;
  region: string;
  lat: number;
  lon: number;
}

export const GLOBE_LOCATIONS: GlobeLocation[] = [
  { name: "London", region: "United Kingdom", lat: 51.5074, lon: -0.1278 },
  { name: "Singapore", region: "Southeast Asia", lat: 1.3521, lon: 103.8198 },
  { name: "New York", region: "United States", lat: 40.7128, lon: -74.006 },
  { name: "San Francisco", region: "United States", lat: 37.7749, lon: -122.4194 },
  { name: "Tokyo", region: "Japan", lat: 35.6762, lon: 139.6503 },
  { name: "Berlin", region: "Germany", lat: 52.52, lon: 13.405 },
  { name: "Sydney", region: "Australia", lat: -33.8688, lon: 151.2093 },
  { name: "Toronto", region: "Canada", lat: 43.6532, lon: -79.3832 },
  { name: "Jakarta", region: "Indonesia", lat: -6.2088, lon: 106.8456 },
];

const ARCS: Array<[number, number]> = [
  [0, 1], // London -> Singapore
  [0, 2], // London -> New York
  [1, 4], // Singapore -> Tokyo
  [2, 3], // New York -> San Francisco
  [1, 6], // Singapore -> Sydney
  [0, 5], // London -> Berlin
];

// Simplified continent polygons [lat, lon] for crisp dot-matrix land rendering
const CONTINENTS: Array<Array<[number, number]>> = [
  // North America
  [[70, -165], [70, -95], [60, -65], [45, -55], [30, -80], [20, -87], [15, -85], [10, -80], [18, -105], [32, -117], [49, -125], [60, -145]],
  // Greenland
  [[78, -68], [82, -25], [72, -20], [60, -45], [68, -55]],
  // South America
  [[11, -74], [8, -60], [-5, -35], [-23, -42], [-38, -58], [-54, -68], [-42, -74], [-18, -71], [-5, -81]],
  // Europe
  [[70, 28], [60, 30], [50, 40], [42, 28], [38, 22], [40, 10], [36, -8], [44, -9], [50, 2], [58, 6], [66, 14]],
  // UK & Ireland
  [[58, -6], [58, -1], [51, 1], [50, -6]],
  // Africa
  [[36, -6], [36, 12], [31, 32], [12, 44], [2, 45], [-15, 40], [-34, 26], [-34, 18], [-15, 12], [4, 9], [5, -8], [15, -17], [28, -13]],
  // Asia
  [[72, 45], [74, 105], [68, 175], [55, 160], [42, 132], [32, 122], [22, 114], [12, 109], [2, 103], [16, 96], [8, 78], [22, 68], [26, 56], [14, 45], [32, 35], [41, 29], [52, 42]],
  // Japan
  [[44, 144], [38, 141], [33, 131], [36, 136], [42, 140]],
  // Indonesia / Maritime SE Asia
  [[5, 96], [-6, 106], [-8, 116], [1, 117], [6, 116], [2, 102]],
  // Australia
  [[-12, 130], [-14, 142], [-25, 153], [-37, 150], [-38, 140], [-32, 128], [-34, 115], [-22, 114]],
];

function pointInPoly(lat: number, lon: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    const intersect = (yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

interface DotPoint {
  x: number;
  y: number;
  z: number;
}

const LAND_DOTS: DotPoint[] = (() => {
  const dots: DotPoint[] = [];
  const step = 4.2;
  for (let lat = -60; lat <= 78; lat += step) {
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const lonStep = step / Math.max(0.28, cosLat);
    for (let lon = -180; lon < 180; lon += lonStep) {
      if (CONTINENTS.some((poly) => pointInPoly(lat, lon, poly))) {
        const phi = (lat * Math.PI) / 180;
        const theta = (lon * Math.PI) / 180;
        dots.push({
          x: Math.cos(phi) * Math.sin(theta),
          y: -Math.sin(phi),
          z: Math.cos(phi) * Math.cos(theta),
        });
      }
    }
  }
  return dots;
})();

function latLonToVec(lat: number, lon: number): DotPoint {
  const phi = (lat * Math.PI) / 180;
  const theta = (lon * Math.PI) / 180;
  return {
    x: Math.cos(phi) * Math.sin(theta),
    y: -Math.sin(phi),
    z: Math.cos(phi) * Math.cos(theta),
  };
}

function rotatePoint(p: DotPoint, yaw: number, pitch: number): DotPoint {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const x1 = p.x * cosY + p.z * sinY;
  const z1 = -p.x * sinY + p.z * cosY;

  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const y2 = p.y * cosP - z1 * sinP;
  const z2 = p.y * sinP + z1 * cosP;

  return { x: x1, y: y2, z: z2 };
}

interface InteractiveGlobeProps {
  variant?: "hero" | "picker";
  selectedLocation?: string;
  onSelectLocation?: (location: string) => void;
  highlightedQuery?: string;
}

export function InteractiveGlobe({
  variant = "hero",
  selectedLocation = "Worldwide",
  onSelectLocation,
  highlightedQuery = "",
}: InteractiveGlobeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hovered, setHovered] = useState<GlobeLocation | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const stateRef = useRef({
    yaw: -0.35,
    pitch: 0.28,
    targetYaw: null as number | null,
    targetPitch: null as number | null,
    velY: 0,
    velP: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    dragDistance: 0,
    projectedPins: [] as Array<{ loc: GlobeLocation; sx: number; sy: number; z: number }>,
  });

  // Smoothly rotate globe to face the selected city when changed externally
  useEffect(() => {
    const match = GLOBE_LOCATIONS.find(
      (loc) => loc.name.toLowerCase() === selectedLocation.toLowerCase()
    );
    if (match) {
      stateRef.current.targetYaw = (-match.lon * Math.PI) / 180;
      stateRef.current.targetPitch = (match.lat * Math.PI) / 180 * 0.65;
    }
  }, [selectedLocation]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const s = stateRef.current;
      if (!s.dragging) {
        if (s.targetYaw !== null && s.targetPitch !== null) {
          const dy = Math.atan2(Math.sin(s.targetYaw - s.yaw), Math.cos(s.targetYaw - s.yaw));
          const dp = s.targetPitch - s.pitch;
          s.yaw += dy * 0.08;
          s.pitch += dp * 0.08;
          if (Math.abs(dy) < 0.004 && Math.abs(dp) < 0.004) {
            s.targetYaw = null;
            s.targetPitch = null;
          }
        } else {
          s.yaw += s.velY;
          s.pitch = Math.max(-0.95, Math.min(0.95, s.pitch + s.velP));
          s.velY *= 0.94;
          s.velP *= 0.94;
          if (!reducedMotion.matches && Math.abs(s.velY) < 0.0008) {
            s.yaw += variant === "hero" ? 0.0018 : 0.0014;
          }
        }
      }

      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * (variant === "hero" ? 0.37 : 0.41);

      // Outer ambient halo (60-30-10: subtle Royal Indigo + Growth Emerald aura)
      const halo = ctx.createRadialGradient(cx - radius * 0.25, cy - radius * 0.25, radius * 0.2, cx, cy, radius * 1.38);
      halo.addColorStop(0, "rgba(55, 48, 163, 0.11)");
      halo.addColorStop(0.55, "rgba(5, 150, 105, 0.05)");
      halo.addColorStop(1, "rgba(248, 250, 252, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.38, 0, Math.PI * 2);
      ctx.fill();

      // Orbital rings
      if (variant === "hero") {
        ctx.save();
        ctx.strokeStyle = "rgba(55, 48, 163, 0.14)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 1.15, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "rgba(5, 150, 105, 0.22)";
        ctx.setLineDash([4, 8]);
        ctx.beginPath();
        ctx.ellipse(cx, cy, radius * 1.24, radius * 0.42, -0.32, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Sphere base (Crisp pearl-white to soft slate shading)
      const sphereGrad = ctx.createRadialGradient(
        cx - radius * 0.35,
        cy - radius * 0.35,
        radius * 0.08,
        cx,
        cy,
        radius
      );
      sphereGrad.addColorStop(0, "#FFFFFF");
      sphereGrad.addColorStop(0.5, "#F1F5F9");
      sphereGrad.addColorStop(0.88, "#E2E8F0");
      sphereGrad.addColorStop(1, "#CBD5E1");

      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      // Crisp hairline sphere rim
      ctx.strokeStyle = "rgba(55, 48, 163, 0.18)";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle latitude / longitude graticule
      ctx.strokeStyle = "rgba(15, 23, 42, 0.06)";
      ctx.lineWidth = 0.75;
      for (const latDeg of [-45, 0, 45]) {
        ctx.beginPath();
        let started = false;
        for (let lonDeg = -180; lonDeg <= 180; lonDeg += 8) {
          const r = rotatePoint(latLonToVec(latDeg, lonDeg), s.yaw, s.pitch);
          if (r.z > 0) {
            const sx = cx + r.x * radius;
            const sy = cy + r.y * radius;
            if (!started) {
              ctx.moveTo(sx, sy);
              started = true;
            } else {
              ctx.lineTo(sx, sy);
            }
          } else {
            started = false;
          }
        }
        ctx.stroke();
      }

      for (let lonDeg = -180; lonDeg < 180; lonDeg += 45) {
        ctx.beginPath();
        let started = false;
        for (let latDeg = -85; latDeg <= 85; latDeg += 8) {
          const r = rotatePoint(latLonToVec(latDeg, lonDeg), s.yaw, s.pitch);
          if (r.z > 0) {
            const sx = cx + r.x * radius;
            const sy = cy + r.y * radius;
            if (!started) {
              ctx.moveTo(sx, sy);
              started = true;
            } else {
              ctx.lineTo(sx, sy);
            }
          } else {
            started = false;
          }
        }
        ctx.stroke();
      }

      // Continent dot-matrix
      const dotSize = variant === "hero" ? 1.65 : 1.2;
      for (let i = 0; i < LAND_DOTS.length; i++) {
        const r = rotatePoint(LAND_DOTS[i], s.yaw, s.pitch);
        if (r.z > -0.05) {
          const alpha = Math.max(0.14, Math.min(0.72, (r.z + 0.05) * 0.75));
          ctx.fillStyle = `rgba(30, 41, 59, ${alpha.toFixed(2)})`;
          const sx = cx + r.x * radius;
          const sy = cy + r.y * radius;
          ctx.fillRect(sx - dotSize / 2, sy - dotSize / 2, dotSize, dotSize);
        }
      }

      // Great-circle Royal Indigo & Growth Emerald connection arcs
      for (let arcIdx = 0; arcIdx < ARCS.length; arcIdx++) {
        const [fromIdx, toIdx] = ARCS[arcIdx];
        const a = GLOBE_LOCATIONS[fromIdx];
        const b = GLOBE_LOCATIONS[toIdx];
        const va = latLonToVec(a.lat, a.lon);
        const vb = latLonToVec(b.lat, b.lon);

        ctx.beginPath();
        let started = false;
        const steps = 28;
        for (let t = 0; t <= steps; t++) {
          const u = t / steps;
          const ix = va.x * (1 - u) + vb.x * u;
          const iy = va.y * (1 - u) + vb.y * u;
          const iz = va.z * (1 - u) + vb.z * u;
          const len = Math.hypot(ix, iy, iz) || 1;
          const elev = 1 + Math.sin(u * Math.PI) * 0.14;
          const r = rotatePoint(
            { x: (ix / len) * elev, y: (iy / len) * elev, z: (iz / len) * elev },
            s.yaw,
            s.pitch
          );
          if (r.z > 0) {
            const sx = cx + r.x * radius;
            const sy = cy + r.y * radius;
            if (!started) {
              ctx.moveTo(sx, sy);
              started = true;
            } else {
              ctx.lineTo(sx, sy);
            }
          } else {
            started = false;
          }
        }
        ctx.strokeStyle = arcIdx % 2 === 0 ? "rgba(55, 48, 163, 0.55)" : "rgba(5, 150, 105, 0.5)";
        ctx.lineWidth = variant === "hero" ? 1.45 : 1.1;
        ctx.stroke();
      }

      // Interactive city pins
      const nextPins: Array<{ loc: GlobeLocation; sx: number; sy: number; z: number }> = [];
      const query = highlightedQuery.trim().toLowerCase();

      for (const loc of GLOBE_LOCATIONS) {
        const r = rotatePoint(latLonToVec(loc.lat, loc.lon), s.yaw, s.pitch);
        const sx = cx + r.x * radius;
        const sy = cy + r.y * radius;
        nextPins.push({ loc, sx, sy, z: r.z });

        if (r.z > 0.05) {
          const isSelected = loc.name.toLowerCase() === selectedLocation.toLowerCase();
          const isMatch = query.length > 0 && (loc.name.toLowerCase().includes(query) || loc.region.toLowerCase().includes(query));
          const isActive = isSelected || isMatch;

          if (isActive) {
            ctx.fillStyle = "rgba(5, 150, 105, 0.22)";
            ctx.beginPath();
            ctx.arc(sx, sy, variant === "hero" ? 10 : 8, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = isActive ? "#059669" : "#3730A3";
          ctx.beginPath();
          ctx.arc(sx, sy, isActive ? 4.2 : 3, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1.2;
          ctx.stroke();

          if (isSelected && variant === "picker") {
            ctx.font = "500 10px Inter, system-ui, sans-serif";
            const label = `${loc.name} · Active`;
            const tw = ctx.measureText(label).width;
            const bx = Math.min(width - tw - 18, Math.max(8, sx + 8));
            const by = Math.max(14, sy - 10);
            ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
            ctx.strokeStyle = "rgba(5, 150, 105, 0.45)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(bx, by - 11, tw + 12, 18, 9);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#0F172A";
            ctx.fillText(label, bx + 6, by + 1);
          }
        }
      }
      s.projectedPins = nextPins;

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [variant, selectedLocation, highlightedQuery]);

  const findPinAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    let best: GlobeLocation | null = null;
    let bestDist = 18;
    for (const pin of stateRef.current.projectedPins) {
      if (pin.z <= 0.05) continue;
      const d = Math.hypot(pin.sx - x, pin.sy - y);
      if (d < bestDist) {
        bestDist = d;
        best = pin.loc;
      }
    }
    return best;
  };

  return (
    <div
      className={`interactive-globe interactive-globe--${variant} ${isDragging ? "is-dragging" : ""}`}
      role="region"
      aria-label="Interactive 3D career globe. Drag to rotate or click a city pin to select a location."
    >
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => {
          stateRef.current.dragging = true;
          stateRef.current.targetYaw = null;
          stateRef.current.targetPitch = null;
          stateRef.current.lastX = e.clientX;
          stateRef.current.lastY = e.clientY;
          stateRef.current.dragDistance = 0;
          setIsDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const s = stateRef.current;
          if (s.dragging) {
            const dx = e.clientX - s.lastX;
            const dy = e.clientY - s.lastY;
            s.lastX = e.clientX;
            s.lastY = e.clientY;
            s.dragDistance += Math.hypot(dx, dy);
            const rotY = dx * 0.0065;
            const rotP = dy * 0.0065;
            s.yaw += rotY;
            s.pitch = Math.max(-0.95, Math.min(0.95, s.pitch + rotP));
            s.velY = rotY * 0.7;
            s.velP = rotP * 0.7;
          } else {
            setHovered(findPinAt(e.clientX, e.clientY));
          }
        }}
        onPointerUp={(e) => {
          const s = stateRef.current;
          s.dragging = false;
          setIsDragging(false);
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          if (s.dragDistance < 6) {
            const hit = findPinAt(e.clientX, e.clientY);
            if (hit && onSelectLocation) {
              onSelectLocation(hit.name);
            }
          }
        }}
        onPointerLeave={() => {
          stateRef.current.dragging = false;
          setIsDragging(false);
          setHovered(null);
        }}
      />
      {hovered && (
        <div className="globe-hover-pill" aria-live="polite">
          <span className="globe-dot" aria-hidden="true" />
          <span>{hovered.name}</span>
          <span className="globe-region">{hovered.region}</span>
        </div>
      )}
      {variant === "hero" && (
        <span className="globe-hint" aria-hidden="true">
          DRAG TO ROTATE · CLICK PIN TO SELECT
        </span>
      )}
    </div>
  );
}
