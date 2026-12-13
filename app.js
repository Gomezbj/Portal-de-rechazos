(function () {
  'use strict';

  const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbwbjSvxcp_ht6kIsjsWIWqs2jOD2uioeStccR_dJJLtTaHiG9yicDUnu6cdZB_0M_fE/exec';
  const CLIENT_APP_VERSION = '2.2.0';
  const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

  const state = {
    role: null,
    adminEmail: '',
    allRecords: [],
    skippedRows: new Set(),
    selectedTagger: '__ALL__',
    currentRecord: null,
    isBusy: false,
    imageMemoryCache: {},
    translationCache: {},
    isShowingTranslation: false,
    currentImageDataUrl: '',
    pendingReloadForVersion: false,
    zoom: { scale: 1, translateX: 0, translateY: 0, isDragging: false, startX: 0, startY: 0 }
  };

  const dom = {
    roleModal: document.getElementById('role-selector-modal'),
    btnChooseAnnotator: document.getElementById('btn-choose-annotator'),
    btnChooseAdmin: document.getElementById('btn-choose-admin'),
    adminLoginForm: document.getElementById('admin-login-form'),
    adminLoginEmail: document.getElementById('admin-login-email'),
    adminLoginPass: document.getElementById('admin-login-pass'),
    adminLoginError: document.getElementById('admin-login-error'),
    btnAdminSubmit: document.getElementById('btn-admin-submit'),

    annotatorView: document.getElementById('annotator-portal-view'),
    adminView: document.getElementById('admin-portal-view'),
    btnSwitchRole: document.getElementById('btn-switch-role'),

    confettiCanvas: document.getElementById('confetti-canvas'),
    updateBanner: document.getElementById('update_new_version'),
    updateBannerText: document.getElementById('update-new-version-text'),
    btnApplyUpdate: document.getElementById('btn-apply-update'),
    btnDismissUpdate: document.getElementById('btn-dismiss-update'),
    appVersionBadge: document.getElementById('app-version-badge'),

    annotatorName: document.getElementById('annotator-name'),
    filterTagger: document.getElementById('filter-tagger'),
    btnOpenKpis: document.getElementById('btn-open-kpis'),
    btnSync: document.getElementById('btn-sync'),
    syncIcon: document.getElementById('sync-icon'),
    btnThemeToggle: document.getElementById('btn-theme-toggle'),
    themeIcon: document.getElementById('theme-icon'),

    loadingOverlay: document.getElementById('loading-overlay'),
    emptyState: document.getElementById('empty-state'),
    emptyStateDesc: document.getElementById('empty-state-desc'),
    btnResetSkips: document.getElementById('btn-reset-skips'),
    btnEmptySync: document.getElementById('btn-empty-sync'),
    mainContent: document.getElementById('main-content'),

    queueIndicator: document.getElementById('queue-indicator'),
    severityPill: document.getElementById('severity-pill'),
    fieldTask: document.getElementById('field-task'),
    fieldTaskName: document.getElementById('field-task-name'),
    fieldObjects: document.getElementById('field-objects'),
    fieldFrames: document.getElementById('field-frames'),
    fieldErrorType: document.getElementById('field-error-type'),
    fieldWhatToDo: document.getElementById('field-what-to-do'),
    fieldWhyItMatters: document.getElementById('field-why-it-matters'),
    btnTranslate: document.getElementById('btn-translate'),
    btnTranslateLabel: document.getElementById('btn-translate-label'),
    fieldComment: document.getElementById('field-comment'),

    actionFeedback: document.getElementById('action-feedback'),
    actionFeedbackIcon: document.getElementById('action-feedback-icon'),
    actionFeedbackText: document.getElementById('action-feedback-text'),

    btnSkip: document.getElementById('btn-skip'),
    btnDisagree: document.getElementById('btn-disagree'),
    btnFixed: document.getElementById('btn-fixed'),

    driveLoadStatus: document.getElementById('drive-load-status'),
    btnZoomImage: document.getElementById('btn-zoom-image'),
    btnReloadImage: document.getElementById('btn-reload-image'),
    previewImage: document.getElementById('preview-image'),
    imageLoadingOverlay: document.getElementById('image-loading-overlay'),
    imageEmptyState: document.getElementById('image-empty-state'),
    imageEmptyText: document.getElementById('image-empty-text'),
    driveExternalLink: document.getElementById('drive-external-link'),

    btnOpenCvat: document.getElementById('btn-open-cvat'),
    btnOpenCvatLabel: document.getElementById('btn-open-cvat-label'),

    kpiModal: document.getElementById('kpi-modal'),
    btnCloseKpis: document.getElementById('btn-close-kpis'),
    btnRefreshKpis: document.getElementById('btn-refresh-kpis'),
    kpiLoading: document.getElementById('kpi-loading'),
    kpiTableWrapper: document.getElementById('kpi-table-wrapper'),
    kpiTableBody: document.getElementById('kpi-table-body'),
    kpiTotalPending: document.getElementById('kpi-total-pending'),
    kpiTotalCompleted: document.getElementById('kpi-total-completed'),
    kpiTotalAll: document.getElementById('kpi-total-all'),

    zoomModal: document.getElementById('image-zoom-modal'),
    zoomViewport: document.getElementById('zoom-viewport'),
    zoomModalImage: document.getElementById('zoom-modal-image'),
    zoomLevelBadge: document.getElementById('zoom-level-badge'),
    btnZoomIn: document.getElementById('btn-zoom-in'),
    btnZoomOut: document.getElementById('btn-zoom-out'),
    btnZoomReset: document.getElementById('btn-zoom-reset'),
    btnCloseZoom: document.getElementById('btn-close-zoom')
  };

  /**
   * Comunicación directa vía fetch() con Google Apps Script (sin iframe ni CORS preflight).
   */
  async function runGas(methodName) {
    const args = Array.prototype.slice.call(arguments, 1);
    const response = await fetch(GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: methodName, args: args })
    });
    if (!response.ok) {
      throw new Error('Error de red (' + response.status + ') al conectar con el servidor.');
    }
    return await response.json();
  }

  function isSafeHttpUrl(url) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch (e) { return false; }
  }

  function extractDriveFileId(url) {
    if (!url) return null;
    const match = String(url).match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/) || String(url).match(/[?&]id=([a-zA-Z0-9_-]{10,})/) || String(url).match(/\/d\/([a-zA-Z0-9_-]{10,})/);
    return match ? match[1] : null;
  }

  function translateSeverity(sev) {
    const lower = String(sev || '').trim().toLowerCase();
    if (lower === 'critical') return 'Crítica';
    if (lower === 'major') return 'Mayor';
    if (lower === 'minor') return 'Menor';
    return sev || '—';
  }

  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem('qa_portal_theme'); } catch (e) {}
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved ? saved === 'dark' : prefersDark);
  }

  function applyTheme(isDark) {
    document.documentElement.classList.toggle('dark', isDark);
    dom.themeIcon.textContent = isDark ? 'light_mode' : 'dark_mode';
    try { localStorage.setItem('qa_portal_theme', isDark ? 'dark' : 'light'); } catch (e) {}
  }

  function enterAnnotatorMode() {
    state.role = 'annotator';
    dom.roleModal.classList.add('hidden');
    dom.adminView.classList.add('hidden');
    dom.annotatorView.classList.remove('hidden');
    loadData(false);
  }

  async function handleAdminLoginSubmit(e) {
    e.preventDefault();
    dom.adminLoginError.classList.add('hidden');
    dom.btnAdminSubmit.disabled = true;
    dom.btnAdminSubmit.textContent = 'Verificando...';
    try {
      const res = await runGas('verifyAdminAccess', dom.adminLoginEmail.value, dom.adminLoginPass.value);
      if (!res || !res.ok) throw new Error((res && res.error) || 'Usuario no permitido. Contactar con el admin principal para solicitar acceso QA.');
      state.role = 'admin';
      state.adminEmail = res.adminEmail;
      dom.roleModal.classList.add('hidden');
      dom.annotatorView.classList.add('hidden');
      dom.adminView.classList.remove('hidden');
      if (window.QAAdminPortal) window.QAAdminPortal.init(res.adminEmail);
    } catch (err) {
      dom.adminLoginError.textContent = err.message || 'Usuario no permitido. Contactar con el admin principal para solicitar acceso QA.';
      dom.adminLoginError.classList.remove('hidden');
    } finally {
      dom.btnAdminSubmit.disabled = false;
      dom.btnAdminSubmit.textContent = 'Ingresar al Panel Admin';
    }
  }

  function showRoleSelector() {
    dom.annotatorView.classList.add('hidden');
    dom.adminView.classList.add('hidden');
    dom.roleModal.classList.remove('hidden');
  }

  async function loadData(forceSync) {
    setBusy(true);
    if (forceSync) dom.syncIcon.classList.add('is-spinning');
    else {
      dom.loadingOverlay.classList.remove('hidden');
      dom.mainContent.classList.add('hidden');
      dom.emptyState.classList.add('hidden');
    }
    try {
      const res = forceSync ? await runGas('syncDatabase') : await runGas('getRejectsData', false);
      if (!res || !res.ok) throw new Error((res && res.error) || 'Error al cargar datos.');
      if (res.appVersion && res.appVersion !== CLIENT_APP_VERSION) {
        dom.updateBannerText.textContent = 'Nueva versión disponible (' + res.appVersion + ').';
        state.pendingReloadForVersion = true;
        dom.updateBanner.classList.remove('hidden');
      }
      state.allRecords = Array.isArray(res.records) ? res.records : [];
      if (forceSync) { state.skippedRows.clear(); state.imageMemoryCache = {}; state.translationCache = {}; }
      populateTaggerFilter(res.taggers || []);
      renderCurrentQueue(false);
      if (forceSync) showFeedback('success', 'Registros sincronizados.');
    } catch (err) {
      dom.emptyState.classList.remove('hidden');
      dom.emptyStateDesc.textContent = 'Error: ' + (err.message || err);
    } finally {
      dom.loadingOverlay.classList.add('hidden');
      dom.syncIcon.classList.remove('is-spinning');
      setBusy(false);
    }
  }

  function populateTaggerFilter(taggers) {
    const prev = state.selectedTagger;
    dom.filterTagger.innerHTML = '';
    const allOpt = document.createElement('option');
    allOpt.value = '__ALL__'; allOpt.textContent = 'Todos los anotadores';
    dom.filterTagger.appendChild(allOpt);
    taggers.forEach(function (name) {
      const opt = document.createElement('option');
      opt.value = name; opt.textContent = name;
      dom.filterTagger.appendChild(opt);
    });
    state.selectedTagger = (prev === '__ALL__' || taggers.indexOf(prev) !== -1) ? prev : '__ALL__';
    dom.filterTagger.value = state.selectedTagger;
  }

  function getFilteredPending() {
    return state.allRecords.filter(function (rec) {
      if (!rec.isPending) return false;
      if (state.selectedTagger !== '__ALL__' && rec.tagger !== state.selectedTagger) return false;
      return true;
    });
  }

  function renderCurrentQueue(shouldCelebrateIfDone) {
    const filteredPending = getFilteredPending();
    const visibleQueue = filteredPending.filter(function (rec) { return !state.skippedRows.has(rec.rowNumber); });

    if (visibleQueue.length === 0) {
      state.currentRecord = null;
      dom.annotatorName.textContent = '—';
      dom.mainContent.classList.add('hidden');
      dom.emptyState.classList.remove('hidden');
      if (filteredPending.length > 0 && state.skippedRows.size > 0) {
        dom.emptyStateDesc.textContent = 'Omitiste ' + filteredPending.length + ' rechazo(s) pendiente(s).';
        dom.btnResetSkips.classList.remove('hidden');
      } else {
        dom.emptyStateDesc.textContent = '¡Excelente trabajo! Todos los rechazos pendientes han sido solventados.';
        dom.btnResetSkips.classList.add('hidden');
        if (shouldCelebrateIfDone) triggerConfetti();
      }
      return;
    }

    const rec = visibleQueue[0];
    state.currentRecord = rec;
    state.isShowingTranslation = false;
    dom.btnTranslateLabel.textContent = 'Traducir al español';
    dom.emptyState.classList.add('hidden');
    dom.mainContent.classList.remove('hidden');
    hideFeedback();

    dom.annotatorName.textContent = rec.tagger || 'Sin asignar';
    dom.queueIndicator.textContent = 'Caso 1 de ' + visibleQueue.length + ' pendientes';
    dom.fieldTask.value = rec.task;
    dom.fieldTaskName.value = rec.taskName;
    dom.fieldObjects.value = rec.objects;
    dom.fieldFrames.value = rec.frames;
    dom.fieldErrorType.value = rec.errorType;
    dom.fieldWhatToDo.value = rec.whatToDo;
    dom.fieldWhyItMatters.value = rec.whyItMatters;
    dom.fieldComment.value = rec.yourComment || '';
    updateSeverityBadge(rec.severity);

    if (isSafeHttpUrl(rec.cvatUrl)) {
      dom.btnOpenCvat.href = rec.cvatUrl;
      dom.btnOpenCvat.classList.remove('pointer-events-none', 'opacity-50');
      dom.btnOpenCvatLabel.textContent = 'Abrir tarea en CVAT';
    } else {
      dom.btnOpenCvat.href = '#';
      dom.btnOpenCvat.classList.add('pointer-events-none', 'opacity-50');
      dom.btnOpenCvatLabel.textContent = 'Enlace CVAT no disponible';
    }
    loadDriveImage(rec.imageUrl, false);
  }

  function updateSeverityBadge(severity) {
    const labelEs = translateSeverity(severity);
    const lower = String(severity || '').trim().toLowerCase();
    dom.severityPill.textContent = 'Severidad: ' + labelEs;
    if (lower === 'critical' || lower === 'crítica') dom.severityPill.className = 'inline-flex items-center px-3 py-1 rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-semibold';
    else if (lower === 'major' || lower === 'alta' || lower === 'media') dom.severityPill.className = 'inline-flex items-center px-3 py-1 rounded-full bg-warning-container text-on-warning-container text-xs font-semibold';
    else dom.severityPill.className = 'inline-flex items-center px-3 py-1 rounded-full bg-light-surface-container dark:bg-dark-surface-container-high text-xs font-semibold';
  }

  async function handleTranslateToggle() {
    if (!state.currentRecord || state.isBusy) return;
    const rec = state.currentRecord;
    if (state.isShowingTranslation) {
      dom.fieldErrorType.value = rec.errorType;
      dom.fieldWhatToDo.value = rec.whatToDo;
      dom.fieldWhyItMatters.value = rec.whyItMatters;
      state.isShowingTranslation = false;
      dom.btnTranslateLabel.textContent = 'Traducir al español';
      return;
    }
    if (state.translationCache[rec.errorId]) { applyTranslation(state.translationCache[rec.errorId]); return; }
    dom.btnTranslate.disabled = true;
    dom.btnTranslateLabel.textContent = 'Traduciendo...';
    try {
      const res = await runGas('translateTextsToSpanish', { errorType: rec.errorType, whatToDo: rec.whatToDo, whyItMatters: rec.whyItMatters });
      if (!res || !res.ok) throw new Error('Error al traducir.');
      state.translationCache[rec.errorId] = res.translated;
      if (state.currentRecord && state.currentRecord.errorId === rec.errorId) applyTranslation(res.translated);
    } catch (err) {
      showFeedback('error', err.message);
      dom.btnTranslateLabel.textContent = 'Traducir al español';
    } finally { dom.btnTranslate.disabled = false; }
  }

  function applyTranslation(tr) {
    dom.fieldErrorType.value = tr.errorType || '';
    dom.fieldWhatToDo.value = tr.whatToDo || '';
    dom.fieldWhyItMatters.value = tr.whyItMatters || '';
    state.isShowingTranslation = true;
    dom.btnTranslateLabel.textContent = 'Ver original';
  }

  async function loadDriveImage(imageUrl, forceReload) {
    const fileId = extractDriveFileId(imageUrl);
    state.currentImageDataUrl = '';
    dom.btnZoomImage.disabled = true;
    dom.previewImage.classList.add('hidden');
    dom.imageEmptyState.classList.add('hidden');
    if (!fileId) {
      dom.driveExternalLink.classList.add('hidden');
      dom.driveLoadStatus.textContent = 'Sin imagen disponible';
      dom.imageEmptyState.classList.remove('hidden');
      return;
    }
    if (isSafeHttpUrl(imageUrl)) { dom.driveExternalLink.href = imageUrl; dom.driveExternalLink.classList.remove('hidden'); }
    if (!forceReload && state.imageMemoryCache[fileId]) {
      state.currentImageDataUrl = state.imageMemoryCache[fileId];
      dom.previewImage.src = state.currentImageDataUrl;
      dom.previewImage.classList.remove('hidden');
      dom.btnZoomImage.disabled = false;
      dom.driveLoadStatus.textContent = 'Imagen lista';
      return;
    }
    dom.imageLoadingOverlay.classList.remove('hidden');
    dom.driveLoadStatus.textContent = 'Cargando imagen...';
    const targetId = state.currentRecord ? state.currentRecord.errorId : null;
    try {
      const res = await runGas('getDriveImageBase64', imageUrl);
      if (state.currentRecord && state.currentRecord.errorId !== targetId) return;
      if (!res || !res.ok || !res.dataUrl) throw new Error((res && res.error) || 'Error de imagen.');
      state.imageMemoryCache[fileId] = res.dataUrl;
      state.currentImageDataUrl = res.dataUrl;
      dom.previewImage.src = res.dataUrl;
      dom.previewImage.classList.remove('hidden');
      dom.btnZoomImage.disabled = false;
      dom.driveLoadStatus.textContent = 'Imagen cargada correctamente';
    } catch (err) {
      dom.imageEmptyText.textContent = err.message || 'Sin vista previa';
      dom.imageEmptyState.classList.remove('hidden');
      dom.driveLoadStatus.textContent = 'Error al cargar vista previa';
    } finally { dom.imageLoadingOverlay.classList.add('hidden'); }
  }

  function openZoomWithDataUrl(dataUrl) {
    if (!dataUrl) return;
    dom.zoomModalImage.src = dataUrl;
    state.zoom = { scale: 1, translateX: 0, translateY: 0, isDragging: false, startX: 0, startY: 0 };
    applyZoomTransform();
    dom.zoomModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeZoomModal() { dom.zoomModal.classList.add('hidden'); document.body.style.overflow = ''; }
  function changeZoom(delta) { state.zoom.scale = Math.round(Math.min(5, Math.max(0.5, state.zoom.scale + delta)) * 100) / 100; applyZoomTransform(); }
  function applyZoomTransform() {
    dom.zoomModalImage.style.transform = 'translate(' + state.zoom.translateX + 'px, ' + state.zoom.translateY + 'px) scale(' + state.zoom.scale + ')';
    dom.zoomLevelBadge.textContent = Math.round(state.zoom.scale * 100) + '%';
  }

  async function submitDecision(fixedValue) {
    if (state.isBusy || !state.currentRecord) return;
    setBusy(true);
    hideFeedback();
    try {
      const res = await runGas('saveRejectionUpdate', {
        rowNumber: state.currentRecord.rowNumber,
        errorId: state.currentRecord.errorId,
        fixed: fixedValue,
        yourComment: dom.fieldComment.value.trim()
      });
      if (!res || !res.ok) throw new Error((res && res.error) || 'Error al guardar.');
      const updated = res.updated;
      for (let i = 0; i < state.allRecords.length; i++) {
        if (state.allRecords[i].rowNumber === updated.rowNumber) {
          Object.assign(state.allRecords[i], updated);
          break;
        }
      }
      renderCurrentQueue(true);
    } catch (err) {
      showFeedback('error', err.message || 'No se pudo guardar.');
    } finally { setBusy(false); }
  }

  function setBusy(busy) {
    state.isBusy = busy;
    dom.btnSkip.disabled = busy;
    dom.btnDisagree.disabled = busy;
    dom.btnFixed.disabled = busy;
    dom.btnSync.disabled = busy;
    dom.filterTagger.disabled = busy;
  }

  function showFeedback(type, msg) {
    dom.actionFeedback.classList.remove('hidden');
    dom.actionFeedbackText.textContent = msg;
    dom.actionFeedback.className = type === 'error'
      ? 'p-3.5 rounded-lg flex items-center gap-2.5 text-sm bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container'
      : 'p-3.5 rounded-lg flex items-center gap-2.5 text-sm bg-light-surface-container dark:bg-dark-surface-container-high border border-light-primary/40';
    dom.actionFeedbackIcon.textContent = type === 'error' ? 'error' : 'check_circle';
  }
  function hideFeedback() { dom.actionFeedback.classList.add('hidden'); }

  function triggerConfetti() {
    const c = dom.confettiCanvas; const ctx = c.getContext('2d'); if (!ctx) return;
    c.width = window.innerWidth; c.height = window.innerHeight; c.classList.remove('hidden');
    const colors = ['#1D6FF2', '#10B981', '#F59E0B', '#EC4899', '#38BDF8'];
    const pieces = Array.from({ length: 140 }, function (_, i) {
      return { x: Math.random() * c.width, y: -20 - Math.random() * 200, w: 8, h: 6, vx: (Math.random() - 0.5) * 4, vy: 2.5 + Math.random() * 4, rot: Math.random() * 6, vRot: (Math.random() - 0.5) * 0.2, color: colors[i % colors.length] };
    });
    const t0 = performance.now();
    (function frame(now) {
      ctx.clearRect(0, 0, c.width, c.height);
      let active = false;
      pieces.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.04; p.rot += p.vRot;
        if (p.y < c.height + 30) active = true;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      });
      if (active && now - t0 < 4500) requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, c.width, c.height); c.classList.add('hidden'); }
    })(t0);
  }

  async function loadKpisModal() {
    dom.kpiLoading.classList.remove('hidden');
    dom.kpiTableWrapper.classList.add('hidden');
    dom.kpiTableBody.innerHTML = '';
    try {
      const res = await runGas('getStatusKpis');
      if (!res || !res.ok) throw new Error('Error KPIs');
      dom.kpiTotalPending.textContent = res.totals.pending;
      dom.kpiTotalCompleted.textContent = res.totals.completed;
      dom.kpiTotalAll.textContent = res.totals.total;

      (res.items || []).forEach(function (item) {
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container-high/50';
        const tdTagger = document.createElement('td'); tdTagger.className = 'px-4 py-3 font-semibold'; tdTagger.textContent = item.tagger;
        const tdPending = document.createElement('td'); tdPending.className = 'px-4 py-3 text-center font-mono font-semibold text-amber-700 dark:text-amber-300'; tdPending.textContent = item.pending;
        const tdCompleted = document.createElement('td'); tdCompleted.className = 'px-4 py-3 text-center font-mono font-semibold text-emerald-700 dark:text-emerald-300'; tdCompleted.textContent = item.completed;
        const tdTotal = document.createElement('td'); tdTotal.className = 'px-4 py-3 text-center font-mono'; tdTotal.textContent = item.total;
        const pct = item.total > 0 ? Math.round((item.completed / item.total) * 100) : 100;
        const tdProgress = document.createElement('td'); tdProgress.className = 'px-4 py-3 min-w-[140px]';
        const barWrap = document.createElement('div'); barWrap.className = 'flex items-center gap-2';
        const track = document.createElement('div'); track.className = 'flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden';
        const fill = document.createElement('div'); fill.className = 'h-full rounded-full ' + (item.pending === 0 ? 'bg-emerald-500' : 'bg-light-primary dark:bg-dark-primary'); fill.style.width = pct + '%';
        track.appendChild(fill);
        const pctLabel = document.createElement('span'); pctLabel.className = 'font-mono text-xs opacity-75 w-10 text-right'; pctLabel.textContent = pct + '%';
        barWrap.appendChild(track); barWrap.appendChild(pctLabel); tdProgress.appendChild(barWrap);
        const tdStatus = document.createElement('td'); tdStatus.className = 'px-4 py-3';
        const badge = document.createElement('span');
        badge.className = item.pending > 0 ? 'inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300' : 'inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300';
        badge.textContent = item.status; tdStatus.appendChild(badge);
        tr.appendChild(tdTagger); tr.appendChild(tdPending); tr.appendChild(tdCompleted); tr.appendChild(tdTotal); tr.appendChild(tdProgress); tr.appendChild(tdStatus);
        dom.kpiTableBody.appendChild(tr);
      });
      dom.kpiTableWrapper.classList.remove('hidden');
    } finally { dom.kpiLoading.classList.add('hidden'); }
  }

  window.QAPortalShared = {
    runGas: runGas,
    isSafeHttpUrl: isSafeHttpUrl,
    extractDriveFileId: extractDriveFileId,
    translateSeverity: translateSeverity,
    openZoomWithDataUrl: openZoomWithDataUrl,
    toggleTheme: function () { applyTheme(!document.documentElement.classList.contains('dark')); },
    switchToAnnotator: enterAnnotatorMode,
    showRoleSelector: showRoleSelector,
    imageMemoryCache: state.imageMemoryCache
  };

  dom.btnChooseAnnotator.addEventListener('click', enterAnnotatorMode);
  dom.btnChooseAdmin.addEventListener('click', function () {
    dom.adminLoginForm.classList.remove('hidden');
    dom.adminLoginForm.classList.add('flex');
    dom.adminLoginEmail.focus();
  });
  dom.adminLoginForm.addEventListener('submit', handleAdminLoginSubmit);
  dom.btnSwitchRole.addEventListener('click', showRoleSelector);

  dom.btnThemeToggle.addEventListener('click', window.QAPortalShared.toggleTheme);
  dom.filterTagger.addEventListener('change', function () { state.selectedTagger = dom.filterTagger.value; renderCurrentQueue(false); });
  dom.btnSync.addEventListener('click', function () { if (!state.isBusy) loadData(true); });
  dom.btnEmptySync.addEventListener('click', function () { if (!state.isBusy) loadData(true); });
  dom.btnResetSkips.addEventListener('click', function () { state.skippedRows.clear(); renderCurrentQueue(false); });
  dom.btnTranslate.addEventListener('click', handleTranslateToggle);

  dom.btnSkip.addEventListener('click', function () { if (!state.isBusy && state.currentRecord) { state.skippedRows.add(state.currentRecord.rowNumber); renderCurrentQueue(false); } });
  dom.btnDisagree.addEventListener('click', function () { submitDecision('I disagree'); });
  dom.btnFixed.addEventListener('click', function () { submitDecision('Fixed'); });

  dom.btnReloadImage.addEventListener('click', function () { if (state.currentRecord) loadDriveImage(state.currentRecord.imageUrl, true); });
  dom.previewImage.addEventListener('click', function () { openZoomWithDataUrl(state.currentImageDataUrl); });
  dom.btnZoomImage.addEventListener('click', function () { openZoomWithDataUrl(state.currentImageDataUrl); });

  dom.btnOpenKpis.addEventListener('click', function () { dom.kpiModal.classList.remove('hidden'); loadKpisModal(); });
  dom.btnCloseKpis.addEventListener('click', function () { dom.kpiModal.classList.add('hidden'); });
  dom.btnRefreshKpis.addEventListener('click', loadKpisModal);

  dom.btnCloseZoom.addEventListener('click', closeZoomModal);
  dom.btnZoomIn.addEventListener('click', function () { changeZoom(0.25); });
  dom.btnZoomOut.addEventListener('click', function () { changeZoom(-0.25); });
  dom.btnZoomReset.addEventListener('click', function () { state.zoom.scale = 1; state.zoom.translateX = 0; state.zoom.translateY = 0; applyZoomTransform(); });
  dom.zoomViewport.addEventListener('wheel', function (e) { e.preventDefault(); changeZoom(e.deltaY < 0 ? 0.15 : -0.15); }, { passive: false });
  dom.zoomViewport.addEventListener('mousedown', function (e) { if (e.button === 0) { state.zoom.isDragging = true; state.zoom.startX = e.clientX - state.zoom.translateX; state.zoom.startY = e.clientY - state.zoom.translateY; } });
  window.addEventListener('mousemove', function (e) { if (state.zoom.isDragging) { state.zoom.translateX = e.clientX - state.zoom.startX; state.zoom.translateY = e.clientY - state.zoom.startY; applyZoomTransform(); } });
  window.addEventListener('mouseup', function () { state.zoom.isDragging = false; });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeZoomModal(); dom.kpiModal.classList.add('hidden'); } });

  dom.btnApplyUpdate.addEventListener('click', function () { if (state.pendingReloadForVersion) window.location.reload(); else dom.updateBanner.classList.add('hidden'); });
  dom.btnDismissUpdate.addEventListener('click', function () { dom.updateBanner.classList.add('hidden'); });

  dom.appVersionBadge.textContent = 'v' + CLIENT_APP_VERSION;
  initTheme();
  setInterval(function () {
    if ((state.role === 'annotator' || state.role === 'admin') && !state.isBusy) {
      const pCount = state.allRecords.filter(function (r) { return r.isPending; }).length;
      runGas('checkForUpdates', CLIENT_APP_VERSION, state.allRecords.length, pCount).then(function (res) {
        if (res && res.ok && res.hasNewVersion) {
          state.pendingReloadForVersion = true;
          dom.updateBannerText.textContent = '¡Nueva versión (' + res.serverVersion + ') disponible!';
          dom.updateBanner.classList.remove('hidden');
        }
      }).catch(function () {});
    }
  }, TWO_HOURS_MS);
})();