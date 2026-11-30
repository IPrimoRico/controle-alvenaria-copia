import React, { useRef, useState } from 'react';
import { CheckCircle2, FileCode2, Info, RotateCcw, Upload, X } from 'lucide-react';
import { useObra } from '../../contexts/ObraContext';
import {
  parseCustomSvgFloorPlan,
  type SvgParseResult,
} from '../../modules/alvenaria/utils/svgPlanParser';

interface SvgImportModalProps {
  open: boolean;
  onClose: () => void;
}

export function SvgImportModal({ open, onClose }: SvgImportModalProps) {
  const { floorPlan, updateFloorPlan, resetFloorPlanToDefault } = useObra();
  const [escala, setEscala] = useState(String(floorPlan.escalaMetrosPorUnidade || 0.02));
  const [rawSvg, setRawSvg] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [parsed, setParsed] = useState<SvgParseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const runParse = (svgText: string, name: string, scaleStr: string) => {
    setError(null);
    const numScale = parseFloat(scaleStr.replace(',', '.')) || 0.02;
    try {
      const result = parseCustomSvgFloorPlan(svgText, name, numScale);
      setParsed(result);
    } catch (err) {
      setParsed(null);
      setError((err as Error).message);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawSvg(text);
    setFileName(file.name);
    runParse(text, file.name, escala);
  };

  const handleScaleChange = (value: string) => {
    setEscala(value);
    if (rawSvg && fileName) {
      runParse(rawSvg, fileName, value);
    }
  };

  const handleApply = async () => {
    if (!parsed) return;
    setSaving(true);
    try {
      await updateFloorPlan(parsed.plan);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Erro ao aplicar planta SVG.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefault = async () => {
    setSaving(true);
    try {
      await resetFloorPlanToDefault();
      setParsed(null);
      setRawSvg(null);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-floating overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <FileCode2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Importar Planta Baixa SVG</h3>
              <p className="text-xs text-slate-500">
                Substitua a planta exemplo de 7 studios pelo seu próprio arquivo .svg
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <Info className="w-3.5 h-3.5 text-blue-600" />
              <span>Como preparar seu SVG (AutoCAD / Revit / Illustrator / Inkscape)</span>
            </div>
            <p className="leading-relaxed">
              Agrupe as paredes clicáveis em <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">&lt;g id="paredes"&gt;</code> ou adicione{' '}
              <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">id="P-01"</code> /{' '}
              <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">data-wall-id="P-01"</code> em cada trecho. Opcionalmente informe{' '}
              <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">data-length="3.80"</code> e{' '}
              <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">data-studio="Studio 01"</code>.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Escala estimada (metros / unidade SVG)
              </label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                value={escala}
                onChange={(e) => handleScaleChange(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".svg,image/svg+xml"
                onChange={handleFilePick}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-10 px-4 rounded-xl border border-slate-300 hover:border-blue-400 hover:bg-blue-50/40 text-xs font-semibold text-slate-700 transition inline-flex items-center justify-center gap-2"
              >
                <Upload className="w-4 h-4 text-blue-600" />
                <span>{fileName ? 'Trocar arquivo .SVG' : 'Escolher arquivo .SVG'}</span>
              </button>
            </div>
          </div>

          {parsed && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>
                  {parsed.detectedWallsCount} paredes clicáveis detectadas em "{fileName}"
                </span>
              </div>
              <p className="text-[11px] text-emerald-800">
                viewBox: <span className="font-mono">{parsed.plan.viewBox}</span> · Você poderá
                ajustar comprimento, viga e cubeta de cada parede pela engrenagem na planta.
              </p>
              {parsed.warnings.map((w, idx) => (
                <p key={idx} className="text-[11px] text-amber-800 bg-amber-50 rounded-lg p-2 mt-1">
                  {w}
                </p>
              ))}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            {floorPlan.tipo === 'custom_svg' ? (
              <button
                type="button"
                disabled={saving}
                onClick={handleRestoreDefault}
                className="h-10 px-3 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 inline-flex items-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar planta padrão</span>
              </button>
            ) : (
              <span className="text-[11px] text-slate-400">
                Planta ativa: NEW LIFE Studios (DWG + IFC)
              </span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Fechar
              </button>
              <button
                type="button"
                disabled={!parsed || saving}
                onClick={handleApply}
                className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition"
              >
                {saving ? 'Aplicando...' : 'Aplicar planta aos 14 pavimentos'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
