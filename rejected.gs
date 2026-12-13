  /**
   * Portal de Rechazo QA — Backend Google Apps Script
   */

  const CONFIG = {
    APP_VERSION: '2.2.0',
    SPREADSHEET_ID: '1wUSSuteoGBBP8wCk5cbyKjsXm73fph9fPwUcHUefboE',
    SHEET_NAME: 'Rechazos customers',
    STATUS_SHEET_NAME: 'Status',
    PORTAL_URL: 'https://gomezbj.github.io/Portal-de-rechazos/',
    TIMEZONE: 'America/Caracas',
    ADMIN_WHITELIST: ['brayan.labeling@gmail.com', 'wgarcia@hi4.ai'],
    SLACK_NEW_REJECTS_THRESHOLD: 5,
    CACHE_PREFIX: 'QA_REJECTS_V2_',
    CACHE_TTL_SECONDS: 21600,
    IMAGE_CACHE_PREFIX: 'QA_IMG_V1_',
    IMAGE_CACHE_TTL_SECONDS: 3600,
    CHUNK_SIZE: 85000,
    ALLOWED_FIXED_VALUES: ['Fixed', 'I disagree', 'Not fixed yet'],
    ALLOWED_QA_VALUES: ['Approved', 'Rejected']
  };

  /* ============================================================================
  * MENÚ PERSONALIZADO EN GOOGLE SHEETS
  * ============================================================================ */

  function onOpen() {
    SpreadsheetApp.getUi()
      .createMenu('⚙️ Acciones QA')
      .addItem('📊 Envío de Status', 'menuSendStatusToSlack')
      .addItem('🔄 Update + envío forzado', 'menuForceUpdateAndSlack')
      .addItem('🔍 Review of update', 'menuReviewOfUpdate')
      .addSeparator()
      .addItem('🔐 Configurar Clave Admin', 'menuConfigureAdminPasscode')
      .addItem('🔑 Configurar Webhook Slack', 'menuConfigureSlackWebhook')
      .addItem('🖼️ Configurar API Imagen (HCTI)', 'menuConfigureHcti')
      .addToUi();
  }

  function menuConfigureAdminPasscode() {
    const ui = SpreadsheetApp.getUi();
    const res = ui.prompt(
      '🔐 Configurar Clave de Administrador',
      'Ingresa la clave/PIN que usarán los administradores autorizados en el portal:',
      ui.ButtonSet.OK_CANCEL
    );
    if (res.getSelectedButton() !== ui.Button.OK) return;

    const pass = String(res.getResponseText() || '').trim();
    if (pass.length < 4) {
      ui.alert('⚠️ Clave muy corta', 'La clave debe tener al menos 4 caracteres.', ui.ButtonSet.OK);
      return;
    }
    PropertiesService.getScriptProperties().setProperty('ADMIN_PASSCODE', pass);
    ui.alert('✅ Guardado', 'Clave de administrador guardada de forma segura.', ui.ButtonSet.OK);
  }

  function menuSendStatusToSlack() {
    const ui = SpreadsheetApp.getUi();
    try {
      const kpis = getStatusKpis();
      if (!kpis || !kpis.ok) throw new Error((kpis && kpis.error) || 'No se pudieron leer los KPIs.');
      sendSlackPayload_(buildSlackKpisPayload_(kpis, false, 0));
      ui.alert('✅ Envío exitoso', 'El reporte de Status (KPIs) se envió correctamente a Slack.', ui.ButtonSet.OK);
    } catch (err) {
      ui.alert('❌ Error al enviar Status', err && err.message ? err.message : String(err), ui.ButtonSet.OK);
    }
  }

  function menuForceUpdateAndSlack() {
    const ui = SpreadsheetApp.getUi();
    try {
      const freshData = syncDatabase();
      if (!freshData || !freshData.ok) throw new Error((freshData && freshData.error) || 'Error al sincronizar.');
      const kpis = getStatusKpis();
      if (!kpis || !kpis.ok) throw new Error((kpis && kpis.error) || 'Error al leer KPIs.');

      const props = PropertiesService.getScriptProperties();
      const todayStr = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
      const savedDate = props.getProperty('SLACK_DAILY_DATE');
      let newToday = 0;

      if (savedDate === todayStr) {
        const baselineTotal = parseInt(props.getProperty('SLACK_BASELINE_TOTAL'), 10) || 0;
        newToday = Math.max(0, freshData.totalCount - baselineTotal);
      } else {
        props.setProperties({
          SLACK_DAILY_DATE: todayStr,
          SLACK_BASELINE_TOTAL: String(freshData.totalCount)
        });
      }

      sendSlackPayload_(buildSlackKpisPayload_(kpis, true, newToday));
      props.setProperty('SLACK_UPDATE_SENT_DATE', todayStr);

      ui.alert(
        '✅ Update + Envío Forzado',
        'Caché actualizada (' + freshData.pendingCount + ' pendientes / ' + freshData.totalCount + ' registros) y notificación enviada a Slack.',
        ui.ButtonSet.OK
      );
    } catch (err) {
      ui.alert('❌ Error en Update forzado', err && err.message ? err.message : String(err), ui.ButtonSet.OK);
    }
  }

  function menuReviewOfUpdate() {
    const ui = SpreadsheetApp.getUi();
    try {
      const freshData = syncDatabase();
      if (!freshData || !freshData.ok) throw new Error((freshData && freshData.error) || 'Error al leer datos.');
      const kpis = getStatusKpis();
      if (!kpis || !kpis.ok) throw new Error((kpis && kpis.error) || 'Error al leer KPIs.');

      const props = PropertiesService.getScriptProperties();
      const now = new Date();
      const todayStr = Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy-MM-dd');
      const savedDate = props.getProperty('SLACK_DAILY_DATE');
      const baselineTotal = savedDate === todayStr
        ? (parseInt(props.getProperty('SLACK_BASELINE_TOTAL'), 10) || freshData.totalCount)
        : freshData.totalCount;
      const newToday = Math.max(0, freshData.totalCount - baselineTotal);

      const totals = kpis.totals || { pending: 0, completed: 0, total: 0 };
      const summary =
        'Versión activa del portal: v' + CONFIG.APP_VERSION + '\n' +
        'Total de registros válidos: ' + freshData.totalCount + '\n' +
        'Rechazos pendientes: ' + totals.pending + '\n' +
        'Realizados (Fixed + I disagree): ' + totals.completed + '\n' +
        'Totales gestionados: ' + totals.total + '\n' +
        'Nuevos rechazos detectados hoy: ' + newToday + '\n\n' +
        '⏰ Próximo envío diario (8:00 AM Lun-Vie):\n   ' + getNextDailyScheduleInfo_(now) + '\n' +
        '🔄 Próxima revisión automática (cada 3h Lun-Vie):\n   ' + getNextThreeHourScheduleInfo_(now, props) + '\n\n' +
        '¿Deseas enviar esta actualización a Slack ahora?';

      const answer = ui.alert('🔍 Review of Update', summary, ui.ButtonSet.YES_NO);
      if (answer === ui.Button.YES) {
        sendSlackPayload_(buildSlackKpisPayload_(kpis, newToday > 0, newToday));
        ui.alert('✅ Enviado', 'La actualización fue enviada al canal de Slack.', ui.ButtonSet.OK);
      }
    } catch (err) {
      ui.alert('❌ Error en Review of Update', err && err.message ? err.message : String(err), ui.ButtonSet.OK);
    }
  }

  function menuConfigureSlackWebhook() {
    const ui = SpreadsheetApp.getUi();
    const res = ui.prompt('🔑 Configurar Webhook de Slack', 'Pega la URL de tu Incoming Webhook:', ui.ButtonSet.OK_CANCEL);
    if (res.getSelectedButton() !== ui.Button.OK) return;
    const url = String(res.getResponseText() || '').trim();
    if (!url || url.indexOf('https://hooks.slack.com/services/') !== 0) {
      ui.alert('⚠️ URL inválida', 'Debe comenzar con https://hooks.slack.com/services/', ui.ButtonSet.OK);
      return;
    }
    PropertiesService.getScriptProperties().setProperty('SLACK_WEBHOOK_URL', url);
    ui.alert('✅ Guardado', 'SLACK_WEBHOOK_URL guardado de forma segura.', ui.ButtonSet.OK);
  }

  function menuConfigureHcti() {
    const ui = SpreadsheetApp.getUi();
    const resId = ui.prompt('🖼️ HCTI (Paso 1 de 2)', 'Ingresa tu User ID de htmlcsstoimage.com:', ui.ButtonSet.OK_CANCEL);
    if (resId.getSelectedButton() !== ui.Button.OK) return;
    const userId = String(resId.getResponseText() || '').trim();
    if (!userId) return;

    const resKey = ui.prompt('🖼️ HCTI (Paso 2 de 2)', 'Ingresa tu API Key de htmlcsstoimage.com:', ui.ButtonSet.OK_CANCEL);
    if (resKey.getSelectedButton() !== ui.Button.OK) return;
    const apiKey = String(resKey.getResponseText() || '').trim();
    if (!apiKey) return;

    PropertiesService.getScriptProperties().setProperties({ HCTI_USER_ID: userId, HCTI_API_KEY: apiKey });
    ui.alert('✅ Guardado', 'Credenciales HCTI guardadas.', ui.ButtonSet.OK);
  }

  /* ============================================================================
  * WEB APP, AUTENTICACIÓN ADMIN Y DATOS
  * ============================================================================ */

  function doGet() {
    return HtmlService.createTemplateFromFile('index')
      .evaluate()
      .setTitle('Portal de Rechazo QA — Validación CVAT')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  function include(filename) {
    return HtmlService.createHtmlOutputFromFile(filename).getContent();
  }

  function verifyAdminAccess(email, passcode) {
    const genericDenied = {
      ok: false,
      error: 'Usuario no permitido. Contactar con el admin principal para solicitar acceso QA.'
    };

    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(passcode || '').trim();
    const storedPass = String(PropertiesService.getScriptProperties().getProperty('ADMIN_PASSCODE') || '').trim();

    if (CONFIG.ADMIN_WHITELIST.indexOf(cleanEmail) === -1 || !storedPass || cleanPass !== storedPass) {
      return genericDenied;
    }

    return { ok: true, adminEmail: cleanEmail };
  }

  function getRejectsData(forceRefresh) {
    try {
      if (!forceRefresh) {
        const cached = getChunkedCache_(CONFIG.CACHE_PREFIX);
        if (cached) {
          cached.appVersion = CONFIG.APP_VERSION;
          return cached;
        }
      }

      const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
      const sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
      if (!sheet) throw new Error('No se encontró la pestaña de datos.');

      const lastRow = sheet.getLastRow();
      const lastCol = sheet.getLastColumn();
      if (lastRow < 2 || lastCol < 1) {
        return { ok: true, appVersion: CONFIG.APP_VERSION, records: [], pendingCount: 0, totalCount: 0, taggers: [], cachedAt: new Date().toISOString(), fromCache: false };
      }

      const range = sheet.getRange(1, 1, lastRow, lastCol);
      const displayValues = range.getDisplayValues();
      const formulas = range.getFormulas();
      const richTexts = range.getRichTextValues();

      const colMap = buildColumnMap_(displayValues[0]);
      const records = [];
      const taggerSet = {};

      for (let r = 1; r < displayValues.length; r++) {
        const rowDisplay = displayValues[r];
        const rowFormula = formulas[r];
        const rowRich = richTexts[r];

        const tagger = getCellText_(rowDisplay, colMap.tagger);
        const errorId = getCellText_(rowDisplay, colMap.errorId);
        const taskName = getCellText_(rowDisplay, colMap.taskName);
        const errorType = getCellText_(rowDisplay, colMap.errorType);

        if (!errorId || !taskName) continue;
        if (tagger.toLowerCase() === 'desconocido' && (!errorId || !taskName)) continue;
        if (errorType.toLowerCase() === 'task quality') continue;

        const cvatUrl = extractCellUrl_(rowDisplay, rowFormula, rowRich, colMap.cvat);
        const imageUrl = extractCellUrl_(rowDisplay, rowFormula, rowRich, colMap.image);
        const fixedVal = getCellText_(rowDisplay, colMap.fixed);
        const validationQa = getCellText_(rowDisplay, colMap.validationQa);
        const roundRaw = getCellText_(rowDisplay, colMap.round);
        const parsedRound = parseInt(roundRaw, 10);

        const isPending = fixedVal === '' || fixedVal.toLowerCase() === 'not fixed yet';

        if (tagger) taggerSet[tagger] = true;

        records.push({
          rowNumber: r + 1,
          tagger: tagger || 'Sin asignar',
          errorId: errorId,
          task: getCellText_(rowDisplay, colMap.task),
          taskName: taskName,
          objects: getCellText_(rowDisplay, colMap.objects),
          frames: getCellText_(rowDisplay, colMap.frames),
          severity: getCellText_(rowDisplay, colMap.severity),
          errorType: errorType,
          whatToDo: getCellText_(rowDisplay, colMap.whatToDo),
          whyItMatters: getCellText_(rowDisplay, colMap.whyItMatters),
          cvatText: getCellText_(rowDisplay, colMap.cvat),
          cvatUrl: cvatUrl,
          imageText: getCellText_(rowDisplay, colMap.image),
          imageUrl: imageUrl,
          round: isNaN(parsedRound) ? 1 : parsedRound,
          fixed: fixedVal,
          yourComment: getCellText_(rowDisplay, colMap.yourComment),
          statusHere: getCellText_(rowDisplay, colMap.statusHere),
          validationQa: validationQa,
          isPending: isPending
        });
      }

      const pendingCount = records.filter(function (item) { return item.isPending; }).length;
      const payload = {
        ok: true,
        appVersion: CONFIG.APP_VERSION,
        records: records,
        pendingCount: pendingCount,
        totalCount: records.length,
        taggers: Object.keys(taggerSet).sort(),
        cachedAt: new Date().toISOString(),
        fromCache: false
      };

      putChunkedCache_(CONFIG.CACHE_PREFIX, Object.assign({}, payload, { fromCache: true }), CONFIG.CACHE_TTL_SECONDS);
      return payload;
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Error al leer los registros.' };
    }
  }

  function syncDatabase() {
    clearChunkedCache_(CONFIG.CACHE_PREFIX);
    return getRejectsData(true);
  }

  function checkForUpdates(clientVersion, clientTotalCount, clientPendingCount) {
    const freshData = syncDatabase();
    if (!freshData || !freshData.ok) return { ok: false, error: 'No se pudo verificar.' };

    return {
      ok: true,
      hasNewVersion: String(clientVersion || '') !== CONFIG.APP_VERSION,
      hasNewCases:
        freshData.totalCount > (parseInt(clientTotalCount, 10) || 0) ||
        freshData.pendingCount > (parseInt(clientPendingCount, 10) || 0),
      serverVersion: CONFIG.APP_VERSION,
      data: freshData
    };
  }

  /* ============================================================================
  * GUARDADO DE ANOTADOR Y VALIDACIÓN DE ADMIN
  * ============================================================================ */

  function saveRejectionUpdate(payload) {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Solicitud inválida.' };

    const rowNumber = parseInt(payload.rowNumber, 10);
    const errorId = String(payload.errorId || '').trim();
    const fixed = String(payload.fixed || '').trim();
    const yourComment = String(payload.yourComment || '').trim().slice(0, 2000);

    if (isNaN(rowNumber) || rowNumber < 2 || !errorId) return { ok: false, error: 'Datos de fila inválidos.' };
    if (CONFIG.ALLOWED_FIXED_VALUES.indexOf(fixed) === -1) return { ok: false, error: 'Tipificación no permitida.' };

    const lock = LockService.getScriptLock();
    try {
      lock.waitLock(15000);
      const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
      const sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
      if (!sheet) throw new Error('No se encontró la pestaña de datos.');

      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
      const colMap = buildColumnMap_(headers);

      const currentErrorId = String(sheet.getRange(rowNumber, colMap.errorId + 1).getDisplayValue() || '').trim();
      if (currentErrorId !== errorId) {
        return { ok: false, error: 'El registro cambió recientemente. Sincroniza antes de guardar.' };
      }

      const props = PropertiesService.getScriptProperties();
      const todayStr = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
      let datesMap = {};
      try {
        const rawMap = props.getProperty('LAST_EDIT_DATES_JSON');
        if (rawMap) datesMap = JSON.parse(rawMap);
      } catch (e) { datesMap = {}; }

      const lastEditDate = datesMap[errorId] || props.getProperty('LAST_EDIT_DATE_' + errorId);
      const rawRound = parseInt(sheet.getRange(rowNumber, colMap.round + 1).getDisplayValue(), 10);
      let nextRound = isNaN(rawRound) || rawRound < 1 ? 1 : rawRound;

      if (lastEditDate && lastEditDate !== todayStr) {
        nextRound = nextRound + 1;
        sheet.getRange(rowNumber, colMap.round + 1).setValue(nextRound);
      }

      sheet.getRange(rowNumber, colMap.fixed + 1).setValue(fixed);
      sheet.getRange(rowNumber, colMap.yourComment + 1).setValue(yourComment);

      SpreadsheetApp.flush();
      datesMap[errorId] = todayStr;
      props.setProperty('LAST_EDIT_DATES_JSON', JSON.stringify(datesMap));
      clearChunkedCache_(CONFIG.CACHE_PREFIX);

      return {
        ok: true,
        updated: {
          rowNumber: rowNumber,
          errorId: errorId,
          round: nextRound,
          fixed: fixed,
          yourComment: yourComment,
          isPending: fixed === '' || fixed.toLowerCase() === 'not fixed yet'
        }
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'No se pudo guardar.' };
    } finally {
      lock.releaseLock();
    }
  }

  function saveAdminValidation(payload) {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Solicitud inválida.' };

    const adminEmail = String(payload.adminEmail || '').trim().toLowerCase();
    if (CONFIG.ADMIN_WHITELIST.indexOf(adminEmail) === -1) {
      return { ok: false, error: 'Usuario no permitido. Contactar con el admin principal para solicitar acceso QA.' };
    }

    const rowNumber = parseInt(payload.rowNumber, 10);
    const errorId = String(payload.errorId || '').trim();
    const decision = String(payload.decision || '').trim();
    const yourComment = String(payload.yourComment || '').trim().slice(0, 2000);

    if (isNaN(rowNumber) || rowNumber < 2 || !errorId) return { ok: false, error: 'Datos de fila inválidos.' };
    if (CONFIG.ALLOWED_QA_VALUES.indexOf(decision) === -1) return { ok: false, error: 'Decisión QA no permitida.' };

    const lock = LockService.getScriptLock();
    try {
      lock.waitLock(15000);
      const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
      const sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
      if (!sheet) throw new Error('No se encontró la pestaña de datos.');

      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
      const colMap = buildColumnMap_(headers);

      const currentErrorId = String(sheet.getRange(rowNumber, colMap.errorId + 1).getDisplayValue() || '').trim();
      if (currentErrorId !== errorId) {
        return { ok: false, error: 'El registro cambió recientemente. Sincroniza antes de validar.' };
      }

      const rawRound = parseInt(sheet.getRange(rowNumber, colMap.round + 1).getDisplayValue(), 10);
      let nextRound = isNaN(rawRound) || rawRound < 1 ? 1 : rawRound;
      let nextFixed = String(sheet.getRange(rowNumber, colMap.fixed + 1).getDisplayValue() || '').trim();
      let nextStatus = String(sheet.getRange(rowNumber, colMap.statusHere + 1).getDisplayValue() || '').trim();

      if (decision === 'Rejected') {
        nextRound = nextRound + 1;
        nextFixed = 'Not fixed yet';
        nextStatus = 'Reopened';
        sheet.getRange(rowNumber, colMap.round + 1).setValue(nextRound);
        sheet.getRange(rowNumber, colMap.fixed + 1).setValue(nextFixed);
        sheet.getRange(rowNumber, colMap.statusHere + 1).setValue(nextStatus);
      }

      sheet.getRange(rowNumber, colMap.validationQa + 1).setValue(decision);
      sheet.getRange(rowNumber, colMap.yourComment + 1).setValue(yourComment);

      SpreadsheetApp.flush();
      clearChunkedCache_(CONFIG.CACHE_PREFIX);

      return {
        ok: true,
        updated: {
          rowNumber: rowNumber,
          errorId: errorId,
          round: nextRound,
          fixed: nextFixed,
          statusHere: nextStatus,
          validationQa: decision,
          yourComment: yourComment,
          isPending: nextFixed === '' || nextFixed.toLowerCase() === 'not fixed yet'
        }
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Error al guardar validación.' };
    } finally {
      lock.releaseLock();
    }
  }

  /* ============================================================================
  * AUTOMATIZACIÓN DE SLACK (8AM LUN-VIE SIN EXCEPCIÓN + CADA 3H ANTI-SPAM)
  * ============================================================================ */

  function sendDailySlackKpis() {
    const now = new Date();
    const dayOfWeek = parseInt(Utilities.formatDate(now, CONFIG.TIMEZONE, 'u'), 10);
    if (dayOfWeek < 1 || dayOfWeek > 5) return;

    const freshData = syncDatabase();
    const kpis = getStatusKpis();
    if (!kpis || !kpis.ok) throw new Error((kpis && kpis.error) || 'Error leyendo KPIs.');

    if (freshData && freshData.ok) {
      const props = PropertiesService.getScriptProperties();
      const todayStr = Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy-MM-dd');
      props.setProperties({
        SLACK_DAILY_DATE: todayStr,
        SLACK_BASELINE_TOTAL: String(freshData.totalCount)
      });
    }

    sendSlackPayload_(buildSlackKpisPayload_(kpis, false, 0));
  }

  function scheduledThreeHourUpdate() {
    const now = new Date();
    const dayOfWeek = parseInt(Utilities.formatDate(now, CONFIG.TIMEZONE, 'u'), 10);
    if (dayOfWeek < 1 || dayOfWeek > 5) return;

    const props = PropertiesService.getScriptProperties();
    props.setProperty('LAST_THREE_HOUR_CHECK_MS', String(Date.now()));

    const freshData = syncDatabase();
    if (!freshData || !freshData.ok) return;

    const todayStr = Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy-MM-dd');
    const savedDate = props.getProperty('SLACK_DAILY_DATE');

    if (savedDate !== todayStr) {
      props.setProperties({
        SLACK_DAILY_DATE: todayStr,
        SLACK_BASELINE_TOTAL: String(freshData.totalCount)
      });
      return;
    }

    if (props.getProperty('SLACK_UPDATE_SENT_DATE') === todayStr) {
      return;
    }

    const baselineTotal = parseInt(props.getProperty('SLACK_BASELINE_TOTAL'), 10) || 0;
    const newToday = freshData.totalCount - baselineTotal;

    if (newToday > CONFIG.SLACK_NEW_REJECTS_THRESHOLD) {
      const kpis = getStatusKpis();
      if (kpis && kpis.ok) {
        sendSlackPayload_(buildSlackKpisPayload_(kpis, true, newToday));
        props.setProperty('SLACK_UPDATE_SENT_DATE', todayStr);
      }
    }
  }

  function setupSlackAndTriggers() {
    const triggers = ScriptApp.getProjectTriggers();
    for (let i = 0; i < triggers.length; i++) {
      const fn = triggers[i].getHandlerFunction();
      if (fn === 'scheduledTwoHourUpdate' || fn === 'scheduledThreeHourUpdate' || fn === 'sendDailySlackKpis') {
        ScriptApp.deleteTrigger(triggers[i]);
      }
    }

    ScriptApp.newTrigger('sendDailySlackKpis')
      .timeBased()
      .everyDays(1)
      .atHour(8)
      .inTimezone(CONFIG.TIMEZONE)
      .create();

    ScriptApp.newTrigger('scheduledThreeHourUpdate')
      .timeBased()
      .everyHours(3)
      .create();

    PropertiesService.getScriptProperties().setProperty('LAST_THREE_HOUR_CHECK_MS', String(Date.now()));
  }

  function generateKpisImageUrl_(kpis) {
    const props = PropertiesService.getScriptProperties();
    const userId = String(props.getProperty('HCTI_USER_ID') || '').trim();
    const apiKey = String(props.getProperty('HCTI_API_KEY') || '').trim();

    if (userId && apiKey) {
      try {
        const template = buildKpisHtmlAndCss_(kpis);
        const resp = UrlFetchApp.fetch('https://hcti.io/v1/image', {
          method: 'post',
          contentType: 'application/json',
          headers: { Authorization: 'Basic ' + Utilities.base64Encode(userId + ':' + apiKey) },
          payload: JSON.stringify({
            html: template.html,
            css: template.css,
            google_fonts: 'Space Grotesk|Inter|Space Mono',
            device_scale: 2
          }),
          muteHttpExceptions: true
        });
        if (resp.getResponseCode() >= 200 && resp.getResponseCode() < 300) {
          const parsed = JSON.parse(resp.getContentText());
          if (parsed && parsed.url) return parsed.url;
        }
      } catch (e) {}
    }
    return generateQuickChartFallbackUrl_(kpis);
  }

  function buildKpisHtmlAndCss_(kpis) {
    const totals = kpis.totals || { pending: 0, completed: 0, total: 0 };
    const rowsHtml = (kpis.items || []).map(function (item) {
      const pct = item.total > 0 ? Math.round((item.completed / item.total) * 100) : 100;
      const isDone = item.pending === 0;
      return (
        '<tr>' +
          '<td class="td-name">' + escapeHtml_(item.tagger) + '</td>' +
          '<td class="td-num td-amber">' + item.pending + '</td>' +
          '<td class="td-num td-emerald">' + item.completed + '</td>' +
          '<td class="td-num td-white">' + item.total + '</td>' +
          '<td class="td-progress"><div class="prog-wrap"><div class="prog-track"><div class="prog-fill ' + (isDone ? 'fill-done' : 'fill-progress') + '" style="width:' + pct + '%"></div></div><span class="prog-pct">' + pct + '%</span></div></td>' +
          '<td><span class="badge ' + (isDone ? 'badge-done' : 'badge-pending') + '">' + escapeHtml_(item.status) + '</span></td>' +
        '</tr>'
      );
    }).join('');

    const html =
      '<div class="panel">' +
        '<div class="panel-header"><div class="title-wrap"><div class="icon-box">📊</div><div><h1>Panel de KPIs — Progreso de Rechazos</h1><p>Rechazos pendientes, realizados y totales gestionados por anotador</p></div></div></div>' +
        '<div class="cards">' +
          '<div class="card card-amber"><span class="card-label">RECHAZOS PENDIENTES</span><div class="card-val val-amber">' + totals.pending + '</div></div>' +
          '<div class="card card-emerald"><span class="card-label">REALIZADOS</span><div class="card-val val-emerald">' + totals.completed + '</div></div>' +
          '<div class="card card-blue"><span class="card-label">TOTALES GESTIONADOS</span><div class="card-val val-blue">' + totals.total + '</div></div>' +
        '</div>' +
        '<div class="table-box"><table><thead><tr><th>Anotador</th><th class="th-center">Pendientes</th><th class="th-center">Realizados</th><th class="th-center">Gestionados</th><th>Progreso</th><th>Estado</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
      '</div>';

    const css =
      '* { box-sizing: border-box; margin: 0; padding: 0; }' +
      'body { background: #050911; font-family: "Inter", sans-serif; padding: 16px; width: 840px; }' +
      '.panel { background: #0B1222; border: 1px solid #1E293B; border-radius: 16px; padding: 24px; color: #F8FAFC; }' +
      '.panel-header { border-bottom: 1px solid #1E293B; padding-bottom: 16px; margin-bottom: 20px; }' +
      '.title-wrap { display: flex; align-items: center; gap: 12px; }' +
      '.icon-box { width: 38px; height: 38px; border-radius: 10px; background: rgba(29,111,242,0.18); display: flex; align-items: center; justify-content: center; font-size: 18px; }' +
      '.title-wrap h1 { font-family: "Space Grotesk", sans-serif; font-size: 18px; font-weight: 700; color: #F8FAFC; }' +
      '.title-wrap p { font-size: 12px; color: #94A3B8; margin-top: 2px; }' +
      '.cards { display: flex; gap: 16px; margin-bottom: 20px; }' +
      '.card { flex: 1; padding: 16px; border-radius: 12px; }' +
      '.card-amber { background: rgba(245, 158, 11, 0.10); border: 1px solid rgba(245, 158, 11, 0.30); }' +
      '.card-emerald { background: rgba(16, 185, 129, 0.10); border: 1px solid rgba(16, 185, 129, 0.30); }' +
      '.card-blue { background: rgba(29, 111, 242, 0.12); border: 1px solid rgba(29, 111, 242, 0.32); }' +
      '.card-label { font-size: 11px; font-weight: 700; letter-spacing: 0.05em; }' +
      '.card-amber .card-label, .val-amber { color: #FCD34D; }' +
      '.card-emerald .card-label, .val-emerald { color: #6EE7B7; }' +
      '.card-blue .card-label, .val-blue { color: #93C5FD; }' +
      '.card-val { font-family: "Space Grotesk", sans-serif; font-size: 26px; font-weight: 700; margin-top: 6px; }' +
      '.table-box { border: 1px solid #1E293B; border-radius: 12px; overflow: hidden; }' +
      'table { width: 100%; border-collapse: collapse; font-size: 13px; }' +
      'thead tr { background: #1E293B; color: #F8FAFC; text-align: left; }' +
      'th { padding: 12px 16px; font-weight: 600; }' +
      '.th-center, .td-num { text-align: center; }' +
      'tbody tr { border-top: 1px solid #1E293B; }' +
      'td { padding: 12px 16px; }' +
      '.td-name { font-weight: 600; color: #F8FAFC; }' +
      '.td-num { font-family: "Space Mono", monospace; font-weight: 700; }' +
      '.td-amber { color: #FCD34D; }' +
      '.td-emerald { color: #6EE7B7; }' +
      '.td-white { color: #F8FAFC; font-weight: 400; }' +
      '.prog-wrap { display: flex; align-items: center; gap: 10px; min-width: 140px; }' +
      '.prog-track { flex: 1; height: 8px; border-radius: 999px; background: #334155; overflow: hidden; }' +
      '.prog-fill { height: 100%; border-radius: 999px; }' +
      '.fill-done { background: #10B981; }' +
      '.fill-progress { background: #1D6FF2; }' +
      '.prog-pct { font-family: "Space Mono", monospace; font-size: 11px; color: #94A3B8; width: 34px; text-align: right; }' +
      '.badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; }' +
      '.badge-done { background: rgba(16, 185, 129, 0.20); color: #6EE7B7; }' +
      '.badge-pending { background: rgba(244, 63, 94, 0.20); color: #FDA4AF; }';

    return { html: html, css: css };
  }

  function generateQuickChartFallbackUrl_(kpis) {
    const items = kpis.items || [];
    const totals = kpis.totals || { pending: 0, completed: 0, total: 0 };
    const chartConfig = {
      type: 'horizontalBar',
      data: {
        labels: items.map(function (it) { return it.tagger; }),
        datasets: [
          { label: 'Realizados', data: items.map(function (it) { return it.completed; }), backgroundColor: '#10B981' },
          { label: 'Pendientes', data: items.map(function (it) { return it.pending; }), backgroundColor: '#F59E0B' }
        ]
      },
      options: {
        title: { display: true, text: 'Progreso (' + totals.completed + ' / ' + totals.total + ')', fontColor: '#F8FAFC' },
        legend: { position: 'bottom', labels: { fontColor: '#CBD5E1' } },
        scales: { xAxes: [{ stacked: true, ticks: { fontColor: '#94A3B8', beginAtZero: true } }], yAxes: [{ stacked: true, ticks: { fontColor: '#F8FAFC' } }] },
        plugins: { datalabels: { display: false } }
      }
    };
    return 'https://quickchart.io/chart?width=720&height=' + Math.max(260, 110 + items.length * 38) + '&backgroundColor=%23080E1A&c=' + encodeURIComponent(JSON.stringify(chartConfig));
  }

  function buildSlackKpisPayload_(kpis, isUpdateAlert, newRejectsCount) {
    const totals = kpis.totals || { pending: 0, completed: 0, total: 0 };
    const dateLabel = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm');
    const imageUrl = generateKpisImageUrl_(kpis);

    const headerTitle = isUpdateAlert
      ? '🚨 Actualización de Rechazos QA' + (newRejectsCount > 0 ? ' (+' + newRejectsCount + ' nuevos hoy)' : '')
      : '📊 Reporte Diario de KPIs — Portal de Rechazo QA';

    const introText = isUpdateAlert
      ? '<!channel> Se ha generado una actualización de rechazos' + (newRejectsCount > 0 ? ' (*' + newRejectsCount + ' nuevos* hoy)' : '') + '. Estado actualizado (*' + dateLabel + '*):'
      : '<!channel> Buen día. Resumen diario de rechazos pendientes y gestionados (*' + dateLabel + '*):';

    const summaryLine = '⏳ *Pendientes:* ' + totals.pending + '   |   ✅ *Realizados:* ' + totals.completed + '   |   📦 *Totales gestionados:* ' + totals.total;

    const blocks = [
      { type: 'header', text: { type: 'plain_text', text: headerTitle, emoji: true } },
      { type: 'section', text: { type: 'mrkdwn', text: introText + '\n\n' + summaryLine } }
    ];

    if (imageUrl) {
      blocks.push({ type: 'image', image_url: imageUrl, alt_text: 'Panel de KPIs — Progreso de Rechazos' });
    }

    blocks.push({
      type: 'section',
      text: { type: 'mrkdwn', text: '👉 *<' + CONFIG.PORTAL_URL + '|🚀 Abrir Portal de Rechazo QA>*' }
    });

    return { blocks: blocks };
  }

  function sendSlackPayload_(payload) {
    const webhookUrl = String(PropertiesService.getScriptProperties().getProperty('SLACK_WEBHOOK_URL') || '').trim();
    if (!webhookUrl || webhookUrl.indexOf('https://hooks.slack.com/services/') !== 0) {
      throw new Error('Falta configurar SLACK_WEBHOOK_URL en el menú ⚙️ Acciones QA.');
    }
    const response = UrlFetchApp.fetch(webhookUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) {
      throw new Error('Error de Slack (' + response.getResponseCode() + '): ' + response.getContentText());
    }
  }

  /* ============================================================================
  * KPIS, TRADUCCIÓN, IMÁGENES Y AUXILIARES
  * ============================================================================ */

  function getStatusKpis() {
    try {
      const dataRes = getRejectsData(false);
      if (!dataRes || !dataRes.ok) throw new Error((dataRes && dataRes.error) || 'Error al leer registros.');

      const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
      const statusSheet = ss.getSheetByName(CONFIG.STATUS_SHEET_NAME);
      const orderedTaggers = [];
      const seenTaggers = {};

      if (statusSheet && statusSheet.getLastRow() >= 2) {
        const statusCols = statusSheet.getRange(2, 1, Math.min(statusSheet.getLastRow() - 1, 50), 1).getDisplayValues();
        for (let i = 0; i < statusCols.length; i++) {
          const name = String(statusCols[i][0] || '').trim();
          if (!name || name.toLowerCase() === 'task') break;
          if (!seenTaggers[name]) { seenTaggers[name] = true; orderedTaggers.push(name); }
        }
      }

      const countsByTagger = {};
      const records = dataRes.records || [];
      for (let i = 0; i < records.length; i++) {
        const rec = records[i];
        const tagger = rec.tagger || 'Sin asignar';
        if (!countsByTagger[tagger]) countsByTagger[tagger] = { pending: 0, completed: 0 };
        if (rec.isPending) countsByTagger[tagger].pending += 1;
        else countsByTagger[tagger].completed += 1;
        if (!seenTaggers[tagger]) { seenTaggers[tagger] = true; orderedTaggers.push(tagger); }
      }

      const items = [];
      let sumPending = 0;
      let sumCompleted = 0;
      for (let i = 0; i < orderedTaggers.length; i++) {
        const name = orderedTaggers[i];
        const c = countsByTagger[name] || { pending: 0, completed: 0 };
        sumPending += c.pending;
        sumCompleted += c.completed;
        items.push({
          tagger: name,
          pending: c.pending,
          completed: c.completed,
          total: c.pending + c.completed,
          status: c.pending > 0 ? 'Rechazos pendientes' : 'Sin rechazos'
        });
      }

      return { ok: true, items: items, totals: { pending: sumPending, completed: sumCompleted, total: sumPending + sumCompleted } };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'No se pudieron cargar los KPIs.' };
    }
  }

  function translateTextsToSpanish(payload) {
    try {
      if (!payload || typeof payload !== 'object') return { ok: false, error: 'Datos inválidos.' };
      const t = function (txt) { const c = String(txt || '').trim(); return c ? LanguageApp.translate(c, '', 'es') : ''; };
      return { ok: true, translated: { errorType: t(payload.errorType), whatToDo: t(payload.whatToDo), whyItMatters: t(payload.whyItMatters) } };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Error al traducir.' };
    }
  }

  function getDriveImageBase64(imageUrl) {
    try {
      const fileId = extractDriveFileId_(imageUrl);
      if (!fileId) return { ok: false, error: 'Enlace de imagen no válido.' };

      const cache = CacheService.getScriptCache();
      const cacheKey = CONFIG.IMAGE_CACHE_PREFIX + fileId;
      const cachedDataUrl = cache.get(cacheKey);
      if (cachedDataUrl) return { ok: true, dataUrl: cachedDataUrl, fileId: fileId, fromCache: true };

      const file = DriveApp.getFileById(fileId);
      const blob = file.getBlob();
      const contentType = blob.getContentType() || 'image/png';
      if (contentType.indexOf('image/') !== 0) return { ok: false, error: 'Archivo no es imagen.' };

      const bytes = blob.getBytes();
      if (bytes.length > 5 * 1024 * 1024) return { ok: false, error: 'La imagen supera 5 MB.' };

      const dataUrl = 'data:' + contentType + ';base64,' + Utilities.base64Encode(bytes);
      if (dataUrl.length < CONFIG.CHUNK_SIZE) cache.put(cacheKey, dataUrl, CONFIG.IMAGE_CACHE_TTL_SECONDS);
      return { ok: true, dataUrl: dataUrl, fileId: fileId, fromCache: false };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'No se pudo acceder a la imagen.' };
    }
  }

  function getNextDailyScheduleInfo_(now) {
    const hour = parseInt(Utilities.formatDate(now, CONFIG.TIMEZONE, 'H'), 10);
    const dow = parseInt(Utilities.formatDate(now, CONFIG.TIMEZONE, 'u'), 10);
    let daysToAdd = 0;
    if (dow >= 1 && dow <= 5 && hour < 8) daysToAdd = 0;
    else if (dow === 5 && hour >= 8) daysToAdd = 3;
    else if (dow === 6) daysToAdd = 2;
    else if (dow === 7) daysToAdd = 1;
    else daysToAdd = 1;

    const targetDateStr = Utilities.formatDate(new Date(now.getTime() + daysToAdd * 86400000), CONFIG.TIMEZONE, 'yyyy-MM-dd');
    const nextRun = Utilities.parseDate(targetDateStr + ' 08:00:00', CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    return Utilities.formatDate(nextRun, CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm') + ' (en ' + formatRemainingMs_(Math.max(0, nextRun.getTime() - now.getTime())) + ')';
  }

  function getNextThreeHourScheduleInfo_(now, props) {
    const lastMs = parseInt(props.getProperty('LAST_THREE_HOUR_CHECK_MS'), 10);
    if (!lastMs) return 'Pendiente (ejecuta setupSlackAndTriggers en Apps Script)';
    const nextMs = lastMs + 3 * 3600 * 1000;
    const diffMs = Math.max(0, nextMs - now.getTime());
    return diffMs === 0 ? 'Inminente' : Utilities.formatDate(new Date(nextMs), CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm') + ' (en ' + formatRemainingMs_(diffMs) + ')';
  }

  function formatRemainingMs_(ms) {
    const totalMin = Math.ceil(ms / 60000);
    const days = Math.floor(totalMin / 1440);
    const hours = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    const parts = [];
    if (days > 0) parts.push(days + 'd');
    if (hours > 0) parts.push(hours + 'h');
    parts.push(mins + 'm');
    return parts.join(' ');
  }

  function escapeHtml_(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function buildColumnMap_(headerRow) {
    const indexByName = {};
    for (let i = 0; i < headerRow.length; i++) {
      const key = String(headerRow[i] || '').trim().toLowerCase();
      if (key) indexByName[key] = i;
    }
    return {
      tagger: indexByName['tagger'] !== undefined ? indexByName['tagger'] : 0,
      errorId: indexByName['error id'] !== undefined ? indexByName['error id'] : 1,
      task: indexByName['task'] !== undefined ? indexByName['task'] : 2,
      taskName: indexByName['task name'] !== undefined ? indexByName['task name'] : 3,
      objects: indexByName['objects'] !== undefined ? indexByName['objects'] : 4,
      frames: indexByName['frames'] !== undefined ? indexByName['frames'] : 5,
      severity: indexByName['severity'] !== undefined ? indexByName['severity'] : 6,
      errorType: indexByName['error type'] !== undefined ? indexByName['error type'] : 7,
      whatToDo: indexByName['what to do'] !== undefined ? indexByName['what to do'] : 8,
      whyItMatters: indexByName['why it matters'] !== undefined ? indexByName['why it matters'] : 9,
      cvat: indexByName['cvat'] !== undefined ? indexByName['cvat'] : 10,
      image: indexByName['image'] !== undefined ? indexByName['image'] : 11,
      round: indexByName['round'] !== undefined ? indexByName['round'] : 12,
      fixed: indexByName['fixed?'] !== undefined ? indexByName['fixed?'] : 13,
      yourComment: indexByName['your comment'] !== undefined ? indexByName['your comment'] : 14,
      statusHere: indexByName['status here'] !== undefined ? indexByName['status here'] : 15,
      validationQa: indexByName['validation qa'] !== undefined ? indexByName['validation qa'] : 16
    };
  }

  function getCellText_(rowDisplay, colIndex) {
    if (colIndex === undefined || colIndex < 0 || colIndex >= rowDisplay.length) return '';
    return String(rowDisplay[colIndex] || '').trim();
  }

  function extractCellUrl_(rowDisplay, rowFormula, rowRich, colIndex) {
    if (colIndex === undefined || colIndex < 0 || colIndex >= rowDisplay.length) return '';
    const rich = rowRich[colIndex];
    if (rich) {
      const directLink = rich.getLinkUrl();
      if (directLink) return directLink;
      const runs = rich.getRuns();
      for (let i = 0; i < runs.length; i++) {
        const runLink = runs[i].getLinkUrl();
        if (runLink) return runLink;
      }
    }
    const formula = String(rowFormula[colIndex] || '');
    if (formula) {
      const match = formula.match(/=HYPERLINK\(\s*["']([^"']+)["']/i);
      if (match && match[1]) return match[1];
    }
    const display = String(rowDisplay[colIndex] || '').trim();
    return /^https?:\/\//i.test(display) ? display : '';
  }

  function extractDriveFileId_(url) {
    if (!url) return null;
    const match = String(url).trim().match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/) || String(url).trim().match(/[?&]id=([a-zA-Z0-9_-]{10,})/) || String(url).trim().match(/\/d\/([a-zA-Z0-9_-]{10,})/);
    return match ? match[1] : null;
  }

  function putChunkedCache_(prefix, dataObj, ttlSeconds) {
    const cache = CacheService.getScriptCache();
    const json = JSON.stringify(dataObj);
    const totalChunks = Math.ceil(json.length / CONFIG.CHUNK_SIZE);
    for (let i = 0; i < totalChunks; i++) cache.put(prefix + 'CHUNK_' + i, json.slice(i * CONFIG.CHUNK_SIZE, (i + 1) * CONFIG.CHUNK_SIZE), ttlSeconds);
    cache.put(prefix + 'META', JSON.stringify({ chunks: totalChunks }), ttlSeconds);
  }

  function getChunkedCache_(prefix) {
    const cache = CacheService.getScriptCache();
    const metaRaw = cache.get(prefix + 'META');
    if (!metaRaw) return null;
    try {
      const meta = JSON.parse(metaRaw);
      const keys = [];
      for (let i = 0; i < meta.chunks; i++) keys.push(prefix + 'CHUNK_' + i);
      const chunksMap = cache.getAll(keys);
      let json = '';
      for (let i = 0; i < meta.chunks; i++) { if (!chunksMap[prefix + 'CHUNK_' + i]) return null; json += chunksMap[prefix + 'CHUNK_' + i]; }
      return JSON.parse(json);
    } catch (e) { return null; }
  }

  function clearChunkedCache_(prefix) {
    const cache = CacheService.getScriptCache();
    const metaRaw = cache.get(prefix + 'META');
    const keysToRemove = [prefix + 'META'];
    if (metaRaw) {
      try {
        const meta = JSON.parse(metaRaw);
        for (let i = 0; i < meta.chunks; i++) keysToRemove.push(prefix + 'CHUNK_' + i);
      } catch (e) {}
    }
    cache.removeAll(keysToRemove);
  }