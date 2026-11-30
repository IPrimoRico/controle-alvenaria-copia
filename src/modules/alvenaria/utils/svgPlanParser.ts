import type { FloorPlanConfig, PlanWallGeometry } from '../../../types/domain';

export interface SvgParseResult {
  plan: FloorPlanConfig;
  detectedWallsCount: number;
  warnings: string[];
}

const WALL_ID_PATTERN = /^(p[-_]?|parede[-_]?|wall[-_]?|alv[-_]?)/i;
const WALL_SHAPE_SELECTOR = 'rect, line, path, polygon, polyline';

/**
 * Faz o parse seguro de um arquivo SVG importado pelo usuário,
 * sanitizando scripts e identificando automaticamente os elementos de parede clicáveis.
 *
 * Convenções suportadas (em ordem de prioridade):
 * 1. Atributo `data-wall-id="P-01"`
 * 2. Elementos dentro de `<g id="paredes">` ou `<g id="walls">` ou `<g data-layer="paredes">`
 * 3. Elementos com `id` começando por `P-`, `PAREDE`, `WALL`, `ALV` ou classe `wall` / `parede`
 * 4. Fallback: formas vetoriais (`rect`, `line`, `path`, `polygon`) de maior destaque no SVG
 *
 * Atributos opcionais reconhecidos em cada parede do SVG:
 * - `data-length="3.80"` (comprimento em metros)
 * - `data-studio="Studio 01"`
 * - `data-label="Divisa Studio 01 / 02"`
 * - `data-viga="0.40"` (altura de viga em metros)
 * - `data-vaos="1.68"` (área de vãos em m²)
 * - `data-cubeta="true"`
 */
export function parseCustomSvgFloorPlan(
  rawSvgText: string,
  fileName: string,
  escalaMetrosPorUnidade = 0.02
): SvgParseResult {
  const warnings: string[] = [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawSvgText, 'image/svg+xml');

  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error('O arquivo selecionado não é um SVG válido.');
  }

  const svgEl = doc.querySelector('svg');
  if (!svgEl) {
    throw new Error('Tag <svg> não encontrada no arquivo.');
  }

  // Sanitização básica: remove scripts e handlers inline
  svgEl.querySelectorAll('script, foreignObject').forEach((el) => el.remove());
  svgEl.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.toLowerCase().startsWith('on')) {
        el.removeAttribute(attr.name);
      }
    }
  });

  // Garante viewBox consistente
  let viewBox = svgEl.getAttribute('viewBox')?.trim() || '';
  if (!viewBox) {
    const w = parseFloat(svgEl.getAttribute('width') || '1000') || 1000;
    const h = parseFloat(svgEl.getAttribute('height') || '600') || 600;
    viewBox = `0 0 ${w} ${h}`;
    svgEl.setAttribute('viewBox', viewBox);
  }
  svgEl.removeAttribute('width');
  svgEl.removeAttribute('height');

  // Estratégia de detecção de paredes
  let candidates: Element[] = Array.from(svgEl.querySelectorAll('[data-wall-id]'));

  if (candidates.length === 0) {
    const wallsGroup = svgEl.querySelector(
      'g[id*="parede" i], g[id*="wall" i], g[data-layer*="parede" i], g[data-layer*="wall" i]'
    );
    if (wallsGroup) {
      candidates = Array.from(wallsGroup.querySelectorAll(WALL_SHAPE_SELECTOR));
    }
  }

  if (candidates.length === 0) {
    candidates = Array.from(svgEl.querySelectorAll(WALL_SHAPE_SELECTOR)).filter((el) => {
      const id = el.getAttribute('id') || '';
      const cls = el.getAttribute('class') || '';
      return WALL_ID_PATTERN.test(id) || /(wall|parede|alvenaria)/i.test(cls);
    });
  }

  if (candidates.length === 0) {
    const allShapes = Array.from(svgEl.querySelectorAll(WALL_SHAPE_SELECTOR));
    candidates = allShapes.slice(0, 120);
    if (candidates.length > 0) {
      warnings.push(
        'Nenhuma camada "paredes" ou atributo "data-wall-id" foi detectado. Os elementos vetoriais do SVG foram mapeados automaticamente como paredes.'
      );
    }
  }

  if (candidates.length === 0) {
    throw new Error(
      'Nenhuma forma vetorial (rect, line, path, polygon) foi encontrada para mapear como parede.'
    );
  }

  const usedIds = new Set<string>();
  const walls: PlanWallGeometry[] = [];

  candidates.forEach((el, index) => {
    const rawId =
      el.getAttribute('data-wall-id') ||
      el.getAttribute('id') ||
      `P-${String(index + 1).padStart(2, '0')}`;

    const sanitizedId = sanitizeWallId(rawId, index, usedIds);
    usedIds.add(sanitizedId);

    el.setAttribute('data-wall-id', sanitizedId);
    const existingClass = el.getAttribute('class') || '';
    if (!existingClass.includes('svg-wall-interactive')) {
      el.setAttribute('class', `${existingClass} svg-wall-interactive`.trim());
    }

    const customLength = parseFloat(el.getAttribute('data-length') || '');
    const estimated = estimateLengthFromSvgElement(el, escalaMetrosPorUnidade);
    const comprimentoM =
      Number.isFinite(customLength) && customLength > 0
        ? Math.round(customLength * 100) / 100
        : Math.max(0.5, Math.round(estimated * 100) / 100);

    const studio = el.getAttribute('data-studio') || 'Planta Importada';
    const label = el.getAttribute('data-label') || `Parede ${sanitizedId}`;
    const alturaVigaM = parseFloat(el.getAttribute('data-viga') || '0.4') || 0;
    const areaVaosM2 = parseFloat(el.getAttribute('data-vaos') || '0') || 0;
    const nervuraCubeta = el.getAttribute('data-cubeta') === 'true';

    walls.push({
      id: sanitizedId,
      label,
      studio,
      x1: 0,
      y1: 0,
      x2: comprimentoM / Math.max(escalaMetrosPorUnidade, 0.001),
      y2: 0,
      thickness: 8,
      defaultConfig: {
        comprimentoM,
        alturaVigaM,
        tipoPrimeiraFiadaId: 'tijolo-em-pe',
        descontarVaosMode: 'global',
        areaVaosM2,
        nervuraCubeta,
      },
    });
  });

  const serializer = new XMLSerializer();
  const sanitizedSvgContent = serializer.serializeToString(svgEl);

  return {
    plan: {
      tipo: 'custom_svg',
      nomeArquivo: fileName,
      svgContent: sanitizedSvgContent,
      viewBox,
      escalaMetrosPorUnidade,
      walls,
      updatedAt: new Date().toISOString(),
    },
    detectedWallsCount: walls.length,
    warnings,
  };
}

function sanitizeWallId(raw: string, index: number, used: Set<string>): string {
  // Firestore field path safe (sem pontos, barras ou espaços)
  let base = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-');
  if (!base) base = `P-${String(index + 1).padStart(2, '0')}`;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function estimateLengthFromSvgElement(el: Element, scale: number): number {
  const tag = el.tagName.toLowerCase();
  if (tag === 'line') {
    const x1 = parseFloat(el.getAttribute('x1') || '0');
    const y1 = parseFloat(el.getAttribute('y1') || '0');
    const x2 = parseFloat(el.getAttribute('x2') || '0');
    const y2 = parseFloat(el.getAttribute('y2') || '0');
    return Math.hypot(x2 - x1, y2 - y1) * scale;
  }
  if (tag === 'rect') {
    const w = parseFloat(el.getAttribute('width') || '0');
    const h = parseFloat(el.getAttribute('height') || '0');
    return Math.max(w, h) * scale;
  }
  // Fallback genérico para paths/polygons sem bbox em DOMParser offscreen
  return 3.0;
}
