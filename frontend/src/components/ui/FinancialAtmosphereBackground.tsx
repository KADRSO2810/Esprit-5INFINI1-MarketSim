import React, { useEffect, useRef } from 'react';
import { useTheme } from '../../context/ThemeContext';

interface NetworkNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hue: 'cyan' | 'emerald' | 'violet' | 'amber';
  pulseOffset: number;
}

interface FloatingGlyph {
  symbol: string;
  xRatio: number;
  y: number;
  speed: number;
  phase: number;
  sway: number;
  alpha: number;
  hue: 'cyan' | 'emerald' | 'violet' | 'amber';
}

const GLYPHS = ['$', '€', '₿', '£', 'Σ', 'Δ', 'α', '¥'];

export const FinancialAtmosphereBackground: React.FC = () => {
  const { isDark } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef<{ x: number; y: number; active: boolean }>({
    x: -1000,
    y: -1000,
    active: false,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth || 1280;
    let height = window.innerHeight || 720;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);

    const resize = () => {
      width = window.innerWidth || 1280;
      height = window.innerHeight || 720;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const onMouseMove = (e: MouseEvent) => {
      mouseRef.current.x = e.clientX;
      mouseRef.current.y = e.clientY;
      mouseRef.current.active = true;
    };
    const onMouseLeave = () => {
      mouseRef.current.active = false;
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mouseleave', onMouseLeave);

    const hues: NetworkNode['hue'][] = ['cyan', 'emerald', 'violet', 'amber'];
    const nodeCount = Math.min(24, Math.max(14, Math.floor(width / 64)));
    const nodes: NetworkNode[] = Array.from({ length: nodeCount }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 20,
      vy: (Math.random() - 0.5) * 16,
      radius: 1.5 + (i % 3) * 0.5,
      hue: hues[i % hues.length],
      pulseOffset: Math.random() * Math.PI * 2,
    }));

    const glyphs: FloatingGlyph[] = Array.from({ length: 10 }, (_, i) => ({
      symbol: GLYPHS[i % GLYPHS.length],
      xRatio: 0.06 + (i / 10) * 0.88,
      y: Math.random() * height,
      speed: 14 + (i % 4) * 5,
      phase: i * 1.1,
      sway: 14 + (i % 3) * 6,
      alpha: isDark ? 0.14 : 0.12,
      hue: hues[i % hues.length],
    }));

    const palette = isDark
      ? {
          cyan: '56, 189, 248',
          emerald: '34, 197, 94',
          violet: '139, 92, 246',
          amber: '245, 158, 11',
          lineBase: 0.12,
          waveAlpha: 0.15,
          nodeAlpha: 0.5,
        }
      : {
          cyan: '2, 132, 199',
          emerald: '5, 150, 105',
          violet: '109, 40, 217',
          amber: '217, 119, 6',
          lineBase: 0.11,
          waveAlpha: 0.13,
          nodeAlpha: 0.42,
        };

    const linkDist = 160;
    const linkDistSq = linkDist * linkDist;
    const cursorDistSq = 155 * 155;

    let lastTime = performance.now();
    let elapsed = 0;
    let animId = 0;
    let paused = document.hidden;

    const draw = (now: number) => {
      if (paused) return;
      if (now - lastTime < 33 && elapsed > 0) {
        if (!prefersReducedMotion) {
          animId = requestAnimationFrame(draw);
        }
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      if (!prefersReducedMotion) {
        elapsed += dt;
      }

      ctx.clearRect(0, 0, width, height);

      // 1. Lightweight GPU-friendly Liquidity Ribbons
      const waveConfigs = [
        { yBase: height * 0.76, amp: 22, freq: 0.0042, speed: 0.65, rgb: palette.cyan },
        { yBase: height * 0.84, amp: 16, freq: 0.006, speed: -0.5, rgb: palette.violet },
      ];
      ctx.lineWidth = 1.4;
      for (const wave of waveConfigs) {
        ctx.beginPath();
        for (let x = 0; x <= width; x += 36) {
          const y =
            wave.yBase +
            Math.sin(x * wave.freq + elapsed * wave.speed) * wave.amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(${wave.rgb}, ${palette.waveAlpha})`;
        ctx.stroke();
      }

      // 2. Canvas Floating Finance Glyphs (zero DOM/drop-shadow overhead)
      ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
      for (const g of glyphs) {
        if (!prefersReducedMotion) {
          g.y -= g.speed * dt;
          if (g.y < -24) g.y = height + 24;
        }
        const gx = g.xRatio * width + Math.sin(elapsed * 0.55 + g.phase) * g.sway;
        ctx.fillStyle = `rgba(${palette[g.hue]}, ${g.alpha})`;
        ctx.fillText(g.symbol, gx, g.y);
      }

      // 3. Constellation Network Nodes & Edges
      const mouse = mouseRef.current;
      if (!prefersReducedMotion) {
        for (const node of nodes) {
          node.x += node.vx * dt;
          node.y += node.vy * dt;
          if (node.x < 0 || node.x > width) node.vx *= -1;
          if (node.y < 0 || node.y > height) node.vy *= -1;
          node.x = Math.max(0, Math.min(width, node.x));
          node.y = Math.max(0, Math.min(height, node.y));
        }
      }

      ctx.lineWidth = 0.85;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < linkDistSq) {
            const strength = 1 - Math.sqrt(dSq) / linkDist;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = `rgba(${palette[a.hue]}, ${(strength * palette.lineBase).toFixed(3)})`;
            ctx.stroke();
          }
        }
      }

      if (mouse.active) {
        ctx.lineWidth = 1;
        for (const node of nodes) {
          const dx = node.x - mouse.x;
          const dy = node.y - mouse.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < cursorDistSq) {
            const alpha = (1 - Math.sqrt(dSq) / 155) * 0.28;
            ctx.beginPath();
            ctx.moveTo(mouse.x, mouse.y);
            ctx.lineTo(node.x, node.y);
            ctx.strokeStyle = `rgba(${palette.cyan}, ${alpha.toFixed(3)})`;
            ctx.stroke();
          }
        }
      }

      for (const node of nodes) {
        const rgb = palette[node.hue];
        const pulse = 0.75 + 0.25 * Math.sin(elapsed * 2 + node.pulseOffset);
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${(palette.nodeAlpha * pulse).toFixed(3)})`;
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        animId = requestAnimationFrame(draw);
      }
    };

    const onVisibility = () => {
      paused = document.hidden;
      if (!paused && !prefersReducedMotion) {
        lastTime = performance.now();
        animId = requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    animId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(animId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseleave', onMouseLeave);
    };
  }, [isDark]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 select-none"
    >
      {/* Static radial-gradient atmospheric glow (zero CSS blur filters -> 60+ fps) */}
      <div
        className="absolute inset-0"
        style={{
          background: isDark
            ? 'radial-gradient(600px circle at 12% 8%, rgba(56,189,248,0.12), transparent 65%), radial-gradient(640px circle at 88% 28%, rgba(139,92,246,0.11), transparent 65%), radial-gradient(520px circle at 50% 95%, rgba(16,185,129,0.09), transparent 65%)'
            : 'radial-gradient(600px circle at 12% 8%, rgba(56,189,248,0.16), transparent 65%), radial-gradient(640px circle at 88% 28%, rgba(99,102,241,0.12), transparent 65%), radial-gradient(520px circle at 50% 95%, rgba(16,185,129,0.12), transparent 65%)',
        }}
      />

      {/* Crisp Coordinate Grid */}
      <div
        className="absolute inset-0"
        style={{
          opacity: isDark ? 0.045 : 0.055,
          backgroundImage: isDark
            ? `
              linear-gradient(to right, rgba(56, 189, 248, 0.35) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(56, 189, 248, 0.35) 1px, transparent 1px)
            `
            : `
              linear-gradient(to right, rgba(15, 23, 42, 0.25) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(15, 23, 42, 0.25) 1px, transparent 1px)
            `,
          backgroundSize: '48px 48px',
        }}
      />

      {/* 60fps Canvas Constellation & Floating Glyphs */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
};
