import type { Pedreiro, RetrabalhoRecord } from '../../../types/domain';
import type { ObraAnalyticsSummary } from '../engine/analytics';
import {
  formatMonthLabel,
  formatOccurrencePedreiros,
  getReworkStatus,
} from '../engine/calculations';

export interface GoogleSheetsExportPayload {
  geradoEm: string;
  mesReferencia: string;
  resumoObra: {
    percentualGlobal: number;
    paredesFinalizadas: number;
    totalParedes: number;
    areaExecutadaM2: number;
    metrosPrimeiraFiada: number;
    valorExecutadoReais: number;
    totalRetrabalhos: number;
    retrabalhosPendentes: number;
    retrabalhosDeixadosParaTras: number;
    totalAdvertencias: number;
  };
  pavimentos: Array<{
    pavimento: string;
    paredesFinalizadas: number;
    totalParedes: number;
    percentualConcluido: number;
    percentualPrimeiraFiada: number;
    areaElevacaoM2: number;
    metrosPrimeiraFiada: number;
    valorExecutadoReais: number;
    qtdRetrabalhos: number;
    qtdRetrabalhosPendentes: number;
    qtdRetrabalhosDeixadosParaTras: number;
    qtdAdvertencias: number;
  }>;
  pedreiros: Array<{
    nome: string;
    chavePix: string;
    areaMensalM2: number;
    metrosMensalPrimeiraFiada: number;
    valorMensalReais: number;
    ajudaCustoMensalReais: number;
    valorAPagarMensalReais: number;
    areaAcumuladaM2: number;
    metrosAcumuladoPrimeiraFiada: number;
    valorAcumuladoReais: number;
    qtdRetrabalhos: number;
    qtdAdvertencias: number;
  }>;
  retrabalhos: Array<{
    pavimento: string;
    parede: string;
    pedreiro: string;
    situacao: string;
    mesReferencia: string;
    data: string;
    descricao: string;
    fotoUrl: string;
  }>;
}

export function buildGoogleSheetsPayload(params: {
  analytics: ObraAnalyticsSummary;
  retrabalhos: RetrabalhoRecord[];
  pedreiros: Pedreiro[];
  mesReferencia: string;
}): GoogleSheetsExportPayload {
  const { analytics, retrabalhos, pedreiros, mesReferencia } = params;

  return {
    geradoEm: new Date().toLocaleString('pt-BR'),
    mesReferencia: formatMonthLabel(mesReferencia),
    resumoObra: {
      percentualGlobal: analytics.percentualGlobal,
      paredesFinalizadas: analytics.paredesFinalizadas,
      totalParedes: analytics.totalParedes,
      areaExecutadaM2: analytics.areaExecutadaM2,
      metrosPrimeiraFiada: analytics.metrosPrimeiraFiadaExecutados,
      valorExecutadoReais: analytics.valorExecutadoReais,
      totalRetrabalhos: analytics.totalRetrabalhos,
      retrabalhosPendentes: analytics.retrabalhosPendentesCount,
      retrabalhosDeixadosParaTras: analytics.retrabalhosDeixadosParaTrasCount,
      totalAdvertencias: analytics.totalAdvertencias,
    },
    pavimentos: analytics.porPavimento.map((p) => ({
      pavimento: `Pavimento Tipo ${String(p.pavimentoNumero).padStart(2, '0')}`,
      paredesFinalizadas: p.paredesFinalizadas,
      totalParedes: p.totalParedes,
      percentualConcluido: p.percentualConcluido,
      percentualPrimeiraFiada: p.percentualPrimeiraFiada,
      areaElevacaoM2: p.areaExecutadaM2,
      metrosPrimeiraFiada: p.metrosPrimeiraFiadaExecutados,
      valorExecutadoReais: p.valorExecutadoReais,
      qtdRetrabalhos: p.retrabalhosCount,
      qtdRetrabalhosPendentes: p.retrabalhosPendentesCount,
      qtdRetrabalhosDeixadosParaTras: p.retrabalhosDeixadosParaTrasCount,
      qtdAdvertencias: p.advertenciasCount,
    })),
    pedreiros: analytics.porPedreiro.map((row) => ({
      nome: row.pedreiro.nome,
      chavePix: row.pedreiro.chavePix || '',
      areaMensalM2: row.areaMensalM2,
      metrosMensalPrimeiraFiada: row.metrosMensalPrimeiraFiada,
      valorMensalReais: row.valorMensalReais,
      ajudaCustoMensalReais: row.valorAjudaCustoMensalReais,
      valorAPagarMensalReais: row.valorAPagarMensalReais,
      areaAcumuladaM2: row.areaAcumuladaM2,
      metrosAcumuladoPrimeiraFiada: row.metrosAcumuladoPrimeiraFiada,
      valorAcumuladoReais: row.valorAcumuladoReais,
      qtdRetrabalhos: row.retrabalhosCount,
      qtdAdvertencias: row.advertenciasCount,
    })),
    retrabalhos: retrabalhos.map((r) => {
      const st = getReworkStatus(r);
      const situacao =
        st === 'deixado_para_tras'
          ? 'Deixado para trás'
          : st === 'concluido'
            ? 'Resolvido'
            : 'Pendente';
      return {
        pavimento: `Pavimento Tipo ${String(r.pavimentoNumero).padStart(2, '0')}`,
        parede: r.paredeId || '-',
        pedreiro: formatOccurrencePedreiros(r, pedreiros, '-'),
        situacao,
        mesReferencia: r.mesReferencia,
        data: new Date(r.criadoEm).toLocaleDateString('pt-BR'),
        descricao: r.descricao,
        fotoUrl: r.fotoUrl && !r.fotoUrl.startsWith('data:') ? r.fotoUrl : '',
      };
    }),
  };
}

/**
 * Envia diretamente os dados de produtividade e retrabalhos para uma planilha do Google
 * através do Web App do Google Apps Script configurado pelo usuário.
 */
export async function sendProductivityToGoogleSheets(
  webhookUrl: string,
  payload: GoogleSheetsExportPayload
): Promise<void> {
  const trimmed = webhookUrl.trim();
  if (!trimmed.startsWith('https://script.google.com/')) {
    throw new Error(
      'Informe uma URL válida do Google Apps Script (iniciada por https://script.google.com/...).'
    );
  }

  // Usa text/plain para evitar bloqueio de preflight CORS padrão do Apps Script
  await fetch(trimmed, {
    method: 'POST',
    mode: 'no-cors',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
  });
}

/**
 * Copia uma tabela TSV formatada (padrão BR) para colar diretamente com Ctrl+V no Google Planilhas.
 */
export async function copyProductivityTsvForGoogleSheets(
  payload: GoogleSheetsExportPayload
): Promise<void> {
  const lines: string[] = [];

  lines.push(`PRODUTIVIDADE POR PAVIMENTO TIPO\tGerado em: ${payload.geradoEm}\tMês ref.: ${payload.mesReferencia}`);
  lines.push(
    [
      'Pavimento',
      'Paredes Finalizadas',
      'Total Paredes',
      'Avanço (%)',
      'Elevação (m²)',
      '1ª Fiada (m)',
      'Valor Medido (R$)',
      'Qtd Retrabalhos',
      'Qtd Advertências',
    ].join('\t')
  );
  for (const p of payload.pavimentos) {
    lines.push(
      [
        p.pavimento,
        p.paredesFinalizadas,
        p.totalParedes,
        p.percentualConcluido,
        fmtDecBR(p.areaElevacaoM2),
        fmtDecBR(p.metrosPrimeiraFiada),
        fmtDecBR(p.valorExecutadoReais),
        p.qtdRetrabalhos,
        p.qtdAdvertencias,
      ].join('\t')
    );
  }

  lines.push('');
  lines.push('PRODUTIVIDADE POR PEDREIRO');
  lines.push(
    [
      'Pedreiro',
      'Chave PIX',
      'Elevação Mês (m²)',
      '1ª Fiada Mês (m)',
      'Produção Mês (R$)',
      'Ajuda Custo (R$)',
      'Total a Pagar Mês (R$)',
      'Elevação Acumulada (m²)',
      '1ª Fiada Acumulada (m)',
      'Valor Acumulado (R$)',
      'Qtd Retrabalhos',
      'Qtd Advertências',
    ].join('\t')
  );
  for (const ped of payload.pedreiros) {
    lines.push(
      [
        ped.nome,
        ped.chavePix || '',
        fmtDecBR(ped.areaMensalM2),
        fmtDecBR(ped.metrosMensalPrimeiraFiada),
        fmtDecBR(ped.valorMensalReais),
        fmtDecBR(ped.ajudaCustoMensalReais),
        fmtDecBR(ped.valorAPagarMensalReais),
        fmtDecBR(ped.areaAcumuladaM2),
        fmtDecBR(ped.metrosAcumuladoPrimeiraFiada),
        fmtDecBR(ped.valorAcumuladoReais),
        ped.qtdRetrabalhos,
        ped.qtdAdvertencias,
      ].join('\t')
    );
  }

  await navigator.clipboard.writeText(lines.join('\n'));
}

/**
 * Baixa um arquivo CSV UTF-8 (com BOM para acentuação perfeita no Google Planilhas / Excel).
 */
export function downloadCsvForGoogleSheets(
  payload: GoogleSheetsExportPayload,
  mesKey: string
): void {
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows: string[] = [];
  rows.push(['SEÇÃO: PRODUTIVIDADE E RETRABALHOS POR PAVIMENTO', `Mês ref.: ${payload.mesReferencia}`].map(escapeCsv).join(';'));
  rows.push(
    [
      'Pavimento',
      'Paredes Finalizadas',
      'Total Paredes',
      'Avanço (%)',
      'Elevação (m²)',
      '1ª Fiada (m)',
      'Valor Medido (R$)',
      'Qtd Retrabalhos',
      'Qtd Advertências',
    ]
      .map(escapeCsv)
      .join(';')
  );

  for (const p of payload.pavimentos) {
    rows.push(
      [
        p.pavimento,
        p.paredesFinalizadas,
        p.totalParedes,
        p.percentualConcluido,
        fmtDecBR(p.areaElevacaoM2),
        fmtDecBR(p.metrosPrimeiraFiada),
        fmtDecBR(p.valorExecutadoReais),
        p.qtdRetrabalhos,
        p.qtdAdvertencias,
      ]
        .map(escapeCsv)
        .join(';')
    );
  }

  rows.push('');
  rows.push(['SEÇÃO: PRODUTIVIDADE POR PEDREIRO'].map(escapeCsv).join(';'));
  rows.push(
    [
      'Pedreiro',
      'Chave PIX',
      'Elevação Mês (m²)',
      '1ª Fiada Mês (m)',
      'Produção Mês (R$)',
      'Ajuda Custo (R$)',
      'Total a Pagar Mês (R$)',
      'Elevação Acumulada (m²)',
      '1ª Fiada Acumulada (m)',
      'Valor Acumulado (R$)',
      'Qtd Retrabalhos',
      'Qtd Advertências',
    ]
      .map(escapeCsv)
      .join(';')
  );

  for (const ped of payload.pedreiros) {
    rows.push(
      [
        ped.nome,
        ped.chavePix || '',
        fmtDecBR(ped.areaMensalM2),
        fmtDecBR(ped.metrosMensalPrimeiraFiada),
        fmtDecBR(ped.valorMensalReais),
        fmtDecBR(ped.ajudaCustoMensalReais),
        fmtDecBR(ped.valorAPagarMensalReais),
        fmtDecBR(ped.areaAcumuladaM2),
        fmtDecBR(ped.metrosAcumuladoPrimeiraFiada),
        fmtDecBR(ped.valorAcumuladoReais),
        ped.qtdRetrabalhos,
        ped.qtdAdvertencias,
      ]
        .map(escapeCsv)
        .join(';')
    );
  }

  const blob = new Blob(['\uFEFF' + rows.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `produtividade-retrabalhos-alvenaria-${mesKey}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function fmtDecBR(n: number): string {
  return (n || 0).toFixed(2).replace('.', ',');
}

/**
 * Script pronto para colar em Extensões -> Apps Script na sua Planilha Google.
 */
export const GOOGLE_APPS_SCRIPT_TEMPLATE = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  function writeTab(name, headers, rows) {
    var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    sheet.clearContents();
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    if (rows.length > 0) {
      sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
    }
    sheet.setFrozenRows(1);
    sheet.autoResizeColumns(1, headers.length);
  }

  writeTab(
    'Produtividade_Pavimentos',
    ['Pavimento', 'Finalizadas', 'Total', 'Avanço (%)', 'Elevação (m²)', '1ª Fiada (m)', 'Valor (R$)', 'Qtd Retrabalhos', 'Qtd Advertências'],
    data.pavimentos.map(function (p) {
      return [p.pavimento, p.paredesFinalizadas, p.totalParedes, p.percentualConcluido, p.areaElevacaoM2, p.metrosPrimeiraFiada, p.valorExecutadoReais, p.qtdRetrabalhos, p.qtdAdvertencias];
    })
  );

  writeTab(
    'Produtividade_Pedreiros',
    ['Pedreiro', 'Chave PIX', 'Mês (m²)', 'Mês 1ª Fiada (m)', 'Produção Mês (R$)', 'Ajuda Custo (R$)', 'Total a Pagar Mês (R$)', 'Acumulado (m²)', 'Acumulado 1ª Fiada (m)', 'Valor Acum. (R$)', 'Qtd Retrabalhos', 'Qtd Advertências'],
    data.pedreiros.map(function (ped) {
      return [ped.nome, ped.chavePix || '', ped.areaMensalM2, ped.metrosMensalPrimeiraFiada, ped.valorMensalReais, ped.ajudaCustoMensalReais || 0, ped.valorAPagarMensalReais || ped.valorMensalReais, ped.areaAcumuladaM2, ped.metrosAcumuladoPrimeiraFiada, ped.valorAcumuladoReais, ped.qtdRetrabalhos, ped.qtdAdvertencias];
    })
  );

  writeTab(
    'Retrabalhos_Detalhado',
    ['Pavimento', 'Parede', 'Pedreiro', 'Situação', 'Mês Ref.', 'Data', 'Descrição', 'Link Foto'],
    data.retrabalhos.map(function (r) {
      return [r.pavimento, r.parede, r.pedreiro, r.situacao, r.mesReferencia, r.data, r.descricao, r.fotoUrl];
    })
  );

  return ContentService.createTextOutput(JSON.stringify({ ok: true, atualizadoEm: data.geradoEm }))
    .setMimeType(ContentService.MimeType.JSON);
}`;
