import React, { Suspense, lazy, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ObraProvider, useObra } from './contexts/ObraContext';
import { LoginScreen } from './components/auth/LoginScreen';
import { AppShell } from './components/layout/AppShell';
import { VisaoGeralView } from './modules/alvenaria/views/VisaoGeralView';
import { MedicaoView } from './modules/alvenaria/views/MedicaoView';
import { PedreirosView } from './modules/alvenaria/views/PedreirosView';
import { ConfiguracoesView } from './modules/alvenaria/views/ConfiguracoesView';
import type { AppTabId, ServiceModuleId } from './types/domain';

// Carregamento sob demanda de Three.js e jsPDF para manter o app rápido no tablet/4G
const Torre3DView = lazy(() =>
  import('./modules/alvenaria/views/Torre3DView').then((m) => ({
    default: m.Torre3DView,
  }))
);
const RelatoriosView = lazy(() =>
  import('./modules/alvenaria/views/RelatoriosView').then((m) => ({
    default: m.RelatoriosView,
  }))
);

function TabFallback() {
  return (
    <div className="flex-1 flex items-center justify-center p-12">
      <div className="w-7 h-7 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
    </div>
  );
}

function AuthenticatedWorkspace() {
  const { loading } = useObra();
  // 1ª aba: Visão Geral | 2ª aba: Torre 3D | 3ª: 1ª Fiada | 4ª: Levantamento
  const [activeTab, setActiveTab] = useState<AppTabId>('visao_geral');
  const [activeService] = useState<ServiceModuleId>('alvenaria');
  const [selectedFloorNum, setSelectedFloorNum] = useState(1);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
          <p className="text-xs font-medium text-slate-500">
            Sincronizando dados dos 14 pavimentos...
          </p>
        </div>
      </div>
    );
  }

  const handleNavigateTab = (tab: AppTabId, floorNum?: number) => {
    if (floorNum) setSelectedFloorNum(floorNum);
    setActiveTab(tab);
  };

  return (
    <AppShell
      activeTab={activeTab}
      onChangeTab={setActiveTab}
      activeService={activeService}
    >
      {activeTab === 'visao_geral' && (
        <VisaoGeralView onNavigateTab={handleNavigateTab} />
      )}
      {activeTab === 'torre3d' && (
        <Suspense fallback={<TabFallback />}>
          <Torre3DView
            onOpenFloorPlan={(pavNum, targetTab) => {
              setSelectedFloorNum(pavNum);
              setActiveTab(targetTab);
            }}
          />
        </Suspense>
      )}
      {activeTab === 'primeira_fiada' && (
        <MedicaoView
          mode="primeira_fiada"
          selectedFloorNum={selectedFloorNum}
          onSelectFloorNum={setSelectedFloorNum}
        />
      )}
      {activeTab === 'levantamento' && (
        <MedicaoView
          mode="levantamento"
          selectedFloorNum={selectedFloorNum}
          onSelectFloorNum={setSelectedFloorNum}
        />
      )}
      {activeTab === 'pedreiros' && <PedreirosView />}
      {activeTab === 'relatorios' && (
        <Suspense fallback={<TabFallback />}>
          <RelatoriosView />
        </Suspense>
      )}
      {activeTab === 'configuracoes' && <ConfiguracoesView />}
    </AppShell>
  );
}

function AppGate() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-7 h-7 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  return (
    <ObraProvider>
      <AuthenticatedWorkspace />
    </ObraProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppGate />
    </AuthProvider>
  );
}
