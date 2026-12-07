(function (global) {
  'use strict';

  const MES = (global.MES = global.MES || {});

  function getTooltipEl() {
    return document.getElementById('chart-tooltip');
  }

  function showTooltip(ev, html) {
    const tip = getTooltipEl();
    if (!tip) return;
    tip.innerHTML = html;
    tip.hidden = false;
    const pad = 14;
    const rect = tip.getBoundingClientRect();
    let x = ev.clientX + pad;
    let y = ev.clientY - rect.height - 8;
    if (x + rect.width > window.innerWidth - 10) {
      x = ev.clientX - rect.width - pad;
    }
    if (y < 10) {
      y = ev.clientY + pad;
    }
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }

  function hideTooltip() {
    const tip = getTooltipEl();
    if (tip) tip.hidden = true;
  }

  function bindInteractiveTooltips(container) {
    const targets = container.querySelectorAll('[data-tip]');
    targets.forEach((el) => {
      el.addEventListener('mousemove', (ev) => showTooltip(ev, el.getAttribute('data-tip')));
      el.addEventListener('mouseenter', (ev) => showTooltip(ev, el.getAttribute('data-tip')));
      el.addEventListener('mouseleave', hideTooltip);
    });
  }

  // =========================================================
  // 1. GRÁFICO DE BARRAS EMPILHADAS (TURNO x 7 MATERIAIS)
  // =========================================================
  function renderStackedShiftChart(container, declarations) {
    if (!container) return;

    const shiftTotals = MES.SHIFTS.map((s) => {
      const byMat = {};
      MES.MATERIALS.forEach((m) => { byMat[m.id] = 0; });
      let total = 0;
      declarations.forEach((d) => {
        if (d.shift === s.id && byMat[d.material] !== undefined) {
          byMat[d.material] += Number(d.netKg) || 0;
          total += Number(d.netKg) || 0;
        }
      });
      return { shift: s.id, byMat, total };
    });

    const maxTotal = Math.max(10, ...shiftTotals.map((s) => s.total));
    const niceMax = Math.ceil(maxTotal / 10) * 10 || 10;

    const W = 560;
    const H = 260;
    const pad = { top: 26, right: 20, bottom: 38, left: 52 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const yTicks = 4;
    let gridSvg = '';
    for (let i = 0; i <= yTicks; i++) {
      const val = (niceMax / yTicks) * i;
      const y = pad.top + plotH - (val / niceMax) * plotH;
      gridSvg += `
        <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="#E2E8F0" stroke-dasharray="${i === 0 ? '0' : '4 4'}" />
        <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748B">${val.toFixed(0)}</text>
      `;
    }

    const colWidth = plotW / shiftTotals.length;
    const barW = Math.min(78, colWidth * 0.52);

    let barsSvg = '';
    shiftTotals.forEach((st, idx) => {
      const x = pad.left + colWidth * idx + (colWidth - barW) / 2;
      let currentY = pad.top + plotH;

      MES.MATERIALS.forEach((mat) => {
        const val = st.byMat[mat.id] || 0;
        if (val <= 0) return;
        const segH = (val / niceMax) * plotH;
        const y = currentY - segH;
        const pct = st.total > 0 ? ((val / st.total) * 100).toFixed(1) : '0.0';
        const tip = MES.escapeHtml(
          `<strong>${st.shift} • ${mat.name}</strong><br>${MES.formatKg(val)} kg (${pct}% do turno)`
        );
        barsSvg += `
          <rect
            x="${x}" y="${y}" width="${barW}" height="${Math.max(1, segH)}"
            fill="${mat.color}" stroke="#FFFFFF" stroke-width="1"
            style="cursor:pointer"
            data-tip="${tip}"
          />
        `;
        currentY = y;
      });

      const totalY = Math.max(pad.top - 6, currentY - 6);
      barsSvg += `
        <text x="${x + barW / 2}" y="${totalY}" text-anchor="middle" font-size="12" font-weight="800" fill="#111827">
          ${MES.formatKg(st.total)} kg
        </text>
        <text x="${x + barW / 2}" y="${H - 12}" text-anchor="middle" font-size="12" font-weight="700" fill="#1E293B">
          ${st.shift}
        </text>
      `;
    });

    const legendHtml = MES.MATERIALS.map((m) => `
      <span class="legend-item">
        <i class="swatch" style="background:${m.color}"></i>
        <span>${m.name}</span>
      </span>
    `).join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="260" role="img" aria-label="Peso coletado por turno e material">
        ${gridSvg}
        ${barsSvg}
      </svg>
      <div class="chart-legend-grid">${legendHtml}</div>
    `;
    bindInteractiveTooltips(container);
  }

  // =========================================================
  // 2. GRÁFICO DE PARTICIPAÇÃO POR MATERIAL (DONUT + LISTA)
  // =========================================================
  function renderMaterialShareChart(container, declarations) {
    if (!container) return;

    const stats = MES.MATERIALS.map((m) => ({
      ...m,
      kg: 0
    }));
    const map = Object.fromEntries(stats.map((s) => [s.id, s]));

    let grandTotalKg = 0;
    declarations.forEach((d) => {
      const item = map[d.material];
      if (!item) return;
      const kg = Number(d.netKg) || 0;
      item.kg += kg;
      grandTotalKg += kg;
    });

    const sorted = [...stats].sort((a, b) => b.kg - a.kg);
    const size = 210;
    const cx = size / 2;
    const cy = size / 2;
    const radius = 74;
    const strokeW = 28;
    const circumference = 2 * Math.PI * radius;

    let offset = 0;
    let segmentsSvg = '';

    if (grandTotalKg > 0) {
      sorted.forEach((s) => {
        if (s.kg <= 0) return;
        const frac = s.kg / grandTotalKg;
        const dash = frac * circumference;
        const pct = (frac * 100).toFixed(1);
        const tip = MES.escapeHtml(
          `<strong>${s.name}</strong><br>${MES.formatKg(s.kg)} kg (${pct}%)`
        );
        segmentsSvg += `
          <circle
            cx="${cx}" cy="${cy}" r="${radius}"
            fill="transparent"
            stroke="${s.color}"
            stroke-width="${strokeW}"
            stroke-dasharray="${dash} ${circumference - dash}"
            stroke-dashoffset="${-offset}"
            transform="rotate(-90 ${cx} ${cy})"
            style="cursor:pointer"
            data-tip="${tip}"
          />
        `;
        offset += dash;
      });
    } else {
      segmentsSvg = `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="transparent" stroke="#E2E8F0" stroke-width="${strokeW}" />`;
    }

    const listHtml = sorted.map((s) => {
      const pct = grandTotalKg > 0 ? ((s.kg / grandTotalKg) * 100).toFixed(1) : '0.0';
      return `
        <div class="donut-list-item">
          <div class="donut-list-left">
            <span class="dot-color" style="background:${s.color}"></span>
            <span>${MES.escapeHtml(s.name)}</span>
          </div>
          <div class="donut-list-right">
            <strong>${MES.formatKg(s.kg)} kg</strong> <span>(${pct}%)</span>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="donut-layout">
        <svg viewBox="0 0 ${size} ${size}" width="210" height="210" role="img" aria-label="Participação por material">
          ${segmentsSvg}
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#64748B">TOTAL</text>
          <text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="16" font-weight="800" fill="#111827">${MES.formatKg(grandTotalKg)} kg</text>
        </svg>
        <div class="donut-list">${listHtml}</div>
      </div>
    `;
    bindInteractiveTooltips(container);
  }

  // =========================================================
  // 3. GRÁFICO DE EVOLUÇÃO DIÁRIA (BARRAS KG)
  // =========================================================
  function renderDailyEvolutionChart(container, declarations) {
    if (!container) return;

    const byDay = {};
    declarations.forEach((d) => {
      const key = d.dateKey || MES.toLocalDateKey(d.createdAt);
      if (!byDay[key]) {
        byDay[key] = { dateKey: key, kg: 0 };
      }
      byDay[key].kg += Number(d.netKg) || 0;
    });

    const days = Object.values(byDay).sort((a, b) => a.dateKey.localeCompare(b.dateKey));

    if (days.length === 0) {
      container.innerHTML = `<div class="empty-state-box">Sem lançamentos no período selecionado para exibir a evolução diária.</div>`;
      return;
    }

    const maxKg = Math.max(10, ...days.map((d) => d.kg));
    const niceMaxKg = Math.ceil(maxKg / 10) * 10;

    const W = 920;
    const H = 290;
    const pad = { top: 26, right: 24, bottom: 42, left: 60 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    let gridSvg = '';
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const kgVal = (niceMaxKg / ticks) * i;
      const y = pad.top + plotH - (i / ticks) * plotH;
      gridSvg += `
        <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="#E2E8F0" stroke-dasharray="${i === 0 ? '0' : '4 4'}" />
        <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#475569">${kgVal.toFixed(0)} kg</text>
      `;
    }

    const slotW = plotW / days.length;
    const barW = Math.min(46, slotW * 0.56);
    let barsSvg = '';
    let xLabelsSvg = '';

    const labelStep = days.length > 14 ? Math.ceil(days.length / 10) : 1;

    days.forEach((d, idx) => {
      const cx = pad.left + slotW * idx + slotW / 2;
      const barH = (d.kg / niceMaxKg) * plotH;
      const barY = pad.top + plotH - barH;

      const [, mm, dd] = d.dateKey.split('-');
      const shortDate = `${dd}/${mm}`;
      const tip = MES.escapeHtml(
        `<strong>${shortDate}</strong><br>Peso Coletado: ${MES.formatKg(d.kg)} kg`
      );

      barsSvg += `
        <rect
          x="${cx - barW / 2}" y="${barY}" width="${barW}" height="${Math.max(2, barH)}"
          rx="4" fill="#D32F2F" opacity="0.90"
          style="cursor:pointer"
          data-tip="${tip}"
        />
      `;

      if (idx % labelStep === 0 || idx === days.length - 1) {
        xLabelsSvg += `
          <text x="${cx}" y="${H - 14}" text-anchor="middle" font-size="11" font-weight="700" fill="#475569">
            ${shortDate}
          </text>
        `;
      }
    });

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="290" role="img" aria-label="Evolução diária de peso coletado">
        ${gridSvg}
        ${barsSvg}
        ${xLabelsSvg}
      </svg>
    `;
    bindInteractiveTooltips(container);
  }

  MES.Charts = {
    renderStackedShiftChart,
    renderMaterialShareChart,
    renderDailyEvolutionChart
  };
})(window);
