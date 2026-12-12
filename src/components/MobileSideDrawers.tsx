import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';

export type MobileDrawerSide = 'left' | 'right';

export interface MobileSideDrawersProps {
  /** Activa los gestos táctiles desde los bordes de la pantalla (solo cuando la vista móvil está visible). */
  enabled: boolean;
  leftTitle: string;
  leftSubtitle?: string;
  leftHandleLabel?: string;
  leftContent: (closeDrawer: () => void) => React.ReactNode;
  rightTitle: string;
  rightSubtitle?: string;
  rightHandleLabel?: string;
  rightContent: (closeDrawer: () => void) => React.ReactNode;
}

const EDGE_SWIPE_ZONE_PX = 24;
const DRAG_ACTIVATION_PX = 7;
const PANEL_CLOSE_ACTIVATION_PX = 10;
const SNAP_OPEN_THRESHOLD = 0.3;
const FLICK_VELOCITY_PX_PER_MS = 0.35;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function measureDrawerWidth(): number {
  if (typeof window === 'undefined') return 320;
  return Math.min(Math.round(window.innerWidth * 0.86), 340);
}

function isInteractiveFormTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('select, option, input, textarea, [contenteditable="true"]'));
}

function shouldIgnoreEdgeSwipeTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'canvas, input, select, textarea, [contenteditable="true"], [role="dialog"], [data-mobile-drawer-handle="true"], [data-no-edge-swipe="true"]'
    )
  );
}

export function MobileSideDrawers({
  enabled,
  leftTitle,
  leftSubtitle,
  leftHandleLabel = 'Agenda',
  leftContent,
  rightTitle,
  rightSubtitle,
  rightHandleLabel = 'Diario',
  rightContent,
}: MobileSideDrawersProps) {
  const [openSide, setOpenSide] = useState<MobileDrawerSide | null>(null);
  const [draggingSide, setDraggingSide] = useState<MobileDrawerSide | null>(null);
  const [dragProgress, setDragProgress] = useState<number>(0);
  const [drawerWidth, setDrawerWidth] = useState<number>(measureDrawerWidth);

  const openSideRef = useRef<MobileDrawerSide | null>(openSide);
  const draggingSideRef = useRef<MobileDrawerSide | null>(draggingSide);
  const dragProgressRef = useRef<number>(dragProgress);
  const drawerWidthRef = useRef<number>(drawerWidth);

  openSideRef.current = openSide;
  draggingSideRef.current = draggingSide;
  dragProgressRef.current = dragProgress;
  drawerWidthRef.current = drawerWidth;

  // Seguimiento de arrastre en pestañas laterales (Pointer Events: táctil + mouse)
  const handleDragRef = useRef<{
    side: MobileDrawerSide;
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    baseProgress: number;
    moved: boolean;
  } | null>(null);

  // Seguimiento de gesto de arrastre para cerrar directamente sobre el panel abierto
  const panelDragRef = useRef<{
    side: MobileDrawerSide;
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    axisLocked: 'none' | 'horizontal' | 'vertical';
  } | null>(null);

  // Seguimiento de gesto táctil desde los bordes izquierdo/derecho de la pantalla
  const edgeTouchRef = useRef<{
    side: MobileDrawerSide;
    touchId: number;
    startX: number;
    startY: number;
    startTime: number;
    axisLocked: 'none' | 'horizontal' | 'vertical';
  } | null>(null);

  const closeDrawer = useCallback(() => {
    setDraggingSide(null);
    setDragProgress(0);
    setOpenSide(null);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setDrawerWidth(measureDrawerWidth());
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Si se desactiva la vista móvil, cerrar cualquier panel abierto
  useEffect(() => {
    if (!enabled && (openSide !== null || draggingSide !== null)) {
      closeDrawer();
    }
  }, [enabled, openSide, draggingSide, closeDrawer]);

  // Tecla Escape para cerrar
  useEffect(() => {
    if (!openSide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openSide, closeDrawer]);

  // Gesto táctil nativo desde el borde izquierdo o derecho del teléfono (24px)
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (openSideRef.current !== null || draggingSideRef.current !== null) return;
      if (shouldIgnoreEdgeSwipeTarget(e.target)) return;

      const touch = e.touches[0];
      const vw = window.innerWidth;
      let side: MobileDrawerSide | null = null;
      if (touch.clientX <= EDGE_SWIPE_ZONE_PX) {
        side = 'left';
      } else if (touch.clientX >= vw - EDGE_SWIPE_ZONE_PX) {
        side = 'right';
      }
      if (!side) return;

      edgeTouchRef.current = {
        side,
        touchId: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: performance.now(),
        axisLocked: 'none',
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const state = edgeTouchRef.current;
      if (!state) return;
      const touch = Array.from(e.touches).find((t) => t.identifier === state.touchId);
      if (!touch) return;

      const dx = touch.clientX - state.startX;
      const dy = touch.clientY - state.startY;
      const inwardDx = state.side === 'left' ? dx : -dx;

      if (state.axisLocked === 'none') {
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
          state.axisLocked = 'vertical';
          edgeTouchRef.current = null;
          return;
        }
        if (inwardDx > DRAG_ACTIVATION_PX && Math.abs(dx) > Math.abs(dy) * 1.2) {
          state.axisLocked = 'horizontal';
          setDraggingSide(state.side);
        } else {
          return;
        }
      }

      if (state.axisLocked === 'horizontal') {
        const nextProgress = clamp01(inwardDx / Math.max(220, drawerWidthRef.current));
        setDragProgress(nextProgress);
      }
    };

    const finishEdgeTouch = (e: TouchEvent) => {
      const state = edgeTouchRef.current;
      if (!state) return;
      edgeTouchRef.current = null;
      if (state.axisLocked !== 'horizontal') return;

      const changed = Array.from(e.changedTouches).find((t) => t.identifier === state.touchId);
      const dx = changed ? changed.clientX - state.startX : 0;
      const inwardDx = state.side === 'left' ? dx : -dx;
      const elapsed = Math.max(16, performance.now() - state.startTime);
      const velocity = inwardDx / elapsed;
      const progress = dragProgressRef.current;

      const shouldOpen = progress >= SNAP_OPEN_THRESHOLD || velocity > FLICK_VELOCITY_PX_PER_MS;
      setDraggingSide(null);
      setDragProgress(0);
      setOpenSide(shouldOpen ? state.side : null);
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', finishEdgeTouch, { passive: true });
    window.addEventListener('touchcancel', finishEdgeTouch, { passive: true });

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', finishEdgeTouch);
      window.removeEventListener('touchcancel', finishEdgeTouch);
    };
  }, [enabled]);

  // Arrastrar o tocar las pestañas laterales (Pointer Events)
  const onHandlePointerDown = (side: MobileDrawerSide) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Algunos navegadores móviles pueden rechazar pointer capture en eventos sintéticos
    }
    const baseProgress = openSideRef.current === side ? 1 : 0;
    handleDragRef.current = {
      side,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      baseProgress,
      moved: false,
    };
  };

  const onHandlePointerMove = (side: MobileDrawerSide) => (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = handleDragRef.current;
    if (!state || state.side !== side || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startX;
    const inwardDx = side === 'left' ? dx : -dx;

    if (!state.moved && Math.abs(dx) >= DRAG_ACTIVATION_PX) {
      state.moved = true;
      setDraggingSide(side);
    }

    if (state.moved) {
      const nextProgress = clamp01(state.baseProgress + inwardDx / Math.max(220, drawerWidthRef.current));
      setDragProgress(nextProgress);
    }
  };

  const finishHandlePointer = (side: MobileDrawerSide) => (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = handleDragRef.current;
    if (!state || state.side !== side || state.pointerId !== e.pointerId) return;
    handleDragRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignorar
    }

    if (!state.moved) {
      setDraggingSide(null);
      setDragProgress(0);
      setOpenSide((prev) => (prev === side ? null : side));
      return;
    }

    const dx = e.clientX - state.startX;
    const inwardDx = side === 'left' ? dx : -dx;
    const elapsed = Math.max(16, performance.now() - state.startTime);
    const velocity = inwardDx / elapsed;
    const progress = dragProgressRef.current;

    let shouldOpen: boolean;
    if (velocity > FLICK_VELOCITY_PX_PER_MS) {
      shouldOpen = true;
    } else if (velocity < -FLICK_VELOCITY_PX_PER_MS) {
      shouldOpen = false;
    } else {
      shouldOpen = progress >= (state.baseProgress === 1 ? 0.68 : SNAP_OPEN_THRESHOLD);
    }

    setDraggingSide(null);
    setDragProgress(0);
    setOpenSide(shouldOpen ? side : null);
  };

  // Arrastrar hacia el borde directamente sobre el panel abierto para cerrarlo
  const onPanelPointerDown = (side: MobileDrawerSide) => (e: React.PointerEvent<HTMLElement>) => {
    if (openSideRef.current !== side) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (isInteractiveFormTarget(e.target)) return;

    panelDragRef.current = {
      side,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      axisLocked: 'none',
    };
  };

  const onPanelPointerMove = (side: MobileDrawerSide) => (e: React.PointerEvent<HTMLElement>) => {
    const state = panelDragRef.current;
    if (!state || state.side !== side || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    const outwardDx = side === 'left' ? -dx : dx;

    if (state.axisLocked === 'none') {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        state.axisLocked = 'vertical';
        panelDragRef.current = null;
        return;
      }
      if (outwardDx > PANEL_CLOSE_ACTIVATION_PX && Math.abs(dx) > Math.abs(dy) * 1.25) {
        state.axisLocked = 'horizontal';
        setDraggingSide(side);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignorar
        }
      } else {
        return;
      }
    }

    if (state.axisLocked === 'horizontal') {
      const nextProgress = clamp01(1 - outwardDx / Math.max(220, drawerWidthRef.current));
      setDragProgress(nextProgress);
    }
  };

  const finishPanelPointer = (side: MobileDrawerSide) => (e: React.PointerEvent<HTMLElement>) => {
    const state = panelDragRef.current;
    if (!state || state.side !== side || state.pointerId !== e.pointerId) return;
    panelDragRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignorar
    }

    if (state.axisLocked !== 'horizontal') return;

    const dx = e.clientX - state.startX;
    const outwardDx = side === 'left' ? -dx : dx;
    const elapsed = Math.max(16, performance.now() - state.startTime);
    const velocityOut = outwardDx / elapsed;
    const progress = dragProgressRef.current;

    const shouldClose = progress < 0.72 || velocityOut > FLICK_VELOCITY_PX_PER_MS;
    setDraggingSide(null);
    setDragProgress(0);
    setOpenSide(shouldClose ? null : side);
  };

  const leftProgress =
    draggingSide === 'left' ? dragProgress : openSide === 'left' ? 1 : 0;
  const rightProgress =
    draggingSide === 'right' ? dragProgress : openSide === 'right' ? 1 : 0;

  const activeProgress = Math.max(leftProgress, rightProgress);
  const isInteracting = openSide !== null || draggingSide !== null;
  const isLeftDragging = draggingSide === 'left';
  const isRightDragging = draggingSide === 'right';

  const leftTranslatePx = Math.round(-(1 - leftProgress) * drawerWidth);
  const rightTranslatePx = Math.round((1 - rightProgress) * drawerWidth);

  const hideLeftHandle = openSide === 'right' || draggingSide === 'right';
  const hideRightHandle = openSide === 'left' || draggingSide === 'left';

  return (
    <div
      className={`fixed inset-0 overflow-hidden pointer-events-none ${
        isInteracting ? 'z-[55]' : 'z-[45]'
      }`}
      aria-live="polite"
    >
      {/* Fondo atenuado interactivo sincronizado 1:1 con el arrastre */}
      <div
        aria-hidden="true"
        onClick={closeDrawer}
        style={{
          opacity: activeProgress,
          transition: draggingSide ? 'none' : 'opacity 200ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className={`absolute inset-0 bg-slate-950/60 backdrop-blur-[2px] ${
          activeProgress > 0.02 ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      />

      {/* ===================== MENÚ DESPLEGABLE IZQUIERDO (NAVEGADOR Y CONTROLES) ===================== */}
      <aside
        id="sop-mobile-drawer-left"
        role={openSide === 'left' ? 'dialog' : undefined}
        aria-modal={openSide === 'left' ? true : undefined}
        aria-label="Menú lateral de navegación y controles"
        onPointerDown={onPanelPointerDown('left')}
        onPointerMove={onPanelPointerMove('left')}
        onPointerUp={finishPanelPointer('left')}
        onPointerCancel={finishPanelPointer('left')}
        style={{
          width: `${drawerWidth}px`,
          transform: `translate3d(${leftTranslatePx}px, 0, 0)`,
          transition: isLeftDragging
            ? 'none'
            : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="pointer-events-auto absolute top-0 bottom-0 left-0 will-change-transform flex flex-col bg-slate-900 text-white border-r border-slate-700/80 shadow-2xl"
      >
        {/* Cabecera del panel izquierdo */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-4 pb-3 border-b border-slate-800 bg-slate-950/60">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white truncate">{leftTitle}</h2>
            {leftSubtitle && (
              <p className="text-[11px] text-slate-400 truncate mt-0.5">{leftSubtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Cerrar menú izquierdo"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Contenido desplazable del panel izquierdo */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-4">
          {leftContent(closeDrawer)}
        </div>

        {/* Pie sutil con pista de arrastre */}
        <div className="shrink-0 px-4 py-2.5 border-t border-slate-800/90 bg-slate-950/40 text-[11px] text-slate-400 flex items-center justify-between">
          <span>Desliza hacia la izquierda para cerrar</span>
          <ChevronLeft className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
        </div>

        {/* Pestaña lateral izquierda físicamente unida al cajón (arrastrar o tocar) */}
        <button
          type="button"
          data-mobile-drawer-handle="true"
          aria-controls="sop-mobile-drawer-left"
          aria-expanded={openSide === 'left'}
          aria-label={
            openSide === 'left'
              ? 'Cerrar menú de Agenda y Herramientas'
              : 'Abrir menú de Agenda y Herramientas (arrastra hacia la derecha)'
          }
          onPointerDown={onHandlePointerDown('left')}
          onPointerMove={onHandlePointerMove('left')}
          onPointerUp={finishHandlePointer('left')}
          onPointerCancel={finishHandlePointer('left')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setOpenSide((prev) => (prev === 'left' ? null : 'left'));
            }
          }}
          className={`touch-none select-none absolute left-full top-[42%] -translate-y-1/2 w-7 min-h-[104px] py-2.5 px-1 bg-slate-900/95 hover:bg-slate-800 text-white border border-l-0 border-indigo-400/40 rounded-r-2xl shadow-[4px_6px_22px_rgba(2,6,23,0.4)] flex flex-col items-center justify-center gap-1.5 cursor-grab active:cursor-grabbing transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-indigo-400 ${
            hideLeftHandle ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
          }`}
        >
          {/* Expansión táctil invisible para alcanzar objetivo >=44px sin ensanchar visualmente la pestaña */}
          <span aria-hidden="true" className="absolute -inset-y-2 -right-3 left-0" />
          <Calendar className="w-3.5 h-3.5 text-indigo-300 shrink-0" aria-hidden="true" />
          <span
            className="text-[10px] font-semibold tracking-wide text-slate-200 leading-none select-none"
            style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
          >
            {leftHandleLabel}
          </span>
          <span
            aria-hidden="true"
            className="w-1 h-4 rounded-full bg-indigo-400/80 shrink-0"
          />
          <ChevronRight
            className={`w-3 h-3 text-slate-300 shrink-0 transition-transform duration-200 ${
              openSide === 'left' ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      </aside>

      {/* ===================== MENÚ DESPLEGABLE DERECHO (DIARIO, PROYECTO Y CLÚSTER) ===================== */}
      <aside
        id="sop-mobile-drawer-right"
        role={openSide === 'right' ? 'dialog' : undefined}
        aria-modal={openSide === 'right' ? true : undefined}
        aria-label="Menú lateral de Diario, Proyecto y Clúster"
        onPointerDown={onPanelPointerDown('right')}
        onPointerMove={onPanelPointerMove('right')}
        onPointerUp={finishPanelPointer('right')}
        onPointerCancel={finishPanelPointer('right')}
        style={{
          width: `${drawerWidth}px`,
          transform: `translate3d(${rightTranslatePx}px, 0, 0)`,
          transition: isRightDragging
            ? 'none'
            : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="pointer-events-auto absolute top-0 bottom-0 right-0 will-change-transform flex flex-col bg-slate-900 text-white border-l border-slate-700/80 shadow-2xl"
      >
        {/* Cabecera del panel derecho */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-4 pb-3 border-b border-slate-800 bg-slate-950/60">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-cyan-300 truncate">{rightTitle}</h2>
            {rightSubtitle && (
              <p className="text-[11px] text-slate-400 truncate mt-0.5">{rightSubtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Cerrar menú derecho"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Contenido desplazable del panel derecho */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-4">
          {rightContent(closeDrawer)}
        </div>

        {/* Pie sutil con pista de arrastre */}
        <div className="shrink-0 px-4 py-2.5 border-t border-slate-800/90 bg-slate-950/40 text-[11px] text-slate-400 flex items-center justify-between">
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
          <span>Desliza hacia la derecha para cerrar</span>
        </div>

        {/* Pestaña lateral derecha físicamente unida al cajón (arrastrar o tocar) */}
        <button
          type="button"
          data-mobile-drawer-handle="true"
          aria-controls="sop-mobile-drawer-right"
          aria-expanded={openSide === 'right'}
          aria-label={
            openSide === 'right'
              ? 'Cerrar menú de Diario y Clúster'
              : 'Abrir menú de Diario y Clúster (arrastra hacia la izquierda)'
          }
          onPointerDown={onHandlePointerDown('right')}
          onPointerMove={onHandlePointerMove('right')}
          onPointerUp={finishHandlePointer('right')}
          onPointerCancel={finishHandlePointer('right')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setOpenSide((prev) => (prev === 'right' ? null : 'right'));
            }
          }}
          className={`touch-none select-none absolute right-full top-[42%] -translate-y-1/2 w-7 min-h-[104px] py-2.5 px-1 bg-slate-900/95 hover:bg-slate-800 text-white border border-r-0 border-cyan-400/40 rounded-l-2xl shadow-[-4px_6px_22px_rgba(2,6,23,0.4)] flex flex-col items-center justify-center gap-1.5 cursor-grab active:cursor-grabbing transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-cyan-400 ${
            hideRightHandle ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
          }`}
        >
          {/* Expansión táctil invisible hacia adentro para facilitar el arrastre con el pulgar derecho */}
          <span aria-hidden="true" className="absolute -inset-y-2 -left-3 right-0" />
          <BookOpen className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
          <span
            className="text-[10px] font-semibold tracking-wide text-slate-200 leading-none select-none"
            style={{ writingMode: 'vertical-rl' }}
          >
            {rightHandleLabel}
          </span>
          <span
            aria-hidden="true"
            className="w-1 h-4 rounded-full bg-cyan-400/80 shrink-0"
          />
          <ChevronLeft
            className={`w-3 h-3 text-slate-300 shrink-0 transition-transform duration-200 ${
              openSide === 'right' ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      </aside>
    </div>
  );
}
