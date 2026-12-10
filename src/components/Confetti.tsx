import { useEffect, useRef } from 'react';

const COLORS = ['#ff5a1f', '#ffd23f', '#36f1cd', '#fbf6ea', '#ff2d6f'];
const DURATION_MS = 4200;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  angle: number;
  size: number;
  color: string;
  glyph: string | null;
}

export function Confetti() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const width = (canvas.width = window.innerWidth);
    const height = (canvas.height = window.innerHeight);
    const particles: Particle[] = Array.from({ length: 140 }, (_, index) => ({
      x: width / 2 + (Math.random() - 0.5) * width * 0.3,
      y: height * 0.35,
      vx: (Math.random() - 0.5) * 18,
      vy: -Math.random() * 18 - 6,
      spin: (Math.random() - 0.5) * 0.3,
      angle: Math.random() * Math.PI,
      size: 8 + Math.random() * 14,
      color: COLORS[index % COLORS.length],
      glyph: index % 4 === 0 ? (index % 8 === 0 ? '6' : '7') : null,
    }));
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const elapsed = now - start;
      context.clearRect(0, 0, width, height);
      context.globalAlpha = Math.max(0, 1 - Math.max(0, elapsed - DURATION_MS * 0.7) / (DURATION_MS * 0.3));
      for (const particle of particles) {
        particle.vy += 0.45;
        particle.vx *= 0.99;
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.angle += particle.spin;
        context.save();
        context.translate(particle.x, particle.y);
        context.rotate(particle.angle);
        context.fillStyle = particle.color;
        if (particle.glyph) {
          context.font = `${particle.size * 2}px Bungee`;
          context.fillText(particle.glyph, 0, 0);
        } else {
          context.fillRect(-particle.size / 2, -particle.size / 4, particle.size, particle.size / 2);
        }
        context.restore();
      }
      if (elapsed < DURATION_MS) frame = requestAnimationFrame(tick);
      else context.clearRect(0, 0, width, height);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={canvasRef} className="confetti" aria-hidden="true" />;
}
