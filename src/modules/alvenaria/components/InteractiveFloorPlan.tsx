import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import type {
  FloorData,
  FloorPlanConfig,
  PlanWallGeometry,
} from '../../../types/domain';
import {
  hasElevacaoPedreiro,
  hasPrimeiraFiadaPedreiro,
  isChurrasqueiraElement,
  isPrimeiraFiadaConcluida,
  resolveChurrasqueiraUnits,
  resolveFirstCourseLengthM,
  resolveWallConfig,
  wallHasPrimeiraFiada,
} from '../engine/calculations';
import {
  collectActiveMonthLegend,
  formatMonthShortBR,
  getExecutionMonthKey,
  getMonthColor,
} from '../engine/monthColors';

export interface WallClickAnchor {
  wallId: string;
  clientX: number;
  clientY: number;
}

interface InteractiveFloorPlanProps {
  mode: 'primeira_fiada' | 'levantamento';
  floor: FloorData;
  floorPlan: FloorPlanConfig;
  selectedWallId: string | null;
  selectedWallIds?: Set<string>;
  filterPedreiroId?: string;
  showStructuralOverlay?: boolean;
  colorByMonth?: boolean;
  onSelectWall: (anchor: WallClickAnchor) => void;
  onClearSelection: () => void;
}

export function InteractiveFloorPlan({
  mode,
  floor,
  floorPlan,
  selectedWallId,
  selectedWallIds,
  filterPedreiroId = '',
  showStructuralOverlay = false,
  colorByMonth = true,
  onSelectWall,
  onClearSelection,
}: InteractiveFloorPlanProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageContentRef = useRef<HTMLDivElement>(null);
  const customSvgHostRef = useRef<HTMLDivElement>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredWallId, setHoveredWallId] = useState<string | null>(null);
  const [isGesturing, setIsGesturing] = useState(false);
  const [mobileLegendOpen, setMobileLegendOpen] = useState(false);

  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  zoomRef.current = zoom;
  panRef.current = pan;

  // Rastreamento completo multi-touch (1 dedo = arraste, 2 dedos = pinça no ponto médio)
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureMovedRef = useRef(false);
  const singleDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startMidX: number;
    startMidY: number;
    startZoom: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  const clampZoom = (z: number) => Math.min(4.5, Math.max(0.85, Math.round(z * 100) / 100));

  const clampPan = useCallback((x: number, y: number, targetZoom: number) => {
    const container = containerRef.current;
    if (!container) return { x, y };
    const cw = container.clientWidth || 1;
    const ch = container.clientHeight || 1;
    const content = stageContentRef.current;
    const baseW = content ? content.offsetWidth : cw * 0.92;
    const baseH = content ? content.offsetHeight : ch * 0.68;

    const scaledW = baseW * targetZoom;
    const scaledH = baseH * targetZoom;

    // Quando o zoom está <= 100%, mantém a planta centralizada com pequena folga;
    // quando > 100%, permite percorrer todos os cantos sem jamais jogar a planta para fora da tela.
    const maxX =
      targetZoom <= 1.02
        ? Math.max(0, (scaledW - cw) / 2 + 24)
        : Math.max(48, (scaledW - cw) / 2 + cw * 0.28);
    const maxY =
      targetZoom <= 1.02
        ? Math.max(0, (scaledH - ch) / 2 + 24)
        : Math.max(48, (scaledH - ch) / 2 + ch * 0.28);

    return {
      x: Math.round(Math.max(-maxX, Math.min(maxX, x))),
      y: Math.round(Math.max(-maxY, Math.min(maxY, y))),
    };
  }, []);

  const applyView = useCallback(
    (nextZoomRaw: number, nextPanX: number, nextPanY: number) => {
      const nextZoom = clampZoom(nextZoomRaw);
      const clamped = clampPan(nextPanX, nextPanY, nextZoom);
      zoomRef.current = nextZoom;
      panRef.current = clamped;
      setZoom(nextZoom);
      setPan(clamped);
    },
    [clampPan]
  );

  const handleResetView = useCallback(() => {
    activePointersRef.current.clear();
    singleDragRef.current = null;
    pinchRef.current = null;
    setIsGesturing(false);
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleZoomStep = useCallback(
    (delta: number) => {
      const prevZoom = zoomRef.current;
      const nextZoom = clampZoom(prevZoom + delta);
      if (nextZoom <= 1.01) {
        // Voltar para 100% ou menos centraliza suavemente a planta
        applyView(nextZoom, 0, 0);
        return;
      }
      const ratio = nextZoom / prevZoom;
      applyView(nextZoom, panRef.current.x * ratio, panRef.current.y * ratio);
    },
    [applyView]
  );

  // Zoom no scroll do mouse centrado no ponteiro (listener non-passive para bloquear rolagem da página)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onWheelNative = (e: WheelEvent) => {
      if ((e.target as HTMLElement | null)?.closest('[data-canvas-control]')) return;
      e.preventDefault();
      const prevZoom = zoomRef.current;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const nextZoom = clampZoom(prevZoom * factor);
      if (nextZoom === prevZoom) return;

      if (nextZoom <= 1.01) {
        applyView(nextZoom, 0, 0);
        return;
      }

      const rect = container.getBoundingClientRect();
      const relX = e.clientX - (rect.left + rect.width / 2);
      const relY = e.clientY - (rect.top + rect.height / 2);
      const ratio = nextZoom / prevZoom;
      const nextPanX = relX - (relX - panRef.current.x) * ratio;
      const nextPanY = relY - (relY - panRef.current.y) * ratio;
      applyView(nextZoom, nextPanX, nextPanY);
    };

    container.addEventListener('wheel', onWheelNative, { passive: false });
    return () => container.removeEventListener('wheel', onWheelNative);
  }, [applyView]);

  // Garante que nenhum gesto fique travado se o dedo/mouse sair da tela ou a janela perder foco
  useEffect(() => {
    const finishPointer = (ev: PointerEvent) => {
      if (!activePointersRef.current.has(ev.pointerId)) return;
      activePointersRef.current.delete(ev.pointerId);

      if (activePointersRef.current.size === 1) {
        // Transição suave de 2 dedos -> 1 dedo: rebaseia a origem para não dar salto!
        const [remId, remPos] = Array.from(activePointersRef.current.entries())[0];
        pinchRef.current = null;
        singleDragRef.current = {
          pointerId: remId,
          startX: remPos.x,
          startY: remPos.y,
          originX: panRef.current.x,
          originY: panRef.current.y,
        };
      } else if (activePointersRef.current.size === 0) {
        singleDragRef.current = null;
        pinchRef.current = null;
        setIsGesturing(false);
        // Reenquadra dentro dos limites ao encerrar o gesto
        const clamped = clampPan(panRef.current.x, panRef.current.y, zoomRef.current);
        panRef.current = clamped;
        setPan(clamped);
        window.setTimeout(() => {
          gestureMovedRef.current = false;
        }, 60);
      }
    };

    const resetAllGestures = () => {
      activePointersRef.current.clear();
      singleDragRef.current = null;
      pinchRef.current = null;
      setIsGesturing(false);
    };

    const resizeObserver = new ResizeObserver(() => {
      const clamped = clampPan(panRef.current.x, panRef.current.y, zoomRef.current);
      panRef.current = clamped;
      setPan(clamped);
    });
    if (containerRef.current) resizeObserver.observe(containerRef.current);

    window.addEventListener('pointerup', finishPointer);
    window.addEventListener('pointercancel', finishPointer);
    window.addEventListener('blur', resetAllGestures);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('pointerup', finishPointer);
      window.removeEventListener('pointercancel', finishPointer);
      window.removeEventListener('blur', resetAllGestures);
    };
  }, [clampPan]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-canvas-control]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      gestureMovedRef.current = false;
      pinchRef.current = null;
      singleDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originX: panRef.current.x,
        originY: panRef.current.y,
      };
    } else if (activePointersRef.current.size === 2) {
      // Inicia pinça suave de 2 dedos centrada exatamente entre os dedos
      const [p1, p2] = Array.from(activePointersRef.current.values());
      const startDist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      gestureMovedRef.current = true;
      singleDragRef.current = null;
      setIsGesturing(true);
      pinchRef.current = {
        startDist,
        startMidX: (p1.x + p2.x) / 2,
        startMidY: (p1.y + p2.y) / 2,
        startZoom: zoomRef.current,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Caso 1: Pinça com 2 dedos (zoom + arraste simultâneo)
    if (activePointersRef.current.size >= 2 && pinchRef.current && containerRef.current) {
      const [p1, p2] = Array.from(activePointersRef.current.values());
      const dist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;

      const pinch = pinchRef.current;
      const nextZoom = clampZoom(pinch.startZoom * (dist / pinch.startDist));
      const effectiveRatio = nextZoom / pinch.startZoom;

      const rect = containerRef.current.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const relStartX = pinch.startMidX - centerX;
      const relStartY = pinch.startMidY - centerY;
      const relNowX = midX - centerX;
      const relNowY = midY - centerY;

      const rawPanX = relNowX - (relStartX - pinch.startPanX) * effectiveRatio;
      const rawPanY = relNowY - (relStartY - pinch.startPanY) * effectiveRatio;

      gestureMovedRef.current = true;
      applyView(nextZoom, rawPanX, rawPanY);
      return;
    }

    // Caso 2: Arraste com 1 dedo / mouse
    const drag = singleDragRef.current;
    if (activePointersRef.current.size === 1 && drag && drag.pointerId === e.pointerId) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 7) {
        gestureMovedRef.current = true;
        setIsGesturing(true);
        const clamped = clampPan(drag.originX + dx, drag.originY + dy, zoomRef.current);
        panRef.current = clamped;
        setPan(clamped);
      }
    }
  };

  const isViewTransformed =
    Math.abs(zoom - 1) > 0.02 || Math.abs(pan.x) > 10 || Math.abs(pan.y) > 10;

  // Estiliza e conecta cliques dinamicamente quando o usuário importa um SVG customizado
  useEffect(() => {
    if (floorPlan.tipo !== 'custom_svg' || !customSvgHostRef.current) return;
    const host = customSvgHostRef.current;
    const svg = host.querySelector('svg');
    if (!svg) return;

    svg.style.width = '100%';
    svg.style.height = '100%';
    svg.style.maxHeight = '100%';

    const wallElements = svg.querySelectorAll<SVGElement>('[data-wall-id]');
    wallElements.forEach((el) => {
      const wallId = el.getAttribute('data-wall-id');
      if (!wallId) return;
      const exec = floor.alvenariaMedicoes?.[wallId];
      const levDone = exec?.status === 'finalizado';
      const fiadaDone = isPrimeiraFiadaConcluida(exec);
      const isSelected = wallId === selectedWallId || Boolean(selectedWallIds?.has(wallId));
      const matchesPedreiro =
        !filterPedreiroId ||
        (mode === 'primeira_fiada'
          ? fiadaDone && hasPrimeiraFiadaPedreiro(exec, filterPedreiroId)
          : levDone && hasElevacaoPedreiro(exec, filterPedreiroId));

      const stageMonthKey =
        mode === 'primeira_fiada'
          ? getExecutionMonthKey(exec, 'primeira_fiada')
          : getExecutionMonthKey(exec, 'levantamento');
      const monthSpec = colorByMonth ? getMonthColor(stageMonthKey) : null;

      el.style.cursor = 'pointer';
      el.style.opacity = matchesPedreiro || isSelected ? '1' : '0.18';
      if (isSelected) {
        el.style.fill = '#2563eb';
        el.style.stroke = '#1d4ed8';
        el.style.strokeWidth = '3px';
      } else if (mode === 'primeira_fiada') {
        if (fiadaDone) {
          el.style.fill = monthSpec ? monthSpec.fill : '#f97316';
          el.style.stroke = monthSpec ? monthSpec.stroke : '#c2410c';
          el.style.strokeWidth = '1.8px';
        } else {
          el.style.fill = '#cbd5e1';
          el.style.stroke = '#64748b';
          el.style.strokeWidth = '1.5px';
        }
      } else if (levDone) {
        el.style.fill = monthSpec ? monthSpec.fill : '#10b981';
        el.style.stroke = monthSpec ? monthSpec.stroke : '#047857';
        el.style.strokeWidth = '1.8px';
      } else if (fiadaDone) {
        el.style.fill = '#fb923c';
        el.style.stroke = '#ea580c';
        el.style.strokeWidth = '1.8px';
      } else {
        el.style.fill = '#cbd5e1';
        el.style.stroke = '#64748b';
        el.style.strokeWidth = '1.5px';
      }
    });
  }, [floor, floorPlan, selectedWallId, selectedWallIds, filterPedreiroId, mode, colorByMonth]);

  const activeMonthLegend = useMemo(() => {
    if (!colorByMonth) return [];
    return collectActiveMonthLegend({
      floors: [floor],
      walls: floorPlan.walls,
      scope: mode,
      filterPedreiroId,
    });
  }, [colorByMonth, floor, floorPlan.walls, mode, filterPedreiroId]);

  const handleCustomSvgClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (gestureMovedRef.current) return;
    const target = (e.target as Element | null)?.closest('[data-wall-id]');
    if (target) {
      const wallId = target.getAttribute('data-wall-id');
      if (wallId) {
        e.stopPropagation();
        onSelectWall({ wallId, clientX: e.clientX, clientY: e.clientY });
        return;
      }
    }
    onClearSelection();
  };

  const hoveredWallObj = hoveredWallId
    ? floorPlan.walls.find((w) => w.id === hoveredWallId)
    : null;

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('[data-canvas-control]')) return;
        if (!(e.target as Element).closest('[data-wall-id]')) {
          handleResetView();
        }
      }}
      onClick={(e) => {
        if (gestureMovedRef.current) return;
        if (!(e.target as Element).closest('[data-wall-id]')) {
          onClearSelection();
        }
      }}
      className={`relative flex-1 w-full h-full overflow-hidden select-none touch-none bg-slate-50 ${
        isGesturing ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      style={{
        backgroundImage:
          'radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.28) 1px, transparent 0)',
        backgroundSize: '24px 24px',
      }}
    >
      {/* Interactive Pan/Zoom Stage */}
      <div
        className="w-full h-full flex items-center justify-center p-1.5 sm:p-6"
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transformOrigin: 'center center',
          transition: isGesturing ? 'none' : 'transform 140ms ease-out',
          willChange: 'transform',
        }}
      >
        <div ref={stageContentRef} className="w-full flex items-center justify-center">
          {floorPlan.tipo === 'custom_svg' && floorPlan.svgContent ? (
            <div
              ref={customSvgHostRef}
              onClick={handleCustomSvgClick}
              className="w-full max-w-5xl h-full max-h-[680px] bg-white rounded-2xl border border-slate-200/90 shadow-card p-4 flex items-center justify-center"
              dangerouslySetInnerHTML={{ __html: floorPlan.svgContent }}
            />
          ) : (
            <NewLifeArchitecturalSvg
              mode={mode}
              floor={floor}
              floorPlan={floorPlan}
              selectedWallId={selectedWallId}
              selectedWallIds={selectedWallIds}
              filterPedreiroId={filterPedreiroId}
              showStructuralOverlay={showStructuralOverlay}
              colorByMonth={colorByMonth}
              hoveredWallId={hoveredWallId}
              onHoverWall={setHoveredWallId}
              onClickWall={(wallId, e) => {
                if (gestureMovedRef.current) return;
                e.stopPropagation();
                onSelectWall({ wallId, clientX: e.clientX, clientY: e.clientY });
              }}
            />
          )}
        </div>
      </div>

      {/* Subtle hover pill (top-left so it never overlaps the month legend) */}
      {hoveredWallObj && (() => {
        const hoveredCfg = resolveWallConfig(floor, hoveredWallObj);
        const hoveredExec = floor.alvenariaMedicoes?.[hoveredWallObj.id];
        const hoveredDone =
          mode === 'primeira_fiada'
            ? wallHasPrimeiraFiada(hoveredWallObj) && isPrimeiraFiadaConcluida(hoveredExec)
            : hoveredExec?.status === 'finalizado';
        const hoveredMonthKey = hoveredDone
          ? getExecutionMonthKey(hoveredExec, mode)
          : '';
        const hoveredMonthColor = hoveredDone ? getMonthColor(hoveredMonthKey) : null;
        const isChurr = isChurrasqueiraElement(hoveredWallObj);
        const churrUnits = isChurr
          ? resolveChurrasqueiraUnits(hoveredCfg, hoveredWallObj)
          : 0;
        const hoveredLen =
          mode === 'primeira_fiada'
            ? resolveFirstCourseLengthM(hoveredCfg, hoveredWallObj)
            : hoveredCfg.comprimentoM;
        const doorCount = hoveredWallObj.primeiraFiadaDoorGaps?.length ?? 0;

        return (
          <div
            data-canvas-control
            className="pointer-events-none absolute top-3 left-3 z-10 px-3 py-1.5 rounded-xl bg-slate-900/92 text-white text-xs shadow-md flex items-center gap-2 max-w-[85vw]"
          >
            <span
              className={`font-mono font-semibold shrink-0 ${
                isChurr ? 'text-amber-300' : 'text-blue-300'
              }`}
            >
              {hoveredWallObj.id}
            </span>
            <span className="text-slate-200 truncate">
              {isChurr && mode === 'primeira_fiada'
                ? `1ª Fiada Churrasqueira · ${hoveredWallObj.studio}`
                : hoveredWallObj.label}
            </span>
            {isChurr && mode !== 'primeira_fiada' ? (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-200 shrink-0">
                {churrUnits === 1 ? '1 unidade' : `${churrUnits} unidades (dupla)`}
              </span>
            ) : (
              <span className="font-mono text-slate-300 shrink-0">
                {hoveredLen.toFixed(2).replace('.', ',')} m
              </span>
            )}
            {hoveredDone && (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/12 text-white shrink-0">
                {hoveredMonthColor && (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: hoveredMonthColor.fill }}
                  />
                )}
                {formatMonthShortBR(hoveredMonthKey)}
              </span>
            )}
            {mode === 'primeira_fiada' && doorCount > 0 && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-orange-500/25 text-orange-200 shrink-0">
                {doorCount} {doorCount === 1 ? 'vão porta' : 'vãos porta'}
              </span>
            )}
          </div>
        );
      })()}

      {/* Bottom Legend (collapsible pill on mobile, full bar on tablet/desktop) + Zoom Controls */}
      <div
        data-canvas-control
        className="absolute bottom-2.5 left-2.5 right-2.5 sm:bottom-3 sm:left-3 sm:right-3 z-10 flex items-end justify-between gap-2 pointer-events-none"
      >
        {/* Mobile (< sm): botão compacto Legenda + popover expansível sem cobrir a planta */}
        <div className="sm:hidden pointer-events-auto relative">
          {mobileLegendOpen && (
            <div className="absolute bottom-11 left-0 w-[min(86vw,320px)] max-h-[42vh] overflow-y-auto p-3 rounded-xl bg-white/98 backdrop-blur border border-slate-200 shadow-floating text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {colorByMonth ? (
                <>
                  {activeMonthLegend.length > 0 ? (
                    activeMonthLegend.map((item) => (
                      <span
                        key={item.key}
                        className="inline-flex items-center gap-1.5 font-medium text-slate-800"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-sm border shrink-0"
                          style={{
                            backgroundColor: item.color.fill,
                            borderColor: item.color.stroke,
                          }}
                        />
                        <span>{item.label}</span>
                        <span className="text-[10px] font-mono text-slate-400">({item.count})</span>
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-400">Cores por mês (nenhuma concluída)</span>
                  )}
                  <span className="w-full h-px bg-slate-100 my-0.5" />
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 border border-slate-400" />
                    Não iniciado
                  </span>
                  {mode === 'primeira_fiada' ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3.5 h-0 border-t-2 border-dashed border-amber-500" />
                      Vão de porta
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-orange-400 border border-orange-600" />
                        1ª Fiada pronta
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-amber-200 border border-orange-600" />
                        Churrasqueira
                      </span>
                    </>
                  )}
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 border border-slate-400" />
                    Não iniciado
                  </span>
                  {mode === 'primeira_fiada' ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-orange-500 border border-orange-600" />
                      1ª Fiada feita
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-orange-400 border border-orange-600" />
                        1ª Fiada pronta
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 border border-emerald-600" />
                        Levantamento
                      </span>
                    </>
                  )}
                </>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" />
                Selecionada
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileLegendOpen((v) => !v)}
            className={`h-9 px-2.5 rounded-xl border shadow-sm text-[11px] font-semibold inline-flex items-center gap-1.5 backdrop-blur transition ${
              mobileLegendOpen
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white/95 text-slate-700 border-slate-200/80'
            }`}
          >
            <span className="inline-flex items-center -space-x-1">
              {colorByMonth && activeMonthLegend.length > 0 ? (
                activeMonthLegend.slice(0, 3).map((m) => (
                  <span
                    key={m.key}
                    className="w-2.5 h-2.5 rounded-full ring-1 ring-white"
                    style={{ backgroundColor: m.color.fill }}
                  />
                ))
              ) : (
                <>
                  <span
                    className={`w-2.5 h-2.5 rounded-full ring-1 ring-white ${
                      mode === 'primeira_fiada' ? 'bg-orange-500' : 'bg-emerald-500'
                    }`}
                  />
                  <span className="w-2.5 h-2.5 rounded-full ring-1 ring-white bg-slate-300" />
                </>
              )}
            </span>
            <span>Legenda</span>
          </button>
        </div>

        {/* Tablet / Desktop (>= sm): legenda completa inline */}
        <div className="hidden sm:flex pointer-events-auto flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 rounded-xl bg-white/95 backdrop-blur border border-slate-200/80 shadow-sm text-[11px] text-slate-600 max-w-[calc(100%-11.5rem)]">
          {colorByMonth ? (
            <>
              {activeMonthLegend.length > 0 ? (
                activeMonthLegend.map((item) => (
                  <span
                    key={item.key}
                    className="inline-flex items-center gap-1.5 font-medium text-slate-800"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm border shrink-0"
                      style={{
                        backgroundColor: item.color.fill,
                        borderColor: item.color.stroke,
                      }}
                    />
                    <span>{item.label}</span>
                    <span className="text-[10px] font-mono text-slate-400">({item.count})</span>
                  </span>
                ))
              ) : (
                <span className="text-slate-400">Cores por mês (nenhuma concluída)</span>
              )}
              <span className="w-px h-3 bg-slate-200 hidden sm:inline-block" />
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 border border-slate-400" />
                Não iniciado
              </span>
              {mode === 'primeira_fiada' ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-0 border-t-2 border-dashed border-amber-500" />
                  Vão de porta
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-orange-400 border border-orange-600" />
                    1ª Fiada pronta
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-200 border border-orange-600" />
                    Churrasqueira
                  </span>
                </>
              )}
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 border border-slate-400" />
                Não iniciado
              </span>
              {mode === 'primeira_fiada' ? (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-orange-500 border border-orange-600" />
                    1ª Fiada feita
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 h-0 border-t-2 border-dashed border-amber-500" />
                    Vão de porta
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-orange-400 border border-orange-600" />
                    1ª Fiada pronta
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 border border-emerald-600" />
                    Levantamento feito
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-200 border border-orange-600" />
                    Churrasqueira (un.)
                  </span>
                </>
              )}
            </>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" />
            Selecionada
          </span>
          {showStructuralOverlay && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-purple-300 border border-purple-700" />
                Vigas R02
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-100 border border-indigo-400" />
                Cubetas Atex
              </span>
            </>
          )}
        </div>

        <div className="pointer-events-auto shrink-0 flex items-center bg-white/95 backdrop-blur border border-slate-200/80 rounded-xl shadow-sm p-1">
          <button
            type="button"
            onClick={() => handleZoomStep(-0.25)}
            title="Reduzir zoom"
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg hover:bg-slate-100 text-slate-600 flex items-center justify-center transition"
          >
            <ZoomOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <span className="px-1 sm:px-1.5 text-[10px] sm:text-[11px] font-mono text-slate-500 min-w-[36px] sm:min-w-[44px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => handleZoomStep(0.25)}
            title="Ampliar zoom"
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg hover:bg-slate-100 text-slate-600 flex items-center justify-center transition"
          >
            <ZoomIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <div className="w-px h-4 bg-slate-200 mx-0.5" />
          <button
            type="button"
            onClick={handleResetView}
            title="Centralizar planta (100%)"
            className={`h-8 rounded-lg flex items-center justify-center gap-1.5 transition text-[11px] font-semibold ${
              isViewTransformed
                ? 'px-2.5 bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
                : 'w-8 hover:bg-slate-100 text-slate-600'
            }`}
          >
            <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            {isViewTransformed && <span>Centralizar</span>}
          </button>
        </div>
      </div>
    </div>
  );
}

interface NewLifeArchitecturalSvgProps {
  mode: 'primeira_fiada' | 'levantamento';
  floor: FloorData;
  floorPlan: FloorPlanConfig;
  selectedWallId: string | null;
  selectedWallIds?: Set<string>;
  filterPedreiroId?: string;
  showStructuralOverlay?: boolean;
  colorByMonth?: boolean;
  hoveredWallId: string | null;
  onHoverWall: (id: string | null) => void;
  onClickWall: (wallId: string, e: React.MouseEvent<SVGGElement>) => void;
}

function NewLifeArchitecturalSvg({
  mode,
  floor,
  floorPlan,
  selectedWallId,
  selectedWallIds,
  filterPedreiroId = '',
  showStructuralOverlay = false,
  colorByMonth = true,
  hoveredWallId,
  onHoverWall,
  onClickWall,
}: NewLifeArchitecturalSvgProps) {
  const vbWidth = floorPlan.vbWidth ?? 2850;
  const vbHeight = floorPlan.vbHeight ?? 1642;
  const perimeterPoints = (floorPlan.perimeterPolygon || [])
    .map(([x, y]) => `${x},${y}`)
    .join(' ');

  return (
    <div className="w-full max-w-[1140px] bg-white rounded-xl sm:rounded-2xl border border-slate-200/90 shadow-card p-1.5 sm:p-4">
      <svg
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        className="w-full h-auto block"
        role="img"
        aria-label={`Planta baixa real NEW LIFE Studios — ${floor.nome}`}
      >
        <defs>
          <pattern id="archGridNewLife" width="80" height="80" patternUnits="userSpaceOnUse">
            <path
              d="M 80 0 L 0 0 0 80"
              fill="none"
              stroke="#f1f5f9"
              strokeWidth="1.5"
            />
          </pattern>
        </defs>

        {/* Fundo técnico */}
        <rect x="0" y="0" width={vbWidth} height={vbHeight} rx="18" fill="url(#archGridNewLife)" />

        {/* Cotas externas reais do edifício (26,70 m × 14,62 m) */}
        <g
          stroke="#cbd5e1"
          strokeWidth="2.2"
          fill="#94a3b8"
          fontSize="26"
          fontFamily="JetBrains Mono, monospace"
          pointerEvents="none"
        >
          <line x1="90" y1="42" x2={vbWidth - 90} y2="42" />
          <line x1="90" y1="28" x2="90" y2="56" />
          <line x1={vbWidth - 90} y1="28" x2={vbWidth - 90} y2="56" />
          <rect x={vbWidth / 2 - 90} y="20" width="180" height="40" fill="#ffffff" />
          <text x={vbWidth / 2} y="49" textAnchor="middle" stroke="none">
            {(floorPlan.widthM ?? 26.7).toFixed(2).replace('.', ',')} m
          </text>

          <line x1="42" y1="90" x2="42" y2={vbHeight - 90} />
          <line x1="28" y1="90" x2="56" y2="90" />
          <line x1="28" y1={vbHeight - 90} x2="56" y2={vbHeight - 90} />
          <text
            x="32"
            y={vbHeight / 2}
            textAnchor="middle"
            stroke="none"
            transform={`rotate(-90 32 ${vbHeight / 2})`}
          >
            {(floorPlan.heightM ?? 14.62).toFixed(2).replace('.', ',')} m
          </text>
        </g>

        {/* 1. Contorno real da laje do pavimento tipo (NEW LIFE Studios) */}
        {perimeterPoints && (
          <polygon
            points={perimeterPoints}
            fill="#ffffff"
            stroke="#cbd5e1"
            strokeWidth="4"
            strokeLinejoin="round"
            pointerEvents="none"
          />
        )}

        {/* 2. Rótulos arquitetônicos sutis dos 7 Studios + Circulação + Núcleo */}
        <g pointerEvents="none">
          {(floorPlan.roomLabels || []).map((room) => (
            <g key={room.nome}>
              <text
                x={room.x}
                y={room.y}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize={room.nome.includes('CIRCULAÇÃO') ? '24' : '30'}
                fontWeight="600"
                letterSpacing="0.1em"
              >
                {room.nome}
              </text>
              {room.subtitulo && (
                <text
                  x={room.x}
                  y={room.y + 30}
                  textAnchor="middle"
                  fill="#cbd5e1"
                  fontSize="20"
                  fontWeight="500"
                >
                  {room.subtitulo}
                </text>
              )}
            </g>
          ))}
        </g>

        {/* 3. Pilares estruturais reais (16 polígonos de concreto do DWG/TQS) */}
        <g pointerEvents="none">
          {(floorPlan.pillars || []).map((pil) => (
            <polygon
              key={pil.id}
              points={pil.points.map(([x, y]) => `${x},${y}`).join(' ')}
              fill="#e2e8f0"
              stroke="#94a3b8"
              strokeWidth="2.5"
            />
          ))}
        </g>

        {/* 3B. Camada opcional do Projeto Estrutural E.95 R02: 326 Cubetas Atex + 18 Vigas */}
        {showStructuralOverlay && (
          <g id="estrutural-r02" pointerEvents="none">
            {(floorPlan.structuralCubetas || []).map(([x, y, w, h], idx) => (
              <rect
                key={`cub-${idx}`}
                x={x}
                y={y}
                width={w}
                height={h}
                rx="4"
                fill="#e0e7ff"
                fillOpacity="0.42"
                stroke="#818cf8"
                strokeWidth="1.6"
                strokeOpacity="0.55"
              />
            ))}
            {(floorPlan.structuralBeams || []).map((beam) => {
              const isDropped = beam.rebaixoM > 0;
              return (
                <g key={beam.id}>
                  {beam.polygons.map((pts, pIdx) => (
                    <polygon
                      key={`${beam.id}-p-${pIdx}`}
                      points={pts.map(([x, y]) => `${x},${y}`).join(' ')}
                      fill={isDropped ? '#a855f7' : '#6366f1'}
                      fillOpacity={isDropped ? 0.24 : 0.12}
                      stroke={isDropped ? '#7e22ce' : '#4f46e5'}
                      strokeWidth={isDropped ? 3 : 2}
                      strokeDasharray={isDropped ? '12 6' : '16 10'}
                      strokeLinejoin="round"
                    />
                  ))}
                </g>
              );
            })}
          </g>
        )}

        {/* 4. Paredes reais clicáveis (na 1ª Fiada: somente trechos do DWG da 1ª fiada, incluindo os 5 trechos das churrasqueiras!) */}
        {(() => {
          const visibleWalls =
            mode === 'primeira_fiada'
              ? floorPlan.walls.filter(wallHasPrimeiraFiada)
              : floorPlan.walls;

          const masonryCount = visibleWalls.filter((w) => !isChurrasqueiraElement(w)).length;
          const churrCount = visibleWalls.filter(isChurrasqueiraElement).length;
          const churrUnitsTotal = visibleWalls
            .filter(isChurrasqueiraElement)
            .reduce((s, w) => s + resolveChurrasqueiraUnits(resolveWallConfig(floor, w), w), 0);

          return (
            <>
              <g id="paredes">
                {visibleWalls.map((wall: PlanWallGeometry) => {
                  const execution = floor.alvenariaMedicoes?.[wall.id];
                  const wallCfg = resolveWallConfig(floor, wall);
                  const isChurr = isChurrasqueiraElement(wall);
                  const churrUnits = isChurr ? resolveChurrasqueiraUnits(wallCfg, wall) : 0;
                  const hasFiada = wallHasPrimeiraFiada(wall);
                  const isLevDone = execution?.status === 'finalizado';
                  const isFiadaDone = hasFiada && isPrimeiraFiadaConcluida(execution);
                  const isSelected =
                    selectedWallId === wall.id || Boolean(selectedWallIds?.has(wall.id));
                  const isHovered = hoveredWallId === wall.id;
                  const isPedreiroFilteredOut =
                    Boolean(filterPedreiroId) &&
                    !isSelected &&
                    (mode === 'primeira_fiada'
                      ? !(isFiadaDone && hasPrimeiraFiadaPedreiro(execution, filterPedreiroId))
                      : !(isLevDone && hasElevacaoPedreiro(execution, filterPedreiroId)));

                  const stageMonthKey =
                    mode === 'primeira_fiada'
                      ? getExecutionMonthKey(execution, 'primeira_fiada')
                      : getExecutionMonthKey(execution, 'levantamento');
                  const monthSpec = colorByMonth ? getMonthColor(stageMonthKey) : null;

                  let fillColor = '#cbd5e1';
                  let strokeColor = '#64748b';

                  if (mode === 'primeira_fiada') {
                    if (isSelected) {
                      fillColor = isFiadaDone
                        ? monthSpec
                          ? monthSpec.fill
                          : '#ea580c'
                        : '#2563eb';
                      strokeColor = '#1d4ed8';
                    } else if (isFiadaDone) {
                      fillColor = monthSpec ? monthSpec.fill : '#f97316';
                      strokeColor = monthSpec ? monthSpec.stroke : '#c2410c';
                    } else if (isHovered) {
                      fillColor = '#94a3b8';
                      strokeColor = '#334155';
                    }
                  } else if (isChurr) {
                    if (isSelected) {
                      fillColor = isLevDone
                        ? monthSpec
                          ? monthSpec.fill
                          : '#059669'
                        : '#2563eb';
                      strokeColor = '#1d4ed8';
                    } else if (isLevDone) {
                      fillColor = monthSpec ? monthSpec.fill : '#10b981';
                      strokeColor = monthSpec ? monthSpec.stroke : '#047857';
                    } else if (isHovered) {
                      fillColor = '#fdba74';
                      strokeColor = '#c2410c';
                    } else {
                      fillColor = '#fed7aa';
                      strokeColor = '#ea580c';
                    }
                  } else {
                    if (isSelected) {
                      fillColor = isLevDone
                        ? monthSpec
                          ? monthSpec.fill
                          : '#059669'
                        : '#2563eb';
                      strokeColor = '#1d4ed8';
                    } else if (isLevDone) {
                      fillColor = monthSpec ? monthSpec.fill : '#10b981';
                      strokeColor = monthSpec ? monthSpec.stroke : '#047857';
                    } else if (isFiadaDone) {
                      fillColor = '#fb923c';
                      strokeColor = '#ea580c';
                    } else if (isHovered) {
                      fillColor = '#94a3b8';
                      strokeColor = '#334155';
                    }
                  }

                  const isFinalizado = mode === 'primeira_fiada' ? isFiadaDone : isLevDone;

                  const useFirstCourseSegs =
                    mode === 'primeira_fiada' &&
                    Array.isArray(wall.primeiraFiadaSegments) &&
                    wall.primeiraFiadaSegments.length > 0;

                  const doorGaps =
                    mode === 'primeira_fiada' ? wall.primeiraFiadaDoorGaps ?? [] : [];

                  const polyPoints = wall.polygon
                    ? wall.polygon.map(([x, y]) => `${x},${y}`).join(' ')
                    : '';

                  const midX = (wall.x1 + wall.x2) / 2;
                  const midY = (wall.y1 + wall.y2) / 2;

                  // Na aba Levantamento, renderiza a churrasqueira inteira clicável por unidade (1× ou 2×).
                  // Na aba 1ª Fiada, cai no fluxo `useFirstCourseSegs` exibindo SOMENTE o trecho real da 1ª fiada!
                  if (isChurr && mode !== 'primeira_fiada') {
                    const subPolys = wall.polygons && wall.polygons.length > 0
                      ? wall.polygons
                      : wall.polygon
                        ? [wall.polygon]
                        : [];

                    return (
                      <g
                        key={wall.id}
                        data-wall-id={wall.id}
                        opacity={isPedreiroFilteredOut ? 0.16 : 1}
                        onMouseEnter={() => onHoverWall(wall.id)}
                        onMouseLeave={() => onHoverWall(null)}
                        onClick={(e) => onClickWall(wall.id, e)}
                        className={`svg-wall-interactive ${isSelected ? 'svg-wall-selected' : ''}`}
                      >
                        {/* Área clicável confortável cobrindo todo o bloco da churrasqueira */}
                        {polyPoints && (
                          <polygon
                            points={polyPoints}
                            fill={isLevDone ? (monthSpec ? monthSpec.fill : '#10b981') : '#fff7ed'}
                            fillOpacity={isLevDone ? 0.22 : 0.42}
                            stroke={
                              isSelected
                                ? '#2563eb'
                                : isLevDone
                                  ? monthSpec
                                    ? monthSpec.stroke
                                    : '#047857'
                                  : '#fb923c'
                            }
                            strokeWidth={isSelected ? 10 : 2.5}
                            strokeDasharray={isSelected ? undefined : '10 6'}
                            strokeLinejoin="round"
                          />
                        )}

                        {/* Paredes reais de SICAL-14 da churrasqueira extraídas do DWG */}
                        {subPolys.map((pts, pIdx) => (
                          <polygon
                            key={`ch-p-${pIdx}`}
                            points={pts.map(([x, y]) => `${x},${y}`).join(' ')}
                            fill={fillColor}
                            stroke={strokeColor}
                            strokeWidth={isSelected ? 4 : 2.2}
                            strokeLinejoin="round"
                          />
                        ))}

                        {/* Selo discreto identificando 1× (simples) ou 2× (dupla) */}
                        <g pointerEvents="none">
                          <rect
                            x={midX - 28}
                            y={midY - 16}
                            width="56"
                            height="32"
                            rx="9"
                            fill={
                              isLevDone
                                ? monthSpec
                                  ? monthSpec.stroke
                                  : '#047857'
                                : isSelected
                                  ? '#1d4ed8'
                                  : '#c2410c'
                            }
                            fillOpacity="0.92"
                          />
                          <text
                            x={midX}
                            y={midY + 8}
                            textAnchor="middle"
                            fill="#ffffff"
                            fontSize="21"
                            fontWeight="700"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {churrUnits > 1 ? `CH ${churrUnits}×` : 'CH'}
                          </text>
                        </g>
                      </g>
                    );
                  }

                  return (
                    <g
                      key={wall.id}
                      data-wall-id={wall.id}
                      opacity={isPedreiroFilteredOut ? 0.16 : 1}
                      onMouseEnter={() => onHoverWall(wall.id)}
                      onMouseLeave={() => onHoverWall(null)}
                      onClick={(e) => onClickWall(wall.id, e)}
                      className={`svg-wall-interactive ${isSelected ? 'svg-wall-selected' : ''}`}
                    >
                      {/* Indicação sutil dos vãos de portas abertos na planta da 1ª fiada */}
                      {doorGaps.map((gap, gIdx) => (
                        <line
                          key={`gap-${gIdx}`}
                          x1={gap.x1}
                          y1={gap.y1}
                          x2={gap.x2}
                          y2={gap.y2}
                          stroke={
                            isSelected
                              ? '#2563eb'
                              : isFiadaDone
                                ? monthSpec
                                  ? monthSpec.fill
                                  : '#fb923c'
                                : '#d97706'
                          }
                          strokeWidth="4.5"
                          strokeDasharray="11 9"
                          strokeOpacity={isSelected ? 0.85 : 0.55}
                          pointerEvents="none"
                        />
                      ))}

                      {useFirstCourseSegs ? (
                        wall.primeiraFiadaSegments!.map((seg, segIdx) => {
                          const segPolyPoints = seg.polygon
                            .map(([x, y]) => `${x},${y}`)
                            .join(' ');
                          return (
                            <React.Fragment key={`seg-${segIdx}`}>
                              {isSelected && (
                                <polygon
                                  points={segPolyPoints}
                                  fill="none"
                                  stroke="#2563eb"
                                  strokeWidth="12"
                                  strokeOpacity="0.45"
                                  strokeLinejoin="round"
                                />
                              )}
                              <polygon
                                points={segPolyPoints}
                                fill={fillColor}
                                stroke={strokeColor}
                                strokeWidth={isSelected ? 4.5 : 2.2}
                                strokeLinejoin="round"
                              />
                              <line
                                x1={seg.x1}
                                y1={seg.y1}
                                x2={seg.x2}
                                y2={seg.y2}
                                stroke="transparent"
                                strokeWidth={Math.max(42, wall.thickness + 26)}
                                strokeLinecap="square"
                              />
                            </React.Fragment>
                          );
                        })
                      ) : (
                        <>
                          {/* Halo externo de seleção */}
                          {isSelected && polyPoints && (
                            <polygon
                              points={polyPoints}
                              fill="none"
                              stroke="#2563eb"
                              strokeWidth="12"
                              strokeOpacity="0.45"
                              strokeLinejoin="round"
                            />
                          )}

                          {/* Polígono real da parede (ou linha fallback) */}
                          {polyPoints ? (
                            <polygon
                              points={polyPoints}
                              fill={fillColor}
                              stroke={strokeColor}
                              strokeWidth={isSelected ? 4.5 : 2.2}
                              strokeLinejoin="round"
                            />
                          ) : (
                            <line
                              x1={wall.x1}
                              y1={wall.y1}
                              x2={wall.x2}
                              y2={wall.y2}
                              stroke={fillColor}
                              strokeWidth={wall.thickness}
                              strokeLinecap="round"
                            />
                          )}

                          {/* Indicador discreto de nervura de cubeta ativa (relevante no Levantamento) */}
                          {mode === 'levantamento' && wallCfg.nervuraCubeta && (
                            <circle
                              cx={midX}
                              cy={midY}
                              r="6.5"
                              fill={isFinalizado ? '#ffffff' : '#2563eb'}
                              stroke={isFinalizado ? strokeColor : '#ffffff'}
                              strokeWidth="2.5"
                              pointerEvents="none"
                            />
                          )}

                          {/* Zona clicável invisível mais larga p/ toque confortável em tablets */}
                          {wall.segments3D && wall.segments3D.length > 0 ? (
                            wall.segments3D.map((s, sIdx) => (
                              <line
                                key={`hit-${sIdx}`}
                                x1={s.x1}
                                y1={s.y1}
                                x2={s.x2}
                                y2={s.y2}
                                stroke="transparent"
                                strokeWidth={Math.max(42, (s.thickness ?? wall.thickness) + 26)}
                                strokeLinecap="round"
                              />
                            ))
                          ) : (
                            <line
                              x1={wall.x1}
                              y1={wall.y1}
                              x2={wall.x2}
                              y2={wall.y2}
                              stroke="transparent"
                              strokeWidth={Math.max(42, wall.thickness + 26)}
                              strokeLinecap="square"
                            />
                          )}
                        </>
                      )}
                    </g>
                  );
                })}
              </g>

              {/* Rótulos das vigas estruturais acima das paredes (sem bloquear cliques) */}
              {showStructuralOverlay && (
                <g pointerEvents="none">
                  {(floorPlan.structuralBeams || []).map((beam) => {
                    const isDropped = beam.rebaixoM > 0;
                    const tag = isDropped
                      ? `${beam.id} −${Math.round(beam.rebaixoM * 100)}cm`
                      : `${beam.id} h=${beam.alturaCm}`;
                    const boxW = Math.max(120, tag.length * 10.5);
                    return (
                      <g key={`lbl-${beam.id}`}>
                        <rect
                          x={beam.labelX - boxW / 2}
                          y={beam.labelY - 14}
                          width={boxW}
                          height="26"
                          rx="6"
                          fill={isDropped ? '#581c87' : '#312e81'}
                          fillOpacity="0.88"
                        />
                        <text
                          x={beam.labelX}
                          y={beam.labelY + 5}
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize="15.5"
                          fontWeight="600"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {tag}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Legenda técnica discreta da prancha */}
              <g pointerEvents="none">
                <text
                  x={vbWidth - 90}
                  y={vbHeight - 28}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize="24"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {mode === 'primeira_fiada'
                    ? `NEW LIFE STUDIOS · ${floor.nome.toUpperCase()} · PLANTA 1ª FIADA (${visibleWalls.length} TRECHOS C/ VÃOS DE PORTAS · DWG)`
                    : `NEW LIFE STUDIOS · ${floor.nome.toUpperCase()} · ${masonryCount} PAREDES${
                        churrCount > 0 ? ` + ${churrUnitsTotal} CHURRASQUEIRAS` : ''
                      } (V2 DWG + IFC TQS)`}
                </text>
              </g>
            </>
          );
        })()}
      </svg>
    </div>
  );
}
