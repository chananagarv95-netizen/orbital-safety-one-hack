"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export default function SpaceBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;

    const stars: { x: number; y: number; radius: number; speed: number; alpha: number }[] = [];
    const numStars = 200;

    for (let i = 0; i < numStars; i++) {
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: Math.random() * 1.5,
        speed: Math.random() * 0.5 + 0.1,
        alpha: Math.random()
      });
    }

    let animationFrameId: number;

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      // Draw subtle nebula gradient in background
      const gradient = ctx.createRadialGradient(width/2, height/2, 0, width/2, height/2, width/1.5);
      gradient.addColorStop(0, "rgba(26, 17, 69, 0.1)");
      gradient.addColorStop(1, "rgba(6, 9, 24, 0.8)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      // Draw stars
      for (const star of stars) {
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        
        // Twinkle effect
        star.alpha += (Math.random() - 0.5) * 0.05;
        star.alpha = Math.max(0.1, Math.min(1, star.alpha));
        
        ctx.fillStyle = `rgba(232, 230, 240, ${star.alpha})`;
        ctx.fill();

        // Move stars slowly
        star.y += star.speed;
        
        // Reset if off screen
        if (star.y > height) {
          star.y = 0;
          star.x = Math.random() * width;
        }
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    const handleResize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
    };

    window.addEventListener("resize", handleResize);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  // Procedural gradient rather than a bitmap: nothing to 404 on, nothing to
  // ship, and the Mission Control page gets a flatter, darker ground so the
  // camera feed stays the brightest thing on screen.
  const dense = pathname.includes("dashboard");
  const bgImage = dense
    ? "radial-gradient(115% 85% at 50% -10%, #101733 0%, #070a18 45%, #04060f 100%)"
    : "radial-gradient(90% 70% at 50% 0%, #16204a 0%, #0a0e27 45%, #05070f 100%)";

  return (
    <div className="fixed inset-0 w-full h-full -z-20">
      <div className="absolute inset-0 z-0" style={{ backgroundImage: bgImage }}>
        <div
          className={`absolute inset-0 ${dense ? "bg-black/45" : "bg-black/30"}`}
        ></div>
      </div>
      <canvas 
        ref={canvasRef} 
        className="absolute inset-0 w-full h-full z-10 pointer-events-none mix-blend-screen"
      />
    </div>
  );
}
