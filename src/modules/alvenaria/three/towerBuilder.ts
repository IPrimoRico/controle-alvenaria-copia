import * as THREE from 'three';
import type {
  AlvenariaSettings,
  FloorData,
  FloorPlanConfig,
  PlanWallGeometry,
} from '../../../types/domain';
import { DEFAULT_FLOOR_PLAN, DEFAULT_PLAN_WALLS } from '../data/defaultFloorPlan';
import {
  calculateFloorProgress,
  hasElevacaoPedreiro,
  hasPrimeiraFiadaPedreiro,
  isChurrasqueiraElement,
  isPrimeiraFiadaConcluida,
  resolveWallConfig,
  wallHasPrimeiraFiada,
} from '../engine/calculations';
import {
  NO_MONTH_KEY,
  getExecutionMonthKey,
  getMonthColor,
} from '../engine/monthColors';

export type Tower3DViewMode = 'completa' | 'explodida' | 'isolado';
export type Tower3DLayerFilter = 'ambos' | 'primeira_fiada' | 'levantamento';

export interface TowerSceneBuildOptions {
  floors: FloorData[];
  floorPlan: FloorPlanConfig;
  settings: AlvenariaSettings;
  viewMode: Tower3DViewMode;
  focusedFloorNum: number | null;
  layerFilter?: Tower3DLayerFilter;
  filterPedreiroId?: string;
  colorByMonth?: boolean;
}

export interface TowerSceneHandle {
  group: THREE.Group;
  floorGroups: Map<number, THREE.Group>;
  dispose: () => void;
}

/**
 * Converte a planta ativa em coordenadas 3D normalizadas em metros,
 * centradas em (0, 0). Utiliza a geometria real (perímetro, pilares e paredes)
 * do projeto NEW LIFE Studios ou do SVG importado.
 */
function resolve3DWallsLayout(floorPlan: FloorPlanConfig): {
  walls: PlanWallGeometry[];
  perimeterPolygon?: Array<[number, number]>;
  pillars?: Array<{ id: string; points: Array<[number, number]> }>;
  usesProportionalMapping: boolean;
  footprintWidth: number;
  footprintDepth: number;
  centerX: number;
  centerZ: number;
  scale: number;
} {
  const hasRealPositions =
    floorPlan.tipo === 'padrao' ||
    floorPlan.walls.some((w) => w.x1 !== 0 || w.y1 !== 0 || w.y2 !== 0);

  const walls =
    hasRealPositions && floorPlan.walls.length > 0 ? floorPlan.walls : DEFAULT_PLAN_WALLS;
  const scale = hasRealPositions
    ? floorPlan.escalaMetrosPorUnidade || 0.01
    : DEFAULT_FLOOR_PLAN.escalaMetrosPorUnidade;

  const perimeterPolygon = hasRealPositions
    ? floorPlan.perimeterPolygon
    : DEFAULT_FLOOR_PLAN.perimeterPolygon;
  const pillars = hasRealPositions ? floorPlan.pillars : DEFAULT_FLOOR_PLAN.pillars;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const pointsToMeasure: Array<[number, number]> = [];
  if (perimeterPolygon && perimeterPolygon.length >= 3) {
    pointsToMeasure.push(...perimeterPolygon);
  }
  for (const w of walls) {
    pointsToMeasure.push([w.x1, w.y1], [w.x2, w.y2]);
  }

  for (const [px, py] of pointsToMeasure) {
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  }

  const width = Math.max(8, (maxX - minX) * scale);
  const depth = Math.max(6, (maxY - minY) * scale);
  const centerX = ((minX + maxX) / 2) * scale;
  const centerZ = ((minY + maxY) / 2) * scale;

  return {
    walls,
    perimeterPolygon,
    pillars,
    usesProportionalMapping: !hasRealPositions,
    footprintWidth: width,
    footprintDepth: depth,
    centerX,
    centerZ,
    scale,
  };
}

function createExtrudedShapeGeometry(
  points: Array<[number, number]>,
  scale: number,
  centerX: number,
  centerZ: number,
  extrudeHeight: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  points.forEach(([px, py], i) => {
    const x = px * scale - centerX;
    const z = py * scale - centerZ;
    if (i === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeHeight,
    bevelEnabled: false,
  });
  // rotateX(+PI/2) mapeia (x, shapeY, depth) -> (x, -depth, +shapeY) mantendo orientação exata!
  geo.rotateX(Math.PI / 2);
  geo.translate(0, extrudeHeight, 0);
  return geo;
}

/**
 * Constrói o grupo Three.js esquemático da torre de 14 pavimentos tipo do NEW LIFE Studios,
 * gerado 100% via código (leve, sem IFC no navegador), colorindo lajes e paredes
 * dinamicamente conforme o avanço real da alvenaria.
 */
export function buildSchematicTower3D(options: TowerSceneBuildOptions): TowerSceneHandle {
  const {
    floors,
    floorPlan,
    settings,
    viewMode,
    focusedFloorNum,
    layerFilter = 'ambos',
    filterPedreiroId = '',
    colorByMonth = false,
  } = options;
  const hasPedFilter = Boolean(filterPedreiroId);
  const root = new THREE.Group();
  const floorGroups = new Map<number, THREE.Group>();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const layout = resolve3DWallsLayout(floorPlan);
  const slabThickness = 0.28;
  const baseWallHeight = Math.max(2.1, Math.min(3.3, settings.peDireitoPadraoM || 2.85));
  const baseStoryPitch = baseWallHeight + slabThickness;
  const storyPitch = viewMode === 'explodida' ? baseStoryPitch + 1.5 : baseStoryPitch;

  const sortedFloors = [...floors].sort((a, b) => a.numero - b.numero);

  // Materiais compartilhados
  const matPlinth = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.9,
      metalness: 0.05,
    })
  );
  const matSlabBase = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.78,
      metalness: 0.05,
    })
  );
  const matSlabGhost = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.14,
      roughness: 0.9,
      depthWrite: false,
    })
  );
  const matPillar = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.82,
      metalness: 0.05,
    })
  );
  const matPillarGhost = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    })
  );
  const matWallDone = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6846a, // Tijolo cerâmico claro (terracota suave, bem distinto do laranja vivo da 1ª fiada)
      roughness: 0.78,
      metalness: 0.02,
    })
  );
  const matWallDoneHighlight = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc46d52,
      emissive: 0x5c2414,
      emissiveIntensity: 0.14,
      roughness: 0.68,
      metalness: 0.04,
    })
  );
  const matFirstCourse = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf97316, // Laranja vivo para 1ª fiada feita
      roughness: 0.48,
      metalness: 0.08,
    })
  );
  const matFirstCourseHighlight = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xea580c,
      emissive: 0x7c2d12,
      emissiveIntensity: 0.22,
      roughness: 0.42,
      metalness: 0.1,
    })
  );
  const matWallPending = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.36,
      roughness: 0.85,
      depthWrite: false,
    })
  );
  const matWallPendingFocused = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.7,
      roughness: 0.75,
    })
  );
  const matChurrPending = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfde68a, // Tom areia translúcido para não confundir churrasqueira pendente com tijolo concluído
      transparent: true,
      opacity: 0.45,
      roughness: 0.75,
      depthWrite: false,
    })
  );
  const matWallGhost = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.06,
      depthWrite: false,
    })
  );
  const matCore = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x475569,
      transparent: true,
      opacity: 0.22,
      roughness: 0.8,
      depthWrite: false,
    })
  );
  const matEdgeDone = trackMat(new THREE.LineBasicMaterial({ color: 0xb4533c }));
  const matEdgeProgress = trackMat(new THREE.LineBasicMaterial({ color: 0x2563eb }));
  const matEdgeFirstCourse = trackMat(new THREE.LineBasicMaterial({ color: 0xf97316 }));
  const matEdgeIdle = trackMat(new THREE.LineBasicMaterial({ color: 0x94a3b8 }));
  const matEdgeFocused = trackMat(new THREE.LineBasicMaterial({ color: 0x1d4ed8 }));

  // Cache de materiais por mês (criados sob demanda quando "Cores por mês" está ativo)
  const monthMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const getMonthMaterial = (monthKey: string, focused: boolean): THREE.MeshStandardMaterial => {
    const cacheKey = `${monthKey || NO_MONTH_KEY}:${focused ? 'hi' : 'std'}`;
    const existing = monthMatCache.get(cacheKey);
    if (existing) return existing;
    const spec = getMonthColor(monthKey);
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: focused ? spec.threeHighlight : spec.threeColor,
        emissive: focused ? spec.threeEmissive : 0x000000,
        emissiveIntensity: focused ? 0.16 : 0,
        roughness: focused ? 0.56 : 0.68,
        metalness: 0.04,
      })
    );
    monthMatCache.set(cacheKey, mat);
    return mat;
  };

  // Base / embasamento
  const plinthGeo = trackGeo(
    new THREE.BoxGeometry(layout.footprintWidth + 4.0, 0.7, layout.footprintDepth + 4.0)
  );
  const plinthMesh = new THREE.Mesh(plinthGeo, matPlinth);
  plinthMesh.position.set(0, -0.35, 0);
  plinthMesh.receiveShadow = true;
  root.add(plinthMesh);

  // Geometria da laje com o perímetro real de 29 vértices do NEW LIFE Studios (ou retângulo fallback)
  const hasRealPerim = Boolean(layout.perimeterPolygon && layout.perimeterPolygon.length >= 3);
  const slabGeo = trackGeo(
    hasRealPerim
      ? createExtrudedShapeGeometry(
          layout.perimeterPolygon!,
          layout.scale,
          layout.centerX,
          layout.centerZ,
          slabThickness
        )
      : new THREE.BoxGeometry(
          layout.footprintWidth + 0.5,
          slabThickness,
          layout.footprintDepth + 0.5
        )
  );
  const slabEdgesGeo = trackGeo(new THREE.EdgesGeometry(slabGeo, 20));

  // Geometrias pré-calculadas dos pilares estruturais reais (reutilizadas nos 14 andares)
  const pillarGeos = (layout.pillars || [])
    .filter((p) => p.points.length >= 3)
    .map((p) =>
      trackGeo(
        createExtrudedShapeGeometry(
          p.points,
          layout.scale,
          layout.centerX,
          layout.centerZ,
          baseWallHeight
        )
      )
    );

  // Caixa unitária compartilhada para todas as paredes (1.400 paredes leves a 60 FPS)
  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));

  sortedFloors.forEach((floor, idx) => {
    const floorGroup = new THREE.Group();
    floorGroup.userData = { pavimentoNumero: floor.numero };

    const yBase = idx * storyPitch;
    floorGroup.position.set(0, yBase, 0);

    const isFocused = focusedFloorNum === floor.numero;
    const isDimmed = viewMode === 'isolado' && focusedFloorNum !== null && !isFocused;

    const progress = calculateFloorProgress(floor, floorPlan.walls, settings);
    const pct = progress.percentualConcluido;
    const pctFiada = progress.percentualPrimeiraFiada;

    // Laje do pavimento
    const slabMesh = new THREE.Mesh(slabGeo, isDimmed ? matSlabGhost : matSlabBase);
    slabMesh.position.set(0, hasRealPerim ? 0 : slabThickness / 2, 0);
    slabMesh.castShadow = !isDimmed;
    slabMesh.receiveShadow = !isDimmed;
    slabMesh.userData = { pavimentoNumero: floor.numero };
    floorGroup.add(slabMesh);

    // Contorno perimetral colorido pelo progresso do pavimento
    if (!isDimmed) {
      const edgeMat = isFocused
        ? matEdgeFocused
        : colorByMonth
          ? matEdgeIdle
          : layerFilter === 'primeira_fiada'
            ? pctFiada > 0
              ? matEdgeFirstCourse
              : matEdgeIdle
            : pct === 100
              ? matEdgeDone
              : pct > 0
                ? matEdgeProgress
                : pctFiada > 0
                  ? matEdgeFirstCourse
                  : matEdgeIdle;
      const slabWire = new THREE.LineSegments(slabEdgesGeo, edgeMat);
      slabWire.position.copy(slabMesh.position);
      floorGroup.add(slabWire);
    }

    // Pilares reais de concreto neste pavimento
    for (const pilGeo of pillarGeos) {
      const pilMesh = new THREE.Mesh(pilGeo, isDimmed ? matPillarGhost : matPillar);
      pilMesh.position.set(0, slabThickness, 0);
      pilMesh.userData = { pavimentoNumero: floor.numero };
      floorGroup.add(pilMesh);
    }

    // Helper para posicionar um segmento de parede/1ª fiada no espaço 3D
    const addWallBox = (
      svgX1: number,
      svgY1: number,
      svgX2: number,
      svgY2: number,
      yBottom: number,
      height: number,
      thickness: number,
      mat: THREE.Material,
      castShadow: boolean,
      receiveShadow: boolean,
      wallId: string
    ) => {
      const x1 = svgX1 * layout.scale - layout.centerX;
      const z1 = svgY1 * layout.scale - layout.centerZ;
      const x2 = svgX2 * layout.scale - layout.centerX;
      const z2 = svgY2 * layout.scale - layout.centerZ;
      const segLength = Math.hypot(x2 - x1, z2 - z1);
      if (segLength < 0.04) return;

      const mesh = new THREE.Mesh(unitBoxGeo, mat);
      mesh.scale.set(segLength, height, thickness);
      mesh.position.set((x1 + x2) / 2, yBottom + height / 2, (z1 + z2) / 2);
      mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.userData = { pavimentoNumero: floor.numero, wallId };
      floorGroup.add(mesh);
    };

    // Paredes reais do pavimento:
    // - Na 1ª Fiada, utiliza exatamente os segmentos recortados do DWG `primeira fiada dwg.dwg`
    //   (com os vãos das portas abertos e sem as 13 paredes retiradas!).
    // - Modo 'primeira_fiada': destaca apenas as 87 paredes da 1ª fiada (laranja = marcada, cinza = pendente).
    // - Modo 'ambos': faixa laranja (c/ vãos das portas) na base + corpo verde do levantamento acima.
    // - Modo 'levantamento': foco integral nas 100 paredes de elevação.
    const doneWallCutoff = Math.round((pct / 100) * layout.walls.length);
    const fiadaEligibleCount = layout.walls.filter(wallHasPrimeiraFiada).length;
    const fiadaCutoff = Math.round((pctFiada / 100) * fiadaEligibleCount);
    let fiadaEligibleIdx = 0;

    layout.walls.forEach((wall, wallIndex) => {
      const isChurr = isChurrasqueiraElement(wall);
      const hasFiada = wallHasPrimeiraFiada(wall);
      const currentFiadaIdx = hasFiada ? fiadaEligibleIdx++ : -1;

      const exec = floor.alvenariaMedicoes?.[wall.id];
      const rawLevDone = layout.usesProportionalMapping
        ? wallIndex < doneWallCutoff
        : exec?.status === 'finalizado';
      const rawFiadaDone =
        hasFiada &&
        (layout.usesProportionalMapping
          ? currentFiadaIdx >= 0 && currentFiadaIdx < fiadaCutoff
          : isPrimeiraFiadaConcluida(exec));

      const isLevDone = hasPedFilter
        ? rawLevDone && hasElevacaoPedreiro(exec, filterPedreiroId)
        : rawLevDone;
      const isFiadaDone = hasPedFilter
        ? rawFiadaDone && hasPrimeiraFiadaPedreiro(exec, filterPedreiroId)
        : rawFiadaDone;

      const pendingWallMat = hasPedFilter
        ? matWallGhost
        : isChurr
          ? matChurrPending
          : isFocused
            ? matWallPendingFocused
            : matWallPending;
      const pendingFiadaMat = hasPedFilter
        ? matWallGhost
        : isFocused
          ? matWallPendingFocused
          : matWallPending;

      const cfg = resolveWallConfig(floor, wall);
      const wallThick = Math.max(
        0.1,
        Math.min(0.24, wall.espessuraCm ? wall.espessuraCm / 100 : wall.thickness * 0.01)
      );
      const totalH = Math.max(
        1.1,
        Math.min(baseWallHeight, baseWallHeight - (cfg.alturaVigaM || 0))
      );

      // Suporte a elementos multi-segmento (ex.: parede angular da escada P-104 e as 5 churrasqueiras)
      const bodySegs =
        wall.segments3D && wall.segments3D.length > 0
          ? wall.segments3D.map((s) => ({
              x1: s.x1,
              y1: s.y1,
              x2: s.x2,
              y2: s.y2,
              thick: Math.max(0.1, Math.min(0.28, (s.thickness ?? wall.thickness) * 0.01)),
            }))
          : [{ x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2, thick: wallThick }];

      const firstCourseSegs =
        wall.primeiraFiadaSegments && wall.primeiraFiadaSegments.length > 0
          ? wall.primeiraFiadaSegments
          : [{ x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2 }];

      const fiadaDoneMat = colorByMonth
        ? getMonthMaterial(getExecutionMonthKey(exec, 'primeira_fiada'), isFocused)
        : isFocused
          ? matFirstCourseHighlight
          : matFirstCourse;
      const levDoneMat = colorByMonth
        ? getMonthMaterial(getExecutionMonthKey(exec, 'levantamento'), isFocused)
        : isFocused
          ? matWallDoneHighlight
          : matWallDone;

      // MODO EXCLUSIVO "SÓ 1ª FIADA": exibe somente as paredes existentes na planta da 1ª fiada (c/ vãos das portas!)
      if (layerFilter === 'primeira_fiada') {
        if (!hasFiada) return;
        const stripH = isFiadaDone ? 0.5 : 0.24;
        const stripMat = isDimmed
          ? matWallGhost
          : isFiadaDone
            ? fiadaDoneMat
            : pendingFiadaMat;

        for (const seg of firstCourseSegs) {
          addWallBox(
            seg.x1,
            seg.y1,
            seg.x2,
            seg.y2,
            slabThickness,
            stripH,
            isFiadaDone ? wallThick * 1.15 : wallThick,
            stripMat,
            !isDimmed && isFiadaDone,
            !isDimmed,
            wall.id
          );
        }
        return;
      }

      // MODO EXCLUSIVO "LEVANTAMENTO": foco nas paredes de elevação e churrasqueiras
      if (layerFilter === 'levantamento') {
        const mat = isDimmed
          ? matWallGhost
          : isLevDone
            ? levDoneMat
            : pendingWallMat;
        for (const seg of bodySegs) {
          addWallBox(
            seg.x1,
            seg.y1,
            seg.x2,
            seg.y2,
            slabThickness,
            totalH,
            seg.thick,
            mat,
            !isDimmed && isLevDone,
            !isDimmed,
            wall.id
          );
        }
        return;
      }

      // MODO COMBINADO "AMBOS" (Padrão): 1ª fiada recortada c/ vãos das portas + corpo superior
      if (isFiadaDone) {
        const fiadaVisualH = isLevDone ? 0.32 : 0.4;
        const fiadaMat = isDimmed ? matWallGhost : fiadaDoneMat;

        for (const seg of firstCourseSegs) {
          addWallBox(
            seg.x1,
            seg.y1,
            seg.x2,
            seg.y2,
            slabThickness,
            fiadaVisualH,
            wallThick * 1.14,
            fiadaMat,
            !isDimmed,
            !isDimmed,
            wall.id
          );
        }

        const upperH = Math.max(0.4, totalH - fiadaVisualH);
        const upperMat = isDimmed
          ? matWallGhost
          : isLevDone
            ? levDoneMat
            : pendingWallMat;

        for (const seg of bodySegs) {
          addWallBox(
            seg.x1,
            seg.y1,
            seg.x2,
            seg.y2,
            slabThickness + fiadaVisualH,
            upperH,
            seg.thick,
            upperMat,
            !isDimmed && isLevDone,
            !isDimmed,
            wall.id
          );
        }
      } else {
        const mat = isDimmed
          ? matWallGhost
          : isLevDone
            ? levDoneMat
            : pendingWallMat;
        for (const seg of bodySegs) {
          addWallBox(
            seg.x1,
            seg.y1,
            seg.x2,
            seg.y2,
            slabThickness,
            totalH,
            seg.thick,
            mat,
            !isDimmed && isLevDone,
            !isDimmed,
            wall.id
          );
        }
      }
    });

    floorGroups.set(floor.numero, floorGroup);
    root.add(floorGroup);
  });

  // Laje de cobertura + reservatório/barrilete esquemático sobre o 14º pavimento tipo
  const topY = sortedFloors.length * storyPitch;
  const roofMesh = new THREE.Mesh(
    slabGeo,
    viewMode === 'isolado' && focusedFloorNum !== null ? matSlabGhost : matSlabBase
  );
  roofMesh.position.set(0, hasRealPerim ? topY : topY + slabThickness / 2, 0);
  root.add(roofMesh);

  if (viewMode !== 'isolado') {
    const roofCoreGeo = trackGeo(new THREE.BoxGeometry(6.8, 2.4, 4.4));
    const roofCore = new THREE.Mesh(roofCoreGeo, matCore);
    roofCore.position.set(0, topY + slabThickness + 1.2, -3.2);
    root.add(roofCore);
  }

  return {
    group: root,
    floorGroups,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Renderiza uma imagem PNG de alta resolução do modelo 3D esquemático da torre
 * em um canvas offscreen — ideal para o PDF #2 de Produtividade com Modelo 3D.
 */
export function captureSchematicTower3DImage(
  floors: FloorData[],
  floorPlan: FloorPlanConfig,
  settings: AlvenariaSettings,
  width = 1280,
  height = 960
): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(1);
    renderer.setClearColor(0xf8fafc, 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf8fafc);

    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.95);
    scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xffffff, 0.85);
    dir.position.set(40, 68, 38);
    scene.add(dir);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.35);
    fill.position.set(-34, 30, -28);
    scene.add(fill);

    const grid = new THREE.GridHelper(56, 28, 0xcbd5e1, 0xe2e8f0);
    grid.position.y = -0.71;
    scene.add(grid);

    const tower = buildSchematicTower3D({
      floors,
      floorPlan,
      settings,
      viewMode: 'completa',
      focusedFloorNum: null,
    });
    scene.add(tower.group);

    const totalHeight = floors.length * ((settings.peDireitoPadraoM || 2.85) + 0.28);
    const midY = totalHeight * 0.48;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.5, 450);
    camera.position.set(42, midY + 20, 48);
    camera.lookAt(0, midY, 0);

    renderer.render(scene, camera);
    const dataUrl = canvas.toDataURL('image/png');

    tower.dispose();
    renderer.dispose();
    return dataUrl;
  } catch {
    return renderFallbackIsometricTower2D(floors, floorPlan, settings, width, height);
  }
}

function renderFallbackIsometricTower2D(
  floors: FloorData[],
  floorPlan: FloorPlanConfig,
  settings: AlvenariaSettings,
  width: number,
  height: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, width, height);

  const sorted = [...floors].sort((a, b) => a.numero - b.numero);
  const cx = width * 0.5;
  const baseY = height * 0.86;
  const stepY = (height * 0.68) / Math.max(sorted.length, 1);
  const rx = width * 0.24;
  const ry = stepY * 1.45;

  sorted.forEach((floor, idx) => {
    const progress = calculateFloorProgress(floor, floorPlan.walls, settings);
    const y = baseY - idx * stepY;
    const h = stepY * 0.82;
    const doneRatio = progress.percentualConcluido / 100;
    const wallFill = doneRatio >= 1 ? '#10b981' : doneRatio > 0 ? '#34d399' : '#cbd5e1';

    ctx.beginPath();
    ctx.moveTo(cx - rx, y);
    ctx.lineTo(cx, y + ry * 0.55);
    ctx.lineTo(cx, y + ry * 0.55 - h);
    ctx.lineTo(cx - rx, y - h);
    ctx.closePath();
    ctx.fillStyle = wallFill;
    ctx.globalAlpha = doneRatio > 0 ? 0.9 : 0.45;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx + rx, y);
    ctx.lineTo(cx, y + ry * 0.55);
    ctx.lineTo(cx, y + ry * 0.55 - h);
    ctx.lineTo(cx + rx, y - h);
    ctx.closePath();
    ctx.fillStyle = doneRatio > 0 ? '#059669' : '#94a3b8';
    ctx.globalAlpha = doneRatio > 0 ? 0.85 : 0.35;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, y - h - ry * 0.55);
    ctx.lineTo(cx + rx, y - h);
    ctx.lineTo(cx, y - h + ry * 0.55);
    ctx.lineTo(cx - rx, y - h);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = doneRatio === 1 ? '#047857' : '#94a3b8';
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = '600 16px Inter, sans-serif';
    ctx.fillText(
      `T${String(floor.numero).padStart(2, '0')} · ${progress.percentualConcluido}%`,
      cx + rx + 24,
      y - h * 0.3
    );
  });

  return canvas.toDataURL('image/png');
}
