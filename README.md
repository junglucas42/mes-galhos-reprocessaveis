# MES Reprocesso — Gestão Ponta a Ponta de Galhos Reprocessáveis

Aplicação web responsiva (otimizada para tablets no chão de fábrica e desktops na supervisão) para rastreabilidade completa de materiais reprocessáveis em processos de injeção plástica:

**Coleta (Operador) → Qualidade → Logística → Moretto → Painel do Supervisor**

---

## Principais Funcionalidades

### 1. Controle de Acesso por Matrícula
- Autenticação por matrícula na tela inicial com bloqueio por módulo.
- Matrículas padrão de teste:
  - `1001` — Operador (Coleta & Pesagem)
  - `2001` — Qualidade (Inspeção & Etiqueta)
  - `3001` — Logística (Recebimento & Envio)
  - `4001` — Moretto (Dosagem & Requisição)
  - `9001` — Supervisor / Engenharia (Acesso Total)
- Gestão de acessos configurável diretamente no **Painel do Supervisor**.

### 2. Materiais Reprocessáveis Autorizados (8)
`EKS` • `Steel Gray` • `TD-10` • `TD-12` • `TD-17` • `TD-20` • `TD-30` • `Locary`

### 3. Módulos Operacionais
- **Terminal do Operador:** Detecção automática de turno (`1º Turno 06:00–15:48`, `2º Turno 15:48–01:09`, `3º Turno 01:09–06:00`), pesagem rápida com desconto de tara, tags de observação, resumo do turno e janela de 10 minutos para desfazer.
- **Módulo Qualidade:** 5 KPIs no topo, cadastro de etiqueta do Big Bag (`Nº de Relatório`, `PN Material`, `Descrição`, `Tipo TD`, `Lote`, `Peso kg`, `Data`), ensaios laboratoriais com semáforo automático (**Teor de Talco %** e **Fluidez MFI**) + Umidade opcional, e 4 ações independentes (`Liberar`, `Liberar com Restrição`, `Bloquear`, `Reprovar`) com ação de contenção.
- **Módulo Logística:** Painel superior em 2 colunas (*Recebimento da Qualidade & Endereçamento* + *Solicitações da Moretto & Envio*) e histórico inferior dividido (*Recebimentos em Estoque* + *Envios Logística → Moretto*) com exportação para Excel.
- **Módulo Moretto:** Mapeamento fixo **Big Silo (Virgem) ↔ Silo Moretto (Reprocessado)**, cálculo de dosagem por tempo de sucção em segundos (`Tempo Virgem` integral + `Tempo Reprocessado = Tempo Virgem × % Reprocessado`), solicitação de material à Logística com alerta de bloqueio na Qualidade e confirmação de recebimento anti-divergência.
- **Painel do Supervisor:** KPIs em quilos (`kg`) e contagem de Big Bags, gráficos SVG interativos, gerador de planilhas (Dia / Semana / Mês / Detalhado), **Tabela Gerencial de Relatórios de Bags** exportável para Excel, gestão de matrículas e importação/consulta da Matriz de Moldes.

---

## Como Executar

1. **Servidor Local (Windows PowerShell):**
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\iniciar-servidor.ps1
   ```
   Acesse `http://localhost:8787/` no navegador.
2. **Abertura Direta:** Abra `index.html` diretamente no navegador (Chrome / Edge / Firefox). Não requer Node.js, npm ou etapa de build.

---

## Estrutura do Projeto

- `index.html` — Tela de login por matrícula, seleção dos 5 perfis e containers dos módulos.
- `css/styles.css` — Identidade visual corporativa industrial (`#FFFFFF`, `#F8F9FA`, `#D32F2F`).
- `js/constants.js` — Materiais, turnos, tolerâncias da Qualidade, mapeamento de silos Moretto, matrículas iniciais e geradores de seed.
- `js/db.js` — Persistência local em `IndexedDB` (`v3`) com fallback automático em `localStorage`.
- `js/xlsx-utils.js` — Leitor e exportador `.csv` e `.xlsx` em JavaScript puro (sem dependências externas).
- `js/charts.js` — Gráficos SVG interativos com tooltips.
- `js/operator.js` — Terminal do Operador (Coleta & Pesagem).
- `js/quality.js` — Módulo Qualidade (Ensaios, Semáforo e Etiqueta).
- `js/logistics.js` — Módulo Logística (Recebimento, Endereçamento e Envio).
- `js/moretto.js` — Módulo Moretto (Silos fixos, Dosagem por tempo, Requisição e Confirmação).
- `js/supervisor.js` — Painel do Supervisor, Relatórios, Tabela Gerencial de Bags, Gestão de Acessos e Matriz de Moldes.
- `js/app.js` — Controle de autenticação por matrícula, relógio em tempo real e roteamento entre perfis.
- `iniciar-servidor.ps1` — Servidor HTTP local leve em PowerShell.
