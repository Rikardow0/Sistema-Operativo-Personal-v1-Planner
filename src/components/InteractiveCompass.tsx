import { useEffect, useId, useRef } from 'react';

interface InteractiveCompassProps {
  size?: number;
  className?: string;
}

/**
 * Emblema de brújula (mismo diseño que favicon.svg) cuya aguja blanca apunta
 * de forma continua hacia la posición actual del cursor.
 */
export function InteractiveCompass({ size = 32, className = '' }: InteractiveCompassProps) {
  const uid = useId().replace(/:/g, '');
  const bgGradId = `sop-compass-bg-${uid}`;
  const northGradId = `sop-compass-north-${uid}`;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const needleRef = useRef<SVGGElement | null>(null);
  const currentAngleRef = useRef<number>(45);
  const rafRef = useRef<number | null>(null);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const updateAngle = () => {
      rafRef.current = null;
      const svg = svgRef.current;
      const needle = needleRef.current;
      const ptr = pointerRef.current;
      if (!svg || !needle || !ptr) return;

      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = ptr.x - cx;
      const dy = ptr.y - cy;
      if (Math.hypot(dx, dy) < 2) return;

      // La aguja base apunta hacia arriba (0° = Norte). atan2 devuelve 0° hacia la derecha (+X),
      // por lo que sumar 90° alinea la punta blanca directamente hacia el puntero.
      const targetDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      const prev = currentAngleRef.current;
      const delta = ((((targetDeg - prev) % 360) + 540) % 360) - 180;
      const next = prev + delta;
      currentAngleRef.current = next;

      needle.style.transform = `rotate(${next.toFixed(2)}deg)`;
    };

    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current = { x: e.clientX, y: e.clientY };
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(updateAngle);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      className={`shrink-0 select-none ${className}`}
    >
      <defs>
        <linearGradient id={bgGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4f46e5" />
          <stop offset="100%" stopColor="#1e1b4b" />
        </linearGradient>
        <linearGradient id={northGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e0e7ff" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#${bgGradId})`} />
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="15"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.2"
        strokeWidth="2"
      />
      <circle
        cx="32"
        cy="32"
        r="20"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.88"
        strokeWidth="3.2"
      />
      <path
        d="M32 14v3.5M32 46.5V50M14 32h3.5M46.5 32H50"
        stroke="#c7d2fe"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Aguja vertical base (0° = Norte) que gira sobre (32, 32) siguiendo el cursor */}
      <g
        ref={needleRef}
        style={{
          transformOrigin: '32px 32px',
          transform: 'rotate(45deg)',
          transition: 'transform 90ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <polygon points="32,16 37.5,32 26.5,32" fill={`url(#${northGradId})`} />
        <polygon points="32,48 26.5,32 37.5,32" fill="#818cf8" />
      </g>
      <circle cx="32" cy="32" r="2.8" fill="#312e81" stroke="#e0e7ff" strokeWidth="1" />
    </svg>
  );
}
