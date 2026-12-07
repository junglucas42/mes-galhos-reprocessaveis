(function (global) {
  'use strict';

  const MES = (global.MES = global.MES || {});

  const state = {
    selectedShift: MES.detectShiftFromDate(new Date()),
    selectedMaterial: null,
    selectedTareId: 'none',
    manualTareKg: '',
    grossKgRaw: '',
    countdownTimer: null
  };

  function getEls() {
    return {
      shiftGrid: document.getElementById('op-shift-grid'),
      shiftAutoHint: document.getElementById('op-shift-auto-hint'),
      materialGrid: document.getElementById('op-material-grid'),
      grossInput: document.getElementById('op-gross-weight'),
      tareGrid: document.getElementById('op-tare-grid'),
      manualTareBox: document.getElementById('op-manual-tare-box'),
      manualTareInput: document.getElementById('op-manual-tare'),
      netWeightEl: document.getElementById('op-net-weight'),
      netWeightBox: document.getElementById('net-weight-box'),
      netBreakdownEl: document.getElementById('op-net-breakdown'),
      obsTagsRow: document.getElementById('op-obs-tags'),
      obsTextarea: document.getElementById('op-observation'),
      form: document.getElementById('operator-form'),
      submitBtnText: document.getElementById('btn-submit-text'),
      clearWeightBtn: document.getElementById('btn-clear-weight'),
      summaryShiftLabel: document.getElementById('op-summary-shift-label'),
      shiftTotalKg: document.getElementById('op-shift-total-kg'),
      shiftMaterialsList: document.getElementById('op-shift-materials-list'),
      recentEntriesList: document.getElementById('op-recent-entries')
    };
  }

  function getActiveTareKg() {
    const preset = MES.TARE_PRESETS.find((t) => t.id === state.selectedTareId);
    if (!preset) return 0;
    if (preset.tareKg !== null) return preset.tareKg;
    const manual = MES.parseDecimalInput(state.manualTareKg);
    return Number.isFinite(manual) && manual >= 0 ? manual : 0;
  }

  function getActiveTareLabel() {
    const preset = MES.TARE_PRESETS.find((t) => t.id === state.selectedTareId);
    return preset ? preset.label : 'Tara Manual';
  }

  function computeWeights() {
    const gross = MES.parseDecimalInput(state.grossKgRaw);
    const validGross = Number.isFinite(gross) && gross > 0 ? gross : 0;
    const tare = getActiveTareKg();
    const net = Math.max(0, Number((validGross - tare).toFixed(2)));
    return { gross: validGross, tare, net };
  }

  function updateWeightDisplay() {
    const els = getEls();
    const { gross, tare, net } = computeWeights();

    els.netWeightEl.textContent = MES.formatKg(net);
    els.netBreakdownEl.textContent = `Bruto: ${MES.formatKg(gross)} kg − Tara: ${MES.formatKg(tare)} kg`;

    const isValid = net > 0 && Boolean(state.selectedMaterial);
    els.netWeightBox.classList.toggle('is-valid', net > 0);
    els.submitBtnText.textContent = isValid
      ? `CONFIRMAR PESAGEM • ${state.selectedMaterial} (${MES.formatKg(net)} kg)`
      : 'CONFIRMAR E REGISTRAR PESAGEM';
  }

  function renderShifts() {
    const els = getEls();
    const suggested = MES.detectShiftFromDate(new Date());
    els.shiftAutoHint.textContent = `Sugestão automática pelo horário: ${suggested}`;

    els.shiftGrid.innerHTML = MES.SHIFTS.map((s) => {
      const isSelected = state.selectedShift === s.id;
      const isSuggested = suggested === s.id;
      return `
        <button
          type="button"
          class="shift-btn ${isSelected ? 'active' : ''}"
          data-shift="${MES.escapeHtml(s.id)}"
          aria-pressed="${isSelected}"
        >
          ${isSuggested ? '<span class="shift-suggested-tag">Sugerido</span>' : ''}
          <span class="shift-btn-name">${MES.escapeHtml(s.label)}</span>
          <span class="shift-btn-hours">${MES.escapeHtml(s.hours)}</span>
        </button>
      `;
    }).join('');
  }

  function renderMaterials() {
    const els = getEls();
    els.materialGrid.innerHTML = MES.MATERIALS.map((m) => {
      const isSelected = state.selectedMaterial === m.id;
      return `
        <button
          type="button"
          class="material-card-btn ${isSelected ? 'active' : ''}"
          data-material="${MES.escapeHtml(m.id)}"
          aria-pressed="${isSelected}"
        >
          <div class="mat-card-top">
            <span class="mat-code-tag" style="background:${m.color}">${MES.escapeHtml(m.tag)}</span>
            <span class="mat-check-dot" aria-hidden="true"></span>
          </div>
          <div class="mat-card-name">${MES.escapeHtml(m.name)}</div>
          <div class="mat-card-sub">${MES.escapeHtml(m.desc)}</div>
        </button>
      `;
    }).join('');
  }

  function renderTares() {
    const els = getEls();
    els.tareGrid.innerHTML = MES.TARE_PRESETS.map((t) => {
      const isSelected = state.selectedTareId === t.id;
      const subText = t.tareKg === null ? 'Digitar kg' : `${MES.formatKg(t.tareKg)} kg`;
      return `
        <button
          type="button"
          class="tare-btn ${isSelected ? 'active' : ''}"
          data-tare-id="${MES.escapeHtml(t.id)}"
          aria-pressed="${isSelected}"
        >
          <strong>${MES.escapeHtml(t.label)}</strong>
          <span>${subText}</span>
        </button>
      `;
    }).join('');

    els.manualTareBox.hidden = state.selectedTareId !== 'manual';
  }

  function renderObsTags() {
    const els = getEls();
    const currentText = els.obsTextarea.value || '';
    els.obsTagsRow.innerHTML = MES.QUICK_OBSERVATION_TAGS.map((tag) => {
      const active = currentText.toLowerCase().includes(tag.toLowerCase());
      return `
        <button type="button" class="obs-tag-btn ${active ? 'active' : ''}" data-obs-tag="${MES.escapeHtml(tag)}">
          ${active ? '✓ ' : '+ '}${MES.escapeHtml(tag)}
        </button>
      `;
    }).join('');
  }

  function toggleObservationTag(tag) {
    const els = getEls();
    let current = (els.obsTextarea.value || '').trim();
    const parts = current
      ? current.split(';').map((p) => p.trim()).filter(Boolean)
      : [];
    const idx = parts.findIndex((p) => p.toLowerCase() === tag.toLowerCase());
    if (idx >= 0) {
      parts.splice(idx, 1);
    } else {
      parts.push(tag);
    }
    els.obsTextarea.value = parts.join('; ');
    renderObsTags();
  }

  function renderShiftSummary() {
    const els = getEls();
    const todayKey = MES.toLocalDateKey(new Date());
    const { declarations } = MES.DB.getState();

    const shiftEntries = declarations.filter(
      (d) => d.dateKey === todayKey && d.shift === state.selectedShift
    );

    els.summaryShiftLabel.textContent = `${state.selectedShift} • Hoje (${todayKey.split('-').reverse().join('/')})`;

    const totalsByMat = {};
    MES.MATERIALS.forEach((m) => { totalsByMat[m.id] = 0; });
    let grandTotal = 0;

    shiftEntries.forEach((entry) => {
      const kg = Number(entry.netKg) || 0;
      if (totalsByMat[entry.material] !== undefined) {
        totalsByMat[entry.material] += kg;
      }
      grandTotal += kg;
    });

    els.shiftTotalKg.textContent = `${MES.formatKg(grandTotal)} kg`;

    const maxMatKg = Math.max(1, ...Object.values(totalsByMat));
    els.shiftMaterialsList.innerHTML = MES.MATERIALS.map((m) => {
      const val = totalsByMat[m.id] || 0;
      const pct = val > 0 ? Math.max(4, (val / maxMatKg) * 100) : 0;
      return `
        <div class="shift-mat-row">
          <div class="shift-mat-top">
            <span class="shift-mat-name">
              <i class="dot-color" style="background:${m.color}"></i>
              <span>${MES.escapeHtml(m.name)}</span>
            </span>
            <span class="shift-mat-val">${MES.formatKg(val)} kg</span>
          </div>
          <div class="shift-mat-bar-bg">
            <div class="shift-mat-bar-fill" style="width:${pct}%; background:${m.color}"></div>
          </div>
        </div>
      `;
    }).join('');

    if (shiftEntries.length === 0) {
      els.recentEntriesList.innerHTML = `
        <div class="empty-state-box">
          Nenhum lançamento registrado ainda no <strong>${MES.escapeHtml(state.selectedShift)}</strong> de hoje.
        </div>
      `;
      return;
    }

    const nowMs = Date.now();
    els.recentEntriesList.innerHTML = shiftEntries.slice(0, 15).map((entry) => {
      const createdMs = new Date(entry.createdAt).getTime();
      const elapsedMs = nowMs - createdMs;
      const remainingMs = MES.UNDO_WINDOW_MS - elapsedMs;
      const canUndo = remainingMs > 0;
      const remMins = Math.ceil(remainingMs / 60000);
      const timeStr = new Date(entry.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const matMeta = MES.MATERIAL_MAP[entry.material] || { color: '#334155' };
      const hasObs = Boolean(entry.observation && entry.observation.trim());

      return `
        <div class="recent-entry-item">
          <div class="recent-entry-main">
            <div class="recent-entry-left">
              <span class="recent-time">${timeStr}</span>
              <span class="recent-mat-badge" style="background:${matMeta.color}">${MES.escapeHtml(entry.material)}</span>
              ${hasObs ? '<span class="obs-badge-pill" title="Registro com observação">⚠ Obs</span>' : ''}
            </div>
            <div class="recent-entry-right">
              <strong class="recent-net-kg">${MES.formatKg(entry.netKg)} kg</strong>
            </div>
          </div>
          ${hasObs ? `<div class="recent-obs-text">${MES.escapeHtml(entry.observation)}</div>` : ''}
          <div class="recent-entry-sub">
            <span>Bruto: ${MES.formatKg(entry.grossKg)} kg | Tara: ${MES.formatKg(entry.tareKg)} kg (${MES.escapeHtml(entry.tareLabel || 'Tara')})</span>
            ${canUndo
              ? `<button type="button" class="btn-undo" data-undo-id="${MES.escapeHtml(entry.id)}">Desfazer (${remMins}m)</button>`
              : '<span class="undo-locked">Consolidado (&gt;10 min)</span>'}
          </div>
        </div>
      `;
    }).join('');
  }

  async function handleFormSubmit(ev) {
    ev.preventDefault();
    const els = getEls();

    if (!state.selectedMaterial) {
      MES.App.showToast('Selecione o tipo de material reprocessável antes de confirmar.', 'error');
      return;
    }

    const gross = MES.parseDecimalInput(state.grossKgRaw);
    if (!Number.isFinite(gross) || gross <= 0) {
      MES.App.showToast('Informe um Peso Bruto (kg) válido maior que zero.', 'error');
      els.grossInput.focus();
      return;
    }

    const tare = getActiveTareKg();
    if (state.selectedTareId === 'manual') {
      const parsedManual = MES.parseDecimalInput(state.manualTareKg);
      if (!Number.isFinite(parsedManual) || parsedManual < 0) {
        MES.App.showToast('Informe um valor válido para a Tara Manual (kg).', 'error');
        els.manualTareInput.focus();
        return;
      }
    }

    const net = Number((gross - tare).toFixed(2));
    if (net <= 0) {
      MES.App.showToast('O Peso Líquido deve ser maior que zero (Peso Bruto precisa superar a Tara).', 'error');
      return;
    }

    const now = new Date();
    const entry = {
      id: `decl-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: now.toISOString(),
      dateKey: MES.toLocalDateKey(now),
      shift: state.selectedShift,
      material: state.selectedMaterial,
      grossKg: Number(gross.toFixed(2)),
      tareKg: Number(tare.toFixed(2)),
      tareLabel: getActiveTareLabel(),
      netKg: net,
      observation: (els.obsTextarea.value || '').trim()
    };

    await MES.DB.addDeclaration(entry);

    MES.App.showToast(
      `Pesagem registrada: ${entry.material} — ${MES.formatKg(entry.netKg)} kg (${entry.shift})`,
      'success'
    );

    // Reset rápido para próximo lançamento
    state.grossKgRaw = '';
    state.selectedMaterial = null;
    els.grossInput.value = '';
    els.obsTextarea.value = '';
    renderMaterials();
    renderObsTags();
    updateWeightDisplay();
    renderShiftSummary();
  }

  function init() {
    const els = getEls();

    els.shiftGrid.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-shift]');
      if (!btn) return;
      state.selectedShift = btn.getAttribute('data-shift');
      renderShifts();
      renderShiftSummary();
    });

    els.materialGrid.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-material]');
      if (!btn) return;
      state.selectedMaterial = btn.getAttribute('data-material');
      renderMaterials();
      updateWeightDisplay();
    });

    els.tareGrid.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-tare-id]');
      if (!btn) return;
      state.selectedTareId = btn.getAttribute('data-tare-id');
      renderTares();
      updateWeightDisplay();
      if (state.selectedTareId === 'manual') {
        els.manualTareInput.focus();
      }
    });

    els.grossInput.addEventListener('input', (ev) => {
      state.grossKgRaw = ev.target.value;
      updateWeightDisplay();
    });

    els.manualTareInput.addEventListener('input', (ev) => {
      state.manualTareKg = ev.target.value;
      updateWeightDisplay();
    });

    document.querySelectorAll('[data-add-weight]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inc = Number(btn.getAttribute('data-add-weight')) || 0;
        const curr = MES.parseDecimalInput(state.grossKgRaw);
        const nextVal = (Number.isFinite(curr) && curr > 0 ? curr : 0) + inc;
        state.grossKgRaw = nextVal.toFixed(2).replace('.', ',');
        els.grossInput.value = state.grossKgRaw;
        updateWeightDisplay();
      });
    });

    els.clearWeightBtn.addEventListener('click', () => {
      state.grossKgRaw = '';
      els.grossInput.value = '';
      updateWeightDisplay();
      els.grossInput.focus();
    });

    els.obsTagsRow.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-obs-tag]');
      if (!btn) return;
      toggleObservationTag(btn.getAttribute('data-obs-tag'));
    });

    els.obsTextarea.addEventListener('input', renderObsTags);

    els.recentEntriesList.addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-undo-id]');
      if (!btn) return;
      const id = btn.getAttribute('data-undo-id');
      const { declarations } = MES.DB.getState();
      const target = declarations.find((d) => d.id === id);
      if (!target) return;

      if (Date.now() - new Date(target.createdAt).getTime() > MES.UNDO_WINDOW_MS) {
        MES.App.showToast('Janela de 10 minutos expirada. Lançamento já consolidado.', 'error');
        renderShiftSummary();
        return;
      }

      await MES.DB.removeDeclaration(id);
      MES.App.showToast(`Lançamento de ${target.material} (${MES.formatKg(target.netKg)} kg) desfeito.`, 'success');
      renderShiftSummary();
    });

    els.form.addEventListener('submit', handleFormSubmit);

    if (state.countdownTimer) clearInterval(state.countdownTimer);
    state.countdownTimer = setInterval(() => {
      const opView = document.getElementById('view-operator');
      if (opView && !opView.hidden) {
        renderShiftSummary();
      }
    }, 30000);
  }

  function refresh() {
    state.selectedShift = MES.detectShiftFromDate(new Date());
    renderShifts();
    renderMaterials();
    renderTares();
    renderObsTags();
    updateWeightDisplay();
    renderShiftSummary();
  }

  MES.Operator = { init, refresh };
})(window);
