import type { ServiceModuleDescriptor, ServiceModuleId } from '../types/domain';

/**
 * Registro central de módulos de serviços da obra.
 * Mantém a arquitetura desacoplada para adicionar Reboco, Contrapiso e Revestimento Cerâmico
 * nas próximas atualizações sem alterar autenticação, pavimentos ou cadastro de equipe.
 */
export const SERVICE_MODULES: ServiceModuleDescriptor[] = [
  {
    id: 'alvenaria',
    nome: 'Alvenaria',
    descricaoCurta: 'Elevação de paredes e marcação de 1ª fiada',
    unidadePrincipal: 'm² / m',
    ativo: true,
    fasePrevista: 'Fase 1 (Ativo)',
  },
  {
    id: 'reboco',
    nome: 'Reboco',
    descricaoCurta: 'Chapisco, emboço e massa única interna/externa',
    unidadePrincipal: 'm²',
    ativo: false,
    fasePrevista: 'Fase 2',
  },
  {
    id: 'contrapiso',
    nome: 'Contrapiso',
    descricaoCurta: 'Regularização de pisos por studio e circulação',
    unidadePrincipal: 'm²',
    ativo: false,
    fasePrevista: 'Fase 3',
  },
  {
    id: 'revestimento',
    nome: 'Revestimento Cerâmico',
    descricaoCurta: 'Assentamento de pisos, azulejos e rejuntamento',
    unidadePrincipal: 'm²',
    ativo: false,
    fasePrevista: 'Fase 4',
  },
];

export function getServiceModule(id: ServiceModuleId): ServiceModuleDescriptor {
  return SERVICE_MODULES.find((s) => s.id === id) ?? SERVICE_MODULES[0];
}
