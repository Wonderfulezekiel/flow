"use client";

import React, { useEffect, useRef } from "react";

interface AfricaFlowCanvasProps {
  pulseKey?: number;
}

// Geographically faithful polygon outlines [longitude, latitude] for Africa + Madagascar.
const AFRICA_MAINLAND: Array<[number, number]> = [
  [-5.8, 35.8], // Tangier
  [-2.2, 35.1], // Nador
  [3.0, 36.8],  // Algiers
  [9.9, 37.3],  // Bizerte
  [11.1, 34.7], // Sfax
  [13.2, 32.9], // Tripoli
  [15.1, 32.4], // Sirte
  [20.1, 32.1], // Benghazi
  [25.2, 31.6], // Sallum
  [29.9, 31.2], // Alexandria
  [32.5, 31.2], // Port Said / Suez north
  [34.5, 29.5], // Sinai / Aqaba
  [34.9, 27.9], // Sharm
  [37.2, 19.6], // Port Sudan
  [39.5, 15.6], // Massawa
  [43.1, 11.6], // Djibouti
  [45.0, 10.4], // Berbera
  [51.3, 11.8], // Cape Guardafui
  [49.8, 6.8],  // Hobyo
  [45.3, 2.0],  // Mogadishu
  [41.5, -1.6], // Lamu
  [39.7, -4.0], // Mombasa
  [39.3, -6.8], // Dar es Salaam
  [40.5, -10.5],// Mtwara
  [40.7, -14.5],// Nacala
  [36.9, -17.9],// Quelimane
  [34.8, -19.8],// Beira
  [35.4, -23.9],// Inhambane
  [32.6, -25.9],// Maputo
  [31.0, -29.8],// Durban
  [27.9, -33.0],// East London
  [25.6, -33.9],// Gqeberha
  [20.0, -34.8],// Cape Agulhas
  [18.4, -33.9],// Cape Town
  [17.9, -30.5],// Namaqualand
  [15.2, -26.6],// Luderitz
  [14.5, -22.9],// Walvis Bay
  [11.8, -17.2],// Kunene mouth
  [12.3, -12.6],// Benguela
  [13.2, -8.8], // Luanda
  [12.2, -5.9], // Congo mouth
  [9.4, 0.4],   // Libreville
  [9.7, 4.0],   // Douala
  [8.3, 4.6],   // Calabar
  [6.0, 4.3],   // Niger delta
  [3.4, 6.4],   // Lagos
  [1.2, 6.1],   // Lome
  [-0.2, 5.5],  // Accra
  [-4.0, 5.3],  // Abidjan
  [-7.7, 4.4],  // Cape Palmas
  [-10.8, 6.3], // Monrovia
  [-13.2, 8.5], // Freetown
  [-13.7, 9.5], // Conakry
  [-16.4, 12.1],// Bissau
  [-17.4, 14.7],// Dakar
  [-16.0, 18.1],// Nouakchott
  [-17.0, 20.9],// Nouadhibou
  [-14.5, 25.0],// Dakhla
  [-13.2, 27.1],// Laayoune
  [-9.6, 30.4], // Agadir
  [-7.6, 33.6], // Casablanca
];

const MADAGASCAR: Array<[number, number]> = [
  [49.3, -12.0],
  [50.4, -15.4],
  [49.4, -18.2],
  [47.5, -23.8],
  [47.0, -25.0],
  [45.2, -25.5],
  [44.1, -23.4],
  [43.4, -21.0],
  [44.5, -17.8],
  [46.3, -15.7],
  [48.2, -13.4],
];

// Builder hub coordinates across the continent used to anchor directional currents.
const BUILDER_HUBS: Array<[number, number]> = [
  [3.4, 6.4],    // Lagos
  [-0.2, 5.5],   // Accra
  [36.8, -1.3],  // Nairobi
  [30.1, -1.9],  // Kigali
  [31.2, 30.0],  // Cairo
  [18.4, -33.9], // Cape Town
  [28.0, -26.2], // Johannesburg
  [-17.4, 14.7], // Dakar
  [38.7, 9.0],   // Addis Ababa
  [-7.6, 33.6],  // Casablanca
];

function pointInPolygon(x: number, y: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function projectCoord(lon: number, lat: number, width: number, height: number) {
  const minLon = -20;
  const maxLon = 54;
  const minLat = -37;
  const maxLat = 39;
  const padX = width * 0.08;
  const padY = height * 0.08;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;
  const nx = (lon - minLon) / (maxLon - minLon);
  const ny = 1 - (lat - minLat) / (maxLat - minLat);
  return {
    x: padX + nx * usableW,
    y: padY + ny * usableH,
  };
}

function unprojectCoord(x: number, y: number, width: number, height: number): [number, number] {
  const minLon = -20;
  const maxLon = 54;
  const minLat = -37;
  const maxLat = 39;
  const padX = width * 0.08;
  const padY = height * 0.08;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;
  const nx = (x - padX) / usableW;
  const ny = (y - padY) / usableH;
  return [minLon + nx * (maxLon - minLon), maxLat - ny * (maxLat - minLat)];
}

interface MatrixDot {
  bx: number;
  by: number;
  isContinent: boolean;
  hubProximity: number;
  phase: number;
}

/**
 * Monochrome Dot-Matrix Africa Flow Field.
 * Renders Africa in crisp white dots on #000000 with damped pointer interaction,
 * paused automatically offscreen or under prefers-reduced-motion.
 */
export function AfricaFlowCanvas({ pulseKey = 0 }: AfricaFlowCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pulseStartRef = useRef<number>(0);

  useEffect(() => {
    if (pulseKey > 0) {
      pulseStartRef.current = performance.now();
    }
  }, [pulseKey]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduceMotion = reducedMotionQuery.matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let dots: MatrixDot[] = [];
    let projectedHubs: Array<{ x: number; y: number }> = [];
    let rafId = 0;
    let isVisible = true;

    const pointer = { x: -9999, y: -9999, tx: -9999, ty: -9999, active: false };

    const buildGrid = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(240, Math.round(rect.width));
      height = Math.max(220, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      projectedHubs = BUILDER_HUBS.map(([lon, lat]) => projectCoord(lon, lat, width, height));

      const step = width < 380 ? 10 : 12;
      const cols = Math.floor(width / step);
      const rows = Math.floor(height / step);
      const offsetX = (width - (cols - 1) * step) / 2;
      const offsetY = (height - (rows - 1) * step) / 2;

      const nextDots: MatrixDot[] = [];

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = offsetX + c * step;
          const y = offsetY + r * step;
          const [lon, lat] = unprojectCoord(x, y, width, height);
          const inAfrica =
            pointInPolygon(lon, lat, AFRICA_MAINLAND) ||
            pointInPolygon(lon, lat, MADAGASCAR);

          // Skip dense outer background points; keep light structural perimeter ticks.
          if (!inAfrica && (r % 2 !== 0 || c % 2 !== 0)) continue;

          let nearest = Infinity;
          for (const hub of projectedHubs) {
            const dist = Math.hypot(x - hub.x, y - hub.y);
            if (dist < nearest) nearest = dist;
          }
          const hubProximity = Math.max(0, 1 - nearest / (width * 0.2));

          nextDots.push({
            bx: x,
            by: y,
            isContinent: inAfrica,
            hubProximity,
            phase: (x * 0.018 + y * 0.022),
          });
        }
      }

      dots = nextDots;
    };

    const drawFrame = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, width, height);

      // Ease pointer position with smooth physical damping.
      if (pointer.active && !reduceMotion) {
        pointer.x += (pointer.tx - pointer.x) * 0.1;
        pointer.y += (pointer.ty - pointer.y) * 0.1;
      } else {
        pointer.x += (-9999 - pointer.x) * 0.08;
        pointer.y += (-9999 - pointer.y) * 0.08;
      }

      const t = reduceMotion ? 0 : now * 0.00055;
      const pulseElapsed = pulseStartRef.current ? now - pulseStartRef.current : 99999;
      const pulseActive = !reduceMotion && pulseElapsed >= 0 && pulseElapsed < 1600;
      const pulseRadius = pulseActive ? (pulseElapsed / 1600) * width * 0.95 : -1;

      // Subtle architectural coordinate frame inside canvas.
      ctx.strokeStyle = "#222222";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

      for (const dot of dots) {
        if (!dot.isContinent) {
          ctx.fillStyle = "#242424";
          ctx.beginPath();
          ctx.arc(dot.bx, dot.by, 1, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        const wave = reduceMotion ? 0.5 : (Math.sin(t * 2.2 - dot.phase) + 1) * 0.5;
        let dx = 0;
        let dy = 0;

        if (!reduceMotion && pointer.active) {
          const vx = dot.bx - pointer.x;
          const vy = dot.by - pointer.y;
          const dist = Math.hypot(vx, vy);
          const radius = width * 0.22;
          if (dist > 0.5 && dist < radius) {
            const push = (1 - dist / radius) * 9;
            dx = (vx / dist) * push;
            dy = (vy / dist) * push;
          }
        }

        let pulseBoost = 0;
        if (pulseActive) {
          const centerDist = Math.hypot(dot.bx - width * 0.5, dot.by - height * 0.48);
          const ringDiff = Math.abs(centerDist - pulseRadius);
          if (ringDiff < 32) {
            pulseBoost = 1 - ringDiff / 32;
          }
        }

        const radius =
          (width < 380 ? 1.85 : 2.25) +
          wave * 0.65 +
          dot.hubProximity * 0.9 +
          pulseBoost * 1.3;

        const lum = Math.round(
          Math.min(255, 165 + wave * 65 + dot.hubProximity * 35 + pulseBoost * 60)
        );
        ctx.fillStyle = `rgb(${lum}, ${lum}, ${lum})`;
        ctx.beginPath();
        ctx.arc(dot.bx + dx, dot.by + dy, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw crisp monochrome rings at major builder hubs on the continent.
      for (const hub of projectedHubs) {
        const ringPulse = reduceMotion
          ? 0.4
          : (Math.sin(t * 2.6 + hub.x * 0.03) + 1) * 0.5;
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 + ringPulse * 0.4})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, 5.5 + ringPulse * 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    const tick = (now: number) => {
      drawFrame(now);
      if (!reduceMotion && isVisible && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      drawFrame(performance.now());
      if (!reduceMotion && isVisible && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    buildGrid();
    startLoop();

    const resizeObserver = new ResizeObserver(() => {
      buildGrid();
      startLoop();
    });
    resizeObserver.observe(container);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible && !reduceMotion && !rafId) {
          startLoop();
        } else if (!isVisible && rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.05 }
    );
    intersectionObserver.observe(container);

    const onVisibilityChange = () => {
      if (document.hidden && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!document.hidden && isVisible && !reduceMotion && !rafId) {
        startLoop();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const onReducedMotionChange = (e: MediaQueryListEvent) => {
      reduceMotion = e.matches;
      startLoop();
    };
    reducedMotionQuery.addEventListener("change", onReducedMotionChange);

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const rect = canvas.getBoundingClientRect();
      pointer.tx = e.clientX - rect.left;
      pointer.ty = e.clientY - rect.top;
      if (!pointer.active) {
        pointer.x = pointer.tx;
        pointer.y = pointer.ty;
      }
      pointer.active = true;
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <div
      data-hc-border
      className="relative flex flex-col overflow-hidden rounded-2xl border border-[#313131] bg-[#000000]"
    >
      <div
        ref={containerRef}
        className="relative aspect-[4/3] sm:aspect-[5/4] lg:aspect-[1/1] w-full overflow-hidden bg-[#000000]"
      >
        {/* Static fallback silhouette layered underneath for no-JS */}
        <svg
          viewBox="0 0 400 360"
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <rect width="400" height="360" fill="#000000" />
          <polygon
            points="115,38 228,48 256,82 325,134 276,204 236,304 198,322 178,242 152,188 94,174 72,118"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeDasharray="3 6"
          />
        </svg>
        <canvas
          ref={canvasRef}
          aria-label="Interactive monochrome dot matrix map of Africa highlighting builder hubs across the continent"
          role="img"
          className="relative z-10 block h-full w-full"
        />
      </div>

      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4 bg-[#181818] px-4 py-3 text-xs font-medium text-[#C7C7C7]">
        <span>Continental builder matrix</span>
        <span className="tabular-nums text-[#FFFFFF]">Lagos · Nairobi · Accra · Kigali · Cape Town</span>
      </div>
    </div>
  );
}
