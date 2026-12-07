(function (global) {
  'use strict';

  const MES = (global.MES = global.MES || {});

  const formState = {
    siloId: MES.SILO_MAPPINGS[0].id,
    injetora: '',
    turno: MES.detectShiftFromDate ? MES.detectShiftFromDate(new Date()) : '1º Turno',
    tempoTotalSeg: '30',
    pctReprocessado: '21',
    reqPn: MES.SILO_MAPPINGS[0].codReprocessado,
    reqQtdBags: '1',
    reqObs: ''
  };

  function getSelectedSilo() {
    return MES.SILO_MAPPINGS.find(s => s.id === formState.siloId) || MES.SILO_MAPPINGS[0];
  }

  function computeSuctionTimes() {
    const tVirg = Math.max(0, parseFloat(formState.tempoTotalSeg) || 0);
    const pctRep = Math.min(100, Math.max(0, parseFloat(formState.pctReprocessado) || 0));
    const tRep = Number((tVirg * pctRep / 100).toFixed(2));
    return { tVirg, pctRep, tRep };
  }

  function checkMaterialBlockedWarning(pnMaterial) {
    const state = MES.DB.getState();
    const availInStock = (state.logistics || []).some(b => b.pnMaterial === pnMaterial && b.status === 'Disponível em Estoque');
    const approvedInQa = (state.qualityLots || []).some(l => l.pnMaterial === pnMaterial && (l.status === 'Aprovado' || l.status === 'Aprovado com Restrição'));
    const blockedOrRej = (state.qualityLots || []).some(l => l.pnMaterial === pnMaterial && (l.status === 'Bloqueado' || l.status === 'Reprovado'));
    if (!availInStock && !approvedInQa && blockedOrRej) {
      return '⚠️ Atenção: Material indisponível em estoque — há apenas lotes Bloqueados ou Reprovados na Qualidade para este Part Number.';
    }
    if (!availInStock && !approvedInQa) {
      return 'ℹ️ Sem estoque disponível no momento para este Part Number. A solicitação ficará na fila da Logística.';
    }
    return '';
  }

  function render() {
    const view = document.getElementById('view-moretto');
    if (!view) return;

    const state = MES.DB.getState();
    const dosings = (state.morettoDosings || []).slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const pendingDeliveries = (state.logisticsShipments || []).filter(s => s.status === 'Enviado — Aguardando Confirmação da Moretto');
    const silo = getSelectedSilo();
    const calc = computeSuctionTimes();
    const reqWarn = checkMaterialBlockedWarning(formState.reqPn);

    view.innerHTML = `
      <!-- ENTREGAS PENDENTES DE CONFIRMAÇÃO (ANTI-DIVERGÊNCIA) -->
      ${pendingDeliveries.length > 0 ? `
        <article class="panel panel-alert-deliveries" style="margin-bottom:20px" aria-label="Entregas Pendentes de Confirmação">
          <div class="panel-header-row">
            <div>
              <h2 class="panel-title">
                <span class="panel-title-dot" style="background:#D97706"></span>
                Entregas Pendentes de Confirmação (${pendingDeliveries.length})
              </h2>
              <p class="panel-subtitle">Confirme o recebimento físico do Big Bag enviado pela Logística para evitar divergências de estoque</p>
            </div>
          </div>
          <div class="lot-queue-grid">
            ${pendingDeliveries.map(ship => {
              const dt = new Date(ship.dataHoraEnvio);
              return `
                <div class="lot-queue-card" style="border-color:#FCD34D;background:#FFFBEB">
                  <div class="lot-queue-card-top">
                    <strong><code>${MES.escapeHtml(ship.pnMaterial)}</code> → ${MES.escapeHtml(ship.siloMoretto)}</strong>
                    <span class="lot-status-badge badge-restricted">Aguardando Confirmação</span>
                  </div>
                  <div class="lot-queue-card-info">
                    <span>Lote: <strong>${MES.escapeHtml(ship.loteMaterial)}</strong></span>
                    <span class="dot-sep">•</span>
                    <span><strong>${MES.formatKg(ship.quantidadeKg)} kg</strong></span>
                    <span class="dot-sep">•</span>
                    <span>Enviado: ${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</span>
                  </div>
                  <button type="button" class="btn btn-primary btn-block mt-8"
                    onclick="MES.Moretto._confirmReceipt('${MES.escapeHtml(ship.id)}')">
                    ✅ Confirmar Recebimento na Moretto
                  </button>
                </div>`;
            }).join('')}
          </div>
        </article>` : ''
      }

      <div class="module-layout">
        <!-- COLUNA ESQUERDA: Dosagem por Tempo (Segundos) + Requisição -->
        <div class="module-col-left" style="display:flex;flex-direction:column;gap:20px">

          <!-- 1. Dosagem por Tempo e Silos Fixos -->
          <article class="panel" aria-label="Registro de Dosagem por Tempo">
            <div class="panel-header-row">
              <div>
                <h2 class="panel-title">
                  <span class="panel-title-dot moretto-dot"></span>
                  Dosagem por Tempo de Sucção (Segundos)
                </h2>
                <p class="panel-subtitle">Selecione o conjunto Big Silo (Virgem) ↔ Silo Moretto (Reprocessado)</p>
              </div>
            </div>

            <div class="form-section">
              <label class="form-label" for="mor-silo-select">Conjunto de Silo Fixo <span class="required">*</span></label>
              <select id="mor-silo-select" class="form-control form-control-lg"
                onchange="MES.Moretto._selectSilo(this.value)">
                ${MES.SILO_MAPPINGS.map(s => `
                  <option value="${MES.escapeHtml(s.id)}" ${s.id === formState.siloId ? 'selected' : ''}>
                    ${MES.escapeHtml(s.bigSilo)} (${s.codVirgem}) ↔ ${MES.escapeHtml(s.siloMoretto)} (${s.codReprocessado}) • ${s.material}
                  </option>`).join('')}
              </select>

              <div class="silo-pair-cards" style="margin-top:12px">
                <div class="silo-pair-box silo-virgin">
                  <span class="silo-pair-tag">VIRGEM</span>
                  <strong>${MES.escapeHtml(silo.bigSilo)}</strong>
                  <code>PN: ${MES.escapeHtml(silo.codVirgem)}</code>
                </div>
                <div class="silo-pair-arrow">↔</div>
                <div class="silo-pair-box silo-reproc">
                  <span class="silo-pair-tag">REPROCESSADO</span>
                  <strong>${MES.escapeHtml(silo.siloMoretto)}</strong>
                  <code>PN: ${MES.escapeHtml(silo.codReprocessado)}</code>
                </div>
              </div>
            </div>

            <div class="form-section">
              <div class="form-row-2col">
                <div class="form-group">
                  <label class="form-label" for="mor-injetora">Injetora / Linha de Destino <span class="required">*</span></label>
                  <input type="text" id="mor-injetora" class="form-control form-control-lg"
                    placeholder="ex: INJ-04" value="${MES.escapeHtml(formState.injetora)}"
                    oninput="MES.Moretto._setField('injetora', this.value)">
                </div>
                <div class="form-group">
                  <label class="form-label">Turno <span class="required">*</span></label>
                  <div class="shift-btn-row">
                    ${MES.SHIFTS.map(s => `
                      <button type="button"
                        class="shift-btn${formState.turno === s.id ? ' active' : ''}"
                        onclick="MES.Moretto._selectTurno('${MES.escapeHtml(s.id)}')">
                        ${MES.escapeHtml(s.label)}
                      </button>`).join('')}
                  </div>
                </div>
              </div>
            </div>

            <div class="form-section">
              <div class="form-row-2col">
                <div class="form-group">
                  <label class="form-label" for="mor-tempo-total">Tempo de Puxada Virgem - Big Silo (segundos) <span class="required">*</span></label>
                  <input type="number" id="mor-tempo-total" class="form-control form-control-lg"
                    min="0.5" step="0.5" value="${MES.escapeHtml(formState.tempoTotalSeg)}"
                    oninput="MES.Moretto._updateTimeCalc('tempoTotalSeg', this.value)">
                </div>
                <div class="form-group">
                  <label class="form-label" for="mor-pct-rep">% Material Reprocessado <span class="required">*</span></label>
                  <input type="number" id="mor-pct-rep" class="form-control form-control-lg"
                    min="0" max="100" step="1" value="${MES.escapeHtml(formState.pctReprocessado)}"
                    oninput="MES.Moretto._updateTimeCalc('pctReprocessado', this.value)">
                </div>
              </div>

              <!-- Resultado Calculado em Tempo Real -->
              <div class="suction-calc-box" id="mor-suction-calc-box">
                <div class="suction-calc-col suction-virgem">
                  <span class="suction-calc-title">${MES.escapeHtml(silo.bigSilo)} (Virgem)</span>
                  <strong class="suction-calc-val" id="mor-res-virgem">${calc.tVirg.toFixed(2).replace('.', ',')} s</strong>
                </div>
                <div class="suction-calc-col suction-reproc">
                  <span class="suction-calc-title">${MES.escapeHtml(silo.siloMoretto)} (Reprocessado • ${calc.pctRep}%)</span>
                  <strong class="suction-calc-val" id="mor-res-reproc">${calc.tRep.toFixed(2).replace('.', ',')} s</strong>
                </div>
              </div>
            </div>

            <div class="form-section">
              <button type="button" class="btn btn-primary btn-xl btn-block" onclick="MES.Moretto._saveDosing()">
                ✅ Registrar Dosagem na Moretto
              </button>
            </div>
          </article>

          <!-- 2. Solicitar Material à Logística -->
          <article class="panel" aria-label="Solicitar Material à Logística">
            <div class="panel-header-row">
              <div>
                <h2 class="panel-title">
                  <span class="panel-title-dot logistics-dot"></span>
                  Solicitar Material à Logística
                </h2>
                <p class="panel-subtitle">Requisite reposição de Big Bag reprocessado para um Silo Moretto</p>
              </div>
            </div>

            <div class="form-row-2col" style="margin-top:12px">
              <div class="form-group">
                <label class="form-label" for="mor-req-pn">Material Reprocessado / Silo Destino</label>
                <select id="mor-req-pn" class="form-control" onchange="MES.Moretto._setReqPn(this.value)">
                  ${MES.SILO_MAPPINGS.map(s => `
                    <option value="${MES.escapeHtml(s.codReprocessado)}" ${s.codReprocessado === formState.reqPn ? 'selected' : ''}>
                      ${s.codReprocessado} (${s.material}) → ${s.siloMoretto}
                    </option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="mor-req-qtd">Qtd. Bags</label>
                <input type="number" id="mor-req-qtd" class="form-control" min="1" step="1"
                  value="${MES.escapeHtml(formState.reqQtdBags)}"
                  oninput="MES.Moretto._setField('reqQtdBags', this.value)">
              </div>
            </div>
            <div class="form-group" style="margin-top:10px">
              <label class="form-label" for="mor-req-obs">Observação</label>
              <input type="text" id="mor-req-obs" class="form-control" placeholder="ex: Reposição urgente"
                value="${MES.escapeHtml(formState.reqObs)}"
                oninput="MES.Moretto._setField('reqObs', this.value)">
            </div>
            <div id="mor-req-warn-box" class="alert-warn-box" ${reqWarn ? '' : 'hidden'}>${MES.escapeHtml(reqWarn)}</div>
            <button type="button" class="btn btn-outline btn-block" style="margin-top:12px" onclick="MES.Moretto._sendRequest()">
              📩 Enviar Solicitação à Logística
            </button>
          </article>
        </div>

        <!-- COLUNA DIREITA: Histórico de Dosagens com Exportar Excel -->
        <div class="module-col-right">
          <article class="panel" aria-label="Histórico de Dosagens Moretto">
            <div class="panel-header-row">
              <div>
                <h2 class="panel-title">
                  <span class="panel-title-dot moretto-dot"></span>
                  Histórico de Dosagens
                </h2>
                <p class="panel-subtitle">${dosings.length} registro(s)</p>
              </div>
              <button type="button" class="btn btn-primary btn-sm" onclick="MES.Moretto._exportExcel()">
                ⬇ Exportar Excel
              </button>
            </div>
            <div class="table-responsive">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Data/Hora</th>
                    <th>Turno</th>
                    <th>Injetora</th>
                    <th>Conjunto Silo</th>
                    <th class="num-col">Virgem (s)</th>
                    <th class="num-col">% Reproc.</th>
                    <th class="num-col">Reproc. (s)</th>
                  </tr>
                </thead>
                <tbody>
                  ${dosings.length === 0
                    ? '<tr><td colspan="7" class="empty-td">Nenhuma dosagem registrada.</td></tr>'
                    : dosings.map(d => {
                        const dt = new Date(d.createdAt);
                        return `<tr>
                          <td>${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</td>
                          <td>${MES.escapeHtml(d.turno)}</td>
                          <td><strong>${MES.escapeHtml(d.injetora)}</strong></td>
                          <td>
                            <small>${MES.escapeHtml(d.bigSilo)} (<code>${MES.escapeHtml(d.codVirgem)}</code>)</small><br>
                            <small>${MES.escapeHtml(d.siloMoretto)} (<code>${MES.escapeHtml(d.codReprocessado)}</code>)</small>
                          </td>
                          <td class="num-col" style="color:#1D4ED8;font-weight:700">${Number(d.tempoVirgemSeg).toFixed(2)} s</td>
                          <td class="num-col"><strong>${d.pctReprocessado}%</strong></td>
                          <td class="num-col" style="color:#B45309;font-weight:700">${Number(d.tempoReprocessadoSeg).toFixed(2)} s</td>
                        </tr>`;
                      }).join('')
                  }
                </tbody>
              </table>
            </div>
          </article>
        </div>
      </div>
    `;
  }

  function _selectSilo(siloId) {
    formState.siloId = siloId;
    render();
  }

  function _setField(field, val) {
    formState[field] = val;
  }

  function _selectTurno(turno) {
    formState.turno = turno;
    document.querySelectorAll('#view-moretto .shift-btn').forEach(btn => {
      btn.classList.toggle('active', btn.textContent.trim() === turno);
    });
  }

  function _updateTimeCalc(field, val) {
    formState[field] = val;
    const calc = computeSuctionTimes();
    const silo = getSelectedSilo();
    const box = document.getElementById('mor-suction-calc-box');
    if (box) {
      box.innerHTML = `
        <div class="suction-calc-col suction-virgem">
          <span class="suction-calc-title">${MES.escapeHtml(silo.bigSilo)} (Virgem)</span>
          <strong class="suction-calc-val">${calc.tVirg.toFixed(2).replace('.', ',')} s</strong>
        </div>
        <div class="suction-calc-col suction-reproc">
          <span class="suction-calc-title">${MES.escapeHtml(silo.siloMoretto)} (Reprocessado • ${calc.pctRep}%)</span>
          <strong class="suction-calc-val">${calc.tRep.toFixed(2).replace('.', ',')} s</strong>
        </div>
      `;
    }
  }

  function _setReqPn(pn) {
    formState.reqPn = pn;
    const warn = checkMaterialBlockedWarning(pn);
    const box = document.getElementById('mor-req-warn-box');
    if (box) {
      box.textContent = warn;
      box.hidden = !warn;
    }
  }

  async function _saveDosing() {
    if (!formState.injetora.trim()) { MES.App.showToast('Informe a Injetora / Linha de Destino.', 'error'); return; }
    const calc = computeSuctionTimes();
    if (calc.tVirg <= 0) { MES.App.showToast('Informe o Tempo de Puxada Virgem - Big Silo (segundos).', 'error'); return; }
    if (calc.pctRep < 0 || calc.pctRep > 100) { MES.App.showToast('% Reprocessado deve estar entre 0 e 100.', 'error'); return; }

    const silo = getSelectedSilo();
    const existing = MES.DB.getState().morettoDosings || [];
    const now = new Date();
    const user = MES.App && MES.App.getCurrentUser ? MES.App.getCurrentUser() : null;

    const dosing = {
      id: `DOS-${String(existing.length + 1).padStart(3, '0')}`,
      createdAt: now.toISOString(),
      dateKey: MES.toLocalDateKey(now),
      siloId: silo.id,
      bigSilo: silo.bigSilo,
      codVirgem: silo.codVirgem,
      siloMoretto: silo.siloMoretto,
      codReprocessado: silo.codReprocessado,
      material: silo.material,
      injetora: formState.injetora.trim(),
      turno: formState.turno,
      tempoVirgemSeg: calc.tVirg,
      pctReprocessado: calc.pctRep,
      tempoReprocessadoSeg: calc.tRep,
      operador: user ? user.matricula : '4001'
    };

    await MES.DB.addMorettoDosing(dosing);
    MES.App.showToast(`Dosagem registrada: ${calc.tVirg.toFixed(2)}s Virgem / ${calc.tRep.toFixed(2)}s Reprocessado!`, 'success');
    formState.injetora = '';
    render();
  }

  async function _sendRequest() {
    const silo = MES.SILO_MAPPINGS.find(s => s.codReprocessado === formState.reqPn) || MES.SILO_MAPPINGS[0];
    const qtd = Math.max(1, parseInt(formState.reqQtdBags, 10) || 1);
    const existing = MES.DB.getState().morettoRequests || [];
    const user = MES.App && MES.App.getCurrentUser ? MES.App.getCurrentUser() : null;

    const req = {
      id: `REQ-${String(existing.length + 1).padStart(3, '0')}`,
      createdAt: new Date().toISOString(),
      pnMaterial: silo.codReprocessado,
      siloMoretto: silo.siloMoretto,
      qtdBags: qtd,
      solicitante: user ? user.matricula : '4001',
      status: 'Pendente',
      observacoes: (formState.reqObs || '').trim()
    };

    await MES.DB.addMorettoRequest(req);
    MES.App.showToast(`Solicitação ${req.id} (${silo.codReprocessado} → ${silo.siloMoretto}) enviada à Logística!`, 'success');
    formState.reqObs = '';
    render();
  }

  async function _confirmReceipt(shipmentId) {
    const user = MES.App && MES.App.getCurrentUser ? MES.App.getCurrentUser() : null;
    const mat = user ? user.matricula : '4001';
    const updated = await MES.DB.confirmMorettoReceipt(shipmentId, mat);
    if (updated) {
      MES.App.showToast(`Recebimento do lote ${updated.loteMaterial} confirmado na Moretto (Matrícula ${mat})!`, 'success');
      render();
    }
  }

  function _exportExcel() {
    const dosings = MES.DB.getState().morettoDosings || [];
    const headers = ['ID', 'Data/Hora', 'Turno', 'Injetora', 'Big Silo', 'PN Virgem', 'Silo Moretto', 'PN Reprocessado', 'Tempo Virgem (s)', '% Reprocessado', 'Tempo Reprocessado (s)'];
    const rows = dosings.map(d => [
      d.id, new Date(d.createdAt).toLocaleString('pt-BR'), d.turno, d.injetora,
      d.bigSilo, d.codVirgem, d.siloMoretto, d.codReprocessado,
      d.tempoVirgemSeg, d.pctReprocessado, d.tempoReprocessadoSeg
    ]);
    MES.ExcelUtils.exportXlsx(`moretto-dosagens-${MES.toLocalDateKey(new Date())}.xlsx`, 'Moretto_Dosagens', headers, rows);
    MES.App.showToast('Histórico da Moretto exportado para Excel!', 'success');
  }

  function init() {}
  function refresh() { render(); }

  MES.Moretto = {
    init, refresh,
    _selectSilo, _setField, _selectTurno, _updateTimeCalc,
    _setReqPn, _saveDosing, _sendRequest, _confirmReceipt, _exportExcel
  };
})(window);
