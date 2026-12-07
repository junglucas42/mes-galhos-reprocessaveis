(function (global) {
  'use strict';

  const MES = (global.MES = global.MES || {});

  const DB_NAME = 'mes_galhos_reprocessaveis_db';
  const DB_VERSION = 3;
  const LS_FALLBACK_KEY = 'mes_galhos_reprocessaveis_backup_v1';

  let idbInstance = null;

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB indisponível'));
        return;
      }
      if (idbInstance) {
        resolve(idbInstance);
        return;
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('IndexedDB bloqueado por outra aba — usando fallback localStorage'));
        }
      }, 1500);

      const req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains('declarations')) {
          db.createObjectStore('declarations', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('materialCosts')) {
          db.createObjectStore('materialCosts', { keyPath: 'material' });
        }
        if (!db.objectStoreNames.contains('molds')) {
          db.createObjectStore('molds', { keyPath: 'N_PSMM' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('qualityLots')) {
          db.createObjectStore('qualityLots', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('logistics')) {
          db.createObjectStore('logistics', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('morettoDosings')) {
          db.createObjectStore('morettoDosings', { keyPath: 'id' });
        }
        // v3 stores
        if (!db.objectStoreNames.contains('employees')) {
          db.createObjectStore('employees', { keyPath: 'matricula' });
        }
        if (!db.objectStoreNames.contains('morettoRequests')) {
          db.createObjectStore('morettoRequests', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('logisticsShipments')) {
          db.createObjectStore('logisticsShipments', { keyPath: 'id' });
        }
      };
      req.onblocked = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('IndexedDB upgrade bloqueado por outra aba'));
        }
      };
      req.onsuccess = (ev) => {
        clearTimeout(timer);
        const db = ev.target.result;
        db.onversionchange = () => {
          db.close();
          idbInstance = null;
        };
        if (!settled) {
          settled = true;
          idbInstance = db;
          resolve(idbInstance);
        }
      };
      req.onerror = () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(req.error || new Error('Erro ao abrir IndexedDB'));
        }
      };
    });
  }

  function idbGetAll(db, storeName) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  function idbPutMany(db, storeName, items, clearFirst) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      if (clearFirst) store.clear();
      items.forEach((item) => store.put(item));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function idbPutOne(db, storeName, item) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function idbDelete(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function readLocalFallback() {
    try {
      const raw = global.localStorage.getItem(LS_FALLBACK_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function writeLocalFallback(state) {
    try {
      global.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  const stateCache = {
    declarations: [],
    molds: [],
    qualityLots: [],
    logistics: [],
    morettoDosings: [],
    employees: [],
    morettoRequests: [],
    logisticsShipments: [],
    seeded: false
  };

  async function initAndLoad() {
    try {
      const db = await openDatabase();
      const metaRows = await idbGetAll(db, 'meta');
      const seededFlag = metaRows.find((r) => r.key === 'initialized');
      const seededV3Flag = metaRows.find((r) => r.key === 'initializedV3');

      // v1: Preserva declarações e moldes existentes
      if (!seededFlag) {
        const seedDeclarations = MES.generateSeedDeclarations(new Date());
        const defaultMolds = MES.DEFAULT_MOLDS.map((m) => ({ ...m }));
        await idbPutMany(db, 'declarations', seedDeclarations, true);
        await idbPutMany(db, 'molds', defaultMolds, true);
        await idbPutMany(db, 'meta', [{ key: 'initialized', value: true, at: new Date().toISOString() }], false);
        stateCache.declarations = seedDeclarations;
        stateCache.molds = defaultMolds;
      } else {
        const [declarations, molds] = await Promise.all([
          idbGetAll(db, 'declarations'),
          idbGetAll(db, 'molds')
        ]);
        stateCache.declarations = declarations.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        stateCache.molds = molds;
      }

      // v3: Seed para novas estruturas sem apagar declarações existentes
      if (!seededV3Flag) {
        const now = new Date();
        const seedEmps = MES.DEFAULT_EMPLOYEES.map(e => ({ ...e }));
        const seedQuality = MES.generateSeedQualityLots(now);
        const seedLogistics = MES.generateSeedLogistics(seedQuality);
        const seedRequests = MES.generateSeedMorettoRequests(now);
        const seedShipments = MES.generateSeedLogisticsShipments(seedLogistics, now);
        const seedMoretto = MES.generateSeedMorettoDosings(now);

        await idbPutMany(db, 'employees', seedEmps, true);
        await idbPutMany(db, 'qualityLots', seedQuality, true);
        await idbPutMany(db, 'logistics', seedLogistics, true);
        await idbPutMany(db, 'morettoRequests', seedRequests, true);
        await idbPutMany(db, 'logisticsShipments', seedShipments, true);
        await idbPutMany(db, 'morettoDosings', seedMoretto, true);
        await idbPutMany(db, 'meta', [{ key: 'initializedV3', value: true, at: new Date().toISOString() }], false);

        stateCache.employees = seedEmps;
        stateCache.qualityLots = seedQuality;
        stateCache.logistics = seedLogistics;
        stateCache.morettoRequests = seedRequests;
        stateCache.logisticsShipments = seedShipments;
        stateCache.morettoDosings = seedMoretto;
      } else {
        const [employees, qualityLots, logistics, morettoRequests, logisticsShipments, morettoDosings] = await Promise.all([
          idbGetAll(db, 'employees'),
          idbGetAll(db, 'qualityLots'),
          idbGetAll(db, 'logistics'),
          idbGetAll(db, 'morettoRequests'),
          idbGetAll(db, 'logisticsShipments'),
          idbGetAll(db, 'morettoDosings')
        ]);
        stateCache.employees = employees;
        stateCache.qualityLots = qualityLots.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        stateCache.logistics = logistics;
        stateCache.morettoRequests = morettoRequests.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        stateCache.logisticsShipments = logisticsShipments.sort((a, b) => new Date(b.dataHoraEnvio) - new Date(a.dataHoraEnvio));
        stateCache.morettoDosings = morettoDosings.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      }

      stateCache.seeded = true;
      writeLocalFallback(stateCache);
      return getStateSnapshot();
    } catch (_) {
      const backup = readLocalFallback();
      const now = new Date();
      if (backup && backup.seeded && backup.employees) {
        stateCache.declarations = backup.declarations || [];
        stateCache.molds = backup.molds || [];
        stateCache.employees = backup.employees || MES.DEFAULT_EMPLOYEES.map(e => ({ ...e }));
        stateCache.qualityLots = backup.qualityLots || [];
        stateCache.logistics = backup.logistics || [];
        stateCache.morettoRequests = backup.morettoRequests || [];
        stateCache.logisticsShipments = backup.logisticsShipments || [];
        stateCache.morettoDosings = backup.morettoDosings || [];
        stateCache.seeded = true;
      } else {
        const seedQ = MES.generateSeedQualityLots(now);
        const seedL = MES.generateSeedLogistics(seedQ);
        stateCache.declarations = (backup && backup.declarations) || MES.generateSeedDeclarations(now);
        stateCache.molds = (backup && backup.molds) || MES.DEFAULT_MOLDS.map((m) => ({ ...m }));
        stateCache.employees = MES.DEFAULT_EMPLOYEES.map(e => ({ ...e }));
        stateCache.qualityLots = seedQ;
        stateCache.logistics = seedL;
        stateCache.morettoRequests = MES.generateSeedMorettoRequests(now);
        stateCache.logisticsShipments = MES.generateSeedLogisticsShipments(seedL, now);
        stateCache.morettoDosings = MES.generateSeedMorettoDosings(now);
        stateCache.seeded = true;
        writeLocalFallback(stateCache);
      }
      return getStateSnapshot();
    }
  }

  function getStateSnapshot() {
    return {
      declarations: stateCache.declarations,
      molds: stateCache.molds,
      employees: stateCache.employees,
      qualityLots: stateCache.qualityLots,
      logistics: stateCache.logistics,
      morettoRequests: stateCache.morettoRequests,
      logisticsShipments: stateCache.logisticsShipments,
      morettoDosings: stateCache.morettoDosings
    };
  }

  // ── Declarations (Operador — intacto) ────────────────────────────────────
  async function addDeclaration(entry) {
    stateCache.declarations.unshift(entry);
    stateCache.declarations.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutMany(db, 'declarations', [entry], false);
    } catch (_) {}
    return entry;
  }

  async function removeDeclaration(id) {
    stateCache.declarations = stateCache.declarations.filter((d) => d.id !== id);
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbDelete(db, 'declarations', id);
    } catch (_) {}
  }

  async function replaceMolds(moldsList) {
    stateCache.molds = moldsList;
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutMany(db, 'molds', moldsList, true);
    } catch (_) {}
  }

  // ── Employees / Matrículas ────────────────────────────────────────────────
  async function saveEmployee(emp) {
    const idx = stateCache.employees.findIndex(e => e.matricula === emp.matricula);
    if (idx !== -1) stateCache.employees[idx] = emp;
    else stateCache.employees.push(emp);
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutOne(db, 'employees', emp);
    } catch (_) {}
    return emp;
  }

  async function deleteEmployee(matricula) {
    stateCache.employees = stateCache.employees.filter(e => e.matricula !== matricula);
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbDelete(db, 'employees', matricula);
    } catch (_) {}
  }

  // ── Qualidade ─────────────────────────────────────────────────────────────
  async function addQualityLot(lot) {
    stateCache.qualityLots.unshift(lot);
    stateCache.qualityLots.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutOne(db, 'qualityLots', lot);
    } catch (_) {}
    return lot;
  }

  async function updateQualityLot(lot) {
    const idx = stateCache.qualityLots.findIndex(l => l.id === lot.id);
    if (idx !== -1) stateCache.qualityLots[idx] = lot;
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutOne(db, 'qualityLots', lot);
    } catch (_) {}
  }

  // ── Logística ─────────────────────────────────────────────────────────────
  async function addLogisticsEntry(entry) {
    stateCache.logistics.unshift(entry);
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutOne(db, 'logistics', entry);
    } catch (_) {}
    return entry;
  }

  async function updateLogisticsEntry(entry) {
    const idx = stateCache.logistics.findIndex(e => e.id === entry.id);
    if (idx !== -1) stateCache.logistics[idx] = entry;
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutOne(db, 'logistics', entry);
    } catch (_) {}
  }

  // ── Requisições e Envios (Logística <-> Moretto) ──────────────────────────
  async function addMorettoRequest(reqItem) {
    stateCache.morettoRequests.unshift(reqItem);
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutOne(db, 'morettoRequests', reqItem);
    } catch (_) {}
    return reqItem;
  }

  async function updateMorettoRequest(reqItem) {
    const idx = stateCache.morettoRequests.findIndex(r => r.id === reqItem.id);
    if (idx !== -1) stateCache.morettoRequests[idx] = reqItem;
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutOne(db, 'morettoRequests', reqItem);
    } catch (_) {}
  }

  async function addLogisticsShipment(shipment) {
    stateCache.logisticsShipments.unshift(shipment);
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutOne(db, 'logisticsShipments', shipment);
    } catch (_) {}
    return shipment;
  }

  async function confirmMorettoReceipt(shipmentId, matricula) {
    const idx = stateCache.logisticsShipments.findIndex(s => s.id === shipmentId);
    if (idx === -1) return null;
    const updated = {
      ...stateCache.logisticsShipments[idx],
      status: 'Recebido Confirmado pela Moretto',
      dataHoraConfirmacao: new Date().toISOString(),
      matriculaRecebimento: matricula || '—'
    };
    stateCache.logisticsShipments[idx] = updated;

    // Atualiza status da bag na logística
    const bagIdx = stateCache.logistics.findIndex(b => b.id === updated.logisticsId);
    if (bagIdx !== -1) {
      const bag = { ...stateCache.logistics[bagIdx], status: 'Entregue na Moretto', saldoKg: 0 };
      stateCache.logistics[bagIdx] = bag;
      try {
        const db = await openDatabase();
        await idbPutOne(db, 'logistics', bag);
      } catch (_) {}
    }

    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutOne(db, 'logisticsShipments', updated);
    } catch (_) {}
    return updated;
  }

  // ── Moretto Dosagens ──────────────────────────────────────────────────────
  async function addMorettoDosing(dosing) {
    stateCache.morettoDosings.unshift(dosing);
    stateCache.morettoDosings.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    writeLocalFallback(stateCache);
    try {
      const db = await openDatabase();
      await idbPutOne(db, 'morettoDosings', dosing);
    } catch (_) {}
    return dosing;
  }

  async function resetDemoData() {
    const now = new Date();
    const seedDeclarations = MES.generateSeedDeclarations(now);
    const defaultMolds = MES.DEFAULT_MOLDS.map((m) => ({ ...m }));
    const seedEmps = MES.DEFAULT_EMPLOYEES.map(e => ({ ...e }));
    const seedQ = MES.generateSeedQualityLots(now);
    const seedL = MES.generateSeedLogistics(seedQ);
    const seedReq = MES.generateSeedMorettoRequests(now);
    const seedShip = MES.generateSeedLogisticsShipments(seedL, now);
    const seedM = MES.generateSeedMorettoDosings(now);

    stateCache.declarations = seedDeclarations;
    stateCache.molds = defaultMolds;
    stateCache.employees = seedEmps;
    stateCache.qualityLots = seedQ;
    stateCache.logistics = seedL;
    stateCache.morettoRequests = seedReq;
    stateCache.logisticsShipments = seedShip;
    stateCache.morettoDosings = seedM;
    stateCache.seeded = true;
    writeLocalFallback(stateCache);

    try {
      const db = await openDatabase();
      await idbPutMany(db, 'declarations', seedDeclarations, true);
      await idbPutMany(db, 'molds', defaultMolds, true);
      await idbPutMany(db, 'employees', seedEmps, true);
      await idbPutMany(db, 'qualityLots', seedQ, true);
      await idbPutMany(db, 'logistics', seedL, true);
      await idbPutMany(db, 'morettoRequests', seedReq, true);
      await idbPutMany(db, 'logisticsShipments', seedShip, true);
      await idbPutMany(db, 'morettoDosings', seedM, true);
      await idbPutMany(db, 'meta', [
        { key: 'initialized', value: true, at: now.toISOString() },
        { key: 'initializedV3', value: true, at: now.toISOString() }
      ], false);
    } catch (_) {}

    return getStateSnapshot();
  }

  MES.DB = {
    initAndLoad,
    getState: getStateSnapshot,
    addDeclaration,
    removeDeclaration,
    replaceMolds,
    saveEmployee,
    deleteEmployee,
    addQualityLot,
    updateQualityLot,
    addLogisticsEntry,
    updateLogisticsEntry,
    addMorettoRequest,
    updateMorettoRequest,
    addLogisticsShipment,
    confirmMorettoReceipt,
    addMorettoDosing,
    resetDemoData
  };
})(window);
