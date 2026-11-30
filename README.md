# NEW LIFE Studios — Controle de Alvenaria (Cópia Independente)

Cópia independente do aplicativo de medição e controle de alvenaria (**14 Pavimentos Tipo · 7 Studios/andar**), hospedada no **GitHub Pages** com deploy automático via **GitHub Actions** e conectada a um projeto **Firebase totalmente separado** (`controle-alvenaria-copia`), sem vínculo com o ambiente principal de produção.

## Funcionalidades
- **Planta 2D Interativa** de **1ª Fiada** (com vãos de portas) e **Levantamento** (com churrasqueiras, cores por mês de execução, seleção em lote, múltiplos pedreiros dividindo igualmente `1/N` e camada estrutural opcional de vigas/cubetas).
- **Torre 3D Esquemática** interativa em Three.js com modo completo, explodido, andar isolado, filtro por pedreiro e opção de cores por mês.
- **Pendências (Retrabalhos) e Advertências por Pavimento** com barra de rolagem por andar, miniaturas de fotos, múltiplos pedreiros e marcação de resolvido.
- **Gestão de Pedreiros**, **Relatórios em PDF** (produção individual/equipe com plantas em verde, retrabalhos com fotos, modelo 3D e gráficos) e integração com **Google Planilhas**.
- Layout responsivo para **desktop, tablet e celular**.

## Como rodar localmente

1. Clone o repositório:
   ```bash
   git clone https://github.com/IPrimoRico/controle-alvenaria-copia.git
   cd controle-alvenaria-copia
   ```
2. Instale as dependências:
   ```bash
   npm install
   ```
3. Copie `.env.example` para `.env` e preencha com as variáveis do projeto Firebase de testes (ou deixe em branco para usar o **Modo Demo Local** com `admin@obra.com` / `admin123`):
   ```bash
   cp .env.example .env
   ```
4. Inicie o servidor local:
   ```bash
   npm run dev
   ```

## Deploy automático no GitHub Pages
Qualquer alteração enviada para a branch `main` (`git push origin main`) dispara automaticamente o workflow [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml), compilando o app e atualizando o site público em ~1 minuto.

As variáveis de ambiente do Firebase isolado ficam configuradas em **Settings → Secrets and variables → Actions → Variables** do repositório no GitHub.
