(function () {
  'use strict';

  const adminState = {
    email: '',
    activeTab: 'qa',
    records: [],
    kpis: [],
    skippedQaRows: new Set(),
    currentQaRecord: null,
    currentImageDataUrl: '',
    tableFilter: 'all',
    isBusy: false
  };

  const dom = {
    emailText: document.getElementById('admin-email-text'),
    btnSync: document.getElementById('admin-btn-sync'),
    syncIcon: document.getElementById('admin-sync-icon'),
    btnToAnnotator: document.getElementById('admin-btn-to-annotator'),
    btnTheme: document.getElementById('admin-btn-theme'),

    tabQa: document.getElementById('admin-tab-qa'),
    tabQaBadge: document.getElementById('admin-tab-qa-badge'),
    tabKpis: document.getElementById('admin-tab-kpis'),
    pageQa: document.getElementById('admin-page-qa'),
    pageKpis: document.getElementById('admin-page-kpis'),

    kpiTotal: document.getElementById('admin-kpi-total'),
    kpiPending: document.getElementById('admin-kpi-pending'),
    kpiPendingPct: document.getElementById('admin-kpi-pending-pct'),
    kpiCompleted: document.getElementById('admin-kpi-completed'),
    kpiCompletedPct: document.getElementById('admin-kpi-completed-pct'),
    kpiQaQueue: document.getElementById('admin-kpi-qa-queue'),

    qaCounter: document.getElementById('admin-qa-counter'),
    qaAnnotatorBadge: document.getElementById('admin-qa-annotator-badge'),
    qaEmpty: document.getElementById('admin-qa-empty'),
    qaCardBody: document.getElementById('admin-qa-card-body'),
    qaTask: document.getElementById('admin-qa-task'),
    qaFixed: document.getElementById('admin-qa-fixed'),
    qaStatus: document.getElementById('admin-qa-status'),
    qaMeta: document.getElementById('admin-qa-meta'),
    qaWhat: document.getElementById('admin-qa-what'),
    qaComment: document.getElementById('admin-qa-comment'),
    qaFeedback: document.getElementById('admin-qa-feedback'),

    btnSkip: document.getElementById('admin-btn-skip'),
    btnReject: document.getElementById('admin-btn-reject'),
    btnApprove: document.getElementById('admin-btn-approve'),

    imgStatus: document.getElementById('admin-img-status'),
    btnZoom: document.getElementById('admin-btn-zoom'),
    btnCvat: document.getElementById('admin-btn-cvat'),
    previewImg: document.getElementById('admin-preview-image'),
    imgEmpty: document.getElementById('admin-img-empty'),

    pieCompleted: document.getElementById('admin-pie-completed'),
    piePending: document.getElementById('admin-pie-pending'),
    pieTotal: document.getElementById('admin-pie-total'),
    piePendTxt: document.getElementById('admin-pie-pend-txt'),
    pieCompTxt: document.getElementById('admin-pie-comp-txt'),

    barsContainer: document.getElementById('admin-annotator-bars'),
    tableBody: document.getElementById('admin-annotator-table-body'),
    filterBtns: document.querySelectorAll('.admin-filter-btn')
  };

  const ACTIVE_TAB_CLS = 'min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-light-primary dark:bg-dark-primary text-white font-headline text-sm font-semibold shadow-md shadow-blue-500/25 transition-all cursor-pointer';
  const INACTIVE_TAB_CLS = 'min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/85 dark:bg-dark-surface-container-low/85 backdrop-blur-md border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary font-headline text-sm font-semibold transition-all cursor-pointer';

  function switchAdminTab(tab) {
    adminState.activeTab = tab;
    if (tab === 'qa') {
      dom.pageQa.classList.remove('hidden');
      dom.pageKpis.classList.add('hidden');
      dom.tabQa.className = ACTIVE_TAB_CLS;
      dom.tabKpis.className = INACTIVE_TAB_CLS;
    } else {
      dom.pageQa.classList.add('hidden');
      dom.pageKpis.classList.remove('hidden');
      dom.tabQa.className = INACTIVE_TAB_CLS;
      dom.tabKpis.className = ACTIVE_TAB_CLS;
    }
  }

  async function loadAdminDashboard(forceSync) {
    const shared = window.QAPortalShared;
    if (!shared) return;

    adminState.isBusy = true;
    if (forceSync) dom.syncIcon.classList.add('is-spinning');

    try {
      const res = forceSync
        ? await shared.runGas('syncDatabase')
        : await shared.runGas('getRejectsData', false);

      if (!res || !res.ok) throw new Error((res && res.error) || 'Error cargando datos.');
      adminState.records = Array.isArray(res.records) ? res.records : [];
      if (forceSync) adminState.skippedQaRows.clear();

      const kpiRes = await shared.runGas('getStatusKpis');
      adminState.kpis = (kpiRes && kpiRes.ok && kpiRes.items) ? kpiRes.items : [];

      renderAdminMetrics(kpiRes && kpiRes.totals ? kpiRes.totals : { pending: 0, completed: 0, total: 0 });
      renderAdminChartsAndTable();
      renderQaValidationQueue();
    } catch (err) {
      showQaFeedback('error', err.message || 'Error al cargar.');
    } finally {
      dom.syncIcon.classList.remove('is-spinning');
      adminState.isBusy = false;
    }
  }

  function getQaValidationQueue() {
    return adminState.records.filter(function (rec) {
      if (rec.isPending) return false;
      if (String(rec.validationQa || '').toLowerCase() === 'approved') return false;
      if (adminState.skippedQaRows.has(rec.rowNumber)) return false;
      return true;
    });
  }

  function renderAdminMetrics(totals) {
    const total = totals.total || 0;
    const pendPct = total > 0 ? ((totals.pending / total) * 100).toFixed(1) : '0.0';
    const compPct = total > 0 ? ((totals.completed / total) * 100).toFixed(1) : '0.0';
    const qaQueueCount = adminState.records.filter(function (r) {
      return !r.isPending && String(r.validationQa || '').toLowerCase() !== 'approved';
    }).length;

    dom.tabQaBadge.textContent = qaQueueCount;
    dom.kpiTotal.textContent = total;
    dom.kpiPending.textContent = totals.pending;
    dom.kpiPendingPct.textContent = pendPct + '%';
    dom.kpiCompleted.textContent = totals.completed;
    dom.kpiCompletedPct.textContent = compPct + '%';
    dom.kpiQaQueue.textContent = qaQueueCount;

    const circ = 502.65;
    const compDash = total > 0 ? (totals.completed / total) * circ : 0;
    const pendDash = total > 0 ? (totals.pending / total) * circ : 0;
    dom.pieCompleted.setAttribute('stroke-dasharray', compDash.toFixed(2) + ' ' + circ);
    dom.piePending.setAttribute('stroke-dasharray', pendDash.toFixed(2) + ' ' + circ);
    dom.piePending.setAttribute('stroke-dashoffset', (-compDash).toFixed(2));
    dom.pieTotal.textContent = total;
    dom.piePendTxt.textContent = totals.pending + ' (' + pendPct + '%)';
    dom.pieCompTxt.textContent = totals.completed + ' (' + compPct + '%)';
  }

  function renderAdminChartsAndTable() {
    const filtered = adminState.kpis.filter(function (a) {
      if (adminState.tableFilter === 'pending') return a.pending > 0;
      if (adminState.tableFilter === 'clear') return a.pending === 0;
      return true;
    });

    dom.barsContainer.innerHTML = '';
    dom.tableBody.innerHTML = '';

    filtered.forEach(function (a) {
      const pct = a.total > 0 ? Math.round((a.completed / a.total) * 100) : 100;
      const isDone = a.pending === 0;

      const row = document.createElement('div');
      row.className = 'grid grid-cols-12 items-center gap-3 text-sm';

      const nameCol = document.createElement('div');
      nameCol.className = 'col-span-3 sm:col-span-2 font-semibold truncate';
      nameCol.textContent = a.tagger;

      const barCol = document.createElement('div');
      barCol.className = 'col-span-6 sm:col-span-8 flex items-center';
      const track = document.createElement('div');
      track.className = 'w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden';
      const fill = document.createElement('div');
      fill.className = 'h-full rounded-full transition-all duration-300 ' + (isDone ? 'bg-emerald-500' : 'bg-light-primary dark:bg-dark-primary');
      fill.style.width = pct + '%';
      track.appendChild(fill);
      barCol.appendChild(track);

      const countCol = document.createElement('div');
      countCol.className = 'col-span-3 sm:col-span-2 text-right font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant';
      countCol.textContent = pct + '% (' + a.completed + '/' + a.total + ')';

      row.appendChild(nameCol);
      row.appendChild(barCol);
      row.appendChild(countCol);
      dom.barsContainer.appendChild(row);

      const tr = document.createElement('tr');
      tr.className = 'hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container-high/40';

      const tdName = document.createElement('td'); tdName.className = 'py-3 px-4 font-semibold'; tdName.textContent = a.tagger;
      const tdPend = document.createElement('td'); tdPend.className = 'py-3 px-4 text-center font-mono font-semibold text-amber-600 dark:text-amber-300'; tdPend.textContent = a.pending;
      const tdComp = document.createElement('td'); tdComp.className = 'py-3 px-4 text-center font-mono font-semibold text-emerald-600 dark:text-emerald-300'; tdComp.textContent = a.completed;
      const tdTotal = document.createElement('td'); tdTotal.className = 'py-3 px-4 text-center font-mono'; tdTotal.textContent = a.total;

      const tdProg = document.createElement('td'); tdProg.className = 'py-3 px-4 min-w-[140px]';
      const pWrap = document.createElement('div'); pWrap.className = 'flex items-center gap-2';
      const pTrack = document.createElement('div'); pTrack.className = 'flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden';
      const pFill = document.createElement('div'); pFill.className = 'h-full rounded-full ' + (isDone ? 'bg-emerald-500' : 'bg-light-primary dark:bg-dark-primary'); pFill.style.width = pct + '%';
      pTrack.appendChild(pFill);
      const pPct = document.createElement('span'); pPct.className = 'font-mono text-xs opacity-75 w-10 text-right'; pPct.textContent = pct + '%';
      pWrap.appendChild(pTrack); pWrap.appendChild(pPct); tdProg.appendChild(pWrap);

      const tdSt = document.createElement('td'); tdSt.className = 'py-3 px-4 text-right';
      const badge = document.createElement('span');
      badge.className = a.pending > 0 ? 'inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300' : 'inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300';
      badge.textContent = a.status; tdSt.appendChild(badge);

      tr.appendChild(tdName); tr.appendChild(tdPend); tr.appendChild(tdComp); tr.appendChild(tdTotal); tr.appendChild(tdProg); tr.appendChild(tdSt);
      dom.tableBody.appendChild(tr);
    });
  }

  function renderQaValidationQueue() {
    const shared = window.QAPortalShared;
    const queue = getQaValidationQueue();
    dom.qaFeedback.classList.add('hidden');

    if (queue.length === 0) {
      adminState.currentQaRecord = null;
      dom.qaCounter.textContent = '0 por validar';
      dom.qaAnnotatorBadge.textContent = 'Anotador: —';
      dom.qaCardBody.classList.add('hidden');
      dom.qaEmpty.classList.remove('hidden');
      return;
    }

    const rec = queue[0];
    adminState.currentQaRecord = rec;
    dom.qaEmpty.classList.add('hidden');
    dom.qaCardBody.classList.remove('hidden');

    dom.qaCounter.textContent = '1 de ' + queue.length + ' por validar';
    dom.qaAnnotatorBadge.textContent = 'Anotador: ' + rec.tagger;
    dom.qaTask.value = '#' + rec.task + ' · Ronda ' + (rec.round || 1);
    dom.qaFixed.value = rec.fixed === 'I disagree' ? 'En desacuerdo (I disagree)' : 'Corregido (Fixed)';
    dom.qaStatus.value = (rec.statusHere || 'Open') + ' · QA: ' + (rec.validationQa || 'Sin validar');
    dom.qaMeta.value = rec.taskName + ' | ' + rec.objects + ' (' + rec.frames + ')';
    dom.qaWhat.value = rec.whatToDo;
    dom.qaComment.value = rec.yourComment || '';

    if (shared.isSafeHttpUrl(rec.cvatUrl)) {
      dom.btnCvat.href = rec.cvatUrl;
      dom.btnCvat.classList.remove('pointer-events-none', 'opacity-50');
    } else {
      dom.btnCvat.href = '#';
      dom.btnCvat.classList.add('pointer-events-none', 'opacity-50');
    }

    loadAdminImage(rec.imageUrl);
  }

  async function loadAdminImage(imageUrl) {
    const shared = window.QAPortalShared;
    const fileId = shared.extractDriveFileId(imageUrl);
    adminState.currentImageDataUrl = '';
    dom.btnZoom.disabled = true;
    dom.previewImg.classList.add('hidden');
    dom.imgEmpty.classList.remove('hidden');

    if (!fileId) { dom.imgStatus.textContent = 'Sin imagen'; return; }
    if (shared.imageMemoryCache[fileId]) {
      adminState.currentImageDataUrl = shared.imageMemoryCache[fileId];
      dom.previewImg.src = adminState.currentImageDataUrl;
      dom.previewImg.classList.remove('hidden');
      dom.imgEmpty.classList.add('hidden');
      dom.btnZoom.disabled = false;
      dom.imgStatus.textContent = 'Imagen lista';
      return;
    }

    dom.imgStatus.textContent = 'Cargando...';
    try {
      const res = await shared.runGas('getDriveImageBase64', imageUrl);
      if (!res || !res.ok || !res.dataUrl) throw new Error('Sin vista previa');
      shared.imageMemoryCache[fileId] = res.dataUrl;
      adminState.currentImageDataUrl = res.dataUrl;
      dom.previewImg.src = res.dataUrl;
      dom.previewImg.classList.remove('hidden');
      dom.imgEmpty.classList.add('hidden');
      dom.btnZoom.disabled = false;
      dom.imgStatus.textContent = 'Imagen cargada';
    } catch (e) { dom.imgStatus.textContent = 'Error al cargar imagen'; }
  }

  async function handleAdminDecision(decision) {
    if (adminState.isBusy || !adminState.currentQaRecord) return;
    const shared = window.QAPortalShared;
    adminState.isBusy = true;
    dom.btnApprove.disabled = true; dom.btnReject.disabled = true; dom.btnSkip.disabled = true;

    try {
      const res = await shared.runGas('saveAdminValidation', {
        adminEmail: adminState.email,
        rowNumber: adminState.currentQaRecord.rowNumber,
        errorId: adminState.currentQaRecord.errorId,
        decision: decision,
        yourComment: dom.qaComment.value.trim()
      });
      if (!res || !res.ok) throw new Error((res && res.error) || 'Error al guardar.');
      const u = res.updated;
      for (let i = 0; i < adminState.records.length; i++) {
        if (adminState.records[i].rowNumber === u.rowNumber) { Object.assign(adminState.records[i], u); break; }
      }
      await loadAdminDashboard(false);
    } catch (err) {
      showQaFeedback('error', err.message || 'No se pudo guardar.');
    } finally {
      adminState.isBusy = false;
      dom.btnApprove.disabled = false; dom.btnReject.disabled = false; dom.btnSkip.disabled = false;
    }
  }

  function showQaFeedback(type, msg) {
    dom.qaFeedback.textContent = msg;
    dom.qaFeedback.className = type === 'error' ? 'p-3 rounded-lg text-sm bg-rose-500/15 text-rose-600 dark:text-rose-300' : 'p-3 rounded-lg text-sm bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    dom.qaFeedback.classList.remove('hidden');
  }

  window.QAAdminPortal = {
    init: function (adminEmail) {
      adminState.email = adminEmail;
      dom.emailText.textContent = adminEmail;
      switchAdminTab('qa');
      loadAdminDashboard(false);
    }
  };

  dom.tabQa.addEventListener('click', function () { switchAdminTab('qa'); });
  dom.tabKpis.addEventListener('click', function () { switchAdminTab('kpis'); });
  dom.btnSync.addEventListener('click', function () { if (!adminState.isBusy) loadAdminDashboard(true); });
  dom.btnToAnnotator.addEventListener('click', function () { window.QAPortalShared.switchToAnnotator(); });
  dom.btnTheme.addEventListener('click', function () { window.QAPortalShared.toggleTheme(); });
  dom.btnSkip.addEventListener('click', function () { if (adminState.currentQaRecord) { adminState.skippedQaRows.add(adminState.currentQaRecord.rowNumber); renderQaValidationQueue(); } });
  dom.btnApprove.addEventListener('click', function () { handleAdminDecision('Approved'); });
  dom.btnReject.addEventListener('click', function () { handleAdminDecision('Rejected'); });
  dom.btnZoom.addEventListener('click', function () { window.QAPortalShared.openZoomWithDataUrl(adminState.currentImageDataUrl); });
  dom.previewImg.addEventListener('click', function () { window.QAPortalShared.openZoomWithDataUrl(adminState.currentImageDataUrl); });

  dom.filterBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      adminState.tableFilter = btn.getAttribute('data-admin-filter');
      dom.filterBtns.forEach(function (b) {
        b.className = b === btn
          ? 'admin-filter-btn px-3 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary text-white text-xs font-semibold cursor-pointer'
          : 'admin-filter-btn px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-high text-xs font-semibold cursor-pointer';
      });
      renderAdminChartsAndTable();
    });
  });
})();