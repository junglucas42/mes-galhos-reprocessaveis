(function (global) {
  'use strict';

  const MES = (global.MES = global.MES || {});

  let currentUser = null; // { matricula, nome, profiles, ativo }

  const PROFILE_LABELS = {
    operator: 'Terminal do Operador',
    supervisor: 'Painel do Supervisor',
    quality: 'Módulo Qualidade',
    logistics: 'Módulo Logística',
    moretto: 'Módulo Moretto'
  };

  function showToast(message, type) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type === 'error' ? 'toast-error' : 'toast-success'}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 3600);
  }

  function updateClocks() {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('pt-BR');
    const dateStr = now.toLocaleDateString('pt-BR');
    const shift = MES.detectShiftFromDate(now);

    const liveClock = document.getElementById('live-clock');
    const liveShift = document.getElementById('live-shift-badge');
    const heroDt = document.getElementById('hero-datetime');
    const heroShift = document.getElementById('hero-suggested-shift');

    if (liveClock) liveClock.textContent = timeStr;
    if (liveShift) liveShift.textContent = shift;
    if (heroDt) heroDt.textContent = `${dateStr} • ${timeStr}`;
    if (heroShift) heroShift.textContent = `Turno atual: ${shift}`;
  }

  function getCurrentUser() {
    return currentUser;
  }

  function updateAuthUI() {
    const input = document.getElementById('login-matricula-input');
    const btnLogin = document.getElementById('btn-login-matricula');
    const btnLogout = document.getElementById('btn-logout-matricula');
    const statusBox = document.getElementById('login-status-box');
    const topbarBadge = document.getElementById('topbar-user-badge');

    const cardMap = {
      operator: document.getElementById('select-operator-btn'),
      supervisor: document.getElementById('select-supervisor-btn'),
      quality: document.getElementById('select-quality-btn'),
      logistics: document.getElementById('select-logistics-btn'),
      moretto: document.getElementById('select-moretto-btn')
    };

    if (currentUser) {
      if (input) {
        input.value = currentUser.matricula;
        input.disabled = true;
      }
      if (btnLogin) btnLogin.hidden = true;
      if (btnLogout) btnLogout.hidden = false;
      if (statusBox) {
        const perms = (currentUser.profiles || []).map(p => PROFILE_LABELS[p] || p).join(' • ');
        statusBox.innerHTML = `
          <span class="login-status-badge login-status-ok">
            ✅ Conectado: <strong>${MES.escapeHtml(currentUser.nome)}</strong> (Mat. ${MES.escapeHtml(currentUser.matricula)})
          </span>
          <small class="login-perms-sub">Permissões: ${MES.escapeHtml(perms)}</small>
        `;
      }
      if (topbarBadge) {
        topbarBadge.hidden = false;
        topbarBadge.textContent = `Mat. ${currentUser.matricula} • ${currentUser.nome}`;
      }
      Object.entries(cardMap).forEach(([prof, btn]) => {
        if (!btn) return;
        const allowed = (currentUser.profiles || []).includes(prof);
        btn.classList.toggle('profile-card-locked', !allowed);
      });
    } else {
      if (input) {
        input.value = '';
        input.disabled = false;
      }
      if (btnLogin) btnLogin.hidden = false;
      if (btnLogout) btnLogout.hidden = true;
      if (statusBox) {
        statusBox.innerHTML = `<span class="login-status-badge login-status-none">Informe sua matrícula para liberar o acesso aos módulos</span>`;
      }
      if (topbarBadge) topbarBadge.hidden = true;
      Object.values(cardMap).forEach(btn => {
        if (btn) btn.classList.remove('profile-card-locked');
      });
    }
  }

  function loginByMatricula(rawMatricula) {
    const mat = String(rawMatricula || '').trim();
    if (!mat) {
      showToast('Digite sua matrícula antes de entrar.', 'error');
      return false;
    }
    const employees = MES.DB.getState().employees || [];
    const found = employees.find(e => e.matricula === mat);
    if (!found) {
      showToast(`Matrícula "${mat}" não encontrada. Verifique com o Supervisor.`, 'error');
      return false;
    }
    if (found.ativo === false) {
      showToast(`Matrícula "${mat}" está inativa no sistema.`, 'error');
      return false;
    }
    currentUser = found;
    try {
      global.sessionStorage.setItem('mes_active_matricula', found.matricula);
    } catch (_) {}
    updateAuthUI();
    showToast(`Bem-vindo(a), ${found.nome} (Matrícula ${found.matricula})!`, 'success');
    return true;
  }

  function logoutMatricula() {
    currentUser = null;
    try {
      global.sessionStorage.removeItem('mes_active_matricula');
      global.sessionStorage.setItem('mes_active_profile', 'select');
    } catch (_) {}
    updateAuthUI();
    switchProfile('select');
    showToast('Sessão encerrada. Informe outra matrícula.', 'success');
  }

  function switchProfile(profile) {
    if (profile !== 'select') {
      if (!currentUser) {
        showToast('Identifique-se com sua matrícula antes de acessar um módulo.', 'error');
        const inp = document.getElementById('login-matricula-input');
        if (inp) inp.focus();
        return;
      }
      if (!(currentUser.profiles || []).includes(profile)) {
        const label = PROFILE_LABELS[profile] || profile;
        showToast(`Acesso bloqueado: matrícula ${currentUser.matricula} (${currentUser.nome}) não possui permissão para ${label}.`, 'error');
        return;
      }
    }

    const topbar = document.getElementById('topbar');
    const profileSelect = document.getElementById('view-profile-select');
    const operatorView = document.getElementById('view-operator');
    const supervisorView = document.getElementById('view-supervisor');
    const qualityView = document.getElementById('view-quality');
    const logisticsView = document.getElementById('view-logistics');
    const morettoView = document.getElementById('view-moretto');
    const profileLabel = document.getElementById('current-profile-label');

    profileSelect.hidden = profile !== 'select';
    operatorView.hidden = profile !== 'operator';
    supervisorView.hidden = profile !== 'supervisor';
    qualityView.hidden = profile !== 'quality';
    logisticsView.hidden = profile !== 'logistics';
    morettoView.hidden = profile !== 'moretto';
    topbar.hidden = profile === 'select';

    if (profile === 'operator') {
      profileLabel.textContent = 'Terminal do Operador • Pesagem & Declaração';
      MES.Operator.refresh();
    } else if (profile === 'supervisor') {
      profileLabel.textContent = 'Painel do Supervisor / Engenharia • Gestão & Moldes';
      MES.Supervisor.refresh();
    } else if (profile === 'quality') {
      profileLabel.textContent = 'Módulo Qualidade • Inspeção & Etiqueta';
      MES.Quality.refresh();
    } else if (profile === 'logistics') {
      profileLabel.textContent = 'Módulo Logística • Recebimento & Envio';
      MES.Logistics.refresh();
    } else if (profile === 'moretto') {
      profileLabel.textContent = 'Módulo Moretto • Dosagem por Tempo & Silos';
      MES.Moretto.refresh();
    } else {
      updateAuthUI();
    }

    try {
      global.sessionStorage.setItem('mes_active_profile', profile);
    } catch (_) {}
  }

  async function bootstrap() {
    await MES.DB.initAndLoad();
    MES.Operator.init();
    MES.Supervisor.init();
    MES.Quality.init();
    MES.Logistics.init();
    MES.Moretto.init();

    // Login listeners
    const matInput = document.getElementById('login-matricula-input');
    document.getElementById('btn-login-matricula').addEventListener('click', () => {
      loginByMatricula(matInput.value);
    });
    matInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        loginByMatricula(matInput.value);
      }
    });
    document.getElementById('btn-logout-matricula').addEventListener('click', logoutMatricula);

    document.querySelectorAll('.test-mat-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const code = chip.getAttribute('data-mat-code');
        if (matInput && !matInput.disabled) {
          matInput.value = code;
          loginByMatricula(code);
        } else if (currentUser) {
          currentUser = null;
          loginByMatricula(code);
        }
      });
    });

    document.getElementById('select-operator-btn').addEventListener('click', () => switchProfile('operator'));
    document.getElementById('select-supervisor-btn').addEventListener('click', () => switchProfile('supervisor'));
    document.getElementById('select-quality-btn').addEventListener('click', () => switchProfile('quality'));
    document.getElementById('select-logistics-btn').addEventListener('click', () => switchProfile('logistics'));
    document.getElementById('select-moretto-btn').addEventListener('click', () => switchProfile('moretto'));
    document.getElementById('btn-switch-profile').addEventListener('click', () => switchProfile('select'));

    updateClocks();
    setInterval(updateClocks, 1000);

    // Restaura matrícula e perfil ativo se recarregar a página durante o uso
    let savedMat = '';
    let savedProfile = 'select';
    try {
      savedMat = global.sessionStorage.getItem('mes_active_matricula') || '';
      savedProfile = global.sessionStorage.getItem('mes_active_profile') || 'select';
    } catch (_) {}

    if (savedMat) {
      const emp = (MES.DB.getState().employees || []).find(e => e.matricula === savedMat && e.ativo !== false);
      if (emp) currentUser = emp;
    }
    updateAuthUI();

    const validProfiles = ['operator', 'supervisor', 'quality', 'logistics', 'moretto'];
    if (currentUser && validProfiles.includes(savedProfile) && (currentUser.profiles || []).includes(savedProfile)) {
      switchProfile(savedProfile);
    } else {
      switchProfile('select');
    }
  }

  MES.App = {
    showToast,
    switchProfile,
    getCurrentUser
  };

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
