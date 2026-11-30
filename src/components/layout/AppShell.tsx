import React, { useState } from 'react';
import {
  Box,
  Building2,
  ChevronDown,
  Cloud,
  FileBarChart2,
  HardHat,
  LayoutDashboard,
  Layers,
  LogOut,
  Map,
  Ruler,
  Settings,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useObra } from '../../contexts/ObraContext';
import { SERVICE_MODULES } from '../../modules/registry';
import type { AppTabId, ServiceModuleId } from '../../types/domain';

interface AppShellProps {
  activeTab: AppTabId;
  onChangeTab: (tab: AppTabId) => void;
  activeService: ServiceModuleId;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}> = [
  { id: 'visao_geral', label: 'Visão Geral', icon: LayoutDashboard },
  { id: 'torre3d', label: 'Torre 3D', icon: Box },
  { id: 'primeira_fiada', label: '1ª Fiada', icon: Ruler },
  { id: 'levantamento', label: 'Levantamento', icon: Map },
  { id: 'pedreiros', label: 'Pedreiros', icon: HardHat },
  { id: 'relatorios', label: 'Relatórios', icon: FileBarChart2 },
  { id: 'configuracoes', label: 'Configurações', icon: Settings },
];

export function AppShell({ activeTab, onChangeTab, activeService, children }: AppShellProps) {
  const { user, isCloudConnected, logout } = useAuth();
  const { toast } = useObra();
  const [serviceMenuOpen, setServiceMenuOpen] = useState(false);

  const currentServiceObj =
    SERVICE_MODULES.find((m) => m.id === activeService) ?? SERVICE_MODULES[0];

  const roleLabels: Record<string, string> = {
    admin: 'Admin',
    engenheiro: 'Engenharia',
    mestre: 'Mestre',
    visualizador: 'Leitura',
  };

  const renderNavButtons = (compact = false) =>
    NAV_ITEMS.map((item) => {
      const Icon = item.icon;
      const active = activeTab === item.id;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onChangeTab(item.id)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg text-[11px] sm:text-xs font-medium whitespace-nowrap transition shrink-0 ${
            compact ? 'px-2.5 sm:px-3 py-1.5 md:flex-1' : 'px-3 py-1.5'
          } ${
            active
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
          }`}
        >
          <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
          <span>{item.label}</span>
          {item.badge && (
            <span className="hidden 2xl:inline text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-400 font-normal">
              {item.badge}
            </span>
          )}
        </button>
      );
    });

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-slate-50 text-slate-900">
      {/* Header responsivo: 1 linha no desktop largo (xl: h-16 / 4rem), 2 linhas compactas no celular (h-12 + h-11 = 5.75rem) e tablet (h-14 + h-12 = 6.5rem) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80">
        {/* Linha 1 (sempre limpa, sem sobreposição entre Marca/Módulo e Ações) */}
        <div className="h-12 sm:h-14 xl:h-16 px-2.5 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-3">
          {/* Esquerda: Marca + Seletor de Módulo (shrink-0 garante que nunca encolha nem sobreponha) */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-sm shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div className="hidden sm:block leading-tight">
                <div className="text-sm font-semibold tracking-tight text-slate-900 whitespace-nowrap">
                  NEW LIFE Studios
                </div>
                <div className="text-[11px] text-slate-500 whitespace-nowrap">
                  14 Pav. Tipo · 7 Studios
                </div>
              </div>
            </div>

            <div className="h-6 w-px bg-slate-200 hidden sm:block shrink-0" />

            {/* Seletor de módulo de serviço (Alvenaria / Reboco / Contrapiso / Revestimento) */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setServiceMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 sm:gap-2 h-9 px-2.5 sm:px-3 rounded-xl bg-slate-100/90 hover:bg-slate-100 text-xs font-medium text-slate-800 border border-slate-200/80 transition whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>{currentServiceObj.nome}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {serviceMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setServiceMenuOpen(false)}
                  />
                  <div className="absolute left-0 mt-2 w-72 max-w-[calc(100vw-24px)] rounded-2xl bg-white border border-slate-200 shadow-floating p-2 z-50">
                    <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Módulos de Serviço da Obra
                    </div>
                    <div className="space-y-1 mt-1">
                      {SERVICE_MODULES.map((mod) => (
                        <button
                          key={mod.id}
                          type="button"
                          disabled={!mod.ativo}
                          onClick={() => setServiceMenuOpen(false)}
                          className={`w-full text-left px-3 py-2 rounded-xl flex items-start justify-between gap-2 transition ${
                            mod.ativo
                              ? 'bg-blue-50/80 text-blue-950 border border-blue-200/70'
                              : 'opacity-55 cursor-not-allowed hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-semibold">{mod.nome}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {mod.descricaoCurta}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
                              mod.ativo
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {mod.ativo ? 'Ativo' : 'Em breve'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Centro (somente Desktop largo >= 1280px): Abas na mesma linha */}
          <nav className="hidden xl:flex items-center gap-1 bg-slate-100/80 p-1 rounded-xl border border-slate-200/60 min-w-0 overflow-x-auto no-scrollbar">
            {renderNavButtons(false)}
          </nav>

          {/* Direita: Status Nuvem + Usuário + Sair */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div
              title={
                isCloudConnected
                  ? 'Sincronizado em tempo real com Firebase Cloud'
                  : 'Modo Local de Demonstração (Configure .env para Firebase)'
              }
              className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-full text-[11px] font-medium border whitespace-nowrap ${
                isCloudConnected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                  : 'bg-amber-50 text-amber-700 border-amber-200/80'
              }`}
            >
              {isCloudConnected ? (
                <Cloud className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {isCloudConnected ? 'Nuvem ativa' : 'Modo Demo'}
              </span>
            </div>

            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="text-right leading-tight">
                <div className="text-xs font-medium text-slate-800 max-w-[140px] truncate">
                  {user?.nome}
                </div>
                <div className="text-[10px] text-slate-500">
                  {roleLabels[user?.role || 'visualizador']}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => logout()}
              title="Sair do sistema"
              className="h-9 px-2.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition inline-flex items-center gap-1.5 text-xs font-medium"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>

        {/* Linha 2 (Tablet e Celular < 1280px): Faixa dedicada de navegação em largura total */}
        <div className="xl:hidden h-11 sm:h-12 border-t border-slate-100 bg-slate-50/80 px-2 sm:px-4 flex items-center">
          <nav className="w-full flex items-center gap-1 bg-slate-200/55 p-1 rounded-xl overflow-x-auto no-scrollbar">
            {renderNavButtons(true)}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-h-0 min-w-0 w-full">{children}</main>

      {/* Subtle Floating Toast Feedback */}
      {toast && (
        <div className="fixed bottom-3 left-3 right-3 sm:left-auto sm:bottom-5 sm:right-5 z-50 animate-in fade-in slide-in-from-bottom-2">
          <div
            className={`px-4 py-2.5 rounded-xl shadow-floating text-xs font-medium flex items-center justify-center sm:justify-start gap-2 border ${
              toast.tone === 'error'
                ? 'bg-red-600 text-white border-red-700'
                : toast.tone === 'info'
                  ? 'bg-slate-900 text-white border-slate-800'
                  : 'bg-emerald-600 text-white border-emerald-700'
            }`}
          >
            <span className="text-center sm:text-left">{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}
