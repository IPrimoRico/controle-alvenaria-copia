import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AlvenariaSettings,
  FloorData,
  FloorPlanConfig,
  Pedreiro,
  RetrabalhoRecord,
} from '../../../types/domain';
import type { ObraAnalyticsSummary } from '../engine/analytics';
import {
  TOTAL_PAVIMENTOS_TIPO,
  calculatePedreiroMeasurement,
  calculateWallMetrics,
  formatCurrencyBRL,
  formatMonthLabel,
  formatNumberBR,
  formatOccurrencePedreiros,
  getElevacaoPedreiroIds,
  getPrimeiraFiadaPedreiroIds,
  getReworkStatus,
  hasOccurrencePedreiro,
  isChurrasqueiraElement,
  isPrimeiraFiadaConcluida,
  resolveWallConfig,
  wallHasPrimeiraFiada,
} from '../engine/calculations';
import { captureSchematicTower3DImage } from '../three/towerBuilder';
import { hasAttachedPhoto, resolveObraPhotoUrl } from '../../../services/firebase/storageService';

const COLOR_INK: [number, number, number] = [15, 23, 42]; // slate-900
const COLOR_MUTED: [number, number, number] = [100, 116, 139]; // slate-500
const COLOR_BORDER: [number, number, number] = [226, 232, 240]; // slate-200
const COLOR_BG_LIGHT: [number, number, number] = [248, 250, 252]; // slate-50
const COLOR_EMERALD: [number, number, number] = [16, 185, 129]; // emerald-500
const COLOR_BLUE: [number, number, number] = [37, 99, 235]; // blue-600
const COLOR_AMBER: [number, number, number] = [217, 119, 6]; // amber-600
const COLOR_RED: [number, number, number] = [220, 38, 38]; // red-600

function drawPdfHeader(
  doc: jsPDF,
  title: string,
  subtitle: string,
  badgeText: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Faixa superior escura minimalista
  doc.setFillColor(...COLOR_INK);
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(title, 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(subtitle, 14, 18.5);

  // Badge à direita
  const badgeW = Math.max(36, doc.getTextWidth(badgeText) + 10);
  doc.setFillColor(30, 41, 59);
  doc.roundedRect(pageWidth - 14 - badgeW, 7.5, badgeW, 10, 2, 2, 'F');
  doc.setTextColor(147, 197, 253);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(badgeText, pageWidth - 14 - badgeW / 2, 13.8, { align: 'center' });

  return 34;
}

function addPdfFooters(doc: jsPDF): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generatedAt = new Date().toLocaleString('pt-BR');

  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 13, pageWidth - 14, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(
      `NEW LIFE Studios · Controle de Medição de Alvenaria · Gerado em ${generatedAt}`,
      14,
      pageHeight - 8
    );
    doc.text(`Página ${i} de ${pageCount}`, pageWidth - 14, pageHeight - 8, {
      align: 'right',
    });
  }
}

async function loadImageAsDataUrl(
  src?: string
): Promise<{ dataUrl: string; format: 'JPEG' | 'PNG'; width: number; height: number } | null> {
  if (!src) return null;

  try {
    let dataUrl = src;
    if (!src.startsWith('data:')) {
      const resp = await fetch(src, { mode: 'cors' });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Falha ao ler imagem'));
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(blob);
      });
    }

    const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth || 400, height: img.naturalHeight || 300 });
      img.onerror = () => reject(new Error('Imagem inválida'));
      img.src = dataUrl;
    });

    const format: 'JPEG' | 'PNG' = dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    return { dataUrl, format, width: dims.width, height: dims.height };
  } catch {
    return null;
  }
}

function drawKpiRow(
  doc: jsPDF,
  y: number,
  cards: Array<{ label: string; value: string; sub?: string; accent?: [number, number, number] }>
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const gap = 4;
  const cardW = (pageWidth - margin * 2 - gap * (cards.length - 1)) / cards.length;
  const cardH = 22;

  cards.forEach((c, idx) => {
    const x = margin + idx * (cardW + gap);
    doc.setFillColor(...COLOR_BG_LIGHT);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD');

    if (c.accent) {
      doc.setFillColor(...c.accent);
      doc.roundedRect(x, y, 2.2, cardH, 1, 1, 'F');
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(c.label, x + 5.5, y + 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...COLOR_INK);
    doc.text(c.value, x + 5.5, y + 14);

    if (c.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...COLOR_MUTED);
      doc.text(c.sub, x + 5.5, y + 19);
    }
  });

  return y + cardH + 6;
}

/**
 * MODELO 0 — Relatório de Produção e Pagamento por Pedreiro (escolhendo 1, vários ou todos),
 * exibindo de cara metros no mês, valor a pagar (com ajuda de custo), retrabalhos pendentes
 * e uma planta baixa em alta resolução de cada pavimento executado com as paredes feitas em verde.
 */
export async function exportProducaoPedreirosPdf(params: {
  pedreirosSelecionados: Pedreiro[];
  floors: FloorData[];
  floorPlan: FloorPlanConfig;
  settings: AlvenariaSettings;
  retrabalhos: RetrabalhoRecord[];
  mesReferencia: string;
}): Promise<void> {
  const {
    pedreirosSelecionados,
    floors,
    floorPlan,
    settings,
    retrabalhos,
    mesReferencia,
  } = params;

  if (pedreirosSelecionados.length === 0) {
    throw new Error('Selecione ao menos um pedreiro para gerar o PDF de produção.');
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const sortedFloors = [...floors].sort((a, b) => a.numero - b.numero);
  const periodLabel = formatMonthLabel(mesReferencia);

  // Pré-calcula os dados mensais, retrabalhos pendentes e pavimentos executados de cada pedreiro
  const pedreiroReports = pedreirosSelecionados.map((pedreiro) => {
    const mensal = calculatePedreiroMeasurement(
      pedreiro.id,
      sortedFloors,
      floorPlan.walls,
      settings,
      mesReferencia
    );

    const pedRetrabalhos = retrabalhos.filter((r) => hasOccurrencePedreiro(r, pedreiro.id));
    const pendentes = pedRetrabalhos.filter((r) => getReworkStatus(r) === 'pendente');
    const deixadosParaTras = pedRetrabalhos.filter(
      (r) => getReworkStatus(r) === 'deixado_para_tras'
    );
    const retrabalhosEmAberto = [...deixadosParaTras, ...pendentes];

    const executedFloors: Array<{
      floor: FloorData;
      elevWallIds: Set<string>;
      fiadaWallIds: Set<string>;
      churrIds: Set<string>;
      areaElevacaoM2: number;
      metrosPrimeiraFiada: number;
      churrasqueirasUnidades: number;
      valorTotalReais: number;
    }> = [];

    for (const floor of sortedFloors) {
      const elevWallIds = new Set<string>();
      const fiadaWallIds = new Set<string>();
      const churrIds = new Set<string>();
      let areaElevacaoM2 = 0;
      let metrosPrimeiraFiada = 0;
      let churrasqueirasUnidades = 0;
      let valorTotalReais = 0;

      for (const wall of floorPlan.walls) {
        const exec = floor.alvenariaMedicoes?.[wall.id];
        if (!exec) continue;

        const isChurr = isChurrasqueiraElement(wall);
        const hasFiada = wallHasPrimeiraFiada(wall);
        const elevIds = getElevacaoPedreiroIds(exec);
        const fiadaIds = getPrimeiraFiadaPedreiroIds(exec);
        const elevShare = elevIds.length > 0 ? 1 / elevIds.length : 1;
        const fiadaShare = fiadaIds.length > 0 ? 1 / fiadaIds.length : 1;

        const levDone =
          exec.status === 'finalizado' &&
          elevIds.includes(pedreiro.id) &&
          exec.mesExecucao === mesReferencia;

        if (isChurr) {
          const mes1a = exec.mesExecucaoPrimeiraFiada || exec.mesExecucao;
          const fiadaDone =
            hasFiada &&
            isPrimeiraFiadaConcluida(exec) &&
            fiadaIds.includes(pedreiro.id) &&
            mes1a === mesReferencia;

          if (!levDone && !fiadaDone) continue;
          const cfg = resolveWallConfig(floor, wall);
          const calc = calculateWallMetrics(cfg, exec, settings, {
            pavimentoNumero: floor.numero,
            isChurrasqueira: true,
            temPrimeiraFiada: hasFiada,
            quantidadeUnidades: wall.quantidadeUnidades,
          });
          if (levDone) {
            churrIds.add(wall.id);
            churrasqueirasUnidades += calc.unidadesChurrasqueira * elevShare;
            valorTotalReais += calc.valorChurrasqueiraReais * elevShare;
          }
          if (fiadaDone) {
            fiadaWallIds.add(wall.id);
            metrosPrimeiraFiada += calc.metrosLinearesPrimeiraFiada * fiadaShare;
            valorTotalReais += calc.valorPrimeiraFiadaReais * fiadaShare;
          }
          continue;
        }

        const mes1a = exec.mesExecucaoPrimeiraFiada || exec.mesExecucao;
        const fiadaDone =
          hasFiada &&
          isPrimeiraFiadaConcluida(exec) &&
          fiadaIds.includes(pedreiro.id) &&
          mes1a === mesReferencia;

        if (!levDone && !fiadaDone) continue;

        const cfg = resolveWallConfig(floor, wall);
        const calc = calculateWallMetrics(cfg, exec, settings, {
          pavimentoNumero: floor.numero,
          temPrimeiraFiada: hasFiada,
        });

        if (levDone) {
          elevWallIds.add(wall.id);
          areaElevacaoM2 += calc.areaElevacaoM2 * elevShare;
          valorTotalReais += calc.valorElevacaoReais * elevShare;
        }
        if (fiadaDone) {
          fiadaWallIds.add(wall.id);
          metrosPrimeiraFiada += calc.metrosLinearesPrimeiraFiada * fiadaShare;
          valorTotalReais += calc.valorPrimeiraFiadaReais * fiadaShare;
        }
      }

      if (elevWallIds.size > 0 || fiadaWallIds.size > 0 || churrIds.size > 0) {
        executedFloors.push({
          floor,
          elevWallIds,
          fiadaWallIds,
          churrIds,
          areaElevacaoM2: Math.round((areaElevacaoM2 + Number.EPSILON) * 100) / 100,
          metrosPrimeiraFiada: Math.round((metrosPrimeiraFiada + Number.EPSILON) * 100) / 100,
          churrasqueirasUnidades:
            Math.round((churrasqueirasUnidades + Number.EPSILON) * 100) / 100,
          valorTotalReais: Math.round((valorTotalReais + Number.EPSILON) * 100) / 100,
        });
      }
    }

    return {
      pedreiro,
      mensal,
      pendentesCount: pendentes.length,
      deixadosParaTrasCount: deixadosParaTras.length,
      retrabalhosEmAberto,
      executedFloors,
    };
  });

  // Se selecionou mais de 1 pedreiro, adiciona uma capa limpa com o consolidado de pagamentos da equipe
  if (pedreiroReports.length > 1) {
    const grandTotalAPagar = pedreiroReports.reduce(
      (s, r) => s + r.mensal.valorTotalAPagarReais,
      0
    );
    const grandTotalAjuda = pedreiroReports.reduce(
      (s, r) => s + r.mensal.valorAjudaCustoReais,
      0
    );
    const grandAreaM2 = pedreiroReports.reduce((s, r) => s + r.mensal.areaElevacaoM2, 0);
    const grandMetros1a = pedreiroReports.reduce((s, r) => s + r.mensal.metrosPrimeiraFiada, 0);
    const grandRetrabAberto = pedreiroReports.reduce(
      (s, r) => s + r.retrabalhosEmAberto.length,
      0
    );

    let y = drawPdfHeader(
      doc,
      'Relatório de Produção e Pagamentos — Equipe',
      `NEW LIFE Studios · Alvenaria · Competência: ${periodLabel}`,
      `${pedreiroReports.length} pedreiros`
    );

    y = drawKpiRow(doc, y, [
      {
        label: 'Total Geral a Pagar',
        value: formatCurrencyBRL(grandTotalAPagar),
        sub:
          grandTotalAjuda > 0
            ? `Inclui ${formatCurrencyBRL(grandTotalAjuda)} ajuda de custo`
            : 'Produção líquida do mês',
        accent: COLOR_EMERALD,
      },
      {
        label: 'Elevação no Mês',
        value: `${formatNumberBR(grandAreaM2)} m²`,
        sub: `${formatCurrencyBRL(settings.precoM2Elevacao)}/m²`,
        accent: COLOR_BLUE,
      },
      {
        label: '1ª Fiada no Mês',
        value: `${formatNumberBR(grandMetros1a)} m`,
        sub: `${formatCurrencyBRL(settings.precoMLinearPrimeiraFiada)}/m`,
        accent: COLOR_AMBER,
      },
      {
        label: 'Retrabalhos Pendentes',
        value: String(grandRetrabAberto),
        sub: grandRetrabAberto > 0 ? 'Em aberto na equipe' : 'Nenhum pendente',
        accent: grandRetrabAberto > 0 ? COLOR_RED : COLOR_EMERALD,
      },
    ]);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_INK);
    doc.text(`Fechamento Mensal por Pedreiro — ${periodLabel}`, 14, y + 1);

    autoTable(doc, {
      startY: y + 4,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      styles: {
        fontSize: 7.5,
        cellPadding: 2.3,
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      head: [
        [
          'Pedreiro',
          'Chave PIX',
          'Elev. (m²)',
          '1ª Fiada (m)',
          'Produção',
          'Ajuda Custo',
          'Retr. Pend.',
          'Valor a Pagar',
        ],
      ],
      body: pedreiroReports.map((r) => [
        r.pedreiro.nome,
        r.pedreiro.chavePix || '-',
        formatNumberBR(r.mensal.areaElevacaoM2),
        formatNumberBR(r.mensal.metrosPrimeiraFiada),
        formatCurrencyBRL(r.mensal.valorTotalReais),
        r.mensal.valorAjudaCustoReais > 0
          ? formatCurrencyBRL(r.mensal.valorAjudaCustoReais)
          : '-',
        String(r.retrabalhosEmAberto.length),
        formatCurrencyBRL(r.mensal.valorTotalAPagarReais),
      ]),
      columnStyles: {
        7: { fontStyle: 'bold', textColor: [4, 120, 87] },
      },
    });
  }

  // Páginas individuais de cada pedreiro selecionado (com valores de cara + plantas em verde)
  pedreiroReports.forEach((rep, repIndex) => {
    if (pedreiroReports.length > 1 || repIndex > 0) {
      doc.addPage();
    }

    const { pedreiro, mensal, retrabalhosEmAberto, executedFloors } = rep;
    const subtitleParts = [`NEW LIFE Studios · Competência: ${periodLabel}`];
    if (pedreiro.apelido) subtitleParts.push(`"${pedreiro.apelido}"`);
    if (pedreiro.chavePix) subtitleParts.push(`PIX: ${pedreiro.chavePix}`);

    let y = drawPdfHeader(
      doc,
      `Produção — ${pedreiro.nome}`,
      subtitleParts.join('  ·  '),
      `Pagar: ${formatCurrencyBRL(mensal.valorTotalAPagarReais)}`
    );

    // BLOCO PRINCIPAL "DE CARA": Valor a Pagar, Metros no Mês, Retrabalhos Pendentes, Pavimentos
    const showFiadaPrimary = mensal.areaElevacaoM2 === 0 && mensal.metrosPrimeiraFiada > 0;
    const reworkSub =
      retrabalhosEmAberto.length === 0
        ? 'Tudo em dia'
        : rep.deixadosParaTrasCount > 0
          ? `${rep.pendentesCount} pend. · ${rep.deixadosParaTrasCount} p/ trás`
          : 'Aguardando correção';

    const floorsListLabel =
      executedFloors.length > 0
        ? executedFloors
            .map((ef) => `T${String(ef.floor.numero).padStart(2, '0')}`)
            .slice(0, 6)
            .join(', ') + (executedFloors.length > 6 ? '…' : '')
        : 'Sem execução no mês';

    y = drawKpiRow(doc, y, [
      {
        label: 'Valor a Pagar no Mês',
        value: formatCurrencyBRL(mensal.valorTotalAPagarReais),
        sub:
          mensal.valorAjudaCustoReais > 0
            ? `Prod. ${formatCurrencyBRL(mensal.valorTotalReais)} + Ajuda`
            : 'Medição do mês',
        accent: COLOR_EMERALD,
      },
      {
        label: showFiadaPrimary ? '1ª Fiada no Mês' : 'Metros no Mês',
        value: showFiadaPrimary
          ? `${formatNumberBR(mensal.metrosPrimeiraFiada)} m`
          : `${formatNumberBR(mensal.areaElevacaoM2)} m²`,
        sub: showFiadaPrimary
          ? `Elevação: ${formatNumberBR(mensal.areaElevacaoM2)} m²`
          : `1ª Fiada: ${formatNumberBR(mensal.metrosPrimeiraFiada)} m`,
        accent: COLOR_BLUE,
      },
      {
        label: 'Retrabalhos Pendentes',
        value: String(retrabalhosEmAberto.length),
        sub: reworkSub,
        accent: retrabalhosEmAberto.length > 0 ? COLOR_RED : COLOR_EMERALD,
      },
      {
        label: 'Pavimentos Executados',
        value: `${executedFloors.length} andar(es)`,
        sub: floorsListLabel,
        accent: COLOR_INK,
      },
    ]);

    // Faixa compacta de detalhamento financeiro (Elevação + 1ª Fiada + Churrasqueiras + Ajuda + PIX)
    const hasAjuda = mensal.valorAjudaCustoReais > 0;
    const hasChurr = mensal.churrasqueirasUnidades > 0;
    const hasPix = Boolean(pedreiro.chavePix?.trim());
    const precoChurr = Math.max(0, Number(settings.precoUnidadeChurrasqueira) || 0);
    const boxH = hasAjuda || hasPix || hasChurr ? 19.5 : 13.5;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.35);
    doc.roundedRect(14, y, pageWidth - 28, boxH, 2.5, 2.5, 'FD');
    doc.setFillColor(...COLOR_EMERALD);
    doc.roundedRect(14, y, 2.2, boxH, 1, 1, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_INK);
    doc.text(
      `Elevação: ${formatNumberBR(mensal.areaElevacaoM2)} m² × ${formatCurrencyBRL(settings.precoM2Elevacao)} = ${formatCurrencyBRL(mensal.valorElevacaoReais)}`,
      20,
      y + 5.8
    );
    doc.text(
      `1ª Fiada: ${formatNumberBR(mensal.metrosPrimeiraFiada)} m × ${formatCurrencyBRL(settings.precoMLinearPrimeiraFiada)} = ${formatCurrencyBRL(mensal.valorPrimeiraFiadaReais)}`,
      pageWidth - 18,
      y + 5.8,
      { align: 'right' }
    );

    if (hasAjuda || hasPix || hasChurr) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      const line2Parts: string[] = [];
      if (hasChurr) {
        line2Parts.push(
          `Churrasqueiras: ${mensal.churrasqueirasUnidades} un. (${
            precoChurr > 0 ? formatCurrencyBRL(mensal.valorChurrasqueirasReais) : 'valor a definir'
          })`
        );
      }
      if (hasAjuda) {
        line2Parts.push(
          `+ ${mensal.descricaoAjudaCusto || 'Ajuda de custo'}: ${formatCurrencyBRL(mensal.valorAjudaCustoReais)}`
        );
      }
      if (line2Parts.length === 0) {
        line2Parts.push(`Total a pagar no mês: ${formatCurrencyBRL(mensal.valorTotalAPagarReais)}`);
      }
      doc.setTextColor(hasAjuda || hasChurr ? 4 : 100, hasAjuda || hasChurr ? 120 : 116, hasAjuda || hasChurr ? 87 : 139);
      doc.text(line2Parts.join('  ·  '), 20, y + 13.8);

      if (hasPix) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...COLOR_INK);
        doc.text(`Chave PIX: ${pedreiro.chavePix}`, pageWidth - 18, y + 13.8, {
          align: 'right',
        });
      }
    }

    y += boxH + 5;

    // Lista compacta de retrabalhos pendentes do pedreiro (se houver)
    if (retrabalhosEmAberto.length > 0) {
      const visibleItems = retrabalhosEmAberto.slice(0, 4);
      const listH = 8 + visibleItems.length * 5.2 + (retrabalhosEmAberto.length > 4 ? 4.5 : 0);

      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(252, 165, 165);
      doc.setLineWidth(0.35);
      doc.roundedRect(14, y, pageWidth - 28, listH, 2.5, 2.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(185, 28, 28);
      doc.text(
        `Retrabalhos Pendentes de ${pedreiro.nome} (${retrabalhosEmAberto.length})`,
        18.5,
        y + 5.5
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(69, 10, 10);
      visibleItems.forEach((ret, idx) => {
        const stLabel =
          getReworkStatus(ret) === 'deixado_para_tras' ? 'Deixado p/ trás' : 'Pendente';
        const prefix = `• Tipo ${String(ret.pavimentoNumero).padStart(2, '0')}${ret.paredeId ? ` (${ret.paredeId})` : ''} [${stLabel}]: `;
        const rawText = `${prefix}${ret.descricao}`;
        const truncated = rawText.length > 108 ? `${rawText.slice(0, 105)}...` : rawText;
        doc.text(truncated, 18.5, y + 10.6 + idx * 5.2);
      });

      if (retrabalhosEmAberto.length > 4) {
        doc.setFont('helvetica', 'italic');
        doc.setTextColor(153, 27, 27);
        doc.text(
          `+ ${retrabalhosEmAberto.length - 4} outro(s) retrabalho(s) pendente(s) registrado(s) no sistema.`,
          18.5,
          y + 10.6 + visibleItems.length * 5.2
        );
      }

      y += listH + 5;
    }

    // PLANTAS DOS PAVIMENTOS EXECUTADOS PELO PEDREIRO NO MÊS (PAREDES EM VERDE!)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(...COLOR_INK);
    doc.text(
      `Plantas dos Pavimentos Executados em ${periodLabel} (paredes executadas em verde)`,
      14,
      y + 1
    );
    y += 4.5;

    if (executedFloors.length === 0) {
      doc.setFillColor(...COLOR_BG_LIGHT);
      doc.setDrawColor(...COLOR_BORDER);
      doc.roundedRect(14, y, pageWidth - 28, 20, 2.5, 2.5, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLOR_MUTED);
      doc.text(
        `Nenhuma parede de alvenaria executada por ${pedreiro.nome} em ${periodLabel}.`,
        pageWidth / 2,
        y + 11.5,
        { align: 'center' }
      );
      return;
    }

    const planCardW = pageWidth - 28;
    const planImgW = planCardW - 6;
    const planImgH = Math.round(planImgW * (940 / 1600) * 10) / 10; // ~103.5 mm
    const planCardH = planImgH + 17.5; // header 9mm + legend 8.5mm

    executedFloors.forEach((ef) => {
      if (y + planCardH > pageHeight - 16) {
        doc.addPage();
        y = drawPdfHeader(
          doc,
          `Produção — ${pedreiro.nome}`,
          `Plantas dos Pavimentos Executados · Competência: ${periodLabel}`,
          'Plantas'
        );
      }

      const planImgDataUrl = renderPedreiroFloorPlanImage({
        floorPlan,
        elevWallIds: ef.elevWallIds,
        fiadaWallIds: ef.fiadaWallIds,
        churrIds: ef.churrIds,
      });

      // Moldura da planta do pavimento
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...COLOR_BORDER);
      doc.setLineWidth(0.35);
      doc.roundedRect(14, y, planCardW, planCardH, 3, 3, 'FD');

      // Cabeçalho da planta do pavimento
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(14, y, planCardW, 8.5, 3, 3, 'F');
      doc.rect(14, y + 5, planCardW, 3.5, 'F');
      doc.setFillColor(...COLOR_EMERALD);
      doc.roundedRect(14, y, 2.5, 8.5, 1, 1, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(...COLOR_INK);
      doc.text(
        `Pavimento Tipo ${String(ef.floor.numero).padStart(2, '0')}`,
        19.5,
        y + 5.7
      );

      const totalWallsTouched = new Set([...ef.elevWallIds, ...ef.fiadaWallIds]).size;
      const metricsParts: string[] = [];
      if (totalWallsTouched > 0) metricsParts.push(`${totalWallsTouched} parede(s)`);
      if (ef.areaElevacaoM2 > 0) {
        metricsParts.push(`${formatNumberBR(ef.areaElevacaoM2)} m² (Elev.)`);
      }
      if (ef.metrosPrimeiraFiada > 0) {
        metricsParts.push(`${formatNumberBR(ef.metrosPrimeiraFiada)} m (1ª Fiada)`);
      }
      if (ef.churrasqueirasUnidades > 0) {
        metricsParts.push(`${ef.churrasqueirasUnidades} churr.`);
      }
      metricsParts.push(formatCurrencyBRL(ef.valorTotalReais));

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(4, 120, 87);
      doc.text(metricsParts.join('  ·  '), pageWidth - 18, y + 5.7, { align: 'right' });

      // Imagem da planta baixa com paredes executadas em verde
      if (planImgDataUrl) {
        doc.addImage(planImgDataUrl, 'PNG', 17, y + 9.8, planImgW, planImgH);
      }

      // Legenda no rodapé da moldura da planta
      const legY = y + planCardH - 2.6;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...COLOR_MUTED);

      let legX = 18.5;
      if (ef.elevWallIds.size > 0) {
        doc.setFillColor(16, 185, 129);
        doc.rect(legX, legY - 2.4, 3, 3, 'F');
        const txt = `Levantamento executado (${ef.elevWallIds.size})`;
        doc.text(txt, legX + 4.3, legY);
        legX += doc.getTextWidth(txt) + 11;
      }
      if (ef.fiadaWallIds.size > 0) {
        doc.setFillColor(34, 197, 94);
        doc.setDrawColor(234, 88, 12);
        doc.setLineWidth(0.35);
        doc.rect(legX, legY - 2.4, 3, 3, 'FD');
        const txt = `1ª Fiada executada c/ vãos (${ef.fiadaWallIds.size})`;
        doc.text(txt, legX + 4.3, legY);
        legX += doc.getTextWidth(txt) + 11;
      }

      doc.setFillColor(226, 232, 240);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.2);
      doc.rect(legX, legY - 2.4, 3, 3, 'FD');
      doc.text('Demais paredes do pavimento', legX + 4.3, legY);

      y += planCardH + 5;
    });
  });

  addPdfFooters(doc);
  const slug =
    pedreirosSelecionados.length === 1
      ? pedreirosSelecionados[0].nome
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
      : `equipe-${pedreirosSelecionados.length}-pedreiros`;
  doc.save(`relatorio-producao-${slug}-${mesReferencia}.pdf`);
}

/**
 * Renderiza em alta resolução (1600×940) a planta baixa do pavimento destacando em VERDE
 * todas as paredes executadas pelo pedreiro no mês (Levantamento e/ou 1ª Fiada com vãos).
 */
function renderPedreiroFloorPlanImage(params: {
  floorPlan: FloorPlanConfig;
  elevWallIds: Set<string>;
  fiadaWallIds: Set<string>;
  churrIds: Set<string>;
}): string {
  const { floorPlan, elevWallIds, fiadaWallIds, churrIds } = params;
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 940;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Calcula caixa delimitadora real da planta
  const vbWidth = floorPlan.vbWidth ?? 2850;
  const vbHeight = floorPlan.vbHeight ?? 1642;

  const pad = 26;
  const scale = Math.min((canvas.width - pad * 2) / vbWidth, (canvas.height - pad * 2) / vbHeight);
  const offX = (canvas.width - vbWidth * scale) / 2;
  const offY = (canvas.height - vbHeight * scale) / 2;

  const tx = (x: number) => offX + x * scale;
  const ty = (y: number) => offY + y * scale;

  // Grade técnica sutil
  ctx.strokeStyle = '#eef2f6';
  ctx.lineWidth = 1;
  const gridStep = 80 * scale;
  for (let gx = offX; gx <= offX + vbWidth * scale; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, offY);
    ctx.lineTo(gx, offY + vbHeight * scale);
    ctx.stroke();
  }
  for (let gy = offY; gy <= offY + vbHeight * scale; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(offX, gy);
    ctx.lineTo(offX + vbWidth * scale, gy);
    ctx.stroke();
  }

  const drawPoly = (
    pts: Array<[number, number]>,
    fill: string,
    stroke: string,
    lineWidth: number
  ) => {
    if (pts.length < 3) return;
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      if (i === 0) ctx.moveTo(tx(px), ty(py));
      else ctx.lineTo(tx(px), ty(py));
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (lineWidth > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  };

  // 1. Contorno da laje (29 vértices reais NEW LIFE Studios)
  if (floorPlan.perimeterPolygon && floorPlan.perimeterPolygon.length >= 3) {
    drawPoly(floorPlan.perimeterPolygon, '#ffffff', '#cbd5e1', 2.4);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.fillRect(tx(60), ty(60), (vbWidth - 120) * scale, (vbHeight - 120) * scale);
    ctx.strokeRect(tx(60), ty(60), (vbWidth - 120) * scale, (vbHeight - 120) * scale);
  }

  // 2. Rótulos arquitetônicos sutis dos Studios e Circulação
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const room of floorPlan.roomLabels || []) {
    ctx.fillStyle = '#cbd5e1';
    const fontSize = room.nome.includes('CIRCULAÇÃO') ? 14 : 16;
    ctx.font = `700 ${fontSize}px Inter, Helvetica, Arial, sans-serif`;
    ctx.fillText(room.nome, tx(room.x), ty(room.y));
  }

  // 3. Pilares estruturais reais (concreto)
  for (const pil of floorPlan.pillars || []) {
    drawPoly(pil.points, '#e2e8f0', '#94a3b8', 1.4);
  }

  // 4. Paredes e churrasqueiras NÃO executadas por este pedreiro no mês (fundo neutro)
  for (const wall of floorPlan.walls) {
    if (elevWallIds.has(wall.id) || fiadaWallIds.has(wall.id) || churrIds.has(wall.id)) continue;
    if (isChurrasqueiraElement(wall)) {
      const subPolys = wall.polygons && wall.polygons.length > 0 ? wall.polygons : wall.polygon ? [wall.polygon] : [];
      for (const pts of subPolys) {
        drawPoly(pts, '#fff7ed', '#fdba74', 1.2);
      }
      continue;
    }
    if (wall.polygon && wall.polygon.length >= 3) {
      drawPoly(wall.polygon, '#e2e8f0', '#94a3b8', 1.2);
    } else {
      ctx.beginPath();
      ctx.moveTo(tx(wall.x1), ty(wall.y1));
      ctx.lineTo(tx(wall.x2), ty(wall.y2));
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = Math.max(4, wall.thickness * scale);
      ctx.lineCap = 'square';
      ctx.stroke();
    }
  }

  // 5. Paredes e churrasqueiras EXECUTADAS por este pedreiro no mês em VERDE VIVO!
  for (const wall of floorPlan.walls) {
    const didChurr = churrIds.has(wall.id);
    const didElev = elevWallIds.has(wall.id);
    const didFiada = fiadaWallIds.has(wall.id);
    if (!didElev && !didFiada && !didChurr) continue;

    if (didChurr) {
      const subPolys = wall.polygons && wall.polygons.length > 0 ? wall.polygons : wall.polygon ? [wall.polygon] : [];
      if (wall.polygon && wall.polygon.length >= 3) {
        drawPoly(wall.polygon, 'rgba(16, 185, 129, 0.22)', '#047857', 2.0);
      }
      for (const pts of subPolys) {
        drawPoly(pts, '#10b981', '#047857', 2.4);
      }
      continue;
    }

    if (didElev) {
      // Levantamento executado: verde esmeralda vivo com borda verde escura
      if (wall.polygon && wall.polygon.length >= 3) {
        drawPoly(wall.polygon, '#10b981', '#047857', 2.4);
      } else {
        ctx.beginPath();
        ctx.moveTo(tx(wall.x1), ty(wall.y1));
        ctx.lineTo(tx(wall.x2), ty(wall.y2));
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = Math.max(6, wall.thickness * scale);
        ctx.lineCap = 'square';
        ctx.stroke();
      }
    } else if (didFiada) {
      // Apenas 1ª fiada executada neste mês: desenha trechos reais do DWG (c/ vãos das portas!) em verde vivo
      const segs = wall.primeiraFiadaSegments;
      if (segs && segs.length > 0) {
        // Fundo sutil de referência e vãos tracejados
        for (const gap of wall.primeiraFiadaDoorGaps || []) {
          ctx.save();
          ctx.beginPath();
          ctx.setLineDash([7, 5]);
          ctx.moveTo(tx(gap.x1), ty(gap.y1));
          ctx.lineTo(tx(gap.x2), ty(gap.y2));
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.restore();
        }
        for (const seg of segs) {
          drawPoly(seg.polygon, '#22c55e', '#15803d', 2.4);
        }
      } else if (wall.polygon && wall.polygon.length >= 3) {
        drawPoly(wall.polygon, '#22c55e', '#15803d', 2.4);
      } else {
        ctx.beginPath();
        ctx.moveTo(tx(wall.x1), ty(wall.y1));
        ctx.lineTo(tx(wall.x2), ty(wall.y2));
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = Math.max(6, wall.thickness * scale);
        ctx.lineCap = 'square';
        ctx.stroke();
      }
    }
  }

  return canvas.toDataURL('image/png');
}

/**
 * MODELO 1 — Relatório de Retrabalhos separado por Pavimento Tipo contendo as fotos.
 */
export async function exportRetrabalhosPorPavimentoPdf(params: {
  retrabalhos: RetrabalhoRecord[];
  pedreiros: Pedreiro[];
  mesFiltro?: string;
}): Promise<void> {
  const { retrabalhos, pedreiros, mesFiltro } = params;
  const filtered = mesFiltro
    ? retrabalhos.filter((r) => r.mesReferencia === mesFiltro)
    : retrabalhos;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const periodLabel = mesFiltro ? formatMonthLabel(mesFiltro) : 'Obra Completa (Todos os meses)';
  let y = drawPdfHeader(
    doc,
    'Relatório de Retrabalhos por Pavimento Tipo',
    `Alvenaria · 14 Pavimentos Tipo · Período: ${periodLabel}`,
    `${filtered.length} registro(s)`
  );

  // Resumo rápido por pavimento (grade compacta T01..T14)
  const countByFloor = new Map<number, RetrabalhoRecord[]>();
  for (let i = 1; i <= TOTAL_PAVIMENTOS_TIPO; i += 1) countByFloor.set(i, []);
  for (const r of filtered) {
    const arr = countByFloor.get(r.pavimentoNumero) ?? [];
    arr.push(r);
    countByFloor.set(r.pavimentoNumero, arr);
  }

  const pavimentosAfetados = Array.from(countByFloor.values()).filter((a) => a.length > 0).length;
  const comFotoCount = filtered.filter((r) => hasAttachedPhoto(r)).length;

  y = drawKpiRow(doc, y, [
    { label: 'Total de Retrabalhos', value: String(filtered.length), accent: COLOR_AMBER },
    { label: 'Pavimentos Afetados', value: `${pavimentosAfetados} / 14`, accent: COLOR_BLUE },
    { label: 'Registros com Foto', value: String(comFotoCount), accent: COLOR_EMERALD },
  ]);

  // Mini mapa dos 14 pavimentos
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_INK);
  doc.text('Distribuição nos 14 Pavimentos Tipo', 14, y);
  y += 3.5;

  const cellW = (pageWidth - 28 - 13 * 1.5) / 14;
  for (let i = 1; i <= TOTAL_PAVIMENTOS_TIPO; i += 1) {
    const x = 14 + (i - 1) * (cellW + 1.5);
    const cnt = countByFloor.get(i)?.length ?? 0;
    if (cnt > 0) {
      doc.setFillColor(254, 243, 199);
      doc.setDrawColor(245, 158, 11);
    } else {
      doc.setFillColor(...COLOR_BG_LIGHT);
      doc.setDrawColor(...COLOR_BORDER);
    }
    doc.roundedRect(x, y, cellW, 13, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(`T${String(i).padStart(2, '0')}`, x + cellW / 2, y + 4.8, { align: 'center' });

    doc.setFontSize(9);
    doc.setTextColor(cnt > 0 ? 180 : 148, cnt > 0 ? 83 : 163, cnt > 0 ? 9 : 184);
    doc.text(String(cnt), x + cellW / 2, y + 10.6, { align: 'center' });
  }
  y += 20;

  if (filtered.length === 0) {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(14, y, pageWidth - 28, 22, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(4, 120, 87);
    doc.text('Nenhum retrabalho registrado para o período selecionado.', pageWidth / 2, y + 12.5, {
      align: 'center',
    });
  } else {
    // Seções separadas por pavimento tipo
    for (let floorNum = 1; floorNum <= TOTAL_PAVIMENTOS_TIPO; floorNum += 1) {
      const list = countByFloor.get(floorNum) ?? [];
      if (list.length === 0) continue;

      if (y > pageHeight - 58) {
        doc.addPage();
        y = 18;
      }

      // Faixa do pavimento
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(...COLOR_BORDER);
      doc.roundedRect(14, y, pageWidth - 28, 9, 2, 2, 'FD');
      doc.setFillColor(...COLOR_AMBER);
      doc.roundedRect(14, y, 2.5, 9, 1, 1, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...COLOR_INK);
      doc.text(`Pavimento Tipo ${String(floorNum).padStart(2, '0')}`, 20, y + 6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...COLOR_MUTED);
      doc.text(`${list.length} retrabalho(s)`, pageWidth - 18, y + 6, { align: 'right' });
      y += 12.5;

      for (const item of list) {
        const hasPhoto = hasAttachedPhoto(item);
        const cardH = hasPhoto ? 46 : 26;
        if (y + cardH > pageHeight - 18) {
          doc.addPage();
          y = 18;
        }

        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...COLOR_BORDER);
        doc.setLineWidth(0.35);
        doc.roundedRect(14, y, pageWidth - 28, cardH, 2.5, 2.5, 'FD');

        let textX = 19;
        let textMaxW = pageWidth - 38;

        if (hasPhoto) {
          const boxX = 17.5;
          const boxY = y + 3.5;
          const boxW = 54;
          const boxH = 39;

          doc.setFillColor(...COLOR_BG_LIGHT);
          doc.setDrawColor(...COLOR_BORDER);
          doc.roundedRect(boxX, boxY, boxW, boxH, 2, 2, 'FD');

          const resolvedPhotoSrc = await resolveObraPhotoUrl(item.fotoUrl, item.fotoId);
          const loaded = await loadImageAsDataUrl(resolvedPhotoSrc || undefined);
          if (loaded) {
            const ratio = Math.min(boxW / loaded.width, boxH / loaded.height);
            const drawW = loaded.width * ratio;
            const drawH = loaded.height * ratio;
            const imgX = boxX + (boxW - drawW) / 2;
            const imgY = boxY + (boxH - drawH) / 2;
            doc.addImage(loaded.dataUrl, loaded.format, imgX, imgY, drawW, drawH);
          } else {
            doc.setFontSize(7.5);
            doc.setTextColor(...COLOR_MUTED);
            doc.text('Foto indisponível', boxX + boxW / 2, boxY + boxH / 2 + 1, {
              align: 'center',
            });
          }

          textX = boxX + boxW + 5;
          textMaxW = pageWidth - 18 - textX;
        }

        const pedreiroNome = formatOccurrencePedreiros(item, pedreiros, 'Não vinculado');
        const dataFmt = new Date(item.criadoEm).toLocaleDateString('pt-BR');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...COLOR_INK);
        const heading = [
          item.paredeId ? `Parede ${item.paredeId}` : 'Ocorrência no Pavimento',
          `Pedreiro: ${pedreiroNome}`,
        ].join('  ·  ');
        doc.text(heading, textX, y + 8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...COLOR_MUTED);
        doc.text(
          `Data: ${dataFmt}  ·  Mês ref.: ${formatMonthLabel(item.mesReferencia)}`,
          textX,
          y + 13.5
        );

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);
        const lines = doc.splitTextToSize(item.descricao, textMaxW);
        doc.text(lines.slice(0, hasPhoto ? 5 : 2), textX, y + 19.5);

        y += cardH + 3.5;
      }

      y += 2;
    }
  }

  addPdfFooters(doc);
  doc.save(`relatorio-retrabalhos-pavimentos-${mesFiltro || 'geral'}.pdf`);
}

/**
 * MODELO 2 — Relatório de Produtividade contendo a imagem do modelo 3D da torre.
 */
export async function exportProdutividadeCom3DPdf(params: {
  analytics: ObraAnalyticsSummary;
  floors: FloorData[];
  floorPlan: FloorPlanConfig;
  settings: AlvenariaSettings;
  mesReferencia: string;
}): Promise<void> {
  const { analytics, floors, floorPlan, settings, mesReferencia } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  let y = drawPdfHeader(
    doc,
    'Relatório de Produtividade — Modelo 3D da Torre',
    `Alvenaria · 14 Pavimentos Tipo · Referência mensal: ${formatMonthLabel(mesReferencia)}`,
    `${analytics.percentualGlobal}% concluído`
  );

  y = drawKpiRow(doc, y, [
    {
      label: 'Avanço Físico Global',
      value: `${analytics.percentualGlobal}%`,
      sub: `${analytics.paredesFinalizadas}/${analytics.totalParedes} paredes`,
      accent: COLOR_EMERALD,
    },
    {
      label: 'Elevação Executada',
      value: `${formatNumberBR(analytics.areaExecutadaM2)} m²`,
      sub: `de ${formatNumberBR(analytics.areaTotalEstimadaM2)} m² est.`,
      accent: COLOR_BLUE,
    },
    {
      label: 'Primeira Fiada',
      value: `${formatNumberBR(analytics.metrosPrimeiraFiadaExecutados)} m`,
      sub: `${formatCurrencyBRL(settings.precoMLinearPrimeiraFiada)}/m`,
      accent: COLOR_BLUE,
    },
    {
      label: 'Valor Total Medido',
      value: formatCurrencyBRL(analytics.valorExecutadoReais),
      sub: `${analytics.totalRetrabalhos} retrabalho(s)`,
      accent: COLOR_INK,
    },
  ]);

  // Captura dinâmica do modelo 3D esquemático da torre
  const tower3DDataUrl = captureSchematicTower3DImage(floors, floorPlan, settings, 1280, 920);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_INK);
  doc.text('Modelo 3D Esquemático — Status Real dos 14 Pavimentos Tipo', 14, y + 1);
  y += 4;

  const imgBoxW = pageWidth - 28;
  const imgBoxH = 112;
  doc.setFillColor(...COLOR_BG_LIGHT);
  doc.setDrawColor(...COLOR_BORDER);
  doc.roundedRect(14, y, imgBoxW, imgBoxH, 3, 3, 'FD');

  if (tower3DDataUrl) {
    const drawH = imgBoxH - 12;
    const drawW = drawH * (1280 / 920);
    const drawX = 14 + (imgBoxW - drawW) / 2;
    doc.addImage(tower3DDataUrl, 'PNG', drawX, y + 2, drawW, drawH);
  }

  // Legenda dentro do rodapé do quadro 3D
  const legY = y + imgBoxH - 4.5;
  doc.setFillColor(249, 115, 22);
  doc.rect(20, legY - 2.5, 3.2, 3.2, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_MUTED);
  doc.text('1ª Fiada Feita (Laranja)', 25, legY);

  doc.setFillColor(...COLOR_EMERALD);
  doc.rect(72, legY - 2.5, 3.2, 3.2, 'F');
  doc.text('Levantamento Finalizado', 77, legY);

  doc.setFillColor(203, 213, 225);
  doc.rect(126, legY - 2.5, 3.2, 3.2, 'F');
  doc.text('Não Iniciada', 131, legY);

  y += imgBoxH + 8;

  // Tabela resumida dos 14 pavimentos
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_INK);
  doc.text('Resumo por Pavimento Tipo (01 a 14)', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    head: [
      [
        'Pavimento',
        'Paredes',
        'Avanço',
        'Elevação (m²)',
        '1ª Fiada (m)',
        'Valor Medido',
        'Retrab.',
      ],
    ],
    body: analytics.porPavimento.map((p) => [
      `Tipo ${String(p.pavimentoNumero).padStart(2, '0')}`,
      `${p.paredesFinalizadas}/${p.totalParedes}`,
      `${p.percentualConcluido}%`,
      formatNumberBR(p.areaExecutadaM2),
      formatNumberBR(p.metrosPrimeiraFiadaExecutados),
      formatCurrencyBRL(p.valorExecutadoReais),
      String(p.retrabalhosCount),
    ]),
  });

  // Página seguinte: Produtividade por Pedreiro
  const afterFloorTableY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 240;

  let nextY = afterFloorTableY + 10;
  if (nextY > 235) {
    doc.addPage();
    nextY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_INK);
  doc.text(
    `Produtividade por Pedreiro (${formatMonthLabel(mesReferencia)} e Acumulado)`,
    14,
    nextY
  );

  autoTable(doc, {
    startY: nextY + 3,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2.4,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [37, 99, 235],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    head: [
      [
        'Pedreiro',
        'Mês (m²)',
        'Mês 1ª Fiada',
        'Ajuda Custo',
        'A Pagar Mês',
        'Acum. (m²)',
        'Valor Acum.',
        'Retrab. / Adv.',
      ],
    ],
    body:
      analytics.porPedreiro.length > 0
        ? analytics.porPedreiro.map((row) => [
            row.pedreiro.nome,
            formatNumberBR(row.areaMensalM2),
            `${formatNumberBR(row.metrosMensalPrimeiraFiada)} m`,
            row.valorAjudaCustoMensalReais > 0
              ? formatCurrencyBRL(row.valorAjudaCustoMensalReais)
              : '-',
            formatCurrencyBRL(row.valorAPagarMensalReais),
            formatNumberBR(row.areaAcumuladaM2),
            formatCurrencyBRL(row.valorAcumuladoReais),
            `${row.retrabalhosCount} / ${row.advertenciasCount}`,
          ])
        : [['Nenhum pedreiro cadastrado', '-', '-', '-', '-', '-', '-', '-']],
  });

  addPdfFooters(doc);
  doc.save(`relatorio-produtividade-3d-${mesReferencia}.pdf`);
}

/**
 * MODELO 3 — Relatório de Produtividade focado APENAS em dados visuais e gráficos (zero tabelas).
 */
export async function exportProdutividadeVisualGraficosPdf(params: {
  analytics: ObraAnalyticsSummary;
  mesReferencia: string;
}): Promise<void> {
  const { analytics, mesReferencia } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // PÁGINA 1 — KPIs Visuais + Donut Global + Gráfico de Barras dos 14 Pavimentos
  let y = drawPdfHeader(
    doc,
    'Painel Visual de Produtividade — Gráficos',
    `Alvenaria · Somente indicadores visuais · Referência: ${formatMonthLabel(mesReferencia)}`,
    'Relatório Visual'
  );

  y = drawKpiRow(doc, y, [
    {
      label: 'Avanço Global',
      value: `${analytics.percentualGlobal}%`,
      sub: `${analytics.paredesFinalizadas} de ${analytics.totalParedes} paredes`,
      accent: COLOR_EMERALD,
    },
    {
      label: 'Área Executada',
      value: `${formatNumberBR(analytics.areaExecutadaM2)} m²`,
      sub: 'Elevação de alvenaria',
      accent: COLOR_BLUE,
    },
    {
      label: 'Marcação 1ª Fiada',
      value: `${formatNumberBR(analytics.metrosPrimeiraFiadaExecutados)} m`,
      sub: 'Metros lineares medidos',
      accent: COLOR_BLUE,
    },
    {
      label: 'Total Medido',
      value: formatCurrencyBRL(analytics.valorExecutadoReais),
      sub: `${analytics.totalRetrabalhos} retrab. · ${analytics.totalAdvertencias} adv.`,
      accent: COLOR_AMBER,
    },
  ]);

  // Gráfico 1 (esquerda): Donut de Avanço Global | Gráfico 2 (direita): Evolução Mensal
  const halfW = (pageWidth - 28 - 6) / 2;
  const chartRowH = 74;

  const donutChartImg = renderDonutGaugeChart(
    analytics.percentualGlobal,
    analytics.paredesFinalizadas,
    analytics.totalParedes
  );
  drawVisualChartCard(
    doc,
    14,
    y,
    halfW,
    chartRowH,
    'Status Global das Paredes',
    donutChartImg
  );

  const monthlyChartImg = renderMonthlyColumnsChart(analytics.evolucaoMensal);
  drawVisualChartCard(
    doc,
    14 + halfW + 6,
    y,
    halfW,
    chartRowH,
    'Evolução Mensal (m² Executados)',
    monthlyChartImg
  );

  y += chartRowH + 7;

  // Gráfico 3 (largura total): Barras horizontais dos 14 Pavimentos Tipo
  const floorsChartImg = renderFloorsProgressBarChart(analytics.porPavimento);
  drawVisualChartCard(
    doc,
    14,
    y,
    pageWidth - 28,
    126,
    'Avanço Físico por Pavimento Tipo (Tipo 01 ao Tipo 14)',
    floorsChartImg
  );

  // PÁGINA 2 — Gráfico Ranking Pedreiros + Gráfico Retrabalhos por Pavimento
  doc.addPage();
  let y2 = drawPdfHeader(
    doc,
    'Painel Visual — Equipe e Qualidade',
    `Comparativo gráfico por pedreiro e retrabalhos nos 14 pavimentos`,
    'Página 2'
  );

  const pedreirosChartImg = renderPedreirosRankingChart(analytics.porPedreiro);
  drawVisualChartCard(
    doc,
    14,
    y2,
    pageWidth - 28,
    118,
    'Produtividade Acumulada por Pedreiro (m² Elevação e m 1ª Fiada)',
    pedreirosChartImg
  );
  y2 += 125;

  const reworkChartImg = renderReworksByFloorChart(analytics.porPavimento);
  drawVisualChartCard(
    doc,
    14,
    y2,
    pageWidth - 28,
    102,
    'Índice de Qualidade — Retrabalhos por Pavimento Tipo',
    reworkChartImg
  );

  addPdfFooters(doc);
  doc.save(`relatorio-visual-graficos-${mesReferencia}.pdf`);
}

function drawVisualChartCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  imageDataUrl: string
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...COLOR_BORDER);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, w, h, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_INK);
  doc.text(title, x + 5, y + 7);

  if (imageDataUrl) {
    doc.addImage(imageDataUrl, 'PNG', x + 3, y + 10, w - 6, h - 13);
  }
}

function renderDonutGaugeChart(
  percent: number,
  done: number,
  total: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 560;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const cx = canvas.width / 2;
  const cy = 240;
  const r = 148;
  const lineW = 36;

  // Trilha base
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = lineW;
  ctx.stroke();

  // Arco concluído
  const start = -Math.PI / 2;
  const end = start + (Math.min(100, Math.max(0, percent)) / 100) * Math.PI * 2;
  if (percent > 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, end);
    ctx.strokeStyle = '#10b981';
    ctx.lineCap = 'round';
    ctx.lineWidth = lineW;
    ctx.stroke();
  }

  // Valor central
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 66px Inter, Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${percent}%`, cx, cy - 8);

  ctx.fillStyle = '#64748b';
  ctx.font = '500 24px Inter, Helvetica, Arial, sans-serif';
  ctx.fillText('concluído', cx, cy + 40);

  // Legenda inferior
  const pending = Math.max(0, total - done);
  const legY = 475;
  ctx.textAlign = 'left';

  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.roundRect(120, legY - 12, 24, 24, 6);
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.font = '600 24px Inter, Helvetica, Arial, sans-serif';
  ctx.fillText(`Finalizadas (${done})`, 156, legY);

  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.roundRect(430, legY - 12, 24, 24, 6);
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.fillText(`Pendentes (${pending})`, 466, legY);

  return canvas.toDataURL('image/png');
}

function renderMonthlyColumnsChart(
  series: ObraAnalyticsSummary['evolucaoMensal']
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 560;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (series.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 26px Inter, Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Sem produção finalizada registrada', canvas.width / 2, canvas.height / 2);
    return canvas.toDataURL('image/png');
  }

  const padL = 74;
  const padR = 36;
  const padT = 56;
  const padB = 96;
  const plotW = canvas.width - padL - padR;
  const plotH = canvas.height - padT - padB;
  const maxVal = Math.max(...series.map((s) => s.areaElevacaoM2), 10) * 1.18;

  // Linhas de grade horizontais
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.font = '500 20px Inter, Helvetica, Arial, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i += 1) {
    const val = (maxVal / 4) * i;
    const py = padT + plotH - (i / 4) * plotH;
    ctx.beginPath();
    ctx.moveTo(padL, py);
    ctx.lineTo(canvas.width - padR, py);
    ctx.stroke();
    ctx.fillText(`${Math.round(val)}`, padL - 12, py + 6);
  }

  const recent = series.slice(-6);
  const slotW = plotW / recent.length;
  const barW = Math.min(82, slotW * 0.52);

  recent.forEach((pt, idx) => {
    const barH = (pt.areaElevacaoM2 / maxVal) * plotH;
    const x = padL + idx * slotW + (slotW - barW) / 2;
    const y = padT + plotH - barH;

    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.roundRect(x, y, barW, Math.max(barH, 4), [10, 10, 0, 0]);
    ctx.fill();

    // Valor no topo
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 22px Inter, Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${formatNumberBR(pt.areaElevacaoM2, 1)} m²`, x + barW / 2, y - 12);

    // Rótulo do mês
    const [yr, mo] = pt.mesKey.split('-');
    const shortLabel = yr && mo ? `${mo}/${yr.slice(2)}` : pt.mesKey;
    ctx.fillStyle = '#64748b';
    ctx.font = '600 21px Inter, Helvetica, Arial, sans-serif';
    ctx.fillText(shortLabel, x + barW / 2, padT + plotH + 38);
  });

  return canvas.toDataURL('image/png');
}

function renderFloorsProgressBarChart(
  floors: ObraAnalyticsSummary['porPavimento']
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1480;
  canvas.height = 980;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const sortedDesc = [...floors].sort((a, b) => b.pavimentoNumero - a.pavimentoNumero);
  const padL = 160;
  const padR = 230;
  const padT = 26;
  const padB = 34;
  const rowH = (canvas.height - padT - padB) / Math.max(sortedDesc.length, 1);
  const barMaxW = canvas.width - padL - padR;

  // Grade vertical (0%, 25%, 50%, 75%, 100%)
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 2;
  for (let p = 0; p <= 100; p += 25) {
    const gx = padL + (p / 100) * barMaxW;
    ctx.beginPath();
    ctx.moveTo(gx, padT);
    ctx.lineTo(gx, canvas.height - padB);
    ctx.stroke();
  }

  sortedDesc.forEach((f, idx) => {
    const cy = padT + idx * rowH + rowH / 2;
    const bh = Math.min(34, rowH * 0.56);
    const by = cy - bh / 2;

    // Rótulo do pavimento
    ctx.fillStyle = '#1e293b';
    ctx.font = '700 24px Inter, Helvetica, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Tipo ${String(f.pavimentoNumero).padStart(2, '0')}`, padL - 22, cy);

    // Trilha de fundo
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.roundRect(padL, by, barMaxW, bh, 8);
    ctx.fill();

    // Barra de avanço
    const fillW = (f.percentualConcluido / 100) * barMaxW;
    if (fillW > 0) {
      ctx.fillStyle = f.percentualConcluido === 100 ? '#10b981' : '#2563eb';
      ctx.beginPath();
      ctx.roundRect(padL, by, Math.max(fillW, 12), bh, 8);
      ctx.fill();
    }

    // Percentual + m² à direita
    ctx.textAlign = 'left';
    ctx.fillStyle = f.percentualConcluido > 0 ? '#0f172a' : '#94a3b8';
    ctx.font = '700 23px Inter, Helvetica, Arial, sans-serif';
    ctx.fillText(
      `${f.percentualConcluido}%  ·  ${formatNumberBR(f.areaExecutadaM2, 1)} m²`,
      padL + barMaxW + 20,
      cy
    );
  });

  return canvas.toDataURL('image/png');
}

function renderPedreirosRankingChart(
  rows: ObraAnalyticsSummary['porPedreiro']
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1480;
  canvas.height = 880;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (rows.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 28px Inter, Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Nenhum pedreiro cadastrado', canvas.width / 2, canvas.height / 2);
    return canvas.toDataURL('image/png');
  }

  const list = rows.slice(0, 8);
  const padL = 320;
  const padR = 260;
  const padT = 68;
  const padB = 34;
  const rowH = (canvas.height - padT - padB) / list.length;
  const barMaxW = canvas.width - padL - padR;

  const maxArea = Math.max(...list.map((r) => r.areaAcumuladaM2), 10);
  const maxMetros = Math.max(...list.map((r) => r.metrosAcumuladoPrimeiraFiada), 10);

  // Legenda topo
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.roundRect(padL, 14, 22, 22, 5);
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.font = '600 22px Inter, Helvetica, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Elevação Alvenaria (m²)', padL + 32, 25);

  ctx.fillStyle = '#3b82f6';
  ctx.beginPath();
  ctx.roundRect(padL + 340, 14, 22, 22, 5);
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.fillText('Primeira Fiada (m lineares)', padL + 372, 25);

  list.forEach((row, idx) => {
    const topY = padT + idx * rowH;
    const midY = topY + rowH / 2;

    // Nome
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 24px Inter, Helvetica, Arial, sans-serif';
    ctx.textAlign = 'right';
    const shortName =
      row.pedreiro.nome.length > 22
        ? `${row.pedreiro.nome.slice(0, 21)}…`
        : row.pedreiro.nome;
    ctx.fillText(shortName, padL - 24, midY - 6);

    ctx.fillStyle = '#64748b';
    ctx.font = '500 19px Inter, Helvetica, Arial, sans-serif';
    ctx.fillText(formatCurrencyBRL(row.valorAcumuladoReais), padL - 24, midY + 20);

    // Barra 1: m² Elevação
    const hBar = Math.min(24, rowH * 0.28);
    const wArea = (row.areaAcumuladaM2 / maxArea) * barMaxW;
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.roundRect(padL, midY - hBar - 4, barMaxW, hBar, 6);
    ctx.fill();
    if (wArea > 0) {
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.roundRect(padL, midY - hBar - 4, Math.max(wArea, 10), hBar, 6);
      ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#047857';
    ctx.font = '700 20px Inter, Helvetica, Arial, sans-serif';
    ctx.fillText(`${formatNumberBR(row.areaAcumuladaM2, 1)} m²`, padL + barMaxW + 18, midY - hBar / 2 - 4);

    // Barra 2: m 1ª Fiada
    const wMetros = (row.metrosAcumuladoPrimeiraFiada / maxMetros) * barMaxW;
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.roundRect(padL, midY + 4, barMaxW, hBar, 6);
    ctx.fill();
    if (wMetros > 0) {
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.roundRect(padL, midY + 4, Math.max(wMetros, 10), hBar, 6);
      ctx.fill();
    }
    ctx.fillStyle = '#1d4ed8';
    ctx.fillText(`${formatNumberBR(row.metrosAcumuladoPrimeiraFiada, 1)} m`, padL + barMaxW + 18, midY + hBar / 2 + 4);
  });

  return canvas.toDataURL('image/png');
}

function renderReworksByFloorChart(
  floors: ObraAnalyticsSummary['porPavimento']
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1480;
  canvas.height = 720;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const sorted = [...floors].sort((a, b) => a.pavimentoNumero - b.pavimentoNumero);
  const padL = 82;
  const padR = 40;
  const padT = 64;
  const padB = 90;
  const plotW = canvas.width - padL - padR;
  const plotH = canvas.height - padT - padB;
  const maxCount = Math.max(...sorted.map((f) => f.retrabalhosCount), 3);

  // Linhas de grade
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 22px Inter, Helvetica, Arial, sans-serif';
  ctx.textAlign = 'right';
  const steps = Math.min(maxCount, 5);
  for (let i = 0; i <= steps; i += 1) {
    const val = Math.round((maxCount / steps) * i);
    const py = padT + plotH - (i / steps) * plotH;
    ctx.beginPath();
    ctx.moveTo(padL, py);
    ctx.lineTo(canvas.width - padR, py);
    ctx.stroke();
    ctx.fillText(String(val), padL - 14, py + 7);
  }

  const slotW = plotW / sorted.length;
  const barW = Math.min(58, slotW * 0.56);

  sorted.forEach((f, idx) => {
    const x = padL + idx * slotW + (slotW - barW) / 2;
    const h = (f.retrabalhosCount / maxCount) * plotH;
    const y = padT + plotH - h;

    if (f.retrabalhosCount > 0) {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.roundRect(x, y, barW, Math.max(h, 8), [8, 8, 0, 0]);
      ctx.fill();

      ctx.fillStyle = '#b45309';
      ctx.font = '700 24px Inter, Helvetica, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(f.retrabalhosCount), x + barW / 2, y - 12);
    } else {
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(x, padT + plotH - 6, barW, 6, 3);
      ctx.fill();
    }

    ctx.fillStyle = '#475569';
    ctx.font = '600 22px Inter, Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`T${String(f.pavimentoNumero).padStart(2, '0')}`, x + barW / 2, padT + plotH + 36);
  });

  return canvas.toDataURL('image/png');
}
