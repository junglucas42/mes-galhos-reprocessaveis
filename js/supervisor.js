(function (global) {
  'use strict';

  const MES = (global.MES = global.MES || {});

  const filterState = {
    period: '7d',
    dateStart: '',
    dateEnd: '',
    shift: 'all',
    material: 'all',
    onlyObs: false,
    historySearch: '',
    moldSearch: '',
    moldGalho: 'all',
    moldStatus: 'all'
  };

  const reportState = {
    period: '30d',
    dateStart: '',
    dateEnd: '',
    shift: 'all',
    material: 'all',
    onlyObs: false,
    view: 'daily' // daily | weekly | monthly | detailed
  };

  function resolvePeriodRange(period, customStart, customEnd) {
    const now = new Date();
    const todayKey = MES.toLocalDateKey(now);

    if (period === 'today') {
      return { startKey: todayKey, endKey: todayKey };
    }
    if (period === '7d') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      return { startKey: MES.toLocalDateKey(start), endKey: todayKey };
    }
    if (period === '30d') {
      const start = new Date(now);
      start.setDate(now.getDate() - 29);
      return { startKey: MES.toLocalDateKey(start), endKey: todayKey };
    }
    if (period === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { startKey: MES.toLocalDateKey(start), endKey: todayKey };
    }
    if (period === 'all') {
      return { startKey: '1900-01-01', endKey: '2999-12-31' };
    }
    return {
      startKey: customStart || '1900-01-01',
      endKey: customEnd || '2999-12-31'
    };
  }

  function filterDeclarationsByParams(params) {
    const { declarations } = MES.DB.getState();
    const { startKey, endKey } = resolvePeriodRange(params.period, params.dateStart, params.dateEnd);

    return declarations.filter((d) => {
      const dKey = d.dateKey || MES.toLocalDateKey(d.createdAt);
      if (dKey < startKey || dKey > endKey) return false;
      if (params.shift !== 'all' && d.shift !== params.shift) return false;
      if (params.material !== 'all' && d.material !== params.material) return false;
      if (params.onlyObs && !(d.observation && d.observation.trim())) return false;
      return true;
    });
  }

  function getBaseFilteredDeclarations() {
    return filterDeclarationsByParams({ ...filterState, onlyObs: false });
  }

  function getFilteredDeclarations() {
    const base = getBaseFilteredDeclarations();
    if (!filterState.onlyObs) return base;
    return base.filter((d) => Boolean(d.observation && d.observation.trim()));
  }

  function renderDashboard() {
    const baseList = getBaseFilteredDeclarations();
    const obsCount = baseList.filter((d) => Boolean(d.observation && d.observation.trim())).length;
    document.getElementById('filter-obs-count').textContent = String(obsCount);

    const filtered = getFilteredDeclarations();
    const { qualityLots = [] } = MES.DB.getState();

    // KPIs
    let totalKg = 0;
    const matTotals = {};
    const shiftTotals = { '1º Turno': 0, '2º Turno': 0, '3º Turno': 0 };

    MES.MATERIALS.forEach((m) => { matTotals[m.id] = 0; });

    filtered.forEach((d) => {
      const kg = Number(d.netKg) || 0;
      totalKg += kg;
      if (matTotals[d.material] !== undefined) matTotals[d.material] += kg;
      if (shiftTotals[d.shift] !== undefined) shiftTotals[d.shift] += kg;
    });

    document.getElementById('kpi-total-kg').textContent = `${MES.formatKg(totalKg)} kg`;
    document.getElementById('kpi-total-count').textContent = `${filtered.length} lançamento${filtered.length === 1 ? '' : 's'} no período`;

    // KPI de Big Bags (Qualidade)
    const { startKey, endKey } = resolvePeriodRange(filterState.period, filterState.dateStart, filterState.dateEnd);
    const periodBags = qualityLots.filter(l => {
      const k = l.dateKey || MES.toLocalDateKey(l.createdAt);
      if (k < startKey || k > endKey) return false;
      if (filterState.material !== 'all' && l.material !== filterState.material) return false;
      return true;
    });
    const bagsApproved = periodBags.filter(l => l.status === 'Aprovado' || l.status === 'Aprovado com Restrição').length;
    const bagsRejected = periodBags.filter(l => l.status === 'Reprovado').length;
    const bagsBlocked = periodBags.filter(l => l.status === 'Bloqueado').length;

    const kpiBagsEl = document.getElementById('kpi-total-bags');
    const kpiBagsBreakEl = document.getElementById('kpi-bags-breakdown');
    if (kpiBagsEl) kpiBagsEl.textContent = String(periodBags.length);
    if (kpiBagsBreakEl) kpiBagsBreakEl.textContent = `${bagsApproved} aprovados • ${bagsRejected} reprovados • ${bagsBlocked} bloqueados`;

    // Material Líder
    let leaderName = '--';
    let leaderKg = 0;
    Object.entries(matTotals).forEach(([mat, kg]) => {
      if (kg > leaderKg) {
        leaderKg = kg;
        leaderName = mat;
      }
    });
    const leaderPct = totalKg > 0 ? ((leaderKg / totalKg) * 100).toFixed(1) : '0.0';
    document.getElementById('kpi-leader-material').textContent = leaderKg > 0 ? leaderName : '--';
    document.getElementById('kpi-leader-detail').textContent = leaderKg > 0
      ? `${MES.formatKg(leaderKg)} kg (${leaderPct}% do total)`
      : 'Sem dados no filtro';

    // Comparativo por Turno
    const maxShiftKg = Math.max(1, ...Object.values(shiftTotals));
    const shiftCompHtml = MES.SHIFTS.map((s) => {
      const val = shiftTotals[s.id] || 0;
      const barPct = val > 0 ? Math.max(4, (val / maxShiftKg) * 100) : 0;
      return `
        <div class="kpi-shift-row">
          <strong>${MES.escapeHtml(s.label)}</strong>
          <div class="kpi-shift-track">
            <div class="kpi-shift-fill" style="width:${barPct}%"></div>
          </div>
          <span class="num-col">${MES.formatKg(val)} kg</span>
        </div>
      `;
    }).join('');
    document.getElementById('kpi-shift-comparison').innerHTML = shiftCompHtml;

    // Charts
    MES.Charts.renderStackedShiftChart(
      document.getElementById('chart-shift-stacked'),
      filtered
    );
    MES.Charts.renderMaterialShareChart(
      document.getElementById('chart-material-share'),
      filtered
    );
    MES.Charts.renderDailyEvolutionChart(
      document.getElementById('chart-daily-evolution'),
      filtered
    );

    renderHistoryTable(filtered);
  }

  function getHistorySearchFiltered(list) {
    const q = filterState.historySearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((d) => {
      const mat = (d.material || '').toLowerCase();
      const obs = (d.observation || '').toLowerCase();
      const shift = (d.shift || '').toLowerCase();
      return mat.includes(q) || obs.includes(q) || shift.includes(q);
    });
  }

  function renderHistoryTable(filteredList) {
    const rows = getHistorySearchFiltered(filteredList);
    document.getElementById('history-table-subtitle').textContent =
      `Exibindo ${rows.length} registro${rows.length === 1 ? '' : 's'} filtrado${rows.length === 1 ? '' : 's'}`;

    const tbody = document.getElementById('history-table-body');
    if (rows.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding:28px; color:#64748B;">
            Nenhum lançamento encontrado para os filtros aplicados.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = rows.map((d) => {
      const dt = new Date(d.createdAt);
      const dtStr = `${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
      const matMeta = MES.MATERIAL_MAP[d.material] || { color: '#334155' };
      const obs = (d.observation || '').trim();

      return `
        <tr>
          <td>${dtStr}</td>
          <td><strong>${MES.escapeHtml(d.shift)}</strong></td>
          <td><span class="mat-pill" style="background:${matMeta.color}">${MES.escapeHtml(d.material)}</span></td>
          <td class="num-col">${MES.formatKg(d.grossKg)} kg</td>
          <td class="num-col">${MES.formatKg(d.tareKg)} kg</td>
          <td class="num-col"><strong>${MES.formatKg(d.netKg)} kg</strong></td>
          <td>${obs ? `<span class="obs-cell-pill">⚠ ${MES.escapeHtml(obs)}</span>` : '<span style="color:#94A3B8">—</span>'}</td>
        </tr>
      `;
    }).join('');
  }

  function buildExportData() {
    const filtered = getHistorySearchFiltered(getFilteredDeclarations());
    const headers = [
      'Data_Hora',
      'Turno',
      'Material',
      'Peso_Bruto_kg',
      'Tara_kg',
      'Peso_Liquido_kg',
      'Observacao'
    ];
    const rows = filtered.map((d) => {
      const dt = new Date(d.createdAt);
      const dtStr = `${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
      return [
        dtStr,
        d.shift,
        d.material,
        Number(d.grossKg.toFixed(2)),
        Number(d.tareKg.toFixed(2)),
        Number(d.netKg.toFixed(2)),
        d.observation || ''
      ];
    });
    return { headers, rows };
  }

  // =========================================================
  // TAB 2: GESTÃO DE ACESSOS POR MATRÍCULA & MATRIZ DE MOLDES
  // =========================================================
  function renderAccessManagement() {
    const container = document.getElementById('access-mgmt-section');
    if (!container) return;
    const { employees = [] } = MES.DB.getState();
    const allProfiles = [
      { id: 'operator', label: 'Operador' },
      { id: 'quality', label: 'Qualidade' },
      { id: 'logistics', label: 'Logística' },
      { id: 'moretto', label: 'Moretto' },
      { id: 'supervisor', label: 'Supervisor' }
    ];

    container.innerHTML = `
      <div class="card-header-flex">
        <div>
          <h2>1. Gestão de Acessos por Matrícula</h2>
          <p>Cadastre matrículas e defina quais módulos cada colaborador pode acessar</p>
        </div>
      </div>

      <div class="access-add-form" style="margin-bottom:16px;padding:14px;background:var(--bg-surface);border-radius:var(--radius-sm);border:1px solid var(--border-subtle)">
        <div class="form-row-2col" style="margin-bottom:10px">
          <div class="form-group">
            <label class="form-label" for="acc-matricula">Matrícula</label>
            <input type="text" id="acc-matricula" class="form-control" placeholder="ex: 1050" />
          </div>
          <div class="form-group">
            <label class="form-label" for="acc-nome">Nome do Colaborador</label>
            <input type="text" id="acc-nome" class="form-control" placeholder="ex: João Silva" />
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">
          <div style="display:flex;flex-wrap:wrap;gap:12px">
            ${allProfiles.map(p => `
              <label style="display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:0.86rem;cursor:pointer">
                <input type="checkbox" class="acc-prof-chk" value="${p.id}" />
                <span>${p.label}</span>
              </label>
            `).join('')}
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-acc-save">Salvar Matrícula</button>
        </div>
      </div>

      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Matrícula</th>
              <th>Colaborador</th>
              <th>Perfis Permitidos</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            ${employees.map(emp => `
              <tr>
                <td><strong><code>${MES.escapeHtml(emp.matricula)}</code></strong></td>
                <td>${MES.escapeHtml(emp.nome)}</td>
                <td>
                  ${(emp.profiles || []).map(p => `<span class="lot-status-badge badge-approved" style="margin-right:4px">${MES.escapeHtml(p)}</span>`).join('')}
                </td>
                <td>
                  <button type="button" class="btn btn-outline btn-sm" onclick="MES.Supervisor._deleteEmployee('${MES.escapeHtml(emp.matricula)}')">Remover</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    container.querySelector('#btn-acc-save')?.addEventListener('click', async () => {
      const mat = (document.getElementById('acc-matricula')?.value || '').trim();
      const nome = (document.getElementById('acc-nome')?.value || '').trim();
      const profiles = Array.from(container.querySelectorAll('.acc-prof-chk:checked')).map(c => c.value);
      if (!mat || !nome) { MES.App.showToast('Informe matrícula e nome.', 'error'); return; }
      if (profiles.length === 0) { MES.App.showToast('Selecione pelo menos 1 perfil permitido.', 'error'); return; }
      await MES.DB.saveEmployee({ matricula: mat, nome, profiles, ativo: true });
      MES.App.showToast(`Matrícula ${mat} (${nome}) salva com sucesso!`, 'success');
      renderAccessManagement();
    });
  }

  function normalizeReprocessavelStatus(raw) {
    const val = (raw === null || raw === undefined ? '' : String(raw)).trim();
    if (!val) return 'Pendente';
    const norm = val.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (norm === 'sim' || norm === 's' || norm === 'yes' || norm === 'true' || norm === '1') {
      return 'Sim';
    }
    if (norm === 'nao' || norm === 'n' || norm === 'no' || norm === 'false' || norm === '0') {
      return 'Não';
    }
    return 'Pendente';
  }

  function renderMoldsSection() {
    const { molds } = MES.DB.getState();

    let countYes = 0;
    let countNo = 0;
    let countPending = 0;
    const galhoTypes = new Set();

    molds.forEach((m) => {
      const st = normalizeReprocessavelStatus(m.Reprocessavel);
      if (st === 'Sim') countYes++;
      else if (st === 'Não') countNo++;
      else countPending++;
      if (m.Tipo_Galho) galhoTypes.add(m.Tipo_Galho);
    });

    document.getElementById('mold-stat-total').textContent = String(molds.length);
    document.getElementById('mold-stat-yes').textContent = String(countYes);
    document.getElementById('mold-stat-no').textContent = String(countNo);
    document.getElementById('mold-stat-pending').textContent = String(countPending);

    // Update Tipo_Galho filter options preserving selection
    const galhoSelect = document.getElementById('mold-filter-galho');
    const prevGalho = filterState.moldGalho;
    const sortedGalhos = Array.from(galhoTypes).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    galhoSelect.innerHTML = `<option value="all">Todos os Tipos</option>` +
      sortedGalhos.map((g) => `<option value="${MES.escapeHtml(g)}">${MES.escapeHtml(g)}</option>`).join('');
    galhoSelect.value = sortedGalhos.includes(prevGalho) ? prevGalho : 'all';
    filterState.moldGalho = galhoSelect.value;

    const q = filterState.moldSearch.trim().toLowerCase();
    const filteredMolds = molds.filter((m) => {
      const st = normalizeReprocessavelStatus(m.Reprocessavel);
      if (filterState.moldStatus !== 'all' && st !== filterState.moldStatus) return false;
      if (filterState.moldGalho !== 'all' && (m.Tipo_Galho || '') !== filterState.moldGalho) return false;
      if (q) {
        const hay = `${m.N_PSMM} ${m.Codigo_Peca} ${m.Descricao_Molde} ${m.Codigo_Material}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const tbody = document.getElementById('molds-table-body');
    if (filteredMolds.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align:center; padding:26px; color:#64748B;">
            Nenhum molde encontrado com os filtros atuais.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filteredMolds.map((m) => {
      const st = normalizeReprocessavelStatus(m.Reprocessavel);
      let badgeHtml = '';
      if (st === 'Sim') {
        badgeHtml = `<span class="status-badge status-badge-yes">✓ Sim</span>`;
      } else if (st === 'Não') {
        badgeHtml = `<span class="status-badge status-badge-no">✕ Não Reprocessável</span>`;
      } else {
        badgeHtml = `<span class="status-badge status-badge-pending">⚠ Pendente de Análise</span>`;
      }

      const matMeta = MES.MATERIAL_MAP[m.Tipo_Galho];
      const galhoCell = matMeta
        ? `<span class="mat-pill" style="background:${matMeta.color}">${MES.escapeHtml(m.Tipo_Galho)}</span>`
        : `<strong>${MES.escapeHtml(m.Tipo_Galho || '—')}</strong>`;

      return `
        <tr>
          <td><strong>${MES.escapeHtml(m.N_PSMM)}</strong></td>
          <td><code>${MES.escapeHtml(m.Codigo_Peca)}</code></td>
          <td>${MES.escapeHtml(m.Descricao_Molde)}</td>
          <td><code>${MES.escapeHtml(m.Codigo_Material)}</code></td>
          <td>${galhoCell}</td>
          <td>${badgeHtml}</td>
        </tr>
      `;
    }).join('');
  }

  function mapMoldHeaders(headerRow) {
    const expected = ['N_PSMM', 'Codigo_Peca', 'Descricao_Molde', 'Codigo_Material', 'Tipo_Galho', 'Reprocessavel'];
    const norm = (s) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    const idxMap = {};

    headerRow.forEach((col, i) => {
      const n = norm(col);
      expected.forEach((exp) => {
        if (n === norm(exp)) idxMap[exp] = i;
      });
    });

    const missing = expected.filter((exp) => idxMap[exp] === undefined);
    return { idxMap, missing };
  }

  async function handleMoldImport(file) {
    if (!file) return;
    try {
      const matrix = await MES.ExcelUtils.parseSpreadsheetFile(file);
      if (!matrix || matrix.length < 2) {
        MES.App.showToast('Arquivo vazio ou sem linhas de dados.', 'error');
        return;
      }

      const { idxMap, missing } = mapMoldHeaders(matrix[0]);
      if (missing.length > 0) {
        MES.App.showToast(`Colunas obrigatórias ausentes: ${missing.join(', ')}`, 'error');
        return;
      }

      const imported = [];
      const seenKeys = new Set();

      for (let i = 1; i < matrix.length; i++) {
        const r = matrix[i];
        const nPsmm = String(r[idxMap.N_PSMM] || '').trim();
        if (!nPsmm) continue;

        const rawRep = String(r[idxMap.Reprocessavel] || '').trim();
        const normStatus = normalizeReprocessavelStatus(rawRep);
        const storedRep = normStatus === 'Pendente' ? '' : normStatus;

        const rec = {
          N_PSMM: nPsmm,
          Codigo_Peca: String(r[idxMap.Codigo_Peca] || '').trim(),
          Descricao_Molde: String(r[idxMap.Descricao_Molde] || '').trim(),
          Codigo_Material: String(r[idxMap.Codigo_Material] || '').trim(),
          Tipo_Galho: String(r[idxMap.Tipo_Galho] || '').trim(),
          Reprocessavel: storedRep
        };

        if (seenKeys.has(nPsmm)) {
          const existingIdx = imported.findIndex((x) => x.N_PSMM === nPsmm);
          if (existingIdx >= 0) imported[existingIdx] = rec;
        } else {
          seenKeys.add(nPsmm);
          imported.push(rec);
        }
      }

      if (imported.length === 0) {
        MES.App.showToast('Nenhum registro válido encontrado na planilha.', 'error');
        return;
      }

      await MES.DB.replaceMolds(imported);
      renderMoldsSection();
      MES.App.showToast(`Matriz de moldes atualizada com ${imported.length} registros!`, 'success');
    } catch (err) {
      MES.App.showToast(`Erro ao importar planilha: ${err.message || err}`, 'error');
    }
  }

  // =========================================================
  // TAB 2: RELATÓRIOS & EXPORTAÇÃO (DIA / SEMANA / MÊS)
  // =========================================================
  const MONTH_NAMES = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  function getWeekPeriodInfo(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const localDate = new Date(y, m - 1, d);
    const dayOfWeek = (localDate.getDay() + 6) % 7; // Seg=0 .. Dom=6
    const monday = new Date(localDate);
    monday.setDate(localDate.getDate() - dayOfWeek);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    // ISO week number
    const thu = new Date(monday);
    thu.setDate(monday.getDate() + 3);
    const isoYear = thu.getFullYear();
    const jan4 = new Date(isoYear, 0, 4);
    const jan4Dow = (jan4.getDay() + 6) % 7;
    const firstMon = new Date(jan4);
    firstMon.setDate(jan4.getDate() - jan4Dow);
    const weekNum = Math.floor((monday - firstMon) / (7 * 86400000)) + 1;

    const fmtShort = (dt) => `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const key = `${isoYear}-W${String(weekNum).padStart(2, '0')}`;
    const label = `Sem ${String(weekNum).padStart(2, '0')}/${isoYear} (${fmtShort(monday)} a ${fmtShort(sunday)})`;
    return { key, label };
  }

  function getBucketInfo(dateKey, granularity) {
    const [y, m, d] = dateKey.split('-');
    if (granularity === 'daily') {
      return { key: dateKey, label: `${d}/${m}/${y}` };
    }
    if (granularity === 'weekly') {
      return getWeekPeriodInfo(dateKey);
    }
    const monthName = MONTH_NAMES[Number(m) - 1] || m;
    return { key: `${y}-${m}`, label: `${monthName}/${y}` };
  }

  function buildConsolidatedReport(declarations, granularity) {
    const matIds = MES.MATERIALS.map((m) => m.id);
    const headers = [
      'Periodo',
      'Qtd_Lancamentos',
      ...matIds.map((id) => `${id.replace(/\s+/g, '_')}_kg`),
      'Peso_Liquido_Total_kg',
      'Registros_Com_Obs'
    ];

    const buckets = {};
    declarations.forEach((d) => {
      const dateKey = d.dateKey || MES.toLocalDateKey(d.createdAt);
      const { key, label } = getBucketInfo(dateKey, granularity);
      if (!buckets[key]) {
        buckets[key] = {
          key,
          label,
          count: 0,
          byMat: Object.fromEntries(matIds.map((id) => [id, 0])),
          totalKg: 0,
          obsCount: 0
        };
      }
      const b = buckets[key];
      const kg = Number(d.netKg) || 0;
      b.count += 1;
      if (b.byMat[d.material] !== undefined) b.byMat[d.material] += kg;
      b.totalKg += kg;
      if (d.observation && d.observation.trim()) b.obsCount += 1;
    });

    const sorted = Object.values(buckets).sort((a, b) => a.key.localeCompare(b.key));
    const grandByMat = Object.fromEntries(matIds.map((id) => [id, 0]));
    let grandCount = 0;
    let grandKg = 0;
    let grandObs = 0;

    const rows = sorted.map((b) => {
      grandCount += b.count;
      grandKg += b.totalKg;
      grandObs += b.obsCount;
      matIds.forEach((id) => { grandByMat[id] += b.byMat[id]; });

      return [
        b.label,
        b.count,
        ...matIds.map((id) => Number(b.byMat[id].toFixed(2))),
        Number(b.totalKg.toFixed(2)),
        b.obsCount
      ];
    });

    if (rows.length > 0) {
      rows.push([
        'TOTAL GERAL',
        grandCount,
        ...matIds.map((id) => Number(grandByMat[id].toFixed(2))),
        Number(grandKg.toFixed(2)),
        grandObs
      ]);
    }

    return {
      headers,
      rows,
      periodCount: sorted.length,
      totalCount: grandCount,
      totalKg: grandKg
    };
  }

  function buildDetailedReport(declarations) {
    const headers = [
      'Data_Hora',
      'Turno',
      'Material',
      'Peso_Bruto_kg',
      'Tara_kg',
      'Peso_Liquido_kg',
      'Observacao'
    ];
    let totalKg = 0;

    const rows = declarations.map((d) => {
      const dt = new Date(d.createdAt);
      const dtStr = `${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
      const netKg = Number(d.netKg) || 0;
      totalKg += netKg;
      return [
        dtStr,
        d.shift,
        d.material,
        Number(Number(d.grossKg).toFixed(2)),
        Number(Number(d.tareKg).toFixed(2)),
        Number(netKg.toFixed(2)),
        d.observation || ''
      ];
    });

    return {
      headers,
      rows,
      periodCount: rows.length,
      totalCount: rows.length,
      totalKg
    };
  }

  function getReportDataset(granularityOverride) {
    const declarations = filterDeclarationsByParams(reportState);
    const view = granularityOverride || reportState.view;
    if (view === 'detailed') {
      return buildDetailedReport(declarations);
    }
    return buildConsolidatedReport(declarations, view);
  }

  function renderReportsTab() {
    const data = getReportDataset();
    const viewLabels = {
      daily: 'Dias no Relatório',
      weekly: 'Semanas no Relatório',
      monthly: 'Meses no Relatório',
      detailed: 'Linhas Detalhadas'
    };
    const subtitleLabels = {
      daily: 'Consolidado por Dia (soma de kg por material e peso líquido total)',
      weekly: 'Consolidado por Semana (soma semanal por material e peso líquido)',
      monthly: 'Consolidado por Mês (soma mensal por material e peso líquido)',
      detailed: 'Registros analíticos individuais (com Bruto, Tara, Líquido e Observação)'
    };

    const { qualityLots = [] } = MES.DB.getState();
    const approvedBagsCount = qualityLots.filter(l => l.status === 'Aprovado' || l.status === 'Aprovado com Restrição').length;

    document.getElementById('rep-stat-rows-label').textContent = viewLabels[reportState.view] || 'Linhas';
    document.getElementById('rep-stat-rows').textContent = String(data.periodCount);
    document.getElementById('rep-stat-count').textContent = String(data.totalCount);
    document.getElementById('rep-stat-kg').textContent = `${MES.formatKg(data.totalKg)} kg`;
    const repBagsEl = document.getElementById('rep-stat-bags');
    if (repBagsEl) repBagsEl.textContent = String(approvedBagsCount);
    document.getElementById('rep-preview-subtitle').textContent = subtitleLabels[reportState.view] || '';

    const thead = document.getElementById('rep-preview-head');
    const tbody = document.getElementById('rep-preview-body');

    const isDetailed = reportState.view === 'detailed';
    const numericStartIdx = isDetailed ? 3 : 1;
    const numericEndIdx = isDetailed ? 5 : data.headers.length - 1;

    thead.innerHTML = `<tr>${data.headers.map((h, i) => {
      const isNum = i >= numericStartIdx && i <= numericEndIdx;
      return `<th class="${isNum ? 'num-col' : ''}">${MES.escapeHtml(h.replace(/_/g, ' '))}</th>`;
    }).join('')}</tr>`;

    if (data.rows.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="${data.headers.length}" style="text-align:center; padding:28px; color:#64748B;">
            Nenhum registro encontrado para os filtros selecionados.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = data.rows.map((row) => {
      const isTotal = !isDetailed && row[0] === 'TOTAL GERAL';
      const cells = row.map((val, i) => {
        if (i === 0) return `<td><strong>${MES.escapeHtml(val)}</strong></td>`;
        if (isDetailed && i >= 3 && i <= 5) return `<td class="num-col">${MES.formatKg(val)} kg</td>`;
        if (!isDetailed && i >= 2 && i < data.headers.length - 1) return `<td class="num-col">${MES.formatKg(val)}</td>`;
        if (!isDetailed && (i === 1 || i === data.headers.length - 1)) return `<td class="num-col">${val}</td>`;
        return `<td>${MES.escapeHtml(val || '—')}</td>`;
      }).join('');
      return `<tr class="${isTotal ? 'total-row' : ''}">${cells}</tr>`;
    }).join('');
  }

  function init() {
    // Populate Material Filters (Dashboard + Reports)
    const matSelect = document.getElementById('filter-material');
    const repMatSelect = document.getElementById('rep-filter-material');
    MES.MATERIALS.forEach((m) => {
      [matSelect, repMatSelect].forEach((sel) => {
        if (!sel) return;
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.name;
        sel.appendChild(opt);
      });
    });

    // Default custom dates
    const todayKey = MES.toLocalDateKey(new Date());
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 6);
    filterState.dateStart = MES.toLocalDateKey(weekAgo);
    filterState.dateEnd = todayKey;
    document.getElementById('filter-date-start').value = filterState.dateStart;
    document.getElementById('filter-date-end').value = filterState.dateEnd;

    const monthAgo = new Date();
    monthAgo.setDate(monthAgo.getDate() - 29);
    reportState.dateStart = MES.toLocalDateKey(monthAgo);
    reportState.dateEnd = todayKey;
    document.getElementById('rep-filter-date-start').value = reportState.dateStart;
    document.getElementById('rep-filter-date-end').value = reportState.dateEnd;

    // Supervisor Tabs
    document.querySelectorAll('[data-sup-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        const target = tabBtn.getAttribute('data-sup-tab');
        document.querySelectorAll('[data-sup-tab]').forEach((b) => {
          const active = b.getAttribute('data-sup-tab') === target;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        document.getElementById('sup-tab-dashboard').hidden = target !== 'dashboard';
        document.getElementById('sup-tab-reports').hidden = target !== 'reports';
        document.getElementById('sup-tab-params').hidden = target !== 'params';
        document.getElementById('sup-tab-trace').hidden = target !== 'trace';
        if (target === 'dashboard') renderDashboard();
        if (target === 'reports') renderReportsTab();
        if (target === 'params') {
          renderAccessManagement();
          renderMoldsSection();
        }
        if (target === 'trace') renderTraceabilityTab();
      });
    });

    // Reports Filters & Granularity
    document.getElementById('rep-filter-period').addEventListener('change', (ev) => {
      reportState.period = ev.target.value;
      document.getElementById('rep-filter-custom-dates').hidden = reportState.period !== 'custom';
      renderReportsTab();
    });
    document.getElementById('rep-filter-date-start').addEventListener('change', (ev) => {
      reportState.dateStart = ev.target.value;
      renderReportsTab();
    });
    document.getElementById('rep-filter-date-end').addEventListener('change', (ev) => {
      reportState.dateEnd = ev.target.value;
      renderReportsTab();
    });
    document.getElementById('rep-filter-shift').addEventListener('change', (ev) => {
      reportState.shift = ev.target.value;
      renderReportsTab();
    });
    document.getElementById('rep-filter-material').addEventListener('change', (ev) => {
      reportState.material = ev.target.value;
      renderReportsTab();
    });
    document.getElementById('rep-filter-only-obs').addEventListener('change', (ev) => {
      reportState.onlyObs = ev.target.checked;
      renderReportsTab();
    });

    document.querySelectorAll('[data-rep-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        reportState.view = btn.getAttribute('data-rep-view');
        document.querySelectorAll('[data-rep-view]').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-rep-view') === reportState.view);
        });
        renderReportsTab();
      });
    });

    document.getElementById('btn-rep-export-csv').addEventListener('click', () => {
      const { headers, rows } = getReportDataset();
      const suffixMap = { daily: 'por-dia', weekly: 'por-semana', monthly: 'por-mes', detailed: 'detalhado' };
      MES.ExcelUtils.exportCsv(
        `mes-galhos-${suffixMap[reportState.view]}-${MES.toLocalDateKey(new Date())}.csv`,
        headers,
        rows
      );
      MES.App.showToast('Planilha CSV exportada com sucesso!', 'success');
    });

    document.getElementById('btn-rep-export-xlsx').addEventListener('click', () => {
      const { headers, rows } = getReportDataset();
      const sheetNames = { daily: 'Por_Dia', weekly: 'Por_Semana', monthly: 'Por_Mes', detailed: 'Detalhado' };
      const suffixMap = { daily: 'por-dia', weekly: 'por-semana', monthly: 'por-mes', detailed: 'detalhado' };
      MES.ExcelUtils.exportXlsx(
        `mes-galhos-${suffixMap[reportState.view]}-${MES.toLocalDateKey(new Date())}.xlsx`,
        sheetNames[reportState.view] || 'Relatorio',
        headers,
        rows
      );
      MES.App.showToast('Planilha Excel (.xlsx) exportada com sucesso!', 'success');
    });

    document.getElementById('btn-rep-export-workbook').addEventListener('click', () => {
      const daily = getReportDataset('daily');
      const weekly = getReportDataset('weekly');
      const monthly = getReportDataset('monthly');
      const detailed = getReportDataset('detailed');
      MES.ExcelUtils.exportMultiSheetXlsx(
        `mes-galhos-relatorio-completo-${MES.toLocalDateKey(new Date())}.xlsx`,
        [
          { name: 'Por_Dia', headers: daily.headers, rows: daily.rows },
          { name: 'Por_Semana', headers: weekly.headers, rows: weekly.rows },
          { name: 'Por_Mes', headers: monthly.headers, rows: monthly.rows },
          { name: 'Lancamentos_Detalhados', headers: detailed.headers, rows: detailed.rows }
        ]
      );
      MES.App.showToast('Pacote Excel completo (4 abas: Dia, Semana, Mês e Detalhado) exportado!', 'success');
    });

    // Global Filters
    document.getElementById('filter-period').addEventListener('change', (ev) => {
      filterState.period = ev.target.value;
      document.getElementById('filter-custom-dates').hidden = filterState.period !== 'custom';
      renderDashboard();
    });

    document.getElementById('filter-date-start').addEventListener('change', (ev) => {
      filterState.dateStart = ev.target.value;
      renderDashboard();
    });

    document.getElementById('filter-date-end').addEventListener('change', (ev) => {
      filterState.dateEnd = ev.target.value;
      renderDashboard();
    });

    document.getElementById('filter-shift').addEventListener('change', (ev) => {
      filterState.shift = ev.target.value;
      renderDashboard();
    });

    document.getElementById('filter-material').addEventListener('change', (ev) => {
      filterState.material = ev.target.value;
      renderDashboard();
    });

    document.getElementById('filter-only-obs').addEventListener('change', (ev) => {
      filterState.onlyObs = ev.target.checked;
      renderDashboard();
    });

    document.getElementById('history-search').addEventListener('input', (ev) => {
      filterState.historySearch = ev.target.value;
      renderHistoryTable(getFilteredDeclarations());
    });

    // Export History CSV / XLSX
    document.getElementById('btn-export-csv').addEventListener('click', () => {
      const { headers, rows } = buildExportData();
      MES.ExcelUtils.exportCsv(`mes-galhos-historico-${MES.toLocalDateKey(new Date())}.csv`, headers, rows);
      MES.App.showToast(`Arquivo CSV exportado (${rows.length} registros).`, 'success');
    });

    document.getElementById('btn-export-xlsx').addEventListener('click', () => {
      const { headers, rows } = buildExportData();
      MES.ExcelUtils.exportXlsx(
        `mes-galhos-historico-${MES.toLocalDateKey(new Date())}.xlsx`,
        'Historico_Galhos',
        headers,
        rows
      );
      MES.App.showToast(`Planilha Excel (.xlsx) exportada (${rows.length} registros).`, 'success');
    });

    // Access management replaces old costs table listeners

    // Molds Template Download & Import
    const moldHeaders = ['N_PSMM', 'Codigo_Peca', 'Descricao_Molde', 'Codigo_Material', 'Tipo_Galho', 'Reprocessavel'];
    document.getElementById('btn-download-mold-template-csv').addEventListener('click', () => {
      const { molds } = MES.DB.getState();
      const sampleRows = (molds.length ? molds : MES.DEFAULT_MOLDS).map((m) => [
        m.N_PSMM, m.Codigo_Peca, m.Descricao_Molde, m.Codigo_Material, m.Tipo_Galho, m.Reprocessavel || ''
      ]);
      MES.ExcelUtils.exportCsv('modelo-matriz-moldes.csv', moldHeaders, sampleRows);
      MES.App.showToast('Modelo padrão (.csv) baixado!', 'success');
    });

    document.getElementById('btn-download-mold-template-xlsx').addEventListener('click', () => {
      const { molds } = MES.DB.getState();
      const sampleRows = (molds.length ? molds : MES.DEFAULT_MOLDS).map((m) => [
        m.N_PSMM, m.Codigo_Peca, m.Descricao_Molde, m.Codigo_Material, m.Tipo_Galho, m.Reprocessavel || ''
      ]);
      MES.ExcelUtils.exportXlsx('modelo-matriz-moldes.xlsx', 'Matriz_Moldes', moldHeaders, sampleRows);
      MES.App.showToast('Modelo padrão (.xlsx) baixado!', 'success');
    });

    document.getElementById('input-import-molds').addEventListener('change', async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (file) {
        await handleMoldImport(file);
        ev.target.value = '';
      }
    });

    // Molds Search & Filters
    document.getElementById('mold-search').addEventListener('input', (ev) => {
      filterState.moldSearch = ev.target.value;
      renderMoldsSection();
    });

    document.getElementById('mold-filter-galho').addEventListener('change', (ev) => {
      filterState.moldGalho = ev.target.value;
      renderMoldsSection();
    });

    document.getElementById('mold-filter-status').addEventListener('change', (ev) => {
      filterState.moldStatus = ev.target.value;
      renderMoldsSection();
    });

    // Reset demo data
    document.getElementById('btn-reset-demo').addEventListener('click', async () => {
      await MES.DB.resetDemoData();
      refresh();
      MES.App.showToast('Dados de demonstração restaurados (últimos 7 dias + 12 moldes).', 'success');
    });
  }

  // ── Rastreabilidade & Relatório Gerencial de Bags ─────────────────────────
  const traceFilterState = { month: 'all', material: 'all' };

  function renderTraceabilityTab() {
    const state = MES.DB.getState();
    const qualityLots = state.qualityLots || [];
    const logistics = state.logistics || [];
    const shipments = state.logisticsShipments || [];
    const dosings = state.morettoDosings || [];

    // KPIs de Bags
    const totalBags = qualityLots.length;
    const approvedBags = qualityLots.filter(l => l.status === 'Aprovado' || l.status === 'Aprovado com Restrição').length;
    const rejectedBags = qualityLots.filter(l => l.status === 'Reprovado').length;
    const blockedBags = qualityLots.filter(l => l.status === 'Bloqueado').length;
    const totalKgColetado = (state.declarations || []).reduce((s, d) => s + (Number(d.netKg) || 0), 0);

    // Meses disponíveis nos lotes
    const monthSet = new Set();
    qualityLots.forEach(l => {
      const key = (l.dateKey || MES.toLocalDateKey(l.createdAt)).slice(0, 7);
      if (key) monthSet.add(key);
    });
    const monthsList = Array.from(monthSet).sort().reverse();

    // Filtrar Tabela Gerencial de Bags
    const filteredBags = qualityLots.filter(l => {
      const ym = (l.dateKey || MES.toLocalDateKey(l.createdAt)).slice(0, 7);
      if (traceFilterState.month !== 'all' && ym !== traceFilterState.month) return false;
      if (traceFilterState.material !== 'all' && l.material !== traceFilterState.material) return false;
      return true;
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const container = document.getElementById('sup-tab-trace');
    if (!container) return;

    container.innerHTML = `
      <!-- KPIs Principais (Coleta kg + Contagem de Bags) -->
      <div class="kpi-grid kpi-grid-5" style="margin-bottom:24px">
        <article class="kpi-card kpi-primary">
          <div class="kpi-head"><span class="kpi-label">Total Material Coletado</span><span class="kpi-badge-red">COLETA</span></div>
          <div class="kpi-value">${MES.formatKg(totalKgColetado)} kg</div>
          <div class="kpi-foot">${(state.declarations || []).length} pesagem(ns) totais</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-head"><span class="kpi-label">Total de Bags</span><span class="kpi-badge-neutral">BAGS</span></div>
          <div class="kpi-value">${totalBags}</div>
          <div class="kpi-foot">Registrados na Qualidade</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-head"><span class="kpi-label">Bags Aprovados</span><span class="kpi-badge-green">LIBERADOS</span></div>
          <div class="kpi-value" style="color:#166534">${approvedBags}</div>
          <div class="kpi-foot">Aprovados / com restrição</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-head"><span class="kpi-label">Bags Reprovados</span><span class="kpi-badge-red">REPROVADO</span></div>
          <div class="kpi-value" style="color:#DC2626">${rejectedBags}</div>
          <div class="kpi-foot">Retidos / descarte</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-head"><span class="kpi-label">Bags Bloqueados</span><span class="kpi-badge-neutral">QUARE.</span></div>
          <div class="kpi-value" style="color:#D97706">${blockedBags}</div>
          <div class="kpi-foot">Em contenção / análise</div>
        </article>
      </div>

      <!-- TABELA GERENCIAL DE RELATÓRIOS DE BAGS -->
      <article class="card" style="margin-bottom:24px">
        <div class="card-header-flex" style="margin-bottom:14px">
          <div>
            <h3>Tabela Gerencial de Relatórios de Bags</h3>
            <p>Acompanhamento consolidado de relatórios, status e ações de contenção</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-export-bags-report-xlsx">
            ⬇ Exportar Tabela para Excel
          </button>
        </div>

        <div class="molds-filter-bar" style="margin-bottom:14px">
          <div class="filter-group">
            <label for="trace-filter-month">Mês / Período</label>
            <select id="trace-filter-month" class="form-control">
              <option value="all">Todos os Meses</option>
              ${monthsList.map(ym => {
                const [y, m] = ym.split('-');
                const mName = MONTH_NAMES[Number(m) - 1] || m;
                return `<option value="${ym}" ${traceFilterState.month === ym ? 'selected' : ''}>${mName}/${y}</option>`;
              }).join('')}
            </select>
          </div>
          <div class="filter-group">
            <label for="trace-filter-material">Tipo de Material</label>
            <select id="trace-filter-material" class="form-control">
              <option value="all">Todos os Materiais</option>
              ${MES.MATERIALS.map(m => `<option value="${MES.escapeHtml(m.id)}" ${traceFilterState.material === m.id ? 'selected' : ''}>${MES.escapeHtml(m.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Nº de Relatório</th>
                <th>PN Material</th>
                <th class="num-col">Peso da Bag (kg)</th>
                <th>Tipo do TD</th>
                <th>Lote do Material</th>
                <th>Mês</th>
                <th>Status</th>
                <th>Ação de Contenção</th>
              </tr>
            </thead>
            <tbody>
              ${filteredBags.length === 0
                ? '<tr><td colspan="8" class="empty-td">Nenhum relatório de bag encontrado para os filtros.</td></tr>'
                : filteredBags.map(l => {
                    const ym = (l.dateKey || MES.toLocalDateKey(l.createdAt)).slice(0, 7);
                    const [y, m] = ym.split('-');
                    const mesLabel = `${MONTH_NAMES[Number(m) - 1] || m}/${y}`;
                    const bc = l.status === 'Aprovado' ? 'badge-approved'
                      : l.status === 'Aprovado com Restrição' ? 'badge-restricted'
                      : l.status === 'Bloqueado' ? 'badge-blocked'
                      : 'badge-rejected';
                    return `<tr>
                      <td><strong><code>${MES.escapeHtml(l.relatorioNum || l.id)}</code></strong></td>
                      <td><code>${MES.escapeHtml(l.pnMaterial || '—')}</code></td>
                      <td class="num-col">${MES.formatKg(l.pesoBag)} kg</td>
                      <td>${MES.escapeHtml(l.material)}</td>
                      <td>${MES.escapeHtml(l.loteMaterial || l.id)}</td>
                      <td>${MES.escapeHtml(mesLabel)}</td>
                      <td><span class="lot-status-badge ${bc}">${MES.escapeHtml(l.status)}</span></td>
                      <td>${MES.escapeHtml(l.acaoContencao || '—')}</td>
                    </tr>`;
                  }).join('')
              }
            </tbody>
          </table>
        </div>
      </article>

      <!-- Sub-abas de Rastreabilidade Detalhada -->
      <div class="trace-sub-tabs">
        <button type="button" class="trace-sub-tab active" data-trace-tab="quality">Qualidade (Ensaios)</button>
        <button type="button" class="trace-sub-tab" data-trace-tab="logistics">Logística (Recebimentos &amp; Envios)</button>
        <button type="button" class="trace-sub-tab" data-trace-tab="moretto">Moretto (Dosagens por Tempo)</button>
      </div>

      <!-- Painel Qualidade -->
      <div id="trace-panel-quality" class="trace-panel">
        <div class="card-header-flex" style="margin-bottom:12px">
          <div><h3>Ensaios Laboratoriais (Qualidade)</h3></div>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-primary btn-sm" id="btn-trace-qual-xlsx">⬇ Exportar Excel</button>
          </div>
        </div>
        <div class="table-responsive">
          <table class="data-table">
            <thead><tr>
              <th>Nº Relatório</th><th>PN Material</th><th>Tipo TD</th><th>Lote</th>
              <th class="num-col">Peso (kg)</th><th class="num-col">Talco (%)</th><th class="num-col">MFI</th><th class="num-col">Umidade (%)</th>
              <th>Status</th><th>Inspetor</th>
            </tr></thead>
            <tbody>
              ${qualityLots.length === 0 ? '<tr><td colspan="10" class="empty-td">Nenhum lote registrado.</td></tr>'
                : qualityLots.slice().sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt)).map(l => {
                    const bc = l.status === 'Aprovado' ? 'badge-approved' : l.status === 'Aprovado com Restrição' ? 'badge-restricted' : l.status === 'Bloqueado' ? 'badge-blocked' : 'badge-rejected';
                    return `<tr>
                      <td><code>${MES.escapeHtml(l.relatorioNum || l.id)}</code></td>
                      <td><code>${MES.escapeHtml(l.pnMaterial || '—')}</code></td>
                      <td>${MES.escapeHtml(l.material)}</td>
                      <td>${MES.escapeHtml(l.loteMaterial || l.id)}</td>
                      <td class="num-col">${MES.formatKg(l.pesoBag)}</td>
                      <td class="num-col">${l.talco ?? '—'}%</td>
                      <td class="num-col">${l.mfi ?? '—'}</td>
                      <td class="num-col">${l.umidade !== null && l.umidade !== undefined ? l.umidade + '%' : '—'}</td>
                      <td><span class="lot-status-badge ${bc}">${MES.escapeHtml(l.status)}</span></td>
                      <td>${MES.escapeHtml(l.inspetor)}</td>
                    </tr>`;
                  }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Painel Logística -->
      <div id="trace-panel-logistics" class="trace-panel" hidden>
        <div class="card-header-flex" style="margin-bottom:12px">
          <div><h3>Movimentações da Logística (Estoque e Envios)</h3></div>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-primary btn-sm" id="btn-trace-log-xlsx">⬇ Exportar Excel</button>
          </div>
        </div>
        <div class="table-responsive">
          <table class="data-table">
            <thead><tr>
              <th>PN Material</th><th>Descrição</th><th>Lote</th>
              <th class="num-col">Quantidade (kg)</th><th>Localização Atual</th><th>Status</th><th>Data Recebimento</th>
            </tr></thead>
            <tbody>
              ${logistics.length === 0 ? '<tr><td colspan="7" class="empty-td">Nenhum registro de logística.</td></tr>'
                : logistics.slice().sort((a,b) => new Date(b.endereçadoEm) - new Date(a.endereçadoEm)).map(e => {
                    const bc = e.status === 'Disponível em Estoque' ? 'badge-approved' : e.status.includes('Aguardando') ? 'badge-restricted' : 'badge-consumed';
                    const d = new Date(e.endereçadoEm);
                    return `<tr>
                      <td><code>${MES.escapeHtml(e.pnMaterial || '—')}</code></td>
                      <td>${MES.escapeHtml(e.descricaoMaterial || e.material)}</td>
                      <td><strong>${MES.escapeHtml(e.loteMaterial || e.lotId)}</strong></td>
                      <td class="td-num">${MES.formatKg(e.pesoInicialKg)}</td>
                      <td><span class="location-tag">${MES.escapeHtml(e.localizacao)}</span></td>
                      <td><span class="lot-status-badge ${bc}">${MES.escapeHtml(e.status)}</span></td>
                      <td>${d.toLocaleDateString('pt-BR')}</td>
                    </tr>`;
                  }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Painel Moretto -->
      <div id="trace-panel-moretto" class="trace-panel" hidden>
        <div class="card-header-flex" style="margin-bottom:12px">
          <div><h3>Histórico de Dosagens por Tempo (Moretto)</h3></div>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-primary btn-sm" id="btn-trace-mor-xlsx">⬇ Exportar Excel</button>
          </div>
        </div>
        <div class="table-responsive">
          <table class="data-table">
            <thead><tr>
              <th>Data/Hora</th><th>Turno</th><th>Injetora</th><th>Big Silo (Virgem)</th><th>Silo Moretto (Reproc.)</th>
              <th class="num-col">Virgem (s)</th><th class="num-col">% Reproc.</th><th class="num-col">Reproc. (s)</th>
            </tr></thead>
            <tbody>
              ${dosings.length === 0 ? '<tr><td colspan="8" class="empty-td">Nenhuma dosagem registrada.</td></tr>'
                : dosings.slice().sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt)).map(d => {
                    const dt = new Date(d.createdAt);
                    return `<tr>
                      <td>${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</td>
                      <td>${MES.escapeHtml(d.turno)}</td>
                      <td><strong>${MES.escapeHtml(d.injetora)}</strong></td>
                      <td>${MES.escapeHtml(d.bigSilo)} (<code>${MES.escapeHtml(d.codVirgem)}</code>)</td>
                      <td>${MES.escapeHtml(d.siloMoretto)} (<code>${MES.escapeHtml(d.codReprocessado)}</code>)</td>
                      <td class="td-num">${Number(d.tempoVirgemSeg).toFixed(2)} s</td>
                      <td class="td-num">${d.pctReprocessado}%</td>
                      <td class="td-num">${Number(d.tempoReprocessadoSeg).toFixed(2)} s</td>
                    </tr>`;
                  }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Filtros da Tabela Gerencial de Bags
    container.querySelector('#trace-filter-month')?.addEventListener('change', (ev) => {
      traceFilterState.month = ev.target.value;
      renderTraceabilityTab();
    });
    container.querySelector('#trace-filter-material')?.addEventListener('change', (ev) => {
      traceFilterState.material = ev.target.value;
      renderTraceabilityTab();
    });

    // Exportar Tabela Gerencial de Bags para Excel
    container.querySelector('#btn-export-bags-report-xlsx')?.addEventListener('click', () => {
      const hdrs = ['Nº de Relatório', 'PN Material', 'Peso da Bag (kg)', 'Tipo do TD', 'Lote do Material', 'Mês', 'Status', 'Ação de Contenção'];
      const rows = filteredBags.map(l => {
        const ym = (l.dateKey || MES.toLocalDateKey(l.createdAt)).slice(0, 7);
        const [y, m] = ym.split('-');
        return [
          l.relatorioNum || l.id,
          l.pnMaterial || '',
          l.pesoBag,
          l.material,
          l.loteMaterial || l.id,
          `${MONTH_NAMES[Number(m) - 1] || m}/${y}`,
          l.status,
          l.acaoContencao || ''
        ];
      });
      MES.ExcelUtils.exportXlsx(`relatorio-gerencial-bags-${MES.toLocalDateKey(new Date())}.xlsx`, 'Relatorio_Bags', hdrs, rows);
      MES.App.showToast('Tabela Gerencial de Bags exportada para Excel!', 'success');
    });

    // Listeners sub-tabs
    container.querySelectorAll('.trace-sub-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const tgt = btn.getAttribute('data-trace-tab');
        container.querySelectorAll('.trace-sub-tab').forEach(b => b.classList.toggle('active', b === btn));
        container.querySelectorAll('.trace-panel').forEach(p => { p.hidden = p.id !== `trace-panel-${tgt}`; });
      });
    });

    // Export Qualidade
    const qHdrs = ['Nº Relatório','PN Material','Tipo TD','Lote','Peso (kg)','Talco (%)','MFI','Umidade (%)','Status','Inspetor'];
    const qRows = qualityLots.map(l => [l.relatorioNum||l.id, l.pnMaterial||'', l.material, l.loteMaterial||'', l.pesoBag, l.talco??'', l.mfi??'', l.umidade??'', l.status, l.inspetor]);
    container.querySelector('#btn-trace-qual-xlsx')?.addEventListener('click', () => { MES.ExcelUtils.exportXlsx(`rastreab-qualidade-${MES.toLocalDateKey(new Date())}.xlsx`, 'Qualidade_QA', qHdrs, qRows); MES.App.showToast('Excel exportado.', 'success'); });

    // Export Logística
    const lHdrs = ['PN Material','Descrição','Lote','Quantidade (kg)','Localização Atual','Status','Data Recebimento'];
    const lRows = logistics.map(e => [e.pnMaterial||'', e.descricaoMaterial||e.material, e.loteMaterial||e.lotId, e.pesoInicialKg, e.localizacao, e.status, new Date(e.endereçadoEm).toLocaleDateString('pt-BR')]);
    container.querySelector('#btn-trace-log-xlsx')?.addEventListener('click', () => { MES.ExcelUtils.exportXlsx(`rastreab-logistica-${MES.toLocalDateKey(new Date())}.xlsx`, 'Logistica_Estoque', lHdrs, lRows); MES.App.showToast('Excel exportado.', 'success'); });

    // Export Moretto
    const mHdrs = ['Data/Hora','Turno','Injetora','Big Silo','PN Virgem','Silo Moretto','PN Reprocessado','Tempo Virgem (s)','% Reproc.','Tempo Reproc. (s)'];
    const mRows = dosings.map(d => [new Date(d.createdAt).toLocaleString('pt-BR'), d.turno, d.injetora, d.bigSilo, d.codVirgem, d.siloMoretto, d.codReprocessado, d.tempoVirgemSeg, d.pctReprocessado, d.tempoReprocessadoSeg]);
    container.querySelector('#btn-trace-mor-xlsx')?.addEventListener('click', () => { MES.ExcelUtils.exportXlsx(`rastreab-moretto-${MES.toLocalDateKey(new Date())}.xlsx`, 'Moretto_Dosagens', mHdrs, mRows); MES.App.showToast('Excel exportado.', 'success'); });
  }

  async function _deleteEmployee(matricula) {
    await MES.DB.deleteEmployee(matricula);
    renderAccessManagement();
    MES.App.showToast(`Matrícula ${matricula} removida.`, 'success');
  }

  function refresh() {
    renderDashboard();
    renderReportsTab();
    renderAccessManagement();
    renderMoldsSection();
  }

  MES.Supervisor = { init, refresh, _deleteEmployee };
})(window);
