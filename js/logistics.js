(function (global) {
  'use strict';

  const MES = (global.MES = global.MES || {});

  let addressingLotId = null;
  let sendingRequestId = null;
  let activeHistoryTab = 'recebimentos'; // 'recebimentos' | 'envios'

  function render() {
    const view = document.getElementById('view-logistics');
    if (!view) return;

    const state = MES.DB.getState();
    const qualityLots = state.qualityLots || [];
    const logistics = state.logistics || [];
    const requests = state.morettoRequests || [];
    const shipments = state.logisticsShipments || [];

    // Painel 1: Lotes liberados pela Qualidade aguardando endereçamento na Logística
    const addressedLotIds = new Set(logistics.map(e => e.lotId));
    const queueLots = qualityLots.filter(l =>
      (l.status === 'Aprovado' || l.status === 'Aprovado com Restrição') && !addressedLotIds.has(l.id)
    );

    // Painel 2: Solicitações pendentes da Moretto
    const pendingRequests = requests.filter(r => r.status === 'Pendente');
    const availableStock = logistics.filter(b => b.status === 'Disponível em Estoque');

    view.innerHTML = `
      <!-- PARTE SUPERIOR: 2 PAINÉIS LADO A LADO -->
      <div class="logistics-top-grid">
        <!-- PAINEL 1: Recebimento da Qualidade & Endereçamento -->
        <article class="panel" aria-label="Recebimento da Qualidade e Endereçamento">
          <div class="panel-header-row">
            <div>
              <h2 class="panel-title">
                <span class="panel-title-dot logistics-dot"></span>
                1. Recebimento da Qualidade &amp; Endereçamento
              </h2>
              <p class="panel-subtitle">${queueLots.length} Big Bag(s) liberado(s) pela Qualidade aguardando endereço</p>
            </div>
          </div>

          <div class="lot-queue-grid">
            ${queueLots.length === 0
              ? '<p class="empty-state-msg">Nenhum Big Bag aguardando endereçamento. ✅</p>'
              : queueLots.map(lot => `
                <div class="lot-queue-card">
                  <div class="lot-queue-card-top">
                    <strong><code>${MES.escapeHtml(lot.pnMaterial || lot.codigoExtrusado)}</code></strong>
                    <span class="lot-status-badge ${lot.status === 'Aprovado' ? 'badge-approved' : 'badge-restricted'}">${MES.escapeHtml(lot.status)}</span>
                  </div>
                  <div class="lot-queue-card-desc">${MES.escapeHtml(lot.descricaoMaterial || lot.material)}</div>
                  <div class="lot-queue-card-info">
                    <span>Lote: <strong>${MES.escapeHtml(lot.loteMaterial || lot.id)}</strong></span>
                    <span class="dot-sep">•</span>
                    <span><strong>${MES.formatKg(lot.pesoBag)} kg</strong></span>
                    <span class="dot-sep">•</span>
                    <span>Liberação: ${MES.escapeHtml(lot.dateKey || '')}</span>
                  </div>
                  <button type="button" class="btn btn-primary btn-block mt-8"
                    onclick="MES.Logistics._startAddressing('${MES.escapeHtml(lot.id)}')">
                    📍 Informar Endereço e Armazenar
                  </button>
                </div>
              `).join('')
            }
          </div>

          <div id="log-address-form-wrap" class="address-form-wrap" ${addressingLotId ? '' : 'hidden'}>
            ${addressingLotId ? _renderAddressForm(qualityLots.find(l => l.id === addressingLotId)) : ''}
          </div>
        </article>

        <!-- PAINEL 2: Solicitações da Moretto & Envio -->
        <article class="panel" aria-label="Solicitações da Moretto e Envio">
          <div class="panel-header-row">
            <div>
              <h2 class="panel-title">
                <span class="panel-title-dot moretto-dot"></span>
                2. Solicitações da Moretto &amp; Envio
              </h2>
              <p class="panel-subtitle">${pendingRequests.length} solicitação(ões) aberta(s) pela Moretto</p>
            </div>
          </div>

          <div class="lot-queue-grid">
            ${pendingRequests.length === 0
              ? '<p class="empty-state-msg">Nenhuma solicitação pendente da Moretto. ✅</p>'
              : pendingRequests.map(req => {
                  const matchingBags = availableStock.filter(b => b.pnMaterial === req.pnMaterial);
                  const dt = new Date(req.createdAt);
                  return `
                    <div class="lot-queue-card">
                      <div class="lot-queue-card-top">
                        <strong><code>${MES.escapeHtml(req.pnMaterial)}</code> → ${MES.escapeHtml(req.siloMoretto)}</strong>
                        <span class="lot-status-badge badge-restricted">Pendente</span>
                      </div>
                      <div class="lot-queue-card-info">
                        <span>Req: ${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</span>
                        <span class="dot-sep">•</span>
                        <span>Qtd: ${req.qtdBags} bag(s)</span>
                        <span class="dot-sep">•</span>
                        <span>Em estoque: <strong>${matchingBags.length}</strong></span>
                      </div>
                      ${req.observacoes ? `<div class="lot-obs-line">${MES.escapeHtml(req.observacoes)}</div>` : ''}
                      <button type="button" class="btn btn-primary btn-block mt-8"
                        ${matchingBags.length === 0 ? 'disabled title="Sem Big Bag disponível em estoque para este PN"' : ''}
                        onclick="MES.Logistics._startSend('${MES.escapeHtml(req.id)}')">
                        🚚 ${matchingBags.length > 0 ? 'Selecionar Big Bag e Enviar' : 'Sem estoque disponível'}
                      </button>
                    </div>`;
                }).join('')
            }
          </div>

          <div id="log-send-form-wrap" class="address-form-wrap" ${sendingRequestId ? '' : 'hidden'}>
            ${sendingRequestId ? _renderSendForm(requests.find(r => r.id === sendingRequestId), availableStock) : ''}
          </div>
        </article>
      </div>

      <!-- PARTE INFERIOR: HISTÓRICO DIVIDIDO EM 2 ABAS -->
      <article class="panel" style="margin-top:20px" aria-label="Histórico de Movimentações da Logística">
        <div class="panel-header-row" style="margin-bottom:14px">
          <div class="trace-sub-tabs" style="margin-bottom:0">
            <button type="button" class="trace-sub-tab ${activeHistoryTab === 'recebimentos' ? 'active' : ''}"
              onclick="MES.Logistics._switchHistoryTab('recebimentos')">
              📦 Histórico de Recebimentos (Estoque: ${logistics.length})
            </button>
            <button type="button" class="trace-sub-tab ${activeHistoryTab === 'envios' ? 'active' : ''}"
              onclick="MES.Logistics._switchHistoryTab('envios')">
              🚚 Histórico de Envios (Logística → Moretto: ${shipments.length})
            </button>
          </div>
          <div>
            <button type="button" class="btn btn-primary btn-sm" onclick="MES.Logistics._exportActiveExcel()">
              ⬇ Exportar para Excel
            </button>
          </div>
        </div>

        ${activeHistoryTab === 'recebimentos' ? _renderRecebimentosTable(logistics) : _renderEnviosTable(shipments)}
      </article>
    `;
  }

  function _renderAddressForm(lot) {
    if (!lot) return '';
    return `
      <h3 class="address-form-title">📍 Endereçamento Físico</h3>
      <div class="addressing-lot-badge">
        <strong><code>${MES.escapeHtml(lot.pnMaterial)}</code></strong>
        <span class="dot-sep">•</span> ${MES.escapeHtml(lot.descricaoMaterial)}
        <span class="dot-sep">•</span> Lote: ${MES.escapeHtml(lot.loteMaterial)}
        <span class="dot-sep">•</span> ${MES.formatKg(lot.pesoBag)} kg
      </div>
      <div class="form-row-2col">
        <div class="form-group">
          <label class="form-label" for="log-addr-text">Endereço / Localização Física <span class="required">*</span></label>
          <input type="text" id="log-addr-text" class="form-control form-control-lg"
            placeholder="ex: RUA-B / COR-02 / POS-04">
        </div>
        <div class="form-group">
          <label class="form-label" for="log-addr-obs">Observações (opcional)</label>
          <input type="text" id="log-addr-obs" class="form-control form-control-lg" placeholder="Obs...">
        </div>
      </div>
      <div style="display:flex;gap:10px;margin-top:12px">
        <button type="button" class="btn btn-primary" onclick="MES.Logistics._confirmAddress()">✅ Confirmar Entrada em Estoque</button>
        <button type="button" class="btn btn-outline" onclick="MES.Logistics._cancelAddress()">Cancelar</button>
      </div>
    `;
  }

  function _renderSendForm(req, availableStock) {
    if (!req) return '';
    const matching = availableStock.filter(b => b.pnMaterial === req.pnMaterial);
    return `
      <h3 class="address-form-title">🚚 Enviar Big Bag para ${MES.escapeHtml(req.siloMoretto)}</h3>
      <div class="form-group">
        <label class="form-label" for="log-send-bag-select">Selecione o Big Bag no Estoque <span class="required">*</span></label>
        <select id="log-send-bag-select" class="form-control form-control-lg">
          ${matching.map(b => `
            <option value="${MES.escapeHtml(b.id)}">
              ${MES.escapeHtml(b.loteMaterial)} • ${MES.formatKg(b.pesoInicialKg)} kg • Local: ${MES.escapeHtml(b.localizacao)}
            </option>`).join('')}
        </select>
      </div>
      <div style="display:flex;gap:10px;margin-top:12px">
        <button type="button" class="btn btn-primary" onclick="MES.Logistics._confirmSend()">✅ Confirmar Envio para Moretto</button>
        <button type="button" class="btn btn-outline" onclick="MES.Logistics._cancelSend()">Cancelar</button>
      </div>
    `;
  }

  function _renderRecebimentosTable(logistics) {
    if (!logistics.length) return '<p class="empty-state-msg">Nenhum Big Bag armazenado ainda.</p>';
    const sorted = logistics.slice().sort((a, b) => new Date(b.endereçadoEm) - new Date(a.endereçadoEm));
    return `
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Part Number</th>
              <th>Descrição</th>
              <th>Lote</th>
              <th class="num-col">Quantidade (kg)</th>
              <th>Data de Recebimento</th>
              <th>Localização Atual</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${sorted.map(e => {
              const dt = new Date(e.endereçadoEm);
              const bc = e.status === 'Disponível em Estoque' ? 'badge-approved'
                : e.status.includes('Aguardando') ? 'badge-restricted'
                : 'badge-consumed';
              return `<tr>
                <td><code>${MES.escapeHtml(e.pnMaterial || '—')}</code></td>
                <td>${MES.escapeHtml(e.descricaoMaterial || e.material)}</td>
                <td><strong>${MES.escapeHtml(e.loteMaterial || e.lotId)}</strong></td>
                <td class="num-col">${MES.formatKg(e.pesoInicialKg)} kg</td>
                <td>${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</td>
                <td><span class="location-tag">${MES.escapeHtml(e.localizacao)}</span></td>
                <td><span class="lot-status-badge ${bc}">${MES.escapeHtml(e.status)}</span></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function _renderEnviosTable(shipments) {
    if (!shipments.length) return '<p class="empty-state-msg">Nenhum envio registrado para a Moretto ainda.</p>';
    const sorted = shipments.slice().sort((a, b) => new Date(b.dataHoraEnvio) - new Date(a.dataHoraEnvio));
    return `
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Data/Hora Requisição</th>
              <th>Data/Hora Entrega/Envio</th>
              <th>Part Number</th>
              <th>Lote</th>
              <th class="num-col">Quantidade (kg)</th>
              <th>Silo Destino</th>
              <th>Status de Confirmação</th>
            </tr>
          </thead>
          <tbody>
            ${sorted.map(s => {
              const reqDt = s.dataHoraRequisicao ? new Date(s.dataHoraRequisicao) : null;
              const envDt = new Date(s.dataHoraEnvio);
              const isConfirmed = s.status === 'Recebido Confirmado pela Moretto';
              return `<tr>
                <td>${reqDt ? reqDt.toLocaleDateString('pt-BR') + ' ' + reqDt.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}) : '—'}</td>
                <td>${envDt.toLocaleDateString('pt-BR')} ${envDt.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</td>
                <td><code>${MES.escapeHtml(s.pnMaterial)}</code></td>
                <td><strong>${MES.escapeHtml(s.loteMaterial)}</strong></td>
                <td class="num-col">${MES.formatKg(s.quantidadeKg)} kg</td>
                <td>${MES.escapeHtml(s.siloMoretto || '—')}</td>
                <td>
                  <span class="lot-status-badge ${isConfirmed ? 'badge-approved' : 'badge-restricted'}">
                    ${MES.escapeHtml(s.status)}
                  </span>
                  ${isConfirmed && s.matriculaRecebimento ? `<small style="display:block;color:#64748B;margin-top:2px">Matrícula: ${MES.escapeHtml(s.matriculaRecebimento)}</small>` : ''}
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function _startAddressing(lotId) {
    addressingLotId = lotId;
    render();
  }

  function _cancelAddress() {
    addressingLotId = null;
    render();
  }

  async function _confirmAddress() {
    if (!addressingLotId) return;
    const addr = (document.getElementById('log-addr-text')?.value || '').trim();
    const obs = (document.getElementById('log-addr-obs')?.value || '').trim();
    if (!addr) { MES.App.showToast('Informe o Endereço / Localização Física.', 'error'); return; }

    const state = MES.DB.getState();
    const lot = (state.qualityLots || []).find(l => l.id === addressingLotId);
    if (!lot) return;

    const existing = state.logistics || [];
    const entry = {
      id: `LOG-${String(existing.length + 1).padStart(3, '0')}`,
      lotId: lot.id,
      relatorioNum: lot.relatorioNum,
      pnMaterial: lot.pnMaterial,
      descricaoMaterial: lot.descricaoMaterial,
      material: lot.material,
      loteMaterial: lot.loteMaterial,
      pesoInicialKg: lot.pesoBag,
      saldoKg: lot.pesoBag,
      localizacao: addr,
      status: 'Disponível em Estoque',
      endereçadoEm: new Date().toISOString(),
      recebidoEm: new Date().toISOString(),
      observacoes: obs
    };

    await MES.DB.addLogisticsEntry(entry);
    MES.App.showToast(`Big Bag ${lot.loteMaterial} armazenado em ${addr}!`, 'success');
    addressingLotId = null;
    render();
  }

  function _startSend(reqId) {
    sendingRequestId = reqId;
    render();
  }

  function _cancelSend() {
    sendingRequestId = null;
    render();
  }

  async function _confirmSend() {
    if (!sendingRequestId) return;
    const bagId = document.getElementById('log-send-bag-select')?.value;
    if (!bagId) { MES.App.showToast('Selecione um Big Bag.', 'error'); return; }

    const state = MES.DB.getState();
    const req = (state.morettoRequests || []).find(r => r.id === sendingRequestId);
    const bag = (state.logistics || []).find(b => b.id === bagId);
    if (!req || !bag) return;

    const updatedBag = { ...bag, status: 'Enviado — Aguardando Confirmação da Moretto' };
    await MES.DB.updateLogisticsEntry(updatedBag);

    const updatedReq = { ...req, status: 'Enviado' };
    await MES.DB.updateMorettoRequest(updatedReq);

    const shipments = state.logisticsShipments || [];
    const shipment = {
      id: `ENV-${String(shipments.length + 1).padStart(3, '0')}`,
      requestId: req.id,
      logisticsId: bag.id,
      lotId: bag.lotId,
      pnMaterial: bag.pnMaterial,
      loteMaterial: bag.loteMaterial,
      quantidadeKg: bag.pesoInicialKg,
      siloMoretto: req.siloMoretto,
      dataHoraRequisicao: req.createdAt,
      dataHoraEnvio: new Date().toISOString(),
      status: 'Enviado — Aguardando Confirmação da Moretto',
      dataHoraConfirmacao: null,
      matriculaRecebimento: null
    };
    await MES.DB.addLogisticsShipment(shipment);

    MES.App.showToast(`Big Bag ${bag.loteMaterial} enviado para ${req.siloMoretto}! Aguardando confirmação da Moretto.`, 'success');
    sendingRequestId = null;
    activeHistoryTab = 'envios';
    render();
  }

  function _switchHistoryTab(tab) {
    activeHistoryTab = tab;
    render();
  }

  function _exportActiveExcel() {
    const state = MES.DB.getState();
    if (activeHistoryTab === 'recebimentos') {
      const headers = ['Part Number', 'Descrição', 'Lote', 'Quantidade (kg)', 'Data Recebimento', 'Localização Atual', 'Status'];
      const rows = (state.logistics || []).map(e => [
        e.pnMaterial || '', e.descricaoMaterial || e.material, e.loteMaterial || e.lotId,
        e.pesoInicialKg, new Date(e.endereçadoEm).toLocaleString('pt-BR'), e.localizacao, e.status
      ]);
      MES.ExcelUtils.exportXlsx(`logistica-recebimentos-${MES.toLocalDateKey(new Date())}.xlsx`, 'Recebimentos', headers, rows);
    } else {
      const headers = ['Data/Hora Requisição', 'Data/Hora Envio', 'Part Number', 'Lote', 'Quantidade (kg)', 'Silo Destino', 'Status', 'Matrícula Recebimento'];
      const rows = (state.logisticsShipments || []).map(s => [
        s.dataHoraRequisicao ? new Date(s.dataHoraRequisicao).toLocaleString('pt-BR') : '',
        new Date(s.dataHoraEnvio).toLocaleString('pt-BR'),
        s.pnMaterial, s.loteMaterial, s.quantidadeKg, s.siloMoretto || '', s.status, s.matriculaRecebimento || ''
      ]);
      MES.ExcelUtils.exportXlsx(`logistica-envios-${MES.toLocalDateKey(new Date())}.xlsx`, 'Envios_Moretto', headers, rows);
    }
    MES.App.showToast('Planilha Excel exportada com sucesso!', 'success');
  }

  function init() {}
  function refresh() { render(); }

  MES.Logistics = {
    init, refresh,
    _startAddressing, _cancelAddress, _confirmAddress,
    _startSend, _cancelSend, _confirmSend,
    _switchHistoryTab, _exportActiveExcel
  };
})(window);
