(function (global) {
  'use strict';

  const MES = (global.MES = global.MES || {});

  // Os únicos 7 materiais reprocessáveis autorizados
  MES.MATERIALS = [
    {
      id: 'EKS',
      name: 'EKS',
      tag: 'ENG-01',
      desc: 'Polímero Engenharia EKS',
      color: '#D32F2F',
      defaultVirginCost: 18.50,
      defaultGrindCost: 3.20
    },
    {
      id: 'Steel Gray',
      name: 'Steel Gray',
      tag: 'SG-02',
      desc: 'Composto Steel Gray',
      color: '#475569',
      defaultVirginCost: 16.80,
      defaultGrindCost: 3.00
    },
    {
      id: 'TD-10',
      name: 'TD-10',
      tag: 'TD-10',
      desc: 'Série TD-10 Reprocessável',
      color: '#1D4ED8',
      defaultVirginCost: 14.20,
      defaultGrindCost: 2.80
    },
    {
      id: 'TD-12',
      name: 'TD-12',
      tag: 'TD-12',
      desc: 'Série TD-12 Reprocessável',
      color: '#0F766E',
      defaultVirginCost: 14.90,
      defaultGrindCost: 2.85
    },
    {
      id: 'TD-17',
      name: 'TD-17',
      tag: 'TD-17',
      desc: 'Série TD-17 Reprocessável',
      color: '#B45309',
      defaultVirginCost: 15.60,
      defaultGrindCost: 2.95
    },
    {
      id: 'TD-20',
      name: 'TD-20',
      tag: 'TD-20',
      desc: 'Série TD-20 Reprocessável',
      color: '#6D28D9',
      defaultVirginCost: 17.40,
      defaultGrindCost: 3.10
    },
    {
      id: 'TD-30',
      name: 'TD-30',
      tag: 'TD-30',
      desc: 'Série TD-30 Alta Carga',
      color: '#111827',
      defaultVirginCost: 19.20,
      defaultGrindCost: 3.40
    },
    {
      id: 'Locary',
      name: 'Locary',
      tag: 'LOC-08',
      desc: 'Composto Locary Reprocessável',
      color: '#0284C7',
      defaultVirginCost: 16.00,
      defaultGrindCost: 3.00
    }
  ];

  MES.MATERIAL_MAP = Object.fromEntries(MES.MATERIALS.map((m) => [m.id, m]));

  MES.SHIFTS = [
    { id: '1º Turno', label: '1º Turno', hours: '06:00 – 15:48' },
    { id: '2º Turno', label: '2º Turno', hours: '15:48 – 01:09' },
    { id: '3º Turno', label: '3º Turno', hours: '01:09 – 06:00' }
  ];

  MES.TARE_PRESETS = [
    { id: 'none', label: 'Sem recipiente', tareKg: 0.0 },
    { id: 'klt', label: 'Caixa KLT', tareKg: 1.5 },
    { id: 'bigbag', label: 'Big Bag', tareKg: 2.0 },
    { id: 'manual', label: 'Tara Manual', tareKg: null }
  ];

  MES.QUICK_OBSERVATION_TAGS = [
    'Galho úmido',
    'Troca de lote',
    'Lote residual de fim de turno',
    'Possível contaminação'
  ];

  MES.UNDO_WINDOW_MS = 10 * 60 * 1000; // 10 minutos

  MES.detectShiftFromDate = function (date) {
    const d = date instanceof Date ? date : new Date(date);
    const mins = d.getHours() * 60 + d.getMinutes();
    if (mins >= 360 && mins < 948) return '1º Turno';   // 06:00 – 15:48
    if (mins >= 948 || mins < 69) return '2º Turno';    // 15:48 – 01:09
    return '3º Turno';                                  // 01:09 – 06:00
  };

  MES.toLocalDateKey = function (date) {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  MES.formatKg = function (value) {
    const num = Number(value) || 0;
    return num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  MES.formatBRL = function (value) {
    const num = Number(value) || 0;
    return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };

  MES.parseDecimalInput = function (raw) {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
    if (raw === null || raw === undefined) return NaN;
    const cleaned = String(raw).trim().replace(/\s+/g, '').replace(',', '.');
    if (!cleaned) return NaN;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : NaN;
  };

  MES.escapeHtml = function (str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  MES.getDefaultCosts = function () {
    const costs = {};
    MES.MATERIALS.forEach((m) => {
      costs[m.id] = {
        material: m.id,
        virginCost: m.defaultVirginCost,
        grindCost: m.defaultGrindCost
      };
    });
    return costs;
  };

  // 12 registros de exemplo para Matriz de Moldes (incluindo Sim, Não e Vazio/Pendente)
  MES.DEFAULT_MOLDS = [
    { N_PSMM: 'PSMM-1042', Codigo_Peca: 'PC-88410-A', Descricao_Molde: 'Carcaça Frontal Painel Automotivo', Codigo_Material: 'MAT-EKS-01', Tipo_Galho: 'EKS', Reprocessavel: 'Sim' },
    { N_PSMM: 'PSMM-1048', Codigo_Peca: 'PC-88422-B', Descricao_Molde: 'Suporte Lateral Console Central', Codigo_Material: 'MAT-SG-02', Tipo_Galho: 'Steel Gray', Reprocessavel: 'Sim' },
    { N_PSMM: 'PSMM-1055', Codigo_Peca: 'PC-77105-C', Descricao_Molde: 'Duto de Ar Condicionado Esquerdo', Codigo_Material: 'MAT-TD10-01', Tipo_Galho: 'TD-10', Reprocessavel: 'Sim' },
    { N_PSMM: 'PSMM-1061', Codigo_Peca: 'PC-77109-A', Descricao_Molde: 'Tampa Inferior Reservatório', Codigo_Material: 'MAT-TD12-03', Tipo_Galho: 'TD-12', Reprocessavel: 'Sim' },
    { N_PSMM: 'PSMM-1074', Codigo_Peca: 'PC-91032-D', Descricao_Molde: 'Conector Blindado Alta Tensão', Codigo_Material: 'MAT-PA66-FR', Tipo_Galho: 'PA66 GF30', Reprocessavel: 'Não' },
    { N_PSMM: 'PSMM-1080', Codigo_Peca: 'PC-64018-A', Descricao_Molde: 'Lente Difusora Óptica Transparente', Codigo_Material: 'MAT-PMMA-01', Tipo_Galho: 'PMMA Cristal', Reprocessavel: 'Não' },
    { N_PSMM: 'PSMM-1089', Codigo_Peca: 'PC-77240-B', Descricao_Molde: 'Moldura Externa Acabamento Porta', Codigo_Material: 'MAT-TD17-02', Tipo_Galho: 'TD-17', Reprocessavel: 'Sim' },
    { N_PSMM: 'PSMM-1093', Codigo_Peca: 'PC-77312-A', Descricao_Molde: 'Grade Frontal Colmeia Superior', Codigo_Material: 'MAT-TD20-01', Tipo_Galho: 'TD-20', Reprocessavel: '' },
    { N_PSMM: 'PSMM-1102', Codigo_Peca: 'PC-77388-C', Descricao_Molde: 'Base Estrutural Módulo Eletrônico', Codigo_Material: 'MAT-TD30-04', Tipo_Galho: 'TD-30', Reprocessavel: 'Sim' },
    { N_PSMM: 'PSMM-1114', Codigo_Peca: 'PC-92011-A', Descricao_Molde: 'Vedador Elastomérico Bicolor', Codigo_Material: 'MAT-TPE-09', Tipo_Galho: 'TPE / Bi-injeção', Reprocessavel: 'Não' },
    { N_PSMM: 'PSMM-1120', Codigo_Peca: 'PC-88501-A', Descricao_Molde: 'Revestimento Interno Coluna B', Codigo_Material: 'MAT-SG-05', Tipo_Galho: 'Steel Gray', Reprocessavel: '' },
    { N_PSMM: 'PSMM-1127', Codigo_Peca: 'PC-88540-B', Descricao_Molde: 'Defletor Térmico Compartimento', Codigo_Material: 'MAT-EKS-04', Tipo_Galho: 'EKS', Reprocessavel: '' }
  ];

  // Gerador determinístico de dados fictícios dos últimos 7 dias (incluindo hoje)
  MES.generateSeedDeclarations = function (referenceNow) {
    const now = referenceNow ? new Date(referenceNow) : new Date();
    const list = [];
    let seq = 1;

    // Pseudo-random determinístico para consistência visual
    let seed = 42026;
    function rand() {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    }

    const observationsPool = [
      'Galho úmido',
      'Troca de lote',
      'Lote residual de fim de turno',
      'Possível contaminação — separado para inspeção',
      'Galho com excesso de rebarba na câmara quente',
      'Troca de lote - limpeza de funil realizada'
    ];

    const tares = [
      { label: 'Sem recipiente', tareKg: 0.0 },
      { label: 'Caixa KLT', tareKg: 1.5 },
      { label: 'Big Bag', tareKg: 2.0 }
    ];

    // 7 dias: de 6 dias atrás até hoje (diaOffset = 6 .. 0)
    for (let dayOffset = 6; dayOffset >= 0; dayOffset--) {
      const baseDay = new Date(now);
      baseDay.setDate(now.getDate() - dayOffset);

      const shiftSpecs = [
        { shift: '1º Turno', startHour: 6, endHour: 14 },
        { shift: '2º Turno', startHour: 16, endHour: 23 },
        { shift: '3º Turno', startHour: 1, endHour: 5 }
      ];

      shiftSpecs.forEach((sp) => {
        // Para o dia atual, evita gerar registros no futuro em relação ao horário atual
        const countForShift = dayOffset === 0 ? 3 : 3 + Math.floor(rand() * 3); // 3 a 5 registros por turno

        for (let i = 0; i < countForShift; i++) {
          const matIndex = Math.floor(rand() * MES.MATERIALS.length);
          const material = MES.MATERIALS[matIndex].id;
          const tareChoice = tares[Math.floor(rand() * tares.length)];
          const netKg = Number((8 + rand() * 34).toFixed(2));
          const grossKg = Number((netKg + tareChoice.tareKg).toFixed(2));

          const entryDate = new Date(baseDay);
          let hour = sp.startHour + Math.floor(rand() * (sp.endHour - sp.startHour + 1));
          let minute = sp.shift === '3º Turno' && hour === 1 ? 10 + Math.floor(rand() * 48) : Math.floor(rand() * 58);

          if (dayOffset === 0) {
            // Garante que os registros de hoje fiquem antes do horário atual para realismo
            const currentHour = now.getHours();
            const currentMins = currentHour * 60 + now.getMinutes();
            if (sp.shift === '1º Turno') {
              if (currentMins < 360) continue;
              hour = Math.min(currentHour, 14);
              hour = Math.max(6, hour - Math.floor(rand() * 3));
            } else if (sp.shift === '2º Turno') {
              if (currentMins >= 69 && currentMins < 948) continue;
              if (currentMins < 69) {
                hour = 0;
              } else {
                hour = Math.min(currentHour, 23);
                hour = Math.max(16, hour - Math.floor(rand() * 3));
              }
            } else if (sp.shift === '3º Turno') {
              if (currentMins < 69) continue;
              hour = Math.min(currentHour, 5);
              hour = Math.max(1, hour);
              if (hour === 1) minute = Math.max(10, Math.min(minute, currentHour === 1 ? now.getMinutes() : 58));
            }
            if (hour === currentHour) {
              minute = Math.max(0, now.getMinutes() - (i + 1) * 7);
            }
          }

          entryDate.setHours(hour, minute, Math.floor(rand() * 50), 0);
          if (entryDate.getTime() > now.getTime()) {
            entryDate.setTime(now.getTime() - (i + 2) * 15 * 60 * 1000);
          }

          const hasObs = rand() < 0.24;
          const observation = hasObs
            ? observationsPool[Math.floor(rand() * observationsPool.length)]
            : '';

          list.push({
            id: `seed-${dayOffset}-${seq++}`,
            createdAt: entryDate.toISOString(),
            dateKey: MES.toLocalDateKey(entryDate),
            shift: sp.shift,
            material,
            grossKg,
            tareKg: tareChoice.tareKg,
            tareLabel: tareChoice.label,
            netKg,
            observation
          });
        }
      });
    }

    // Garante pelo menos 2 registros no turno atual de hoje (sendo 1 recente < 4 min para testar o botão Desfazer)
    const currentShift = MES.detectShiftFromDate(now);
    const recent1 = new Date(now.getTime() - 3 * 60 * 1000);
    const recent2 = new Date(now.getTime() - 28 * 60 * 1000);

    list.push({
      id: 'seed-live-1',
      createdAt: recent1.toISOString(),
      dateKey: MES.toLocalDateKey(recent1),
      shift: currentShift,
      material: 'EKS',
      grossKg: 24.50,
      tareKg: 1.50,
      tareLabel: 'Caixa KLT',
      netKg: 23.00,
      observation: 'Troca de lote'
    });

    list.push({
      id: 'seed-live-2',
      createdAt: recent2.toISOString(),
      dateKey: MES.toLocalDateKey(recent2),
      shift: currentShift,
      material: 'TD-17',
      grossKg: 18.40,
      tareKg: 2.00,
      tareLabel: 'Big Bag',
      netKg: 16.40,
      observation: ''
    });

    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  };

  // ─── Tabela Oficial de Tolerância da Qualidade (Teor de Talco % e Fluidez MFI g/10min) ───
  MES.QUALITY_TOLERANCES = {
    'TD-10':      { talcMin: 7,  talcMax: 10, mfiMin: 18, mfiMax: 23 },
    'TD-12':      { talcMin: 10, talcMax: 14, mfiMin: 31, mfiMax: 35 },
    'TD-17':      { talcMin: 15, talcMax: 20, mfiMin: 18, mfiMax: 25 },
    'TD-20':      { talcMin: 18, talcMax: 23, mfiMin: 19, mfiMax: 25 },
    'TD-30':      { talcMin: 28, talcMax: 31, mfiMin: 30, mfiMax: 34 },
    'EKS':        { talcMin: 0,  talcMax: 1,  mfiMin: 7,  mfiMax: 14 },
    'Steel Gray': { talcMin: 7,  talcMax: 10, mfiMin: 18, mfiMax: 23 },
    'Locary':     { talcMin: 0,  talcMax: 15, mfiMin: 10, mfiMax: 15 }
  };

  // ─── Mapeamento Fixo Big Silo (Virgem) <-> Silo Moretto (Reprocessado) ───
  MES.SILO_MAPPINGS = [
    { id: 'SILO-1', bigSilo: 'Big Silo 1', codVirgem: '1011001', siloMoretto: 'Silo Moretto 7/8', codReprocessado: '1011001R', material: 'TD-10', descricao: 'Polipropileno TD-10 Reprocessado' },
    { id: 'SILO-2', bigSilo: 'Big Silo 2', codVirgem: '101005',  siloMoretto: 'Silo Moretto 13',  codReprocessado: '101005R',  material: 'TD-12', descricao: 'Polipropileno TD-12 Reprocessado' },
    { id: 'SILO-3', bigSilo: 'Big Silo 3', codVirgem: '101002',  siloMoretto: 'Silo Moretto 11',  codReprocessado: '101002R',  material: 'TD-20', descricao: 'Polipropileno TD-20 Reprocessado' },
    { id: 'SILO-4', bigSilo: 'Big Silo 4', codVirgem: '1011003', siloMoretto: 'Silo Moretto 1',   codReprocessado: '1011003R', material: 'TD-30', descricao: 'Polipropileno TD-30 Alta Carga Reprocessado' },
    { id: 'SILO-5', bigSilo: 'Big Silo 5', codVirgem: '101009',  siloMoretto: 'Silo Moretto 9',   codReprocessado: '101009R',  material: 'EKS',   descricao: 'Polímero Engenharia EKS Reprocessado' },
    { id: 'SILO-7', bigSilo: 'Big Silo 7', codVirgem: '109009',  siloMoretto: 'Silo Moretto 2',   codReprocessado: '109009R',  material: 'Locary', descricao: 'Composto Locary Reprocessado' }
  ];

  // ─── Matrículas Autorizadas Iniciais (Login por Matrícula) ───
  MES.DEFAULT_EMPLOYEES = [
    { matricula: '1001', nome: 'Carlos Operador',   profiles: ['operator'], ativo: true },
    { matricula: '2001', nome: 'Ana Qualidade',     profiles: ['quality'], ativo: true },
    { matricula: '3001', nome: 'Bruno Logística',   profiles: ['logistics'], ativo: true },
    { matricula: '4001', nome: 'Marcos Moretto',    profiles: ['moretto'], ativo: true },
    { matricula: '9001', nome: 'Fernanda Supervisora', profiles: ['operator', 'quality', 'logistics', 'moretto', 'supervisor'], ativo: true }
  ];

  // ─── Seed Qualidade (com PN, Relatório, Talco %, MFI, Umidade opcional, Ação de Contenção e Locary) ───
  MES.generateSeedQualityLots = function (referenceNow) {
    const now = referenceNow ? new Date(referenceNow) : new Date();
    const year = now.getFullYear();

    const configs = [
      { rel: `REL-${year}-001`, pn: '1011001R', desc: 'Polipropileno TD-10 Reprocessado',     mat: 'TD-10',      lote: 'LT-2601A', peso: 420.0, talco: 8.5,  mfi: 20.5, umidade: 0.08, status: 'Aprovado',               contencao: '', obs: 'Dentro de todos os parâmetros', insp: 'Ana Souza', dias: 7 },
      { rel: `REL-${year}-002`, pn: '101009R',  desc: 'Polímero Engenharia EKS Reprocessado',  mat: 'EKS',        lote: 'LT-2602B', peso: 310.5, talco: 0.8,  mfi: 10.2, umidade: 0.11, status: 'Aprovado',               contencao: '', obs: '', insp: 'Carlos Lima', dias: 6 },
      { rel: `REL-${year}-003`, pn: '101005R',  desc: 'Polipropileno TD-12 Reprocessado',      mat: 'TD-12',      lote: 'LT-2603C', peso: 380.0, talco: 15.2, mfi: 33.0, umidade: null, status: 'Aprovado com Restrição', contencao: '', obs: 'Talco levemente acima de 14%, liberado para peça não estrutural', insp: 'Ana Souza', dias: 5 },
      { rel: `REL-${year}-004`, pn: '101002R',  desc: 'Polipropileno TD-20 Reprocessado',      mat: 'TD-20',      lote: 'LT-2604A', peso: 450.0, talco: 20.1, mfi: 22.0, umidade: 0.09, status: 'Aprovado',               contencao: '', obs: '', insp: 'Fernanda Reis', dias: 4 },
      { rel: `REL-${year}-005`, pn: '1011003R', desc: 'Polipropileno TD-30 Alta Carga Reproc.',mat: 'TD-30',      lote: 'LT-2605D', peso: 290.0, talco: 24.5, mfi: 39.0, umidade: 0.32, status: 'Reprovado',              contencao: 'Segregado na área de quarentena — descartar ou reprocessar', obs: 'Talco e MFI fora da tolerância', insp: 'João Alves', dias: 4 },
      { rel: `REL-${year}-006`, pn: '109009R',  desc: 'Composto Locary Reprocessado',          mat: 'Locary',     lote: 'LT-2606A', peso: 340.0, talco: 11.0, mfi: 12.8, umidade: 0.10, status: 'Aprovado',               contencao: '', obs: 'Lote Locary conforme', insp: 'Ana Souza', dias: 3 },
      { rel: `REL-${year}-007`, pn: '1011002R', desc: 'Composto Steel Gray Reprocessado',      mat: 'Steel Gray', lote: 'LT-2607B', peso: 275.0, talco: 12.4, mfi: 26.5, umidade: null, status: 'Bloqueado',              contencao: 'Aguardando contra-prova de laboratório', obs: 'Talco e MFI acima do especificado — bloqueado para análise', insp: 'Carlos Lima', dias: 2 },
      { rel: `REL-${year}-008`, pn: '1011001R', desc: 'Polipropileno TD-10 Reprocessado',      mat: 'TD-10',      lote: 'LT-2608A', peso: 395.0, talco: 9.1,  mfi: 21.0, umidade: 0.07, status: 'Aprovado',               contencao: '', obs: '', insp: 'Fernanda Reis', dias: 1 },
      { rel: `REL-${year}-009`, pn: '109009R',  desc: 'Composto Locary Reprocessado',          mat: 'Locary',     lote: 'LT-2609C', peso: 260.0, talco: 17.8, mfi: 17.2, umidade: null, status: 'Bloqueado',              contencao: 'Retido no laboratório — possível mistura com TD-20', obs: 'Teor de talco acima de 15%', insp: 'Mariana Costa', dias: 1 },
      { rel: `REL-${year}-010`, pn: '101005R',  desc: 'Polipropileno TD-12 Reprocessado',      mat: 'TD-12',      lote: 'LT-2610A', peso: 410.0, talco: 12.0, mfi: 32.5, umidade: 0.08, status: 'Aprovado',               contencao: '', obs: 'Pronto para armazenagem', insp: 'Ana Souza', dias: 0 }
    ];

    return configs.map((cfg, idx) => {
      const d = new Date(now);
      d.setDate(d.getDate() - cfg.dias);
      d.setHours(8 + (idx % 6), 15 + (idx * 5) % 40, 0, 0);
      const lotNum = String(idx + 1).padStart(3, '0');
      return {
        id: `LOT-${year}-${lotNum}`,
        relatorioNum: cfg.rel,
        pnMaterial: cfg.pn,
        descricaoMaterial: cfg.desc,
        material: cfg.mat,
        loteMaterial: cfg.lote,
        codigoExtrusado: cfg.pn,
        pesoBag: cfg.peso,
        createdAt: d.toISOString(),
        dateKey: MES.toLocalDateKey(d),
        talco: cfg.talco,
        mfi: cfg.mfi,
        umidade: cfg.umidade,
        inspetor: cfg.insp,
        observacoes: cfg.obs,
        acaoContencao: cfg.contencao,
        status: cfg.status,
        decisaoPor: cfg.insp
      };
    });
  };

  // ─── Seed Logística (Estoque armazenado — deixa o último aprovado na fila de recebimento) ───
  MES.generateSeedLogistics = function (qualityLots) {
    const eligible = qualityLots.filter(l => l.status === 'Aprovado' || l.status === 'Aprovado com Restrição');
    // Deixa o último lote (REL-2026-010) na fila de recebimento da Logística
    const toStore = eligible.slice(0, Math.max(0, eligible.length - 1));
    const locations = ['RUA-A / COR-01 / POS-02', 'RUA-A / COR-02 / POS-01', 'RUA-B / COR-01 / POS-04', 'RUA-B / COR-03 / POS-02', 'RUA-C / COR-01 / POS-01'];

    return toStore.map((lot, idx) => {
      const d = new Date(lot.createdAt);
      d.setHours(d.getHours() + 2);
      const loc = locations[idx % locations.length];
      return {
        id: `LOG-${String(idx + 1).padStart(3, '0')}`,
        lotId: lot.id,
        relatorioNum: lot.relatorioNum,
        pnMaterial: lot.pnMaterial,
        descricaoMaterial: lot.descricaoMaterial,
        material: lot.material,
        loteMaterial: lot.loteMaterial,
        pesoInicialKg: lot.pesoBag,
        saldoKg: lot.pesoBag,
        localizacao: loc,
        status: idx === 0 ? 'Enviado — Aguardando Confirmação da Moretto' : 'Disponível em Estoque',
        endereçadoEm: d.toISOString(),
        recebidoEm: d.toISOString(),
        observacoes: ''
      };
    });
  };

  // ─── Seed Requisições Moretto ───
  MES.generateSeedMorettoRequests = function (nowRef) {
    const now = nowRef ? new Date(nowRef) : new Date();
    const d1 = new Date(now.getTime() - 5 * 3600 * 1000);
    const d2 = new Date(now.getTime() - 2 * 3600 * 1000);
    return [
      {
        id: 'REQ-001',
        createdAt: d1.toISOString(),
        pnMaterial: '1011001R',
        siloMoretto: 'Silo Moretto 7/8',
        qtdBags: 1,
        solicitante: '4001',
        status: 'Enviado',
        observacoes: 'Reposição linha TD-10'
      },
      {
        id: 'REQ-002',
        createdAt: d2.toISOString(),
        pnMaterial: '109009R',
        siloMoretto: 'Silo Moretto 2',
        qtdBags: 1,
        solicitante: '4001',
        status: 'Pendente',
        observacoes: 'Solicitação de Locary para turno atual'
      }
    ];
  };

  // ─── Seed Envios Logística -> Moretto ───
  MES.generateSeedLogisticsShipments = function (logisticsBags, nowRef) {
    const now = nowRef ? new Date(nowRef) : new Date();
    const bag0 = logisticsBags[0];
    const bag1 = logisticsBags[1];
    const list = [];
    if (bag0) {
      const reqDt = new Date(now.getTime() - 5 * 3600 * 1000);
      const envDt = new Date(now.getTime() - 4 * 3600 * 1000);
      list.push({
        id: 'ENV-001',
        requestId: 'REQ-001',
        logisticsId: bag0.id,
        lotId: bag0.lotId,
        pnMaterial: bag0.pnMaterial,
        loteMaterial: bag0.loteMaterial,
        quantidadeKg: bag0.pesoInicialKg,
        siloMoretto: 'Silo Moretto 7/8',
        dataHoraRequisicao: reqDt.toISOString(),
        dataHoraEnvio: envDt.toISOString(),
        status: 'Enviado — Aguardando Confirmação da Moretto',
        dataHoraConfirmacao: null,
        matriculaRecebimento: null
      });
    }
    if (bag1) {
      const reqDt = new Date(now.getTime() - 26 * 3600 * 1000);
      const envDt = new Date(now.getTime() - 25 * 3600 * 1000);
      const confDt = new Date(now.getTime() - 24 * 3600 * 1000);
      list.push({
        id: 'ENV-002',
        requestId: 'REQ-000',
        logisticsId: bag1.id,
        lotId: bag1.lotId,
        pnMaterial: bag1.pnMaterial,
        loteMaterial: bag1.loteMaterial,
        quantidadeKg: bag1.pesoInicialKg,
        siloMoretto: 'Silo Moretto 9',
        dataHoraRequisicao: reqDt.toISOString(),
        dataHoraEnvio: envDt.toISOString(),
        status: 'Recebido Confirmado pela Moretto',
        dataHoraConfirmacao: confDt.toISOString(),
        matriculaRecebimento: '4001'
      });
    }
    return list;
  };

  // ─── Seed Moretto Dosagens por Tempo (segundos) ───
  MES.generateSeedMorettoDosings = function (nowRef) {
    const now = nowRef ? new Date(nowRef) : new Date();
    const samples = [
      { siloId: 'SILO-1', injetora: 'INJ-04', turno: '1º Turno', tempoTotalSeg: 30, pctReprocessado: 21, horasAtras: 18 },
      { siloId: 'SILO-2', injetora: 'INJ-07', turno: '2º Turno', tempoTotalSeg: 25, pctReprocessado: 20, horasAtras: 12 },
      { siloId: 'SILO-7', injetora: 'INJ-02', turno: '1º Turno', tempoTotalSeg: 40, pctReprocessado: 15, horasAtras: 4 }
    ];

    return samples.map((s, idx) => {
      const mapping = MES.SILO_MAPPINGS.find(m => m.id === s.siloId) || MES.SILO_MAPPINGS[0];
      const dt = new Date(now.getTime() - s.horasAtras * 3600 * 1000);
      const tempoVirgem = Number(s.tempoTotalSeg);
      const tempoReproc = Number((tempoVirgem * s.pctReprocessado / 100).toFixed(2));
      return {
        id: `DOS-${String(idx + 1).padStart(3, '0')}`,
        createdAt: dt.toISOString(),
        dateKey: MES.toLocalDateKey(dt),
        siloId: mapping.id,
        bigSilo: mapping.bigSilo,
        codVirgem: mapping.codVirgem,
        siloMoretto: mapping.siloMoretto,
        codReprocessado: mapping.codReprocessado,
        material: mapping.material,
        injetora: s.injetora,
        turno: s.turno,
        tempoVirgemSeg: tempoVirgem,
        pctReprocessado: s.pctReprocessado,
        tempoReprocessadoSeg: tempoReproc,
        operador: '4001'
      };
    });
  };
})(window);
