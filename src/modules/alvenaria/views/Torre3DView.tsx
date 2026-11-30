import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Camera,
  ExternalLink,
  HardHat,
  Layers,
  RotateCcw,
  Wrench,
  X,
} from 'lucide-react';
import { useObra } from '../../../contexts/ObraContext';
import { buildObraAnalytics } from '../engine/analytics';
import {
  calculatePedreiroMeasurement,
  formatCurrencyBRL,
  formatNumberBR,
} from '../engine/calculations';
import { collectActiveMonthLegend } from '../engine/monthColors';
import { EXTERNAL_FIRST_COURSE_MARKER } from '../../../types/domain';
import {
  buildSchematicTower3D,
  type Tower3DLayerFilter,
  type Tower3DViewMode,
  type TowerSceneHandle,
} from '../three/towerBuilder';

interface Torre3DViewProps {
  onOpenFloorPlan: (pavimentoNumero: number, targetTab: 'primeira_fiada' | 'levantamento') => void;
}

type CameraPreset = 'isometrica' | 'norte' | 'sul' | 'topo';

const CAMERA_PRESET_DIRS: Record<CameraPreset, THREE.Vector3> = {
  isometrica: new THREE.Vector3(0.64, 0.34, 0.69).normalize(),
  norte: new THREE.Vector3(0, 0.06, -1).normalize(),
  sul: new THREE.Vector3(0, 0.06, 1).normalize(),
  topo: new THREE.Vector3(0, 0.96, 0.28).normalize(),
};

const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * Calcula a distância exata da câmera perspectiva para enquadrar todos os 8 vértices
 * da bounding box alvo proporcionalmente a qualquer proporção/resolução de tela.
 */
function computeExactFitDistance(
  box: THREE.Box3,
  center: THREE.Vector3,
  dir: THREE.Vector3,
  fovDeg: number,
  aspect: number,
  padH: number,
  padV: number
): number {
  const right = new THREE.Vector3().crossVectors(WORLD_UP, dir);
  if (right.lengthSq() < 1e-6) {
    right.set(1, 0, 0);
  } else {
    right.normalize();
  }
  const camUp = new THREE.Vector3().crossVectors(dir, right).normalize();

  const vFovRad = THREE.MathUtils.degToRad(fovDeg);
  const tanV = Math.tan(vFovRad / 2);
  const tanH = tanV * Math.max(aspect, 0.35);

  const xs = [box.min.x, box.max.x];
  const ys = [box.min.y, box.max.y];
  const zs = [box.min.z, box.max.z];
  const rel = new THREE.Vector3();

  let requiredDist = 18;
  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        rel.set(x - center.x, y - center.y, z - center.z);
        const px = Math.abs(rel.dot(right));
        const py = Math.abs(rel.dot(camUp));
        const pz = rel.dot(dir); // positivo quando o vértice está mais próximo da câmera
        const distV = pz + (py * padV) / tanV;
        const distH = pz + (px * padH) / tanH;
        requiredDist = Math.max(requiredDist, distV, distH);
      }
    }
  }
  return requiredDist;
}

export function Torre3DView({ onOpenFloorPlan }: Torre3DViewProps) {
  const { floors, floorPlan, settings, pedreiros, retrabalhos, advertencias, showToast } =
    useObra();

  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const towerHandleRef = useRef<TowerSceneHandle | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const [viewMode, setViewMode] = useState<Tower3DViewMode>('completa');
  const [layerFilter, setLayerFilter] = useState<Tower3DLayerFilter>('ambos');
  const [filterPedreiroId, setFilterPedreiroId] = useState<string>('');
  const [colorByMonth, setColorByMonth] = useState<boolean>(false);
  const [mobileLegendOpen, setMobileLegendOpen] = useState<boolean>(false);
  const [focusedFloorNum, setFocusedFloorNum] = useState<number | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPreset | null>('isometrica');
  const [webglError, setWebglError] = useState(false);

  const viewModeRef = useRef<Tower3DViewMode>(viewMode);
  const focusedFloorNumRef = useRef<number | null>(focusedFloorNum);
  const activePresetRef = useRef<CameraPreset>('isometrica');
  const hasManualOrbitRef = useRef(false);
  const hasInitializedCameraRef = useRef(false);
  const fitCameraFnRef = useRef<
    (preset: CameraPreset, options?: { markAsPreset?: boolean }) => boolean
  >(() => false);

  viewModeRef.current = viewMode;
  focusedFloorNumRef.current = focusedFloorNum;

  const analytics = useMemo(
    () =>
      buildObraAnalytics({
        floors,
        planWalls: floorPlan.walls,
        settings,
        pedreiros,
        retrabalhos,
        advertencias,
      }),
    [floors, floorPlan.walls, settings, pedreiros, retrabalhos, advertencias]
  );

  const floorsDesc = useMemo(
    () => [...analytics.porPavimento].sort((a, b) => b.pavimentoNumero - a.pavimentoNumero),
    [analytics.porPavimento]
  );

  const floorsAsc = useMemo(
    () => [...analytics.porPavimento].sort((a, b) => a.pavimentoNumero - b.pavimentoNumero),
    [analytics.porPavimento]
  );

  const focusedFloorSummary = focusedFloorNum
    ? analytics.porPavimento.find((p) => p.pavimentoNumero === focusedFloorNum) ?? null
    : null;

  const filteredPedreiroTowerStats = useMemo(() => {
    if (!filterPedreiroId) return null;
    const m = calculatePedreiroMeasurement(
      filterPedreiroId,
      floors,
      floorPlan.walls,
      settings
    );
    const pedName =
      filterPedreiroId === EXTERNAL_FIRST_COURSE_MARKER
        ? 'Equipe externa'
        : pedreiros.find((p) => p.id === filterPedreiroId)?.apelido ||
          pedreiros.find((p) => p.id === filterPedreiroId)?.nome ||
          'Pedreiro';
    return { pedName, ...m };
  }, [filterPedreiroId, floors, floorPlan.walls, settings, pedreiros]);

  const activeMonthLegend = useMemo(() => {
    if (!colorByMonth) return [];
    const scopeFloors =
      viewMode === 'isolado' && focusedFloorNum
        ? floors.filter((f) => f.numero === focusedFloorNum)
        : floors;
    return collectActiveMonthLegend({
      floors: scopeFloors,
      walls: floorPlan.walls,
      scope: layerFilter,
      filterPedreiroId,
    });
  }, [
    colorByMonth,
    viewMode,
    focusedFloorNum,
    floors,
    floorPlan.walls,
    layerFilter,
    filterPedreiroId,
  ]);

  const fitCameraToPreset = useCallback(
    (preset: CameraPreset, options?: { markAsPreset?: boolean }): boolean => {
      const container = mountRef.current;
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      const tower = towerHandleRef.current;
      if (!container || !camera || !controls || !tower) return false;

      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w < 10 || h < 10) return false;

      const aspect = w / h;
      camera.aspect = aspect;

      const mode = viewModeRef.current;
      const floorNum = focusedFloorNumRef.current;
      const targetObj =
        mode === 'isolado' && floorNum
          ? tower.floorGroups.get(floorNum) ?? tower.group
          : tower.group;

      targetObj.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(targetObj);
      if (box.isEmpty()) return false;

      const center = box.getCenter(new THREE.Vector3());
      const dir = CAMERA_PRESET_DIRS[preset].clone();

      // Margem adaptada ao modo e à barra inferior de controles para não cortar topo/base em nenhuma tela
      const padV = mode === 'isolado' ? 1.34 : 1.24;
      const padH = mode === 'isolado' ? 1.28 : 1.2;
      const fitDist = computeExactFitDistance(box, center, dir, camera.fov, aspect, padH, padV);

      controls.minDistance = mode === 'isolado' ? 6 : 12;
      controls.maxDistance = Math.max(320, Math.ceil(fitDist * 3.2));
      camera.far = Math.max(1500, Math.ceil(fitDist * 8));
      camera.updateProjectionMatrix();

      controls.target.copy(center);
      camera.position.copy(center).addScaledVector(dir, fitDist);

      // Zera eventual inércia de damping antes de fixar a nova vista
      const prevDamping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = prevDamping;

      if (options?.markAsPreset !== false) {
        activePresetRef.current = preset;
        hasManualOrbitRef.current = false;
        setActivePreset(preset);
      }

      return true;
    },
    []
  );

  fitCameraFnRef.current = fitCameraToPreset;

  const applyCameraPreset = (preset: CameraPreset) => {
    fitCameraToPreset(preset, { markAsPreset: true });
  };

  // Inicializa cena Three.js leve uma única vez
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let animId = 0;
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(Math.max(container.clientWidth, 1), Math.max(container.clientHeight, 1));
    renderer.setClearColor(0xf8fafc, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf8fafc);

    // Iluminação arquitetônica suave
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.95);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffffff, 0.85);
    sun.position.set(34, 66, 36);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.35);
    fill.position.set(-34, 24, -26);
    scene.add(fill);

    const grid = new THREE.GridHelper(84, 42, 0xcbd5e1, 0xe2e8f0);
    grid.position.y = -0.71;
    scene.add(grid);

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.5,
      1600
    );
    camera.position.set(60, 48, 66);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 12;
    controls.maxDistance = 360;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.target.set(0, 21, 0);
    controls.update();

    const onControlsStart = () => {
      hasManualOrbitRef.current = true;
      setActivePreset(null);
    };
    controls.addEventListener('start', onControlsStart);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    controlsRef.current = controls;

    // Clique em um pavimento diretamente no canvas 3D
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPosRef.current = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const start = pointerDownPosRef.current;
      pointerDownPosRef.current = null;
      if (!start) return;
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) return;
      const tower = towerHandleRef.current;
      if (!tower) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(tower.group.children, true);
      const hitWithFloor = hits.find(
        (h) => typeof h.object.userData?.pavimentoNumero === 'number'
      );
      if (hitWithFloor) {
        const floorNum = hitWithFloor.object.userData.pavimentoNumero as number;
        setFocusedFloorNum((prev) => (prev === floorNum ? null : floorNum));
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);

      // Mantém o enquadramento proporcional ao tamanho/orientação da tela
      if (!hasInitializedCameraRef.current || !hasManualOrbitRef.current) {
        const fitted = fitCameraFnRef.current(activePresetRef.current, {
          markAsPreset: !hasInitializedCameraRef.current,
        });
        if (fitted) {
          hasInitializedCameraRef.current = true;
        }
      }
    });
    resizeObserver.observe(container);

    const animate = () => {
      animId = window.requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      towerHandleRef.current?.dispose();
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      towerHandleRef.current = null;
      hasInitializedCameraRef.current = false;
    };
  }, []);

  // Reconstrói dinamicamente a geometria e cores da torre quando avanço, modo ou foco mudam
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (towerHandleRef.current) {
      scene.remove(towerHandleRef.current.group);
      towerHandleRef.current.dispose();
      towerHandleRef.current = null;
    }

    const handle = buildSchematicTower3D({
      floors,
      floorPlan,
      settings,
      viewMode,
      focusedFloorNum,
      layerFilter,
      filterPedreiroId,
      colorByMonth,
    });
    scene.add(handle.group);
    towerHandleRef.current = handle;

    if (!hasInitializedCameraRef.current) {
      const fitted = fitCameraToPreset(activePresetRef.current, { markAsPreset: true });
      if (fitted) {
        hasInitializedCameraRef.current = true;
      }
    }
  }, [
    floors,
    floorPlan,
    settings,
    viewMode,
    focusedFloorNum,
    layerFilter,
    filterPedreiroId,
    colorByMonth,
    fitCameraToPreset,
  ]);

  // Reenquadra automaticamente ao trocar o modo (Torre / Explodir / Isolar) ou o andar isolado,
  // sem mexer na câmera quando o usuário apenas seleciona um andar para consulta na barra lateral.
  const isoFloorKey = viewMode === 'isolado' ? focusedFloorNum : null;
  useEffect(() => {
    if (!hasInitializedCameraRef.current) return;
    fitCameraToPreset(activePresetRef.current, { markAsPreset: true });
  }, [viewMode, isoFloorKey, fitCameraToPreset]);

  const handleDownloadSnapshot = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `torre-3d-alvenaria-${new Date().toISOString().slice(0, 10)}.png`;
    link.click();
    showToast('Imagem 3D da torre salva em PNG.');
  };

  const handleSelectFloorFromRail = (floorNum: number) => {
    setFocusedFloorNum((prev) => {
      const next = prev === floorNum && viewMode !== 'isolado' ? null : floorNum;
      return next;
    });
  };

  return (
    <div className="h-[calc(100dvh-5.75rem)] max-h-[calc(100dvh-5.75rem)] sm:h-[calc(100dvh-6.5rem)] sm:max-h-[calc(100dvh-6.5rem)] xl:h-[calc(100dvh-4rem)] xl:max-h-[calc(100dvh-4rem)] w-full flex flex-col lg:flex-row overflow-hidden">
      {/* Área Principal do Viewport 3D */}
      <div className="flex-1 flex flex-col relative min-w-0 min-h-0 h-full bg-slate-50 overflow-hidden">
        {/* Barra superior limpa (1 linha compacta rolável no celular) */}
        <div className="shrink-0 bg-white/95 backdrop-blur border-b border-slate-200/80 px-3 sm:px-6 py-2 sm:py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 sm:gap-3 z-10">
          <div className="flex items-center justify-between md:justify-start gap-3 min-w-0">
            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                <span className="sm:hidden">Torre 3D · 14 Pavimentos</span>
                <span className="hidden sm:inline">Torre 3D Esquemática — 14 Pavimentos Tipo</span>
              </h1>
              <p className="hidden sm:block text-[11px] text-slate-500">
                Gerada via código · Arraste para girar, use pinça/scroll para zoom e clique em um pavimento
              </p>
            </div>
            <div className="flex xl:flex items-center gap-1.5 sm:gap-2 shrink-0">
              <span className="sm:hidden text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-orange-50 text-orange-700">
                1ª: {analytics.percentualPrimeiraFiadaGlobal}%
              </span>
              <span className="sm:hidden text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                L: {analytics.percentualGlobal}%
              </span>
              <div className="hidden xl:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setLayerFilter((prev) =>
                      prev === 'primeira_fiada' ? 'ambos' : 'primeira_fiada'
                    )
                  }
                  title="Clique para filtrar somente a 1ª fiada no 3D"
                  className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                    layerFilter === 'primeira_fiada'
                      ? 'bg-orange-500 text-white border-orange-600 shadow-sm'
                      : 'bg-orange-50 text-orange-700 border-orange-200/70 hover:bg-orange-100'
                  }`}
                >
                  1ª Fiada: {analytics.percentualPrimeiraFiadaGlobal}%
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setLayerFilter((prev) =>
                      prev === 'levantamento' ? 'ambos' : 'levantamento'
                    )
                  }
                  title="Clique para filtrar somente o levantamento no 3D"
                  className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                    layerFilter === 'levantamento'
                      ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200/70 hover:bg-emerald-100'
                  }`}
                >
                  Levant.: {analytics.percentualGlobal}% · {formatNumberBR(analytics.areaExecutadaM2)} m²
                </button>
              </div>
            </div>
          </div>

          {/* Controles enxutos de visualização (horizontal scroll no celular para não esmagar o 3D) */}
          <div className="w-full md:w-auto flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar flex-nowrap md:flex-wrap pb-0.5 md:pb-0">
            {/* Filtro visual por pedreiro na torre 3D */}
            <div className="relative inline-flex items-center shrink-0">
              <HardHat className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <select
                value={filterPedreiroId}
                onChange={(e) => setFilterPedreiroId(e.target.value)}
                title="Destacar na torre 3D somente as paredes executadas por um pedreiro"
                className={`h-8 sm:h-9 pl-8 pr-6 rounded-xl border text-[11px] sm:text-xs font-medium transition appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${
                  filterPedreiroId
                    ? 'bg-blue-50 border-blue-300 text-blue-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <option value="">Pedreiro: Todos</option>
                {pedreiros.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.apelido ? `${p.nome} (${p.apelido})` : p.nome}
                  </option>
                ))}
                <option value={EXTERNAL_FIRST_COURSE_MARKER}>Equipe externa</option>
              </select>
            </div>

            {/* Filtro de camada (Tudo | Só 1ª Fiada c/ vãos | Só Levantamento) */}
            <div className="shrink-0 inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200/60">
              {(
                [
                  { id: 'ambos', label: 'Tudo' },
                  { id: 'primeira_fiada', label: '1ª Fiada' },
                  { id: 'levantamento', label: 'Levantamento' },
                ] as Array<{ id: Tower3DLayerFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setLayerFilter(f.id)}
                  className={`px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-medium whitespace-nowrap transition ${
                    layerFilter === f.id
                      ? f.id === 'primeira_fiada'
                        ? 'bg-orange-500 text-white shadow-sm'
                        : f.id === 'levantamento'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="shrink-0 inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200/60">
              {(
                [
                  { id: 'completa', label: 'Torre' },
                  { id: 'explodida', label: 'Explodir' },
                  { id: 'isolado', label: 'Isolar' },
                ] as Array<{ id: Tower3DViewMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setViewMode(m.id);
                    if (m.id === 'isolado' && !focusedFloorNum) {
                      setFocusedFloorNum(1);
                    }
                  }}
                  className={`px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-medium whitespace-nowrap transition ${
                    viewMode === m.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Opção para ligar/desligar cores por mês no 3D (desligada por padrão) */}
            <label
              title="Marque para colorir as paredes do 3D conforme o mês de execução"
              className={`shrink-0 h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl border text-[11px] sm:text-xs font-medium inline-flex items-center gap-1.5 sm:gap-2 cursor-pointer select-none whitespace-nowrap transition ${
                colorByMonth
                  ? 'bg-indigo-50 border-indigo-300 text-indigo-900 shadow-sm'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <input
                type="checkbox"
                checked={colorByMonth}
                onChange={(e) => setColorByMonth(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-indigo-600 cursor-pointer"
              />
              <span>Cores por mês</span>
            </label>

            <button
              type="button"
              onClick={handleDownloadSnapshot}
              className="shrink-0 h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] sm:text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition"
            >
              <Camera className="w-3.5 h-3.5 text-blue-600" />
              <span className="hidden sm:inline">Salvar PNG</span>
            </button>
          </div>
        </div>

        {/* Canvas WebGL Three.js */}
        <div className="flex-1 min-h-0 relative overflow-hidden">
          {webglError ? (
            <div className="absolute inset-0 flex items-center justify-center p-8 text-center">
              <div className="max-w-sm bg-white rounded-2xl border border-slate-200 p-6">
                <p className="text-sm font-semibold text-slate-900">WebGL indisponível neste navegador</p>
                <p className="text-xs text-slate-500 mt-1">
                  Habilite aceleração de hardware no navegador para interagir com a torre 3D.
                </p>
              </div>
            </div>
          ) : (
            <div ref={mountRef} className="w-full h-full" />
          )}

          {/* Faixa discreta quando a torre está filtrada por um pedreiro */}
          {filteredPedreiroTowerStats && (
            <div className="absolute top-4 right-4 z-10 max-w-xs bg-white/95 backdrop-blur rounded-xl border border-blue-200/90 shadow-sm px-3 py-2 text-[11px] flex items-center gap-2">
              <HardHat className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <div className="min-w-0 leading-tight">
                <div className="font-semibold text-blue-950 truncate">
                  {filteredPedreiroTowerStats.pedName} (Torre)
                </div>
                <div className="font-mono text-slate-600 mt-0.5">
                  {formatNumberBR(filteredPedreiroTowerStats.areaElevacaoM2)} m² ·{' '}
                  {formatNumberBR(filteredPedreiroTowerStats.metrosPrimeiraFiada)} m 1ª
                  {filteredPedreiroTowerStats.churrasqueirasUnidades > 0
                    ? ` · ${filteredPedreiroTowerStats.churrasqueirasUnidades} churr.`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFilterPedreiroId('')}
                className="text-[10px] font-semibold text-blue-600 hover:underline shrink-0"
              >
                Limpar
              </button>
            </div>
          )}

          {/* Card flutuante de resumo quando um pavimento está focado */}
          {focusedFloorSummary && (
            <div className="absolute top-2.5 left-2.5 right-2.5 sm:top-4 sm:left-4 sm:right-auto z-10 sm:w-64 max-w-xs bg-white/95 backdrop-blur rounded-2xl border border-slate-200/90 shadow-floating p-3 sm:p-4 space-y-2 sm:space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  Pavimento Tipo {String(focusedFloorSummary.pavimentoNumero).padStart(2, '0')}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-mono font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                    {focusedFloorSummary.percentualConcluido}%
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedFloorNum(null);
                      if (viewMode === 'isolado') setViewMode('completa');
                    }}
                    title="Fechar resumo"
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg bg-orange-50/70 p-2">
                  <div className="text-orange-700">
                    1ª Fiada ({focusedFloorSummary.primeiraFiadaFinalizadas}/
                    {focusedFloorSummary.totalParedesPrimeiraFiada})
                  </div>
                  <div className="font-mono font-semibold text-orange-900 mt-0.5">
                    {focusedFloorSummary.percentualPrimeiraFiada}% ·{' '}
                    {formatNumberBR(focusedFloorSummary.metrosPrimeiraFiadaExecutados, 1)}m
                  </div>
                </div>
                <div className="rounded-lg bg-emerald-50/70 p-2">
                  <div className="text-emerald-700">
                    Levantamento ({focusedFloorSummary.paredesFinalizadas}/
                    {focusedFloorSummary.totalParedes})
                  </div>
                  <div className="font-mono font-semibold text-emerald-900 mt-0.5">
                    {focusedFloorSummary.percentualConcluido}% ·{' '}
                    {formatNumberBR(focusedFloorSummary.areaExecutadaM2, 1)}m²
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="font-mono font-medium text-slate-700">
                  {formatCurrencyBRL(focusedFloorSummary.valorExecutadoReais)}
                </span>
                {focusedFloorSummary.retrabalhosCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                    <Wrench className="w-3 h-3" />
                    {focusedFloorSummary.retrabalhosCount} retrab.
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenFloorPlan(focusedFloorSummary.pavimentoNumero, 'primeira_fiada')
                  }
                  className="h-9 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>1ª Fiada</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenFloorPlan(focusedFloorSummary.pavimentoNumero, 'levantamento')
                  }
                  className="h-9 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Levantamento</span>
                </button>
              </div>
            </div>
          )}

          {/* Presets de câmera + Legenda limpa na base */}
          <div className="absolute bottom-2.5 left-2.5 right-2.5 sm:bottom-4 sm:left-4 sm:right-4 z-10 flex items-end justify-between gap-2 pointer-events-none">
            {/* Mobile (< sm): botão compacto Legenda + popover */}
            <div className="sm:hidden pointer-events-auto relative">
              {mobileLegendOpen && (
                <div className="absolute bottom-11 left-0 w-[min(86vw,300px)] max-h-[38vh] overflow-y-auto p-3 rounded-xl bg-white/98 backdrop-blur border border-slate-200 shadow-floating text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1.5">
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
                          </span>
                        ))
                      ) : (
                        <span className="text-slate-400">Cores por mês (nenhuma concluída)</span>
                      )}
                      <span className="w-full h-px bg-slate-100 my-0.5" />
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-slate-300" />
                        {layerFilter === 'primeira_fiada' ? 'Aguardando 1ª fiada' : 'Não iniciada'}
                      </span>
                    </>
                  ) : (
                    <>
                      {layerFilter !== 'levantamento' && (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-sm bg-orange-500" />
                          1ª Fiada feita
                        </span>
                      )}
                      {layerFilter !== 'primeira_fiada' && (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#d6846a] border border-[#b4533c]/40" />
                          Levantamento (tijolo)
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-slate-300" />
                        Não iniciada
                      </span>
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setMobileLegendOpen((v) => !v)}
                className={`h-8 px-2.5 rounded-xl border shadow-sm text-[11px] font-semibold inline-flex items-center gap-1.5 backdrop-blur transition ${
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
                      <span className="w-2.5 h-2.5 rounded-full ring-1 ring-white bg-[#d6846a]" />
                      <span className="w-2.5 h-2.5 rounded-full ring-1 ring-white bg-orange-500" />
                    </>
                  )}
                </span>
                <span>Legenda</span>
              </button>
            </div>

            {/* Tablet / Desktop (>= sm): legenda completa inline */}
            <div className="hidden sm:flex pointer-events-auto flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 rounded-xl bg-white/95 backdrop-blur border border-slate-200/80 shadow-sm text-[11px] text-slate-600 max-w-[calc(100%-15rem)]">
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
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-400">Cores por mês (nenhuma concluída)</span>
                  )}
                  <span className="w-px h-3 bg-slate-200 hidden sm:inline-block" />
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-slate-300" />
                    {layerFilter === 'primeira_fiada' ? 'Aguardando 1ª fiada' : 'Não iniciada'}
                  </span>
                </>
              ) : (
                <>
                  {layerFilter !== 'levantamento' && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-orange-500" />
                      {layerFilter === 'primeira_fiada'
                        ? '1ª Fiada marcada (DWG c/ vãos)'
                        : '1ª Fiada feita'}
                    </span>
                  )}
                  {layerFilter !== 'primeira_fiada' && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#d6846a] border border-[#b4533c]/40" />
                      Levantamento feito (tijolo)
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-slate-300" />
                    {layerFilter === 'primeira_fiada' ? 'Aguardando 1ª fiada' : 'Não iniciada'}
                  </span>
                </>
              )}
            </div>

            <div className="pointer-events-auto shrink-0 flex items-center gap-0.5 sm:gap-1 bg-white/95 backdrop-blur border border-slate-200/80 rounded-xl p-1 shadow-sm">
              {(
                [
                  { id: 'isometrica', label: 'Iso' },
                  { id: 'norte', label: 'Norte' },
                  { id: 'sul', label: 'Sul' },
                  { id: 'topo', label: 'Topo' },
                ] as Array<{ id: CameraPreset; label: string }>
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyCameraPreset(preset.id)}
                  className={`px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-medium transition ${
                    activePreset === preset.id
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                title="Resetar visualização e enquadrar torre"
                onClick={() => {
                  const wasCompleta = viewMode === 'completa';
                  activePresetRef.current = 'isometrica';
                  hasManualOrbitRef.current = false;
                  setActivePreset('isometrica');
                  setFocusedFloorNum(null);
                  setViewMode('completa');
                  setLayerFilter('ambos');
                  setFilterPedreiroId('');
                  if (wasCompleta) {
                    viewModeRef.current = 'completa';
                    focusedFloorNumRef.current = null;
                    fitCameraToPreset('isometrica', { markAsPreset: true });
                  }
                }}
                className="p-1 sm:p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile / Tablet (< lg): barra horizontal enxuta na base para deixar o 3D bem amplo */}
      <div className="lg:hidden shrink-0 bg-white border-t border-slate-200/80 px-2.5 py-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {floorsAsc.map((f) => {
            const active = focusedFloorNum === f.pavimentoNumero;
            return (
              <button
                key={f.pavimentoNumero}
                type="button"
                onClick={() => handleSelectFloorFromRail(f.pavimentoNumero)}
                className={`shrink-0 min-w-[74px] px-2 py-1.5 rounded-xl border text-left transition ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-slate-50/80 text-slate-800 border-slate-200/70'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold">
                    T{String(f.pavimentoNumero).padStart(2, '0')}
                  </span>
                  <span
                    className={`text-[10px] font-mono ${
                      active ? 'text-emerald-300' : 'text-slate-500'
                    }`}
                  >
                    {f.percentualConcluido}%
                  </span>
                </div>
                <div className="mt-1 space-y-0.5">
                  <div
                    className={`h-1 rounded-full overflow-hidden ${
                      active ? 'bg-slate-700' : 'bg-slate-200'
                    }`}
                  >
                    <div
                      className="h-full bg-orange-500 rounded-full"
                      style={{ width: `${f.percentualPrimeiraFiada}%` }}
                    />
                  </div>
                  <div
                    className={`h-1 rounded-full overflow-hidden ${
                      active ? 'bg-slate-700' : 'bg-slate-200'
                    }`}
                  >
                    <div
                      className="h-full bg-emerald-500 rounded-full"
                      style={{ width: `${f.percentualConcluido}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop (>= lg): painel lateral enxuto dos 14 pavimentos com barra de rolagem própria e independente */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-white border-l border-slate-200/80 p-3 flex-col h-full min-h-0 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-1.5 pb-2.5 mb-2 border-b border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Layers className="w-3.5 h-3.5 text-blue-600" />
            <span>Avanço por Pavimento</span>
          </div>
          {focusedFloorNum && (
            <button
              type="button"
              onClick={() => {
                setFocusedFloorNum(null);
                if (viewMode === 'isolado') setViewMode('completa');
              }}
              className="text-[11px] text-blue-600 hover:underline"
            >
              Ver todos
            </button>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1 gap-1.5 pb-1">
            {floorsDesc.map((f) => {
              const active = focusedFloorNum === f.pavimentoNumero;
              return (
                <button
                  key={f.pavimentoNumero}
                  type="button"
                  onClick={() => handleSelectFloorFromRail(f.pavimentoNumero)}
                  className={`px-2.5 py-2 rounded-xl border text-left transition ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-slate-50/70 hover:bg-slate-100/80 text-slate-800 border-slate-200/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">
                      Tipo {String(f.pavimentoNumero).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {f.retrabalhosCount > 0 && (
                        <span
                          className={`text-[10px] font-semibold px-1.5 rounded-full ${
                            active
                              ? 'bg-amber-400/20 text-amber-300'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {f.retrabalhosCount}R
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-mono ${
                          active ? 'text-orange-300' : 'text-orange-600'
                        }`}
                        title="1ª Fiada"
                      >
                        1ª:{f.percentualPrimeiraFiada}%
                      </span>
                      <span
                        className={`text-[10px] font-mono ${
                          active ? 'text-emerald-300' : 'text-slate-500'
                        }`}
                        title="Levantamento"
                      >
                        L:{f.percentualConcluido}%
                      </span>
                    </div>
                  </div>
                  <div className="mt-1.5 space-y-1">
                    <div
                      className={`h-1 rounded-full overflow-hidden ${
                        active ? 'bg-slate-700' : 'bg-slate-200'
                      }`}
                    >
                      <div
                        className="h-full bg-orange-500 rounded-full transition-all"
                        style={{ width: `${f.percentualPrimeiraFiada}%` }}
                      />
                    </div>
                    <div
                      className={`h-1 rounded-full overflow-hidden ${
                        active ? 'bg-slate-700' : 'bg-slate-200'
                      }`}
                    >
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all"
                        style={{ width: `${f.percentualConcluido}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
