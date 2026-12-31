var APP_ID = 'edit';
var STORAGE_KEY = 'edit-state';
var CACHE_KEY = 'edit-cache';
var ADMIN_EMAIL = 'roca.jlr@gmail.com';
var DATA_VERSION = 1;

var VIEWS = {
  armario: { title: 'Mi armario' },
  looks: { title: 'Mis looks', phase: 'FASE 5', text: 'Composici\u00F3n y guardado de conjuntos con tus prendas reales.' },
  estilista: { title: 'Mi estilista', phase: 'FASE 6 y FASE 7', text: 'Motor de reglas locales, \u00ABNo s\u00E9 qu\u00E9 ponerme\u00BB y aprendizaje por valoraciones.' },
  inspiracion: { title: 'Inspiraci\u00F3n', phase: 'FASE 8', text: 'Referencias manuales, Wardrobe Diagnosis y Wardrobe Gaps.' },
  agenda: { title: 'Mi agenda', phase: 'FASE 9', text: 'Calendario de looks y planificaci\u00F3n semanal.' },
  config: { title: 'Configuraci\u00F3n', phase: 'FASE 1' }
};

var supabaseClient = null;
var supabaseChannel = null;
var currentUserEmail = null;
var appData = createEmptyData();
var currentView = 'armario';
var lastSavedAt = null;
var reviewQueue = [];
var importBusy = false;
var importProgress = '';
var garmentThumbUrls = {};

function createEmptyData() {
  return {
    version: DATA_VERSION,
    garments: [],
    outfits: [],
    stylePreferences: {},
    outfitFeedback: [],
    outfitCalendar: [],
    trendReferences: [],
    photoSyncStatus: { lastImport: null, imported: 0, pending: 0, errors: [] },
    photoSyncHistory: [],
    wishlist: [],
    diagnoses: []
  };
}

function normalizeData(raw) {
  var base = createEmptyData();
  if (!raw || typeof raw !== 'object') return base;
  var arrays = ['garments', 'outfits', 'outfitFeedback', 'outfitCalendar', 'trendReferences', 'photoSyncHistory', 'wishlist', 'diagnoses'];
  for (var i = 0; i < arrays.length; i++) {
    var key = arrays[i];
    if (Array.isArray(raw[key])) base[key] = raw[key];
  }
  if (raw.stylePreferences && typeof raw.stylePreferences === 'object') base.stylePreferences = raw.stylePreferences;
  if (raw.photoSyncStatus && typeof raw.photoSyncStatus === 'object') {
    base.photoSyncStatus = {
      lastImport: raw.photoSyncStatus.lastImport || null,
      imported: raw.photoSyncStatus.imported || 0,
      pending: raw.photoSyncStatus.pending || 0,
      errors: Array.isArray(raw.photoSyncStatus.errors) ? raw.photoSyncStatus.errors : []
    };
  }
  return base;
}

function loadStateLocal() {
  try { var s = localStorage.getItem(STORAGE_KEY); return s ? JSON.parse(s) : null; } catch(e) { return null; }
}

function saveStateLocal() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(appData)); } catch(e) {}
}

function cacheState(data) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch(e) {}
}

function loadCachedState() {
  try { var s = localStorage.getItem(CACHE_KEY); return s ? JSON.parse(s) : null; } catch(e) { return null; }
}

function initSupabase() {
  if (typeof supabase !== 'undefined' && supabase.createClient) {
    supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
}

function handleGoogleLogin() {
  if (!supabaseClient) return;
  var btn = document.getElementById('btnGoogleLogin');
  btn.disabled = true;
  btn.innerHTML =
    '<svg class="spinner" width="20" height="20" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><path d="M12 2v4"/></svg>' +
    ' Iniciando sesi\u00F3n\u2026';
  supabaseClient.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + window.location.pathname }
  });
}

function checkSession() {
  if (!supabaseClient) return Promise.resolve(null);
  return supabaseClient.auth.getSession().then(function(result) {
    var session = result.data ? result.data.session : null;
    if (!session) return null;
    return supabaseClient.from('allowed_emails')
      .select('email').in('app_id', [APP_ID, 'all'])
      .eq('email', session.user.email).maybeSingle()
      .then(function(res) {
        if (res.data) {
          currentUserEmail = session.user.email;
          return session.user.email;
        }
        supabaseClient.auth.signOut();
        showToast('No tienes permiso para acceder');
        return null;
      }).catch(function() {
        currentUserEmail = session.user.email;
        return session.user.email;
      });
  }).catch(function() { return null; });
}

function supabaseSave(data) {
  if (!supabaseClient || !currentUserEmail) return Promise.resolve();
  return supabaseClient.from('app_data').upsert({
    app_id: APP_ID,
    data: data,
    updated_at: new Date().toISOString()
  }).then(function(res) {
    if (res.error) throw res.error;
    lastSavedAt = new Date();
  });
}

function supabaseLoad() {
  if (!supabaseClient || !currentUserEmail) return Promise.resolve(null);
  return supabaseClient.from('app_data')
    .select('data, updated_at').eq('app_id', APP_ID).maybeSingle()
    .then(function(res) {
      if (res.data && res.data.data) {
        if (res.data.updated_at) lastSavedAt = new Date(res.data.updated_at);
        return res.data.data;
      }
      return null;
    }).catch(function() { return null; });
}

function supabaseOnChange(payload) {
  if (!payload.new || !payload.new.data) return;
  appData = normalizeData(payload.new.data);
  if (payload.new.updated_at) lastSavedAt = new Date(payload.new.updated_at);
  saveStateLocal();
  cacheState(appData);
  refreshCurrentView();
}

function supabaseSubscribe() {
  if (!supabaseClient || !currentUserEmail) return;
  supabaseChannel = supabaseClient.channel('edit-changes')
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'app_data', filter: 'app_id=eq.' + APP_ID },
      supabaseOnChange
    )
    .subscribe();
}

function supabaseUnsubscribe() {
  if (supabaseChannel) {
    supabaseClient.removeChannel(supabaseChannel);
    supabaseChannel = null;
  }
}

function showLogin() {
  document.getElementById('viewLogin').classList.remove('hidden');
  document.getElementById('viewApp').classList.add('hidden');
}

function hideLogin() {
  document.getElementById('viewLogin').classList.add('hidden');
  document.getElementById('viewApp').classList.remove('hidden');
}

function saveToSupabase() {
  saveStateLocal();
  cacheState(appData);
  return supabaseSave(appData);
}

function loadData() {
  return supabaseLoad().then(function(data) {
    if (data) {
      appData = normalizeData(data);
    } else {
      var local = loadStateLocal();
      var cached = loadCachedState();
      appData = normalizeData(local || cached);
    }
    saveStateLocal();
    cacheState(appData);
    return supabaseSave(appData);
  }).catch(function() {
    var local = loadStateLocal();
    var cached = loadCachedState();
    appData = normalizeData(local || cached);
    saveStateLocal();
    cacheState(appData);
  });
}

function newGarmentId() {
  return 'g_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function allImages() {
  var out = [];
  for (var i = 0; i < appData.garments.length; i++) {
    var g = appData.garments[i];
    var imgs = g.images || [];
    for (var j = 0; j < imgs.length; j++) {
      out.push({ garment: g, image: imgs[j] });
    }
  }
  return out;
}

function formatDate(iso) {
  if (!iso) return 'Nunca';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return 'Nunca';
  return d.toLocaleString('es-ES');
}

function setImportProgress(text, busy) {
  importProgress = text || '';
  importBusy = busy === undefined ? importBusy : busy;
  if (currentView === 'armario') renderArmario();
}

function processOneFile(file) {
  return PhotoHash.sha256(file).then(function (ref) {
    var existing = allImages();
    for (var i = 0; i < existing.length; i++) {
      if (existing[i].image.photo_ref === ref) return { type: 'dup' };
    }
    return PhotoHash.analyze(file).then(function (info) {
      var best = null;
      var bestDist = 65;
      for (var k = 0; k < existing.length; k++) {
        var dist = PhotoHash.hamming(info.phash, existing[k].image.phash);
        if (dist < bestDist) {
          bestDist = dist;
          best = existing[k];
        }
      }
      if (bestDist <= 5) return { type: 'dup' };

      var imageObj = {
        photo_ref: ref,
        phash: info.phash,
        palette: info.palette,
        width: info.width,
        height: info.height
      };
      return PhotoStore.put(ref, 'thumb', info.thumb)
        .then(function () { return PhotoStore.put(ref, 'full', info.full); })
        .then(function () {
          if (bestDist <= 18 && best) {
            return { type: 'review', ref: ref, image: imageObj, targetGarmentId: best.garment.id, targetRef: best.image.photo_ref, dist: bestDist };
          }
          appData.garments.push({
            id: newGarmentId(),
            nombre: 'Prenda sin nombre',
            images: [imageObj],
            created_at: new Date().toISOString()
          });
          return { type: 'new' };
        });
    });
  });
}

function handleFiles(fileList) {
  var files = Array.prototype.slice.call(fileList || []).filter(function (f) {
    return f && f.type && f.type.indexOf('image/') === 0;
  });
  if (!files.length) {
    showToast('Selecciona im\u00E1genes');
    return Promise.resolve();
  }
  importBusy = true;
  importProgress = 'Preparando almacenamiento local\u2026';
  renderArmario();
  var stats = { total: files.length, nuevas: 0, duplicados: 0, revision: 0, errores: 0, fecha: new Date().toISOString() };
  return PhotoStore.init().then(function () {
    return files.reduce(function (chain, file, idx) {
      return chain.then(function () {
        importProgress = 'Procesando ' + (idx + 1) + ' de ' + files.length + '\u2026';
        renderArmario();
        return processOneFile(file).catch(function () {
          stats.errores++;
          return { type: 'error' };
        }).then(function (result) {
          if (result.type === 'dup') stats.duplicados++;
          else if (result.type === 'new') stats.nuevas++;
          else if (result.type === 'review') {
            stats.revision++;
            reviewQueue.push(result);
          } else stats.errores++;
        });
      });
    }, Promise.resolve());
  }).then(function () {
    var status = appData.photoSyncStatus;
    status.lastImport = stats.fecha;
    status.imported = allImages().length;
    status.pending = reviewQueue.length;
    if (stats.errores) {
      status.errors = [stats.errores + ' imagen(es) no se pudieron leer en la \u00FAltima importaci\u00F3n'];
    } else {
      status.errors = [];
    }
    appData.photoSyncHistory.unshift(stats);
    if (appData.photoSyncHistory.length > 20) appData.photoSyncHistory.length = 20;
    importBusy = false;
    importProgress = '';
    return saveToSupabase().then(function () {
      renderArmario();
      showToast('Importaci\u00F3n completa: ' + stats.nuevas + ' nuevas');
    });
  }).catch(function () {
    importBusy = false;
    importProgress = '';
    renderArmario();
    showToast('Error al importar');
  });
}

function resolveReview(index, action) {
  var item = reviewQueue[index];
  if (!item) return;
  if (action === 'same') {
    for (var i = 0; i < appData.garments.length; i++) {
      if (appData.garments[i].id === item.targetGarmentId) {
        appData.garments[i].images.push(item.image);
        break;
      }
    }
    showToast('Foto a\u00F1adida a la prenda');
  } else if (action === 'new') {
    appData.garments.push({
      id: newGarmentId(),
      nombre: 'Prenda sin nombre',
      images: [item.image],
      created_at: new Date().toISOString()
    });
    showToast('Creada prenda nueva');
  } else {
    PhotoStore.remove(item.ref);
    showToast('Foto omitida');
  }
  reviewQueue.splice(index, 1);
  appData.photoSyncStatus.pending = reviewQueue.length;
  appData.photoSyncStatus.imported = allImages().length;
  saveToSupabase().then(renderArmario);
}

function deleteGarment(id) {
  showConfirm('\u00BF Eliminar esta prenda y sus fotos locales?', function () {
    var target = null;
    for (var i = 0; i < appData.garments.length; i++) {
      if (appData.garments[i].id === id) { target = appData.garments[i]; break; }
    }
    if (!target) return;
    var refs = (target.images || []).map(function (im) { return im.photo_ref; });
    appData.garments = appData.garments.filter(function (g) { return g.id !== id; });
    appData.photoSyncStatus.imported = allImages().length;
    Promise.all(refs.map(function (r) { return PhotoStore.remove(r); }))
      .then(function () { return saveToSupabase(); })
      .then(renderArmario);
  });
}

function fillThumbs() {
  document.querySelectorAll('#garmentsGrid img[data-ref], #reviewList img[data-ref]').forEach(function (img) {
    var ref = img.dataset.ref;
    var size = img.dataset.size || 'thumb';
    if (garmentThumbUrls[ref + '_' + size]) {
      img.src = garmentThumbUrls[ref + '_' + size];
      return;
    }
    PhotoStore.getUrl(ref, size).then(function (url) {
      if (url) {
        garmentThumbUrls[ref + '_' + size] = url;
        img.src = url;
      }
    });
  });
}

function renderArmario() {
  var status = appData.photoSyncStatus;
  var html = '<div class="import-card">' +
    '<div class="import-card-top">' +
      '<div><div class="import-title">Mi armario</div>' +
      '<div class="import-sub">' + appData.garments.length + ' prendas \u00B7 ' + allImages().length + ' fotos en este dispositivo</div></div>' +
      '<button class="btn btn-primary" id="btnImportROP"' + (importBusy ? ' disabled' : '') + '>' +
        (importBusy ? 'Importando\u2026' : 'Importar del \u00E1lbum ROPA') +
      '</button>' +
    '</div>' +
    '<div class="drop-zone" id="dropZone">O arrastra aqu\u00ED fotos desde tu ordenador</div>' +
    (importProgress ? '<div class="import-progress">' + escapeHtml(importProgress) + '</div>' : '') +
    '<div class="import-meta">Almacenamiento local: ' + escapeHtml(PhotoStore.backend || 'inicializando') +
      ' \u00B7 \u00DAltima importaci\u00F3n: ' + escapeHtml(formatDate(status.lastImport)) +
      (status.pending ? ' \u00B7 ' + status.pending + ' pendientes de revisar' : '') +
    '</div>' +
    (status.errors && status.errors.length ? '<div class="import-error">' + escapeHtml(status.errors.join(' ')) + '</div>' : '') +
  '</div>';

  if (reviewQueue.length) {
    html += '<div class="review-card" id="reviewList"><h2 class="section-title">Revisar fotos similares (' + reviewQueue.length + ')</h2>';
    for (var r = 0; r < reviewQueue.length; r++) {
      var item = reviewQueue[r];
      html += '<div class="review-item" data-review="' + r + '">' +
        '<div class="review-pair">' +
          '<img data-ref="' + escapeHtml(item.targetRef) + '" data-size="thumb" alt="Prenda existente">' +
          '<img data-ref="' + escapeHtml(item.ref) + '" data-size="thumb" alt="Foto importada">' +
        '</div>' +
        '<div class="review-actions">' +
          '<button class="btn btn-primary" data-action="same">Misma prenda</button>' +
          '<button class="btn btn-secondary" data-action="new">Otra prenda</button>' +
          '<button class="btn btn-secondary" data-action="skip">Omitir</button>' +
        '</div>' +
      '</div>';
    }
    html += '</div>';
  }

  if (appData.garments.length === 0) {
    html += '<div class="phase-card"><div class="phase-icon"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 15l3-3 2 2 4-5"/></svg></div>' +
      '<div class="phase-title">A\u00FAn no hay prendas</div>' +
      '<p class="phase-text">Importa fotos de tu \u00E1lbum ROPA para empezar a construir tu armario. Las im\u00E1genes se quedan solo en este dispositivo.</p></div>';
  } else {
    html += '<div class="garments-grid" id="garmentsGrid">';
    for (var i = 0; i < appData.garments.length; i++) {
      var g = appData.garments[i];
      var imgs = g.images || [];
      var first = imgs.length ? imgs[0].photo_ref : '';
      html += '<div class="garment-card" data-garment="' + escapeHtml(g.id) + '">' +
        '<div class="garment-photo">' +
          (first ? '<img data-ref="' + escapeHtml(first) + '" data-size="thumb" alt="Prenda">' : '<span class="garment-no-photo">Sin foto</span>') +
          '<button class="garment-delete" data-del-garment="' + escapeHtml(g.id) + '" aria-label="Eliminar prenda">\u00D7</button>' +
        '</div>' +
        '<div class="garment-info"><div class="garment-name">' + escapeHtml(g.nombre) + '</div>' +
        '<div class="garment-count">' + imgs.length + (imgs.length === 1 ? ' foto' : ' fotos') + '</div></div>' +
      '</div>';
    }
    html += '</div>';
  }

  if (appData.photoSyncHistory.length) {
    html += '<h2 class="section-title">Historial de importaciones</h2><div class="history-list">';
    for (var h = 0; h < Math.min(5, appData.photoSyncHistory.length); h++) {
      var e = appData.photoSyncHistory[h];
      html += '<div class="history-row"><span>' + escapeHtml(formatDate(e.fecha)) + '</span>' +
        '<span>' + e.nuevas + ' nuevas \u00B7 ' + e.duplicados + ' duplicados' + (e.revision ? ' \u00B7 ' + e.revision + ' a revisar' : '') + '</span></div>';
    }
    html += '</div>';
  }

  document.getElementById('viewArmario').innerHTML = html;
  fillThumbs();
  bindArmarioEvents();
}

function bindArmarioEvents() {
  var btn = document.getElementById('btnImportROP');
  if (btn) {
    btn.addEventListener('click', function () {
      document.getElementById('fileInputROP').click();
    });
  }
  var drop = document.getElementById('dropZone');
  if (drop) {
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('dragover'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('dragover'); });
    drop.addEventListener('drop', function (e) {
      e.preventDefault();
      drop.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
    });
  }
  var reviewList = document.getElementById('reviewList');
  if (reviewList) {
    reviewList.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-action]');
      if (!btn) return;
      var item = btn.closest('.review-item');
      if (!item) return;
      resolveReview(parseInt(item.dataset.review, 10), btn.dataset.action);
    });
  }
  var grid = document.getElementById('garmentsGrid');
  if (grid) {
    grid.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-del-garment]');
      if (btn) deleteGarment(btn.dataset.delGarment);
    });
  }
}

function refreshCurrentView() {
  if (currentView === 'config') renderConfig();
  else if (currentView === 'armario') renderArmario();
  else renderPhasePlaceholder(currentView);
}

function renderPhasePlaceholder(view) {
  var meta = VIEWS[view];
  if (!meta) return;
  document.getElementById('view' + view.charAt(0).toUpperCase() + view.slice(1)).innerHTML =
    '<div class="phase-card">' +
      '<div class="phase-icon">' +
        '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
          '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 9h6M9 13h6M9 17h3"/>' +
        '</svg>' +
      '</div>' +
      '<div class="phase-badge">' + meta.phase + '</div>' +
      '<div class="phase-title">' + meta.title + '</div>' +
      '<p class="phase-text">' + meta.text + '</p>' +
    '</div>';
}

function renderConfig() {
  var updated = lastSavedAt ? lastSavedAt.toLocaleString('es-ES') : 'Sin sincronizar';
  var html = '<div class="config-card">' +
    '<div class="config-row"><span class="config-label">Usuario</span><span class="config-value">' + escapeHtml(currentUserEmail || '') + '</span></div>' +
    '<div class="config-row"><span class="config-label">Versi\u00F3n de datos</span><span class="config-value">' + appData.version + '</span></div>' +
    '<div class="config-row"><span class="config-label">Prendas</span><span class="config-value">' + appData.garments.length + '</span></div>' +
    '<div class="config-row"><span class="config-label">Looks</span><span class="config-value">' + appData.outfits.length + '</span></div>' +
    '<div class="config-row"><span class="config-label">Fotos locales</span><span class="config-value">' + allImages().length + ' (' + escapeHtml(PhotoStore.backend || '...') + ')</span></div>' +
    '<div class="config-row"><span class="config-label">\u00DAltima importaci\u00F3n</span><span class="config-value">' + escapeHtml(formatDate(appData.photoSyncStatus.lastImport)) + '</span></div>' +
    '<div class="config-row"><span class="config-label">\u00DAltima sincronizaci\u00F3n</span><span class="config-value">' + escapeHtml(updated) + '</span></div>' +
    '</div>' +
    '<button class="btn btn-secondary btn-logout" id="btnLogout">Cerrar sesi\u00F3n</button>';
  document.getElementById('configContent').innerHTML = html;
  document.getElementById('btnLogout').addEventListener('click', logout);

  var isAdmin = currentUserEmail === ADMIN_EMAIL;
  document.getElementById('usuariosSection').classList.toggle('hidden', !isAdmin);
  if (isAdmin) renderUsuarios();
}

function switchView(view) {
  currentView = view;
  var navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(function(item) {
    item.classList.toggle('active', item.dataset.view === view);
  });
  var ids = ['viewArmario', 'viewLooks', 'viewEstilista', 'viewInspiracion', 'viewAgenda', 'viewConfig'];
  ids.forEach(function(id) {
    document.getElementById(id).classList.remove('active');
  });
  var viewEl = document.getElementById('view' + view.charAt(0).toUpperCase() + view.slice(1));
  if (viewEl) viewEl.classList.add('active');
  document.getElementById('headerTitle').textContent = VIEWS[view].title;
  document.getElementById('btnConfig').classList.toggle('active', view === 'config');
  refreshCurrentView();
}

function showToast(msg) {
  var toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(function() { toast.classList.remove('show'); }, 2000);
}

var toastTimeout;
var confirmCallback = null;

function showConfirm(message, onConfirm, buttonText) {
  confirmCallback = onConfirm;
  document.getElementById('confirmText').textContent = message;
  document.getElementById('btnConfirmOk').textContent = buttonText || 'Eliminar';
  if (buttonText === 'Crear') {
    document.getElementById('confirmIcon').innerHTML = '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#2ecc71" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';
  } else {
    document.getElementById('confirmIcon').innerHTML = '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#e74c3c" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
  }
  document.getElementById('modalConfirm').classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeConfirm() {
  confirmCallback = null;
  document.getElementById('modalConfirm').classList.remove('open');
  document.body.style.overflow = '';
}

function escapeHtml(str) {
  var div = document.createElement('div');
  div.appendChild(document.createTextNode(str == null ? '' : String(str)));
  return div.innerHTML;
}

function renderUsuarios() {
  if (!supabaseClient) return;
  supabaseClient.from('allowed_emails').select('email').eq('app_id', APP_ID).then(function(res) {
    var total = res.data ? res.data.length : 0;
    var sectionTitle = document.querySelector('#usuariosSection .section-title');
    if (sectionTitle) sectionTitle.textContent = 'Usuarios autorizados (' + total + ')';
    var html = '';
    if (res.data) {
      var filtered = res.data.filter(function(r) { return r.email !== currentUserEmail; });
      for (var i = 0; i < filtered.length; i++) {
        html += '<div class="player-card">' +
          '<div class="player-info"><div class="player-name">' + escapeHtml(filtered[i].email) + '</div></div>' +
          '<button class="btn-edit" data-email="' + escapeHtml(filtered[i].email) + '" aria-label="Editar usuario">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>' +
          '</button>' +
          '<button class="btn-delete" data-email="' + escapeHtml(filtered[i].email) + '" aria-label="Eliminar usuario">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2"/></svg>' +
          '</button></div>';
      }
    }
    document.getElementById('usuariosList').innerHTML = html || '<div class="empty-state"><p class="empty-title">No hay usuarios</p><p class="empty-sub">A\u00F1ade el primer email</p></div>';
  });
}

function openUsuarioModal(email) {
  document.getElementById('inviteEmail').value = email || '';
  document.getElementById('editUsuarioEmail').value = email || '';
  document.getElementById('usuarioModalTitle').textContent = email ? 'Editar usuario' : 'Nuevo usuario';
  document.getElementById('modalUsuario').classList.add('open');
  setTimeout(function() { document.getElementById('inviteEmail').focus(); }, 350);
}

function closeUsuarioModal() {
  document.getElementById('modalUsuario').classList.remove('open');
  document.getElementById('editUsuarioEmail').value = '';
}

function saveUsuario() {
  var input = document.getElementById('inviteEmail');
  var email = input.value.trim();
  if (!email || email.indexOf('@') === -1) {
    showToast('Email no v\u00E1lido');
    return;
  }
  if (!supabaseClient) return;
  var oldEmail = document.getElementById('editUsuarioEmail').value;
  var doInsert = function() {
    supabaseClient.from('allowed_emails').insert({ app_id: APP_ID, email: email }).then(function(res) {
      if (res.error) {
        showToast('Error al guardar: ' + res.error.message);
      } else {
        closeUsuarioModal();
        renderUsuarios();
        showToast(oldEmail ? 'Usuario actualizado' : 'Usuario a\u00F1adido');
      }
    });
  };
  if (oldEmail && oldEmail !== email) {
    supabaseClient.from('allowed_emails').delete().eq('app_id', APP_ID).eq('email', oldEmail).then(function(res) {
      if (res.error) {
        showToast('Error al actualizar');
      } else {
        doInsert();
      }
    });
  } else {
    doInsert();
  }
}

function removeUsuario(email) {
  showConfirm('\u00BF Eliminar a ' + email + '?', function() {
    supabaseClient.from('allowed_emails').delete().eq('app_id', APP_ID).eq('email', email).then(function(res) {
      if (res.error) {
        showToast('Error al eliminar');
      } else {
        renderUsuarios();
        showToast('Usuario eliminado');
      }
    });
  });
}

function logout() {
  supabaseUnsubscribe();
  if (supabaseClient) {
    supabaseClient.auth.signOut();
  }
  currentUserEmail = null;
  appData = createEmptyData();
  showLogin();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(function(reg) {
    reg.addEventListener('updatefound', function() {
      var nuevo = reg.installing;
      nuevo.addEventListener('statechange', function() {
        if (this.state === 'installed' && navigator.serviceWorker.controller) {
          showToast('Nueva versi\u00F3n disponible');
          this.postMessage({ action: 'skipWaiting' });
        }
      });
    });
  });

  var refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', function() {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}

function init() {
  initSupabase();

  checkSession().then(function(email) {
    if (email) {
      currentUserEmail = email;
      PhotoStore.init().then(function () {
        if (navigator.storage && navigator.storage.persist) return navigator.storage.persist();
      }).catch(function () {});
      loadData().then(function() {
        supabaseSubscribe();
        hideLogin();
        switchView('armario');

        document.getElementById('fileInputROP').addEventListener('change', function () {
          if (this.files && this.files.length) handleFiles(this.files);
          this.value = '';
        });

        document.querySelectorAll('.nav-item').forEach(function(item) {
          item.addEventListener('click', function() {
            switchView(this.dataset.view);
          });
        });

        document.getElementById('btnConfig').addEventListener('click', function() {
          switchView(currentView === 'config' ? 'armario' : 'config');
        });

        document.getElementById('btnLogo').addEventListener('click', function() {
          switchView('armario');
        });

        document.getElementById('modalUsuarioClose').addEventListener('click', closeUsuarioModal);
        document.getElementById('modalUsuarioOverlay').addEventListener('click', closeUsuarioModal);
        document.getElementById('usuariosList').addEventListener('click', function(e) {
          if (e.target.closest('.btn-delete')) {
            removeUsuario(e.target.closest('.btn-delete').dataset.email);
          } else if (e.target.closest('.btn-edit')) {
            openUsuarioModal(e.target.closest('.btn-edit').dataset.email);
          }
        });
        document.getElementById('usuarioForm').addEventListener('submit', function(e) {
          e.preventDefault();
          saveUsuario();
        });

        document.getElementById('btnConfirmOk').addEventListener('click', function() {
          if (confirmCallback) confirmCallback();
          closeConfirm();
        });
        document.getElementById('btnConfirmCancel').addEventListener('click', closeConfirm);
        document.getElementById('modalConfirmOverlay').addEventListener('click', closeConfirm);
      });
    } else {
      showLogin();
      document.getElementById('btnGoogleLogin').addEventListener('click', handleGoogleLogin);
    }
  });
}

document.addEventListener('DOMContentLoaded', init);
