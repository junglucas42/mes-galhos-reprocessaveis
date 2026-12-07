(function (global) {
  'use strict';

  const MES = (global.MES = global.MES || {});

  const formState = {
    relatorioNum: '',
    pnMaterial: '',
    descricaoMaterial: '',
    material: null,
    loteMaterial: '',
    pesoBag: '',
    dataRegistro: MES.toLocalDateKey(new Date()),
    talco: '',
    mfi: '',
    umidade: '',
    inspetor: '',
    observacoes: '',
    acaoContencao: ''
  };

  let filterStatus = 'all';

  function getNextRelatorioNum() {
    const year = new Date().getFullYear();
    const lots = MES.DB.getState().qualityLots || [];
    const count = lots.filter(l => (l.relatorioNum || '').startsWith(`REL-${year}-`)).length;
    return `REL-${year}-${String(count + 1).padStart(3, '0')}`;
  }

  function evalParam(valRaw, min, max) {
    if (valRaw === '' || valRaw === null || valRaw === undefined) return 'neutral';
    const num = parseFloat(valRaw);
    if (isNaN(num)) return 'neutral';
    return (num >= min && num <= max) ? 'ok' : 'fail';
  }

  function render() {
    const view = document.getElementById('view-quality');
    if (!view) return;

    const state = MES.DB.getState();
    const lots = state.qualityLots || [];
    const logistics = state.logistics || [];
    const deliveredLotIds = new Set(logistics.map(l => l.lotId));

    const totalBags = lots.length;
    const approvedBags = lots.filter(l => l.status === 'Aprovado' || l.status === 'Aprovado com Restrição').length;
    const deliveredBags = lots.filter(l => deliveredLotIds.has(l.id)).length;
    const rejectedBags = lots.filter(l => l.status === 'Reprovado').length;
    const blockedBags = lots.filter(l => l.status === 'Bloqueado').length;

    if (!formState.relatorioNum) formState.relatorioNum = getNextRelatorioNum();
    const user = MES.App && MES.App.getCurrentUser ? MES.App.getCurrentUser() : null;
    if (!formState.inspetor && user) formState.inspetor = user.nome;

    const tol = formState.material ? MES.QUALITY_TOLERANCES[formState.material] : null;

    view.innerHTML = `
      <!-- 5 KPIs no Topo -->
      <div class="kpi-grid kpi-grid-5" style="margin-bottom:20px">
        <article class="kpi-card">
          <div class="kpi-head"><span class="kpi-label">Total de Bags</span><span class="kpi-badge-neutral">TOTAL</span></div>
          <div class="kpi-value">${totalBags}</div>
          <div class="kpi-foot">Lotes inspecionados</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-head"><span class="kpi-label">Bags Aprovados</span><span class="kpi-badge-green">LIBERADOS</span></div>
          <div class="kpi-value" style="color:#166534">${approvedBags}</div>
          <div class="kpi-foot">Aprovados / com restrição</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-head"><span class="kpi-label">Entregues (Logística)</span><span class="kpi-badge-neutral">ARMAZÉM</span></div>
          <div class="kpi-value" style="color:#1D4ED8">${deliveredBags}</div>
          <div class="kpi-foot">Recebidos pela Logística</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-head"><span class="kpi-label">Reprovados</span><span class="kpi-badge-red">REPROVADO</span></div>
          <div class="kpi-value" style="color:#DC2626">${rejectedBags}</div>
          <div class="kpi-foot">Retidos / descarte</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-head"><span class="kpi-label">Bloqueados</span><span class="kpi-badge-neutral">QUARE.</span></div>
          <div class="kpi-value" style="color:#D97706">${blockedBags}</div>
          <div class="kpi-foot">Em contenção / análise</div>
        </article>
      </div>

      <div class="module-layout">
        <!-- Formulário de Cadastro de Lote & Etiqueta + Ensaios -->
        <div class="module-col-left">
          <article class="panel" aria-label="Cadastro de Lote e Inspeção Técnica">
            <div class="panel-header-row">
              <div>
                <h2 class="panel-title">
                  <span class="panel-title-dot quality-dot"></span>
                  Cadastro de Lote, Etiqueta &amp; Ensaios
                </h2>
                <p class="panel-subtitle">Preencha os dados da etiqueta para a Logística e os ensaios laboratoriais</p>
              </div>
            </div>

            <!-- Material / TD (8 opções) -->
            <div class="form-section">
              <label class="form-label-lg">Tipo de Material / TD <span class="required">*</span></label>
              <div class="material-btn-grid" id="quality-material-grid">
                ${MES.MATERIALS.map(m => `
                  <button type="button"
                    class="material-btn${formState.material === m.id ? ' active' : ''}"
                    data-mat="${MES.escapeHtml(m.id)}"
                    style="--mat-color: ${m.color}"
                    onclick="MES.Quality._selectMaterial('${MES.escapeHtml(m.id)}')">
                    <span class="mat-btn-tag">${MES.escapeHtml(m.tag)}</span>
                    <span class="mat-btn-name">${MES.escapeHtml(m.name)}</span>
                  </button>`).join('')}
              </div>
            </div>

            <!-- Dados de Identificação / Etiqueta -->
            <div class="form-section">
              <label class="form-label-lg">Identificação do Big Bag (Etiqueta Logística)</label>
              <div class="form-row-3col">
                <div class="form-group">
                  <label class="form-label" for="q-relatorio">Nº de Relatório <span class="required">*</span></label>
                  <input type="text" id="q-relatorio" class="form-control"
                    placeholder="REL-2026-001" value="${MES.escapeHtml(formState.relatorioNum)}"
                    oninput="MES.Quality._setField('relatorioNum', this.value)">
                </div>
                <div class="form-group">
                  <label class="form-label" for="q-pn">Part Number (PN Material) <span class="required">*</span></label>
                  <input type="text" id="q-pn" class="form-control"
                    placeholder="ex: 1011001R" value="${MES.escapeHtml(formState.pnMaterial)}"
                    oninput="MES.Quality._setField('pnMaterial', this.value)">
                </div>
                <div class="form-group">
                  <label class="form-label" for="q-lote">Lote do Material <span class="required">*</span></label>
                  <input type="text" id="q-lote" class="form-control"
                    placeholder="ex: LT-2611A" value="${MES.escapeHtml(formState.loteMaterial)}"
                    oninput="MES.Quality._setField('loteMaterial', this.value)">
                </div>
              </div>

              <div class="form-row-3col" style="margin-top:12px">
                <div class="form-group">
                  <label class="form-label" for="q-desc">Descrição do Material <span class="required">*</span></label>
                  <input type="text" id="q-desc" class="form-control"
                    placeholder="ex: Polipropileno TD-10 Reproc." value="${MES.escapeHtml(formState.descricaoMaterial)}"
                    oninput="MES.Quality._setField('descricaoMaterial', this.value)">
                </div>
                <div class="form-group">
                  <label class="form-label" for="q-peso">Quantidade / Peso da Bag (kg) <span class="required">*</span></label>
                  <input type="number" id="q-peso" class="form-control" min="1" step="0.1"
                    placeholder="ex: 400.0" value="${MES.escapeHtml(formState.pesoBag)}"
                    oninput="MES.Quality._setField('pesoBag', this.value)">
                </div>
                <div class="form-group">
                  <label class="form-label" for="q-data">Data de Registro / Liberação <span class="required">*</span></label>
                  <input type="date" id="q-data" class="form-control"
                    value="${MES.escapeHtml(formState.dataRegistro)}"
                    oninput="MES.Quality._setField('dataRegistro', this.value)">
                </div>
              </div>
            </div>

            <!-- Ensaios Laboratoriais com Semáforo -->
            <div class="form-section">
              <label class="form-label-lg">Ensaios Laboratoriais (Semáforo de Tolerância)</label>
              <div class="checklist-card">

                <!-- Teor de Talco -->
                <div class="checklist-param-row" id="q-row-talco">
                  <div class="checklist-param-label">
                    <span class="checklist-param-num">1</span>
                    <div>
                      <span class="checklist-param-name">Teste de Carga — Teor de Talco</span>
                      <span class="checklist-param-unit">(%)</span>
                    </div>
                  </div>
                  <div class="checklist-param-input">
                    <input type="number" id="q-talco" class="form-control" step="0.1" min="0"
                      placeholder="%" value="${MES.escapeHtml(formState.talco)}"
                      oninput="MES.Quality._setField('talco', this.value); MES.Quality._updateSemaphores()">
                    <span id="q-talco-badge" class="semaphore-pill semaphore-neutral">Informe</span>
                  </div>
                  <div id="q-talco-ref" class="checklist-param-ref">
                    ${tol ? `Faixa: ${tol.talcMin} a ${tol.talcMax}%` : 'Selecione material'}
                  </div>
                </div>

                <!-- Fluidez MFI -->
                <div class="checklist-param-row" id="q-row-mfi">
                  <div class="checklist-param-label">
                    <span class="checklist-param-num">2</span>
                    <div>
                      <span class="checklist-param-name">Fluidez — MFI</span>
                      <span class="checklist-param-unit">(g/10 min)</span>
                    </div>
                  </div>
                  <div class="checklist-param-input">
                    <input type="number" id="q-mfi" class="form-control" step="0.1" min="0"
                      placeholder="g/10min" value="${MES.escapeHtml(formState.mfi)}"
                      oninput="MES.Quality._setField('mfi', this.value); MES.Quality._updateSemaphores()">
                    <span id="q-mfi-badge" class="semaphore-pill semaphore-neutral">Informe</span>
                  </div>
                  <div id="q-mfi-ref" class="checklist-param-ref">
                    ${tol ? `Faixa: ${tol.mfiMin} a ${tol.mfiMax}` : 'Selecione material'}
                  </div>
                </div>

                <!-- Umidade (Opcional) -->
                <div class="checklist-param-row">
                  <div class="checklist-param-label">
                    <span class="checklist-param-num" style="background:#64748B">3</span>
                    <div>
                      <span class="checklist-param-name">Umidade (%)</span>
                      <span class="optional-tag">Opcional / baixa frequência</span>
                    </div>
                  </div>
                  <div class="checklist-param-input">
                    <input type="number" id="q-umidade" class="form-control" step="0.01" min="0"
                      placeholder="Opcional" value="${MES.escapeHtml(formState.umidade)}"
                      oninput="MES.Quality._setField('umidade', this.value)">
                  </div>
                  <div class="checklist-param-ref">Não obrigatório</div>
                </div>
              </div>
            </div>

            <!-- Inspetor, Observação e Ação de Contenção -->
            <div class="form-section">
              <div class="form-row-2col">
                <div class="form-group">
                  <label class="form-label" for="q-inspetor">Inspetor Responsável <span class="required">*</span></label>
                  <input type="text" id="q-inspetor" class="form-control"
                    placeholder="Nome do inspetor" value="${MES.escapeHtml(formState.inspetor)}"
                    oninput="MES.Quality._setField('inspetor', this.value)">
                </div>
                <div class="form-group">
                  <label class="form-label" for="q-obs">Observação <small>(obrigatória p/ restrição/bloqueio/reprovação)</small></label>
                  <input type="text" id="q-obs" class="form-control"
                    placeholder="Detalhes da inspeção..." value="${MES.escapeHtml(formState.observacoes)}"
                    oninput="MES.Quality._setField('observacoes', this.value)">
                </div>
              </div>
              <div class="form-group" style="margin-top:10px">
                <label class="form-label" for="q-contencao">Ação de Contenção <small>(obrigatória se Bloqueado ou Reprovado)</small></label>
                <input type="text" id="q-contencao" class="form-control"
                  placeholder="ex: Segregar na quarentena / Aguardar contra-prova" value="${MES.escapeHtml(formState.acaoContencao)}"
                  oninput="MES.Quality._setField('acaoContencao', this.value)">
              </div>
            </div>

            <!-- 4 Botões de Decisão Independente -->
            <div class="form-section">
              <label class="form-label-lg">Decisão da Qualidade (Autonomia do Inspetor)</label>
              <div class="decision-btn-grid-4">
                <button type="button" class="btn btn-decision btn-aprovar"
                  onclick="MES.Quality._submitDecision('Aprovado')">
                  ✅ Liberar (Aprovado)
                </button>
                <button type="button" class="btn btn-decision btn-restricao"
                  onclick="MES.Quality._submitDecision('Aprovado com Restrição')">
                  ⚠️ Liberar com Restrição
                </button>
                <button type="button" class="btn btn-decision btn-bloquear"
                  onclick="MES.Quality._submitDecision('Bloqueado')">
                  🔒 Bloquear
                </button>
                <button type="button" class="btn btn-decision btn-reprovar"
                  onclick="MES.Quality._submitDecision('Reprovado')">
                  ❌ Reprovar
                </button>
              </div>
            </div>
          </article>
        </div>

        <!-- Coluna direita: Histórico da Qualidade com Exportar Excel -->
        <div class="module-col-right">
          <article class="panel" aria-label="Histórico da Qualidade">
            <div class="panel-header-row">
              <div>
                <h2 class="panel-title">
                  <span class="panel-title-dot quality-dot"></span>
                  Histórico da Qualidade
                </h2>
                <p class="panel-subtitle">${lots.length} registro(s)</p>
              </div>
              <div class="panel-header-actions" style="display:flex;gap:8px;flex-wrap:wrap">
                <select id="q-filter-status" class="form-control form-control-sm"
                  onchange="MES.Quality._setFilterStatus(this.value)">
                  <option value="all" ${filterStatus === 'all' ? 'selected' : ''}>Todos os status</option>
                  <option value="Aprovado" ${filterStatus === 'Aprovado' ? 'selected' : ''}>Aprovado</option>
                  <option value="Aprovado com Restrição" ${filterStatus === 'Aprovado com Restrição' ? 'selected' : ''}>Com Restrição</option>
                  <option value="Bloqueado" ${filterStatus === 'Bloqueado' ? 'selected' : ''}>Bloqueado</option>
                  <option value="Reprovado" ${filterStatus === 'Reprovado' ? 'selected' : ''}>Reprovado</option>
                </select>
                <button type="button" class="btn btn-primary btn-sm" onclick="MES.Quality._exportExcel()">
                  ⬇ Exportar Excel
                </button>
              </div>
            </div>
            <div id="quality-lot-list" class="lot-list-container">
              ${_renderLotCards(lots)}
            </div>
          </article>
        </div>
      </div>
    `;

    _updateSemaphores();
  }

  function _renderLotCards(lots) {
    let list = lots;
    if (filterStatus !== 'all') {
      list = lots.filter(l => l.status === filterStatus);
    }
    list = list.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    if (!list.length) return '<p class="empty-state-msg">Nenhum lote encontrado.</p>';

    return list.map(lot => {
      const badgeClass = lot.status === 'Aprovado' ? 'badge-approved'
        : lot.status === 'Aprovado com Restrição' ? 'badge-restricted'
        : lot.status === 'Bloqueado' ? 'badge-blocked'
        : 'badge-rejected';
      const matInfo = MES.MATERIAL_MAP[lot.material] || { color: '#666' };
      const tol = MES.QUALITY_TOLERANCES[lot.material];
      const talcOk = tol && lot.talco !== null && lot.talco !== undefined
        ? (lot.talco >= tol.talcMin && lot.talco <= tol.talcMax) : true;
      const mfiOk = tol && lot.mfi !== null && lot.mfi !== undefined
        ? (lot.mfi >= tol.mfiMin && lot.mfi <= tol.mfiMax) : true;

      return `
        <div class="lot-card">
          <div class="lot-card-header">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="mat-dot-sm" style="background:${matInfo.color}"></span>
              <strong class="lot-id">${MES.escapeHtml(lot.relatorioNum || lot.id)}</strong>
              <span class="lot-status-badge ${badgeClass}">${MES.escapeHtml(lot.status)}</span>
            </div>
            <span class="lot-date">${MES.escapeHtml(lot.dateKey || '')}</span>
          </div>
          <div class="lot-card-body">
            <div class="lot-info-row"><span class="lot-info-label">PN Material</span><span class="lot-info-val"><code>${MES.escapeHtml(lot.pnMaterial || '—')}</code></span></div>
            <div class="lot-info-row"><span class="lot-info-label">Tipo TD</span><span class="lot-info-val">${MES.escapeHtml(lot.material)}</span></div>
            <div class="lot-info-row"><span class="lot-info-label">Lote</span><span class="lot-info-val">${MES.escapeHtml(lot.loteMaterial || lot.id)}</span></div>
            <div class="lot-info-row"><span class="lot-info-label">Peso Bag</span><span class="lot-info-val">${MES.formatKg(lot.pesoBag)} kg</span></div>
            <div class="lot-info-row"><span class="lot-info-label">Talco</span><span class="lot-info-val" style="color:${talcOk ? '#166534' : '#DC2626'}">${lot.talco ?? '—'}%</span></div>
            <div class="lot-info-row"><span class="lot-info-label">MFI</span><span class="lot-info-val" style="color:${mfiOk ? '#166534' : '#DC2626'}">${lot.mfi ?? '—'}</span></div>
          </div>
          ${lot.observacoes ? `<div class="lot-obs-line"><strong>Obs:</strong> ${MES.escapeHtml(lot.observacoes)}</div>` : ''}
          ${lot.acaoContencao ? `<div class="lot-contencao-line"><strong>Contenção:</strong> ${MES.escapeHtml(lot.acaoContencao)}</div>` : ''}
        </div>`;
    }).join('');
  }

  function _selectMaterial(matId) {
    formState.material = matId;
    document.querySelectorAll('#quality-material-grid .material-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mat === matId);
    });
    // Pre-sugere PN se houver mapeamento
    const mapping = MES.SILO_MAPPINGS.find(s => s.material === matId);
    if (mapping && !formState.pnMaterial) {
      formState.pnMaterial = mapping.codReprocessado;
      formState.descricaoMaterial = mapping.descricao;
      const pnInput = document.getElementById('q-pn');
      const descInput = document.getElementById('q-desc');
      if (pnInput) pnInput.value = formState.pnMaterial;
      if (descInput) descInput.value = formState.descricaoMaterial;
    }
    _updateSemaphores();
  }

  function _setField(field, value) {
    formState[field] = value;
  }

  function _updateSemaphores() {
    const tol = formState.material ? MES.QUALITY_TOLERANCES[formState.material] : null;
    const talcRef = document.getElementById('q-talco-ref');
    const mfiRef = document.getElementById('q-mfi-ref');
    const talcBadge = document.getElementById('q-talco-badge');
    const mfiBadge = document.getElementById('q-mfi-badge');
    const talcInput = document.getElementById('q-talco');
    const mfiInput = document.getElementById('q-mfi');

    if (talcRef) talcRef.textContent = tol ? `Faixa: ${tol.talcMin} a ${tol.talcMax}%` : 'Selecione material';
    if (mfiRef) mfiRef.textContent = tol ? `Faixa: ${tol.mfiMin} a ${tol.mfiMax}` : 'Selecione material';

    if (talcBadge) {
      const res = tol ? evalParam(formState.talco, tol.talcMin, tol.talcMax) : 'neutral';
      talcBadge.className = `semaphore-pill semaphore-${res}`;
      talcBadge.textContent = res === 'ok' ? 'VERDE • Dentro dos parâmetros' : res === 'fail' ? 'VERMELHO • Fora dos parâmetros' : 'Informe';
      if (talcInput) {
        talcInput.classList.toggle('input-sem-ok', res === 'ok');
        talcInput.classList.toggle('input-sem-fail', res === 'fail');
      }
    }

    if (mfiBadge) {
      const res = tol ? evalParam(formState.mfi, tol.mfiMin, tol.mfiMax) : 'neutral';
      mfiBadge.className = `semaphore-pill semaphore-${res}`;
      mfiBadge.textContent = res === 'ok' ? 'VERDE • Dentro dos parâmetros' : res === 'fail' ? 'VERMELHO • Fora dos parâmetros' : 'Informe';
      if (mfiInput) {
        mfiInput.classList.toggle('input-sem-ok', res === 'ok');
        mfiInput.classList.toggle('input-sem-fail', res === 'fail');
      }
    }
  }

  async function _submitDecision(decision) {
    if (!formState.material) { MES.App.showToast('Selecione o Tipo de Material / TD.', 'error'); return; }
    if (!formState.relatorioNum.trim()) { MES.App.showToast('Informe o Nº de Relatório.', 'error'); return; }
    if (!formState.pnMaterial.trim()) { MES.App.showToast('Informe o Part Number (PN Material).', 'error'); return; }
    if (!formState.descricaoMaterial.trim()) { MES.App.showToast('Informe a Descrição do Material.', 'error'); return; }
    if (!formState.loteMaterial.trim()) { MES.App.showToast('Informe o Lote do Material.', 'error'); return; }
    const peso = parseFloat(formState.pesoBag);
    if (isNaN(peso) || peso <= 0) { MES.App.showToast('Informe o Peso da Bag (kg) válido.', 'error'); return; }
    if (formState.talco === '' || isNaN(parseFloat(formState.talco))) { MES.App.showToast('Informe o Teor de Talco (%).', 'error'); return; }
    if (formState.mfi === '' || isNaN(parseFloat(formState.mfi))) { MES.App.showToast('Informe a Fluidez (MFI).', 'error'); return; }
    if (!formState.inspetor.trim()) { MES.App.showToast('Informe o Inspetor Responsável.', 'error'); return; }

    if (decision !== 'Aprovado' && !formState.observacoes.trim()) {
      MES.App.showToast('Observação é obrigatória para Restrição, Bloqueio ou Reprovação.', 'error');
      return;
    }
    if ((decision === 'Bloqueado' || decision === 'Reprovado') && !formState.acaoContencao.trim()) {
      MES.App.showToast('Ação de Contenção é obrigatória quando Bloqueado ou Reprovado.', 'error');
      return;
    }

    const now = new Date();
    const year = now.getFullYear();
    const existing = MES.DB.getState().qualityLots || [];
    const lotId = `LOT-${year}-${String(existing.length + 1).padStart(3, '0')}`;
    const regDate = formState.dataRegistro ? new Date(`${formState.dataRegistro}T${now.toTimeString().slice(0,8)}`) : now;

    const lot = {
      id: lotId,
      relatorioNum: formState.relatorioNum.trim(),
      pnMaterial: formState.pnMaterial.trim(),
      descricaoMaterial: formState.descricaoMaterial.trim(),
      material: formState.material,
      loteMaterial: formState.loteMaterial.trim(),
      codigoExtrusado: formState.pnMaterial.trim(),
      pesoBag: peso,
      createdAt: regDate.toISOString(),
      dateKey: formState.dataRegistro || MES.toLocalDateKey(now),
      talco: parseFloat(formState.talco),
      mfi: parseFloat(formState.mfi),
      umidade: formState.umidade !== '' ? parseFloat(formState.umidade) : null,
      inspetor: formState.inspetor.trim(),
      observacoes: formState.observacoes.trim(),
      acaoContencao: formState.acaoContencao.trim(),
      status: decision,
      decisaoPor: formState.inspetor.trim()
    };

    await MES.DB.addQualityLot(lot);

    Object.assign(formState, {
      relatorioNum: '', pnMaterial: '', descricaoMaterial: '', material: null,
      loteMaterial: '', pesoBag: '', dataRegistro: MES.toLocalDateKey(new Date()),
      talco: '', mfi: '', umidade: '', observacoes: '', acaoContencao: ''
    });

    const msgExtra = (decision === 'Aprovado' || decision === 'Aprovado com Restrição')
      ? ' — enviado automaticamente para a Logística!'
      : ' — retido na Qualidade.';
    MES.App.showToast(`${lot.relatorioNum} (${decision})${msgExtra}`, decision === 'Reprovado' || decision === 'Bloqueado' ? 'error' : 'success');
    render();
  }

  function _setFilterStatus(val) {
    filterStatus = val;
    const listEl = document.getElementById('quality-lot-list');
    if (listEl) listEl.innerHTML = _renderLotCards(MES.DB.getState().qualityLots || []);
  }

  function _exportExcel() {
    const lots = MES.DB.getState().qualityLots || [];
    const headers = ['Nº Relatório', 'ID Lote', 'PN Material', 'Descrição', 'Tipo TD', 'Lote Material', 'Peso Bag (kg)', 'Data', 'Talco (%)', 'MFI (g/10min)', 'Umidade (%)', 'Status', 'Observações', 'Ação Contenção', 'Inspetor'];
    const rows = lots.map(l => [
      l.relatorioNum || l.id, l.id, l.pnMaterial || '', l.descricaoMaterial || '',
      l.material, l.loteMaterial || '', l.pesoBag, l.dateKey || '',
      l.talco ?? '', l.mfi ?? '', l.umidade ?? '',
      l.status, l.observacoes || '', l.acaoContencao || '', l.inspetor || ''
    ]);
    MES.ExcelUtils.exportXlsx(`qualidade-lotes-${MES.toLocalDateKey(new Date())}.xlsx`, 'Qualidade_Lotes', headers, rows);
    MES.App.showToast('Histórico da Qualidade exportado para Excel!', 'success');
  }

  function init() {}
  function refresh() { render(); }

  MES.Quality = {
    init, refresh,
    _selectMaterial, _setField, _updateSemaphores,
    _submitDecision, _setFilterStatus, _exportExcel
  };
})(window);
