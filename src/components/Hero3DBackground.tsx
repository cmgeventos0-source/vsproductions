"use client";

import { useEffect, useRef, useState } from "react";

export function Hero3DBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const emojisRef = useRef<(HTMLDivElement | null)[]>([]);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = window.innerWidth;
    let H = window.innerHeight;
    let mx = W / 2;
    let my = H / 2;
    let gx = mx;
    let gy = my;
    let animId = 0;

    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const onMouseMove = (e: MouseEvent) => {
      mx = e.clientX;
      my = e.clientY;
      setTilt({
        x: (e.clientX / W - 0.5) * 24,
        y: (e.clientY / H - 0.5) * -24,
      });
    };
    window.addEventListener("mousemove", onMouseMove, { passive: true });

    const cols = ["#a855f7", "#ec4899", "#22d3ee", "#facc15"];
    const count = Math.min(75, Math.floor(W / 18));
    const particles = Array.from({ length: count }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.55,
      vy: (Math.random() - 0.5) * 0.55,
      r: Math.random() * 1.8 + 0.8,
      c: cols[Math.floor(Math.random() * cols.length)],
    }));

    const loop = () => {
      ctx.clearRect(0, 0, W, H);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > W) p.vx *= -1;
        if (p.y < 0 || p.y > H) p.vy *= -1;

        const dx = p.x - mx;
        const dy = p.y - my;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 150) {
          const f = (150 - d) / 150;
          p.x += (dx / d) * f * 3.5;
          p.y += (dy / d) * f * 3.5;
        }

        ctx.globalAlpha = 0.85;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < 120) {
            ctx.globalAlpha = (1 - d / 120) * 0.35;
            ctx.strokeStyle = a.c;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
        const dm = Math.hypot(a.x - mx, a.y - my);
        if (dm < 180) {
          ctx.globalAlpha = (1 - dm / 180) * 0.6;
          ctx.strokeStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(mx, my);
          ctx.stroke();
        }
      }

      gx += (mx - gx) * 0.1;
      gy += (my - gy) * 0.1;
      if (glowRef.current) {
        glowRef.current.style.transform = `translate(${gx - 260}px, ${gy - 260}px)`;
      }

      const floatingDepths = [0.04, -0.05, -0.03, 0.05, 0.03, -0.04, 0.06, -0.03];
      emojisRef.current.forEach((el, idx) => {
        if (!el) return;
        const d = floatingDepths[idx] ?? 0.03;
        el.style.transform = `translate(${(mx - W / 2) * d}px, ${(my - H / 2) * d}px)`;
      });

      animId = requestAnimationFrame(loop);
    };

    const onScroll = () => {
      if (!progressRef.current) return;
      const total = document.body.scrollHeight - window.innerHeight || 1;
      progressRef.current.style.transform = `scaleX(${window.scrollY / total})`;
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <>
      <style>{`
        @keyframes heroBeamSwing {
          from { transform: rotate(-34deg); }
          to { transform: rotate(34deg); }
        }
        @keyframes heroGridMove {
          to { background-position: 0 48px, 0 0; }
        }
        @keyframes heroQrScan {
          from { top: 0px; }
          to { top: 52px; }
        }
        @keyframes heroFloat {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-18px); }
        }
      `}</style>

      <div
        ref={progressRef}
        className="fixed top-0 left-0 right-0 h-[3px] z-50 bg-gradient-to-r from-purple-500 via-pink-500 to-yellow-400 origin-left"
        style={{ transform: "scaleX(0)" }}
      />

      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ perspective: "1200px" }}
      >
        {/* Emojis flotantes con parallax */}
        {[
          { e: "🎤", x: "8%", y: "24%", d: "3s" },
          { e: "🎸", x: "88%", y: "18%", d: "4s" },
          { e: "🎭", x: "14%", y: "62%", d: "5s" },
          { e: "⚽", x: "82%", y: "60%", d: "3.5s" },
          { e: "🎟", x: "50%", y: "8%", d: "4.5s" },
          { e: "🎶", x: "92%", y: "45%", d: "3.8s" },
          { e: "✨", x: "4%", y: "48%", d: "4.2s" },
          { e: "🎧", x: "70%", y: "10%", d: "3.6s" },
        ].map((item, idx) => (
          <div
            key={idx}
            ref={(el) => {
              emojisRef.current[idx] = el;
            }}
            className="hidden md:block absolute z-[2]"
            style={{ left: item.x, top: item.y, willChange: "transform" }}
          >
            <span
              className="block text-3xl"
              style={{
                animation: `heroFloat ${item.d} ease-in-out infinite`,
                filter: "drop-shadow(0 0 14px #ec4899)",
              }}
            >
              {item.e}
            </span>
          </div>
        ))}
        {/* Canvas de partículas interactivas */}
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

        {/* Brillo que sigue al cursor */}
        <div
          ref={glowRef}
          className="fixed left-0 top-0 h-[520px] w-[520px] rounded-full opacity-70"
          style={{
            background: "radial-gradient(circle, rgba(168,85,247,0.22), rgba(236,72,153,0.1) 45%, transparent 70%)",
            willChange: "transform",
          }}
        />

        {/* Haces de luz de escenario */}
        <div
          className="absolute -top-[10%] left-1/2 h-[125%] w-[65vmax] -ml-[32.5vmax] opacity-20 blur-[6px]"
          style={{
            transformOrigin: "50% 0",
            clipPath: "polygon(47% 0, 53% 0, 100% 100%, 0 100%)",
            background: "linear-gradient(#a855f7, transparent 85%)",
            mixBlendMode: "screen",
            animation: "heroBeamSwing 6s ease-in-out infinite alternate",
          }}
        />
        <div
          className="absolute -top-[10%] left-1/2 h-[125%] w-[65vmax] -ml-[32.5vmax] opacity-20 blur-[6px]"
          style={{
            transformOrigin: "50% 0",
            clipPath: "polygon(47% 0, 53% 0, 100% 100%, 0 100%)",
            background: "linear-gradient(#ec4899, transparent 85%)",
            mixBlendMode: "screen",
            animation: "heroBeamSwing 8s ease-in-out infinite alternate -3s",
          }}
        />
        <div
          className="absolute -top-[10%] left-1/2 h-[125%] w-[65vmax] -ml-[32.5vmax] opacity-15 blur-[6px]"
          style={{
            transformOrigin: "50% 0",
            clipPath: "polygon(47% 0, 53% 0, 100% 100%, 0 100%)",
            background: "linear-gradient(#22d3ee, transparent 85%)",
            mixBlendMode: "screen",
            animation: "heroBeamSwing 10s ease-in-out infinite alternate -6s",
          }}
        />

        {/* Rejilla 3D animada en el fondo */}
        <div
          className="absolute -left-1/2 -right-1/2 bottom-0 h-[46%] opacity-35"
          style={{
            backgroundImage:
              "linear-gradient(rgba(168,85,247,0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(168,85,247,0.35) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            transform: "perspective(500px) rotateX(62deg)",
            transformOrigin: "bottom",
            animation: "heroGridMove 1.2s linear infinite",
            maskImage: "linear-gradient(transparent, #000)",
            WebkitMaskImage: "linear-gradient(transparent, #000)",
          }}
        />

        {/* Ticket 3D izquierdo con QR animado */}
        <div
          className="hidden xl:block absolute left-[4%] top-[18%]"
          style={{ animation: "heroFloat 5s ease-in-out infinite" }}
        >
          <div
            className="w-60 rounded-2xl border border-white/20 bg-gradient-to-br from-[#2a1f55ee] to-[#0d0b1aee] p-4 shadow-[0_20px_60px_rgba(168,85,247,0.35)] backdrop-blur-xl transition-transform duration-200 ease-out"
            style={{
              transform: `perspective(700px) rotateZ(-6deg) rotateY(${14 + tilt.x * 0.9}deg) rotateX(${8 + tilt.y * 0.9}deg)`,
              transformStyle: "preserve-3d",
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-black tracking-[2px] text-amber-300">VIP PASS</span>
              <span className="text-sm">🎟️</span>
            </div>
            <div className="border-t border-dashed border-white/25 pt-3 flex items-center justify-between">
              <div>
                <p className="text-sm font-black text-white">LIVE TOUR</p>
                <p className="text-[11px] text-slate-300">Acceso QR Dinámico</p>
              </div>
              <div
                className="relative h-14 w-14 rounded-lg overflow-hidden border border-white/20"
                style={{
                  background: "repeating-conic-gradient(#fff 0 25%, #111 0 50%) 0 0 / 10px 10px",
                }}
              >
                <div
                  className="absolute left-0 right-0 h-[3px] bg-cyan-400 shadow-[0_0_12px_#22d3ee]"
                  style={{ animation: "heroQrScan 1.6s ease-in-out infinite alternate" }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Ticket 3D derecho con QR animado */}
        <div
          className="hidden xl:block absolute right-[4%] top-[24%]"
          style={{ animation: "heroFloat 5s ease-in-out infinite -2.5s" }}
        >
          <div
            className="w-60 rounded-2xl border border-white/20 bg-gradient-to-br from-[#2a1f55ee] to-[#0d0b1aee] p-4 shadow-[0_20px_60px_rgba(236,72,153,0.35)] backdrop-blur-xl transition-transform duration-200 ease-out"
            style={{
              transform: `perspective(700px) rotateZ(5deg) rotateY(${-14 + tilt.x * 0.9}deg) rotateX(${-6 + tilt.y * 0.9}deg)`,
              transformStyle: "preserve-3d",
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-black tracking-[2px] text-amber-300">BACKSTAGE</span>
              <span className="text-sm">🎤</span>
            </div>
            <div className="border-t border-dashed border-white/25 pt-3 flex items-center justify-between">
              <div>
                <p className="text-sm font-black text-white">FESTIVAL CO</p>
                <p className="text-[11px] text-slate-300">Zona Preferencial</p>
              </div>
              <div
                className="relative h-14 w-14 rounded-lg overflow-hidden border border-white/20"
                style={{
                  background: "repeating-conic-gradient(#fff 0 25%, #111 0 50%) 0 0 / 10px 10px",
                }}
              >
                <div
                  className="absolute left-0 right-0 h-[3px] bg-cyan-400 shadow-[0_0_12px_#22d3ee]"
                  style={{ animation: "heroQrScan 1.6s ease-in-out infinite alternate -0.8s" }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
