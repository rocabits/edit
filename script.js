var APP_ID = 'edit';
var STORAGE_KEY = 'edit-state';
var CACHE_KEY = 'edit-cache';
var ADMIN_EMAIL = 'roca.jlr@gmail.com';
var DATA_VERSION = 1;
var DATA_ENVELOPE_VERSION = 2;

var VIEWS = {
  armario: { title: 'Mi armario' },
  looks: { title: 'Mis looks' },
  estilista: { title: 'Mi estilista' },
  inspiracion: { title: 'Inspiraci\u00F3n' },
  agenda: { title: 'Mi agenda' },
  config: { title: 'Configuraci\u00F3n' }
};

var supabaseClient = null;
var supabaseChannel = null;
var currentUserEmail = null;
var currentUserId = null;
var lastSyncError = '';
var lastSyncErrorShown = '';
var lastSyncedUserId = null;
var lastSyncedSignature = null;
var saveQueue = Promise.resolve();
var appData = createEmptyData();
var currentView = 'armario';
var lastSavedAt = null;
var reviewQueue = [];
var importBusy = false;
var importProgress = '';
var garmentThumbUrls = {};

var ui = {
  search: '', filterCategoria: '', filterSubcategoria: '', filterColor: '', filterTemporada: '', filterEstilo: '', filterTejido: '', filterMarca: '', filterFavorito: false, sort: 'recientes',
  inspiracionTab: 'diagnostico',
  agendaMes: new Date().toISOString().slice(0, 7),
  estilistaOcasion: 'diario', estilistaEstilo: '', estilistaTemporada: '', estilistaTemp: '',
  estilistaFormalidad: '', estilistaModo: '', estilistaBase: '',
  estilistaResultados: null, estilistaMensaje: '', weatherStatus: '', weatherCiudad: '',
  lookFiltro: 'todos', lookSearch: ''
};

var prendaModalState = { id: null, images: [], pendingFiles: [] };
var lookModalState = { id: null, selected: [], images: [] };
var wishlistEditId = null;
var wishlistPreset = null;
var tendenciaEditId = null;
var toastTimeout;
var confirmCallback = null;

function createEmptyData() {
  return {
    version: DATA_VERSION,
    garments: [],
    outfits: [],
    stylePreferences: { likedColors: [], dislikedColors: [], likedStyles: [], dislikedStyles: [], profileText: '', inspirationImages: [] },
    outfitFeedback: [],
    outfitCalendar: [],
    tendencias: [],
    photoSyncStatus: { lastImport: null, imported: 0, pending: 0, errors: [] },
    photoSyncHistory: [],
    wishlist: [],
    diagnoses: [],
    diagnosisDismissed: []
  };
}

function normalizeData(raw) {
  var base = createEmptyData();
  if (!raw || typeof raw !== 'object') return base;
  var arrays = ['garments', 'outfits', 'outfitFeedback', 'outfitCalendar', 'tendencias', 'photoSyncHistory', 'wishlist', 'diagnoses', 'diagnosisDismissed'];
  for (var i = 0; i < arrays.length; i++) {
    var key = arrays[i];
    if (Array.isArray(raw[key])) base[key] = raw[key];
  }
  if (!base.tendencias.length && Array.isArray(raw.trendReferences)) base.tendencias = raw.trendReferences;
  if (raw.stylePreferences && typeof raw.stylePreferences === 'object') {
    base.stylePreferences = {
      likedColors: Array.isArray(raw.stylePreferences.likedColors) ? raw.stylePreferences.likedColors : [],
      dislikedColors: Array.isArray(raw.stylePreferences.dislikedColors) ? raw.stylePreferences.dislikedColors : [],
      likedStyles: Array.isArray(raw.stylePreferences.likedStyles) ? raw.stylePreferences.likedStyles : [],
      dislikedStyles: Array.isArray(raw.stylePreferences.dislikedStyles) ? raw.stylePreferences.dislikedStyles : [],
      profileText: typeof raw.stylePreferences.profileText === 'string' ? raw.stylePreferences.profileText : '',
      inspirationImages: Array.isArray(raw.stylePreferences.inspirationImages) ? raw.stylePreferences.inspirationImages : []
    };
  }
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

function localKey(base) {
  return base + ':' + APP_ID + ':' + (currentUserId || 'anon');
}

function loadStateLocal() {
  try {
    var s = localStorage.getItem(localKey(STORAGE_KEY));
    if (!s && currentUserId && currentUserEmail === ADMIN_EMAIL) s = localStorage.getItem(STORAGE_KEY);
    return s ? JSON.parse(s) : null;
  } catch(e) { return null; }
}

function saveStateLocal() {
  try { localStorage.setItem(localKey(STORAGE_KEY), JSON.stringify(appData)); } catch(e) {}
}

function cacheState(data) {
  try { localStorage.setItem(localKey(CACHE_KEY), JSON.stringify(data)); } catch(e) {}
}

function loadCachedState() {
  try {
    var s = localStorage.getItem(localKey(CACHE_KEY));
    if (!s && currentUserId && currentUserEmail === ADMIN_EMAIL) s = localStorage.getItem(CACHE_KEY);
    return s ? JSON.parse(s) : null;
  } catch(e) { return null; }
}

function loadLocalData() {
  var local = loadStateLocal();
  var cached = loadCachedState();
  appData = normalizeData(local || cached);
  saveStateLocal();
  cacheState(appData);
  return appData;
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
          currentUserId = session.user.id;
          return session.user;
        }
        supabaseClient.auth.signOut();
        showToast('No tienes permiso para acceder');
        return null;
      }).catch(function() {
        currentUserEmail = session.user.email;
        currentUserId = session.user.id;
        return session.user;
      });
  }).catch(function() { return null; });
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function decodeDataEnvelope(raw) {
  if (raw && typeof raw === 'object' && raw.users && typeof raw.users === 'object' && !Array.isArray(raw.users)) {
    return {
      version: DATA_ENVELOPE_VERSION,
      users: raw.users,
      legacy: raw.legacy && typeof raw.legacy === 'object' ? raw.legacy : null
    };
  }
  return {
    version: DATA_ENVELOPE_VERSION,
    users: {},
    legacy: raw && typeof raw === 'object' ? raw : null
  };
}

function hasUserData(envelope, userId, email) {
  if (envelope.users && envelope.users[userId] && typeof envelope.users[userId] === 'object') return true;
  return email === ADMIN_EMAIL && !!envelope.legacy;
}

function dataForUser(envelope, userId, email) {
  if (envelope.users && envelope.users[userId] && typeof envelope.users[userId] === 'object') {
    return normalizeData(envelope.users[userId]);
  }
  if (email === ADMIN_EMAIL && envelope.legacy) return normalizeData(envelope.legacy);
  return createEmptyData();
}

function setSyncedSnapshot(userId, data) {
  lastSyncedUserId = userId;
  lastSyncedSignature = JSON.stringify(normalizeData(data));
}

function syncErrorText(err) {
  if (err && err.message) return err.message;
  return 'Error de conexi\u00F3n';
}

function renderSyncBanner() {
  var el = document.getElementById('syncBanner');
  if (!el) return;
  if (lastSyncError) {
    el.textContent = 'No se están guardando los datos en la nube: ' + lastSyncError;
    el.classList.remove('hidden');
  } else {
    el.textContent = '';
    el.classList.add('hidden');
  }
}

function setSyncError(err) {
  lastSyncError = syncErrorText(err);
  if (lastSyncErrorShown !== lastSyncError) {
    lastSyncErrorShown = lastSyncError;
    showToast('No se pudo sincronizar: ' + lastSyncError);
  }
  renderSyncBanner();
  if (currentView === 'config') refreshCurrentView();
}

function clearSyncError() {
  lastSyncError = '';
  lastSyncErrorShown = '';
  renderSyncBanner();
}

function performSupabaseSave(data, userId, isAdmin) {
  return supabaseClient.from('app_data')
    .select('data, updated_at').eq('app_id', APP_ID).maybeSingle()
    .then(function(res) {
      if (res.error) throw res.error;
      var envelope = decodeDataEnvelope(res.data ? res.data.data : null);
      envelope.users[userId] = data;
      if (isAdmin) envelope.legacy = null;
      return supabaseClient.from('app_data').upsert({
        app_id: APP_ID,
        data: envelope,
        updated_at: new Date().toISOString()
      });
    }).then(function(res) {
      if (res.error) throw res.error;
    });
}

function supabaseSave(data) {
  if (!supabaseClient || !currentUserId) return Promise.resolve();
  var snapshot = cloneJson(data);
  var userId = currentUserId;
  var isAdmin = currentUserEmail === ADMIN_EMAIL;
  saveQueue = saveQueue.then(function() {
    return performSupabaseSave(snapshot, userId, isAdmin).then(function() {
      lastSavedAt = new Date();
      setSyncedSnapshot(userId, snapshot);
      clearSyncError();
    });
  }).catch(function(err) {
    setSyncError(err);
  });
  return saveQueue;
}

function supabaseLoad() {
  if (!supabaseClient || !currentUserId) return Promise.resolve({ ok: false, error: new Error('Sin sesi\u00F3n') });
  return supabaseClient.from('app_data')
    .select('data, updated_at').eq('app_id', APP_ID).maybeSingle()
    .then(function(res) {
      if (res.error) return { ok: false, error: res.error };
      if (res.data && res.data.updated_at) lastSavedAt = new Date(res.data.updated_at);
      return {
        ok: true,
        envelope: decodeDataEnvelope(res.data ? res.data.data : null),
        hasRow: !!(res.data && res.data.data)
      };
    }).catch(function(err) { return { ok: false, error: err }; });
}

function supabaseOnChange(payload) {
  if (!payload.new || !payload.new.data) return;
  var envelope = decodeDataEnvelope(payload.new.data);
  if (!hasUserData(envelope, currentUserId, currentUserEmail)) return;
  var incoming = dataForUser(envelope, currentUserId, currentUserEmail);
  var signature = JSON.stringify(incoming);
  if (lastSyncedUserId === currentUserId && signature === lastSyncedSignature) return;
  appData = incoming;
  if (payload.new.updated_at) lastSavedAt = new Date(payload.new.updated_at);
  setSyncedSnapshot(currentUserId, appData);
  saveStateLocal();
  cacheState(appData);
  refreshCurrentView();
}

function supabaseSubscribe() {
  if (!supabaseClient || !currentUserId) return;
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
  return supabaseLoad().then(function(result) {
    if (result.ok) {
      clearSyncError();
      var userId = currentUserId;
      var email = currentUserEmail;
      if (hasUserData(result.envelope, userId, email)) {
        appData = dataForUser(result.envelope, userId, email);
        setSyncedSnapshot(userId, appData);
        saveStateLocal();
        cacheState(appData);
        return appData;
      }
      loadLocalData();
      return supabaseSave(appData).then(function() { return appData; });
    }
    setSyncError(result.error);
    return loadLocalData();
  });
}

function uid(prefix) {
  return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function newGarmentId() { return uid('g'); }

function findGarment(id) {
  for (var i = 0; i < appData.garments.length; i++) if (appData.garments[i].id === id) return appData.garments[i];
  return null;
}

function findOutfit(id) {
  for (var i = 0; i < appData.outfits.length; i++) if (appData.outfits[i].id === id) return appData.outfits[i];
  return null;
}

function allImages() {
  var out = [];
  for (var i = 0; i < appData.garments.length; i++) {
    var g = appData.garments[i];
    var imgs = g.images || [];
    for (var j = 0; j < imgs.length; j++) out.push({ garment: g, image: imgs[j] });
  }
  return out;
}

function formatDate(iso) {
  if (!iso) return 'Nunca';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return 'Nunca';
  return d.toLocaleString('es-ES');
}

function escapeHtml(str) {
  var div = document.createElement('div');
  div.appendChild(document.createTextNode(str == null ? '' : String(str)));
  return div.innerHTML;
}

function showToast(msg) {
  var toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(function() { toast.classList.remove('show'); }, 2000);
}

function showConfirm(message, onConfirm, buttonText) {
  confirmCallback = onConfirm;
  document.getElementById('confirmText').textContent = message;
  document.getElementById('btnConfirmOk').textContent = buttonText || 'Eliminar';
  if (buttonText === 'Crear' || buttonText === 'Añadir al armario') {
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

function openModal(id) {
  var el = document.getElementById(id);
  if (el) el.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal(id) {
  var el = document.getElementById(id);
  if (el) el.classList.remove('open');
  document.body.style.overflow = '';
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
        if (dist < bestDist) { bestDist = dist; best = existing[k]; }
      }
      if (bestDist <= 5) return { type: 'dup' };
      var imageObj = {
        photo_ref: ref, phash: info.phash, palette: info.palette,
        width: info.width, height: info.height
      };
      return PhotoStore.put(ref, 'thumb', info.thumb)
        .then(function () { return PhotoStore.put(ref, 'full', info.full); })
        .then(function () {
          if (bestDist <= 18 && best) {
            return { type: 'review', ref: ref, image: imageObj, targetGarmentId: best.garment.id, targetRef: best.image.photo_ref, dist: bestDist };
          }
          appData.garments.push({
            id: newGarmentId(), nombre: 'Prenda sin nombre', images: [imageObj],
            categoria: '', colorPrincipal: null, created_at: new Date().toISOString()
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
  if (!files.length) { showToast('Selecciona im\u00E1genes'); return Promise.resolve(); }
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
          else if (result.type === 'review') { stats.revision++; reviewQueue.push(result); }
          else stats.errores++;
        });
      });
    }, Promise.resolve());
  }).then(function () {
    var status = appData.photoSyncStatus;
    status.lastImport = stats.fecha;
    status.imported = allImages().length;
    status.pending = reviewQueue.length;
    status.errors = stats.errores ? [stats.errores + ' imagen(es) no se pudieron leer en la \u00FAltima importaci\u00F3n'] : [];
    appData.photoSyncHistory.unshift(stats);
    if (appData.photoSyncHistory.length > 20) appData.photoSyncHistory.length = 20;
    importBusy = false;
    importProgress = '';
    return saveToSupabase().then(function () {
      renderCurrentView();
      showToast('Importaci\u00F3n completa: ' + stats.nuevas + ' nuevas');
    });
  }).catch(function () {
    importBusy = false;
    importProgress = '';
    renderCurrentView();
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
      id: newGarmentId(), nombre: 'Prenda sin nombre', images: [item.image],
      categoria: '', colorPrincipal: null, created_at: new Date().toISOString()
    });
    showToast('Creada prenda nueva');
  } else {
    PhotoStore.remove(item.ref);
    showToast('Foto omitida');
  }
  reviewQueue.splice(index, 1);
  appData.photoSyncStatus.pending = reviewQueue.length;
  appData.photoSyncStatus.imported = allImages().length;
  saveToSupabase().then(renderCurrentView);
}

function deleteGarment(id) {
  showConfirm('\u00BF Eliminar esta prenda y sus fotos locales?', function () {
    var target = findGarment(id);
    if (!target) return;
    var refs = (target.images || []).map(function (im) { return im.photo_ref; });
    appData.garments = appData.garments.filter(function (g) { return g.id !== id; });
    appData.outfits.forEach(function (o) { o.items = (o.items || []).filter(function (x) { return x !== id; }); });
    appData.photoSyncStatus.imported = allImages().length;
    Promise.all(refs.map(function (r) { return PhotoStore.remove(r); }))
      .then(function () { return saveToSupabase(); })
      .then(renderCurrentView);
  });
}

function fillThumbs(root) {
  (root || document).querySelectorAll('img[data-ref]').forEach(function (img) {
    var ref = img.dataset.ref;
    var size = img.dataset.size || 'thumb';
    if (!ref) return;
    var key = ref + '_' + size;
    if (garmentThumbUrls[key]) { img.src = garmentThumbUrls[key]; return; }
    PhotoStore.getUrl(ref, size).then(function (url) {
      if (url) { garmentThumbUrls[key] = url; img.src = url; }
    });
  });
}

function firstRef(g) {
  return g && g.images && g.images.length ? g.images[0].photo_ref : '';
}

function colorSwatch(g) {
  var hex = g && g.colorPrincipal && g.colorPrincipal.hex ? g.colorPrincipal.hex : '#e5e7eb';
  return '<span class="color-swatch" style="background:' + escapeHtml(hex) + '" title="' + escapeHtml(g && g.colorPrincipal ? g.colorPrincipal.nombre : 'Sin color') + '"></span>';
}

function renderArmario() {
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
      ' \u00B7 \u00DAltima importaci\u00F3n: ' + escapeHtml(formatDate(appData.photoSyncStatus.lastImport)) +
      (appData.photoSyncStatus.pending ? ' \u00B7 ' + appData.photoSyncStatus.pending + ' pendientes de revisar' : '') +
    '</div>' +
    (appData.photoSyncStatus.errors && appData.photoSyncStatus.errors.length ? '<div class="import-error">' + escapeHtml(appData.photoSyncStatus.errors.join(' ')) + '</div>' : '') +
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

  if (appData.garments.length) {
    html += '<div class="filters-card">' +
      '<div class="filter-row">' +
        '<input type="search" id="armarioSearch" class="filter-input" placeholder="Buscar por nombre, marca o notas" value="' + escapeHtml(ui.search) + '">' +
        '<select id="filterCategoria" class="form-select"><option value="">Todas las categor\u00EDas</option>' +
          Rules.CATEGORIAS.map(function (c) {
            return '<option value="' + c.id + '"' + (ui.filterCategoria === c.id ? ' selected' : '') + '>' + c.nombre + '</option>';
          }).join('') +
        '</select>' +
        '<select id="filterColor" class="form-select"><option value="">Todos los colores</option>' +
          Rules.COLORES.map(function (c) {
            return '<option value="' + c.id + '"' + (ui.filterColor === c.id ? ' selected' : '') + '>' + c.nombre + '</option>';
          }).join('') +
        '</select>' +
      '</div>' +
      '<div class="filter-row">' +
        '<select id="filterTemporada" class="form-select"><option value="">Todas las temporadas</option>' +
          Rules.TEMPORADAS.map(function (t) {
            return '<option value="' + escapeHtml(t) + '"' + (ui.filterTemporada === t ? ' selected' : '') + '>' + escapeHtml(t) + '</option>';
          }).join('') +
        '</select>' +
        '<select id="filterEstilo" class="form-select"><option value="">Todos los estilos</option>' +
          Rules.ESTILOS.map(function (t) {
            return '<option value="' + escapeHtml(t) + '"' + (ui.filterEstilo === t ? ' selected' : '') + '>' + escapeHtml(t) + '</option>';
          }).join('') +
        '</select>' +
        '<select id="filterTejido" class="form-select"><option value="">Todos los tejidos</option>' +
          Rules.TEJIDOS.map(function (t) {
            return '<option value="' + escapeHtml(t) + '"' + (ui.filterTejido === t ? ' selected' : '') + '>' + escapeHtml(t) + '</option>';
          }).join('') +
        '</select>' +
        '<select id="filterSubcategoria" class="form-select"><option value="">Todas las subcategor\u00EDas</option>' +
          uniqueValues(appData.garments, 'subcategoria').map(function (t) {
            return '<option value="' + escapeHtml(t) + '"' + (ui.filterSubcategoria === t ? ' selected' : '') + '>' + escapeHtml(t) + '</option>';
          }).join('') +
        '</select>' +
        '<select id="filterMarca" class="form-select"><option value="">Todas las marcas</option>' +
          uniqueValues(appData.garments, 'marca').map(function (t) {
            return '<option value="' + escapeHtml(t) + '"' + (ui.filterMarca === t ? ' selected' : '') + '>' + escapeHtml(t) + '</option>';
          }).join('') +
        '</select>' +
      '</div>' +
      '<div class="filter-row">' +
        '<select id="armarioSort" class="form-select">' +
          [['recientes', 'M\u00E1s recientes'], ['nombre', 'Por nombre'], ['categoria', 'Por categor\u00EDa'], ['favoritos', 'Favoritos primero']].map(function (o) {
            return '<option value="' + o[0] + '"' + (ui.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
          }).join('') +
        '</select>' +
        '<button class="btn btn-primary btn-sm" id="btnAddManualGarment">+ Prenda manual</button>' +
        '<button class="btn btn-secondary btn-sm' + (ui.filterFavorito ? ' active' : '') + '" id="btnFilterFav">\u2605 Favoritas</button>' +
        (hasActiveFilters() ? '<button class="btn btn-secondary btn-sm" id="btnClearFilters">Limpiar filtros</button>' : '') +
      '</div>' +
    '</div>';

    var list = filterGarments();
    html += '<div class="garments-grid" id="garmentsGrid">';
    for (var i = 0; i < list.length; i++) {
      var g = list[i];
      var imgs = g.images || [];
      var first = firstRef(g);
      var cat = Rules.CATEGORIAS.filter(function (c) { return c.id === g.categoria; })[0];
      html += '<div class="garment-card" data-garment="' + escapeHtml(g.id) + '">' +
        '<div class="garment-photo">' +
          (first ? '<img data-ref="' + escapeHtml(first) + '" data-size="thumb" alt="Prenda">' : '<span class="garment-no-photo">Sin foto</span>') +
          '<button class="garment-fav' + (g.favorito ? ' on' : '') + '" data-fav-garment="' + escapeHtml(g.id) + '" aria-label="Favorita">\u2605</button>' +
          '<button class="garment-delete" data-del-garment="' + escapeHtml(g.id) + '" aria-label="Eliminar prenda">\u00D7</button>' +
        '</div>' +
        '<div class="garment-info" data-edit-garment="' + escapeHtml(g.id) + '">' +
          '<div class="garment-name">' + escapeHtml(g.nombre) + (g.favorito ? ' \u2605' : '') + '</div>' +
          '<div class="garment-meta">' + colorSwatch(g) +
            '<span>' + escapeHtml(cat ? cat.nombre : 'Sin clasificar') + '</span>' +
            '<span \u00B7 ' + imgs.length + (imgs.length === 1 ? ' foto' : ' fotos') + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';
    }
    html += '</div>';
    if (!list.length) html += '<div class="empty-state"><p class="empty-title">Sin resultados</p><p class="empty-sub">Prueba a quitar alg\u00FAn filtro</p></div>';
  } else {
    html += '<div class="phase-card"><div class="phase-icon"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 15l3-3 2 2 4-5"/></svg></div>' +
      '<div class="phase-title">A\u00FAn no hay prendas</div>' +
      '<p class="phase-text">Importa fotos de tu \u00E1lbum ROPA o crea una prenda manual. Las im\u00E1genes se quedan solo en este dispositivo.</p>' +
      '<button class="btn btn-primary" id="btnAddManualGarment">+ Prenda manual</button></div>';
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

  var view = document.getElementById('viewArmario');
  view.innerHTML = html;
  fillThumbs(view);
  bindArmarioEvents();
}

function uniqueValues(arr, field) {
  var seen = {}, out = [];
  for (var i = 0; i < arr.length; i++) {
    var v = (arr[i][field] || '').trim();
    if (v && !seen[v]) { seen[v] = true; out.push(v); }
  }
  out.sort(function (a, b) { return a.localeCompare(b); });
  return out;
}

function hasActiveFilters() {
  return !!(ui.search || ui.filterCategoria || ui.filterSubcategoria || ui.filterColor || ui.filterTemporada ||
    ui.filterEstilo || ui.filterTejido || ui.filterMarca || ui.filterFavorito);
}

function filterGarments() {
  var q = ui.search.trim().toLowerCase();
  var list = appData.garments.filter(function (g) {
    if (ui.filterCategoria && g.categoria !== ui.filterCategoria) return false;
    if (ui.filterSubcategoria && (g.subcategoria || '') !== ui.filterSubcategoria) return false;
    if (ui.filterColor && (!g.colorPrincipal || g.colorPrincipal.id !== ui.filterColor)) return false;
    if (ui.filterTemporada && (g.temporadas || []).indexOf(ui.filterTemporada) === -1 && (g.temporadas || []).indexOf('todo el a\u00F1o') === -1) return false;
    if (ui.filterEstilo && (g.estilos || []).indexOf(ui.filterEstilo) === -1) return false;
    if (ui.filterTejido && (g.tejido || '') !== ui.filterTejido) return false;
    if (ui.filterMarca && (g.marca || '') !== ui.filterMarca) return false;
    if (ui.filterFavorito && !g.favorito) return false;
    if (q) {
      var hay = [g.nombre, g.marca, g.subcategoria, g.notas, g.tejido, g.corte].join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });
  var sort = ui.sort;
  list.sort(function (a, b) {
    if (sort === 'nombre') return (a.nombre || '').localeCompare(b.nombre || '');
    if (sort === 'categoria') return (a.categoria || 'zz').localeCompare(b.categoria || 'zz') || (a.nombre || '').localeCompare(b.nombre || '');
    if (sort === 'favoritos') return (b.favorito ? 1 : 0) - (a.favorito ? 1 : 0);
    return (b.created_at || '').localeCompare(a.created_at || '');
  });
  return list;
}

function bindArmarioEvents() {
  var btn = document.getElementById('btnImportROP');
  if (btn) btn.addEventListener('click', function () { document.getElementById('fileInputROP').click(); });
  var drop = document.getElementById('dropZone');
  if (drop) {
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('dragover'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('dragover'); });
    drop.addEventListener('drop', function (e) {
      e.preventDefault(); drop.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
    });
  }
  var reviewList = document.getElementById('reviewList');
  if (reviewList) {
    reviewList.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-action]');
      if (!btn) return;
      var item = btn.closest('.review-item');
      if (item) resolveReview(parseInt(item.dataset.review, 10), btn.dataset.action);
    });
  }
  var search = document.getElementById('armarioSearch');
  if (search) search.addEventListener('input', function () {
    ui.search = this.value;
    var pos = this.selectionStart;
    renderArmario();
    var el = document.getElementById('armarioSearch');
    if (el) { el.focus(); el.setSelectionRange(pos, pos); }
  });
  ['filterCategoria', 'filterSubcategoria', 'filterColor', 'filterTemporada', 'filterEstilo', 'filterTejido', 'filterMarca', 'armarioSort'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('change', function () {
      ui[id === 'armarioSort' ? 'sort' : id] = this.value;
      renderArmario();
    });
  });
  var fav = document.getElementById('btnFilterFav');
  if (fav) fav.addEventListener('click', function () { ui.filterFavorito = !ui.filterFavorito; renderArmario(); });
  var clear = document.getElementById('btnClearFilters');
  if (clear) clear.addEventListener('click', function () {
    ui.search = ''; ui.filterCategoria = ''; ui.filterSubcategoria = ''; ui.filterColor = '';
    ui.filterTemporada = ''; ui.filterEstilo = ''; ui.filterTejido = ''; ui.filterMarca = ''; ui.filterFavorito = false;
    renderArmario();
  });
  var manual = document.getElementById('btnAddManualGarment');
  if (manual) manual.addEventListener('click', function () { openPrendaModal(null); });
  var grid = document.getElementById('garmentsGrid');
  if (grid) {
    grid.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del-garment]');
      if (del) { deleteGarment(del.dataset.delGarment); return; }
      var favBtn = e.target.closest('[data-fav-garment]');
      if (favBtn) {
        var g = findGarment(favBtn.dataset.favGarment);
        if (g) { g.favorito = !g.favorito; saveToSupabase().then(renderArmario); }
        return;
      }
      var edit = e.target.closest('[data-edit-garment]');
      if (edit) openPrendaModal(edit.dataset.editGarment);
    });
  }
}

function openPrendaModal(id) {
  var g = id ? findGarment(id) : null;
  prendaModalState = {
    id: g ? g.id : null,
    images: g ? (g.images || []).slice() : [],
    pendingFiles: []
  };
  document.getElementById('prendaModalTitle').textContent = g ? 'Editar prenda' : 'Nueva prenda';
  populatePrendaSelects();
  document.getElementById('inputPrendaNombre').value = g ? (g.nombre || '') : '';
  document.getElementById('inputPrendaSubcategoria').value = g ? (g.subcategoria || '') : '';
  document.getElementById('inputEstampado').value = g ? (g.estampado || '') : '';
  document.getElementById('inputTejido').value = g ? (g.tejido || '') : '';
  document.getElementById('inputCorte').value = g ? (g.corte || '') : '';
  document.getElementById('inputVolumen').value = g ? (g.volumen || '') : '';
  document.getElementById('inputPrendaMarca').value = g ? (g.marca || '') : '';
  document.getElementById('inputPrendaNotas').value = g ? (g.notas || '') : '';
  document.getElementById('chkPrendaFavorito').checked = !!(g && g.favorito);
  window._prendaCategorias = g && g.categoria ? [g.categoria] : [];
  window._prendaColoresSec = g && Array.isArray(g.coloresSecundarios) ? g.coloresSecundarios.slice() : [];
  window._prendaEstilos = g && Array.isArray(g.estilos) ? g.estilos.slice() : [];
  window._prendaTemporadas = g && Array.isArray(g.temporadas) ? g.temporadas.slice() : [];
  var cp = g && g.colorPrincipal ? g.colorPrincipal : null;
  if (cp) {
    var known = Rules.COLORES.filter(function (c) { return c.id === cp.id; })[0];
    if (known && cp.hex && String(cp.hex).toLowerCase() === String(known.hex).toLowerCase()) {
      window._prendaColorPrincipal = cp.id;
      document.getElementById('inputColorCustom').value = cp.hex;
    } else {
      window._prendaColorPrincipal = 'custom';
      document.getElementById('inputColorCustom').value = cp.hex || '#2ecc71';
    }
  } else {
    window._prendaColorPrincipal = '';
    document.getElementById('inputColorCustom').value = '#2ecc71';
  }
  renderPrendaChips();
  renderPrendaFotosStrip();
  updateCategorySuggestion();
  openModal('modalPrenda');
  setTimeout(function () { document.getElementById('inputPrendaNombre').focus(); }, 250);
}

function populatePrendaSelects() {
  function fill(id, values) {
    var el = document.getElementById(id);
    el.innerHTML = '<option value="">Sin especificar</option>' + values.map(function (v) {
      return '<option value="' + escapeHtml(v) + '">' + escapeHtml(v) + '</option>';
    }).join('');
  }
  fill('inputEstampado', Rules.ESTAMPADOS);
  fill('inputTejido', Rules.TEJIDOS);
  fill('inputCorte', Rules.CORTES);
  fill('inputVolumen', Rules.VOLUMENES);
  fill('inputLookOcasion', Rules.OCASIONES);
  fill('inputLookEstilo', Rules.ESTILOS);
  fill('inputLookTemporada', Rules.TEMPORADAS.concat(['todo el a\u00F1o']));
  var catSel = document.getElementById('inputWishCategoria');
  if (catSel) catSel.innerHTML = '<option value="">Sin especificar</option>' + Rules.CATEGORIAS.map(function (c) {
    return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.nombre) + '</option>';
  }).join('');
  var priSel = document.getElementById('inputWishPrioridad');
  if (priSel) priSel.innerHTML = Rules.PRIORIDADES.map(function (v) {
    return '<option value="' + escapeHtml(v) + '">' + escapeHtml(wishPrioridadLabel(v)) + '</option>';
  }).join('');
  var estSel = document.getElementById('inputWishEstado');
  if (estSel) estSel.innerHTML = Rules.ESTADOS_WISH.map(function (v) {
    return '<option value="' + escapeHtml(v) + '">' + escapeHtml(wishEstadoLabel(v)) + '</option>';
  }).join('');
}

function chipHtml(key, value, label, active, extra) {
  return '<button type="button" class="chip' + (active ? ' selected' : '') + '" data-chip="' + key + '" data-value="' + escapeHtml(value) + '"' + (extra || '') + '>' + label + '</button>';
}

function renderPrendaChips() {
  document.getElementById('categoriaPrendaGrid').innerHTML = Rules.CATEGORIAS.map(function (c) {
    return chipHtml('categoria', c.id, c.icono + ' ' + c.nombre, (window._prendaCategorias || []).indexOf(c.id) !== -1);
  }).join('');
  document.getElementById('colorPrincipalGrid').innerHTML = Rules.COLORES.map(function (c) {
    return chipHtml('colorPrincipal', c.id, '<span class="chip-dot" style="background:' + c.hex + '"></span>' + c.nombre, window._prendaColorPrincipal === c.id);
  }).join('');
  document.getElementById('coloresSecundariosGrid').innerHTML = Rules.COLORES.map(function (c) {
    return chipHtml('coloresSecundarios', c.id, '<span class="chip-dot" style="background:' + c.hex + '"></span>' + c.nombre, (window._prendaColoresSec || []).indexOf(c.id) !== -1);
  }).join('');
  document.getElementById('estilosGrid').innerHTML = Rules.ESTILOS.map(function (s) {
    return chipHtml('estilos', s, s, (window._prendaEstilos || []).indexOf(s) !== -1);
  }).join('');
  document.getElementById('temporadasGrid').innerHTML = Rules.TEMPORADAS.map(function (t) {
    return chipHtml('temporadas', t, t, (window._prendaTemporadas || []).indexOf(t) !== -1);
  }).join('');
}

function renderPrendaFotosStrip() {
  var strip = document.getElementById('prendaFotosStrip');
  var imgs = prendaModalState.images || [];
  var html = '';
  for (var i = 0; i < imgs.length; i++) {
    html += '<div class="prenda-foto-item"><img data-ref="' + escapeHtml(imgs[i].photo_ref) + '" data-size="thumb" alt="Foto de prenda">' +
      '<button type="button" class="prenda-foto-del" data-del-foto="' + i + '">\u00D7</button></div>';
  }
  strip.innerHTML = html;
  fillThumbs(strip);
}

function updateCategorySuggestion() {
  var name = (document.getElementById('inputPrendaNombre').value || '').toLowerCase();
  var el = document.getElementById('categorySuggestion');
  var map = [
    [/(camisa|camiseta|blusa|top|sudadera|jersey|chaleco|polo|top)/, 'superior'],
    [/(pantal|falda|short|bermuda|legging)/, 'inferior'],
    [/(vestido|mono)/, 'vestido'],
    [/(zapat|bota|botin|sandalia|deportiva)/, 'calzado'],
    [/(abrigo|chaqueta|blazer|gorro|bufanda|cazadora|trench)/, 'abrigo'],
    [/(bolso|ri\u00F1onera|reloj|gafas|collar|pendiente|sombrero|cintur\u00F3n)/, 'accesorio']
  ];
  var hit = null;
  for (var i = 0; i < map.length && !hit; i++) if (map[i][0].test(name)) hit = map[i][1];
  if (!hit || (window._prendaCategorias || []).indexOf(hit) !== -1) { el.classList.add('hidden'); return; }
  var cat = Rules.CATEGORIAS.filter(function (c) { return c.id === hit; })[0];
  el.innerHTML = 'Sugerencia local por nombre: <strong>' + cat.nombre + '</strong> <button type="button" class="btn-link" id="btnApplySuggestion">Aplicar</button>';
  el.dataset.suggestion = hit;
  el.classList.remove('hidden');
}

function renderPaletaSuggestions() {
  var el = document.getElementById('paletaSugerencias');
  var palette = [];
  for (var i = 0; i < prendaModalState.images.length; i++) {
    palette = palette.concat(prendaModalState.images[i].palette || []);
  }
  var counts = {};
  palette.forEach(function (p) {
    var hex = typeof p === 'string' ? p : (p && p.hex);
    if (!hex) return;
    var share = (p && typeof p === 'object' && p.share) ? p.share : 1;
    counts[hex] = (counts[hex] || 0) + share;
  });
  var keys = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 3);
  if (!keys.length) { el.classList.add('hidden'); return; }
  el.innerHTML = 'Paleta detectada localmente: ' + keys.map(function (hex) {
    var c = Rules.classifyColor(hex);
    return '<button type="button" class="paleta-chip" data-paleta-hex="' + escapeHtml(hex) + '" data-paleta-id="' + escapeHtml(c ? c.id : '') + '">' +
      '<span class="chip-dot" style="background:' + escapeHtml(hex) + '"></span>' + escapeHtml(c ? c.nombre : hex) + '</button>';
  }).join('');
  el.classList.remove('hidden');
}

function storePrendaFiles(fileList) {
  var files = Array.prototype.slice.call(fileList || []).filter(function (f) { return f && f.type && f.type.indexOf('image/') === 0; });
  if (!files.length) return Promise.resolve();
  return PhotoStore.init().then(function () {
    return files.reduce(function (chain, file) {
      return chain.then(function () {
        return PhotoHash.sha256(file).then(function (ref) {
          for (var i = 0; i < prendaModalState.images.length; i++) if (prendaModalState.images[i].photo_ref === ref) return;
          return PhotoHash.analyze(file).then(function (info) {
            var imgObj = { photo_ref: ref, phash: info.phash, palette: info.palette, width: info.width, height: info.height };
            return PhotoStore.put(ref, 'thumb', info.thumb)
              .then(function () { return PhotoStore.put(ref, 'full', info.full); })
              .then(function () { prendaModalState.images.push(imgObj); });
          });
        });
      });
    }, Promise.resolve());
  }).then(function () {
    renderPrendaFotosStrip();
    renderPaletaSuggestions();
  });
}

function submitPrendaForm() {
  var nombre = document.getElementById('inputPrendaNombre').value.trim();
  if (!nombre) { showToast('Ponle un nombre a la prenda'); return; }
  var customHex = document.getElementById('inputColorCustom').value;
  var colorPrincipal = null;
  if (window._prendaColorPrincipal === 'custom') {
    var cls = Rules.classifyColor(customHex);
    var rgbCustom = Rules.hexToRgb(customHex);
    if (rgbCustom) {
      colorPrincipal = {
        id: cls ? cls.id : 'otro', nombre: cls ? cls.nombre : 'Personalizado',
        hex: customHex, r: rgbCustom.r, g: rgbCustom.g, b: rgbCustom.b,
        neutro: Rules.isNeutral({ colorPrincipal: rgbCustom })
      };
    }
  } else if (window._prendaColorPrincipal) {
    var c = Rules.COLORES.filter(function (x) { return x.id === window._prendaColorPrincipal; })[0];
    if (c) {
      var rgbC = Rules.hexToRgb(c.hex);
      colorPrincipal = { id: c.id, nombre: c.nombre, hex: c.hex, r: rgbC.r, g: rgbC.g, b: rgbC.b, neutro: c.neutro };
    }
  }
  var fields = {
    nombre: nombre,
    subcategoria: document.getElementById('inputPrendaSubcategoria').value.trim(),
    categoria: (window._prendaCategorias && window._prendaCategorias[0]) || '',
    colorPrincipal: colorPrincipal,
    coloresSecundarios: (window._prendaColoresSec || []).slice(),
    estampado: document.getElementById('inputEstampado').value,
    tejido: document.getElementById('inputTejido').value,
    corte: document.getElementById('inputCorte').value,
    volumen: document.getElementById('inputVolumen').value,
    estilos: (window._prendaEstilos || []).slice(),
    temporadas: (window._prendaTemporadas || []).slice(),
    marca: document.getElementById('inputPrendaMarca').value.trim(),
    notas: document.getElementById('inputPrendaNotas').value.trim(),
    favorito: document.getElementById('chkPrendaFavorito').checked,
    images: prendaModalState.images.slice()
  };
  if (prendaModalState.id) {
    var g = findGarment(prendaModalState.id);
    if (g) Object.assign(g, fields);
    showToast('Prenda actualizada');
  } else {
    appData.garments.push(Object.assign({ id: newGarmentId(), created_at: new Date().toISOString() }, fields));
    showToast('Prenda creada');
  }
  appData.photoSyncStatus.imported = allImages().length;
  closeModal('modalPrenda');
  saveToSupabase().then(renderCurrentView);
}

function renderLooks() {
  var html = '<div class="import-card"><div class="import-card-top">' +
    '<div><div class="import-title">Mis looks</div><div class="import-sub">' + appData.outfits.length + ' looks guardados con tus prendas reales</div></div>' +
    '<button class="btn btn-primary" id="btnNewLook">+ Nuevo look</button></div>' +
    '<div class="filter-row"><input type="search" id="lookSearch" class="filter-input" placeholder="Buscar por nombre, ocasi\u00F3n o prenda" value="' + escapeHtml(ui.lookSearch) + '">' +
    '<select id="lookFiltro" class="form-select">' +
      [['todos', 'Todos los looks'], ['favoritos', 'Favoritos']].concat(Rules.OCASIONES.map(function (o) { return [o, 'Ocasi\u00F3n: ' + o]; })).map(function (o) {
        return '<option value="' + escapeHtml(o[0]) + '"' + (ui.lookFiltro === o[0] ? ' selected' : '') + '>' + escapeHtml(o[1]) + '</option>';
      }).join('') +
    '</select></div></div>';

  var lq = (ui.lookSearch || '').trim().toLowerCase();
  var list = appData.outfits.filter(function (o) {
    if (ui.lookFiltro === 'favoritos' && !o.favorito) return false;
    if (ui.lookFiltro !== 'todos' && ui.lookFiltro !== 'favoritos' && o.ocasion !== ui.lookFiltro) return false;
    if (lq) {
      var garmentNames = (o.items || []).map(findGarment).filter(Boolean).map(function (g) { return g.nombre || ''; }).join(' ');
      var hay = [o.nombre, o.ocasion, o.estilo, o.temporada, o.notas, garmentNames].join(' ').toLowerCase();
      if (hay.indexOf(lq) === -1) return false;
    }
    return true;
  });
  list.sort(function (a, b) { return (b.created_at || '').localeCompare(a.created_at || ''); });

  if (!list.length) {
    html += '<div class="phase-card"><div class="phase-title">' + (appData.outfits.length ? 'Sin resultados' : 'A\u00FAn no hay looks') + '</div>' +
      '<p class="phase-text">' + (appData.outfits.length ? 'Cambia el filtro o la b\u00FAsqueda.' : 'Crea tu primer look eligiendo prendas de tu armario, o pide una propuesta a Mi estilista.') + '</p>' +
      (appData.outfits.length ? '' : '<button class="btn btn-primary" id="btnNewLook">+ Crear look</button>') + '</div>';
  } else {
    html += '<div class="looks-grid">';
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      var items = (o.items || []).map(findGarment).filter(Boolean);
      html += '<div class="look-card" data-look="' + escapeHtml(o.id) + '">' +
        '<div class="look-card-head"><div><div class="look-name">' + escapeHtml(o.nombre) + (o.favorito ? ' \u2605' : '') + '</div>' +
        '<div class="look-sub">' + escapeHtml(o.ocasion || 'Sin ocasi\u00F3n') + (o.estilo ? ' \u00B7 ' + escapeHtml(o.estilo) : '') + '</div></div>' +
        '<div class="look-actions">' +
          '<button class="icon-btn" data-fav-look="' + escapeHtml(o.id) + '" title="Favorito">' + (o.favorito ? '\u2605' : '\u2606') + '</button>' +
          '<button class="icon-btn" data-dup-look="' + escapeHtml(o.id) + '" title="Duplicar">\u29C9</button>' +
          '<button class="icon-btn" data-edit-look="' + escapeHtml(o.id) + '" title="Editar">\u270E</button>' +
          '<button class="icon-btn danger" data-del-look="' + escapeHtml(o.id) + '" title="Eliminar">\u00D7</button>' +
        '</div></div>' +
        '<div class="look-thumbs">' + items.map(function (g) {
          var ref = firstRef(g);
          return '<div class="look-thumb" title="' + escapeHtml(g.nombre) + '">' +
            (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="' + escapeHtml(g.nombre) + '">' : '<span>?</span>') + '</div>';
        }).join('') + '</div>' +
        (o.images && o.images.length ? '<div class="look-worn-row">' + o.images.map(function (im) {
          return '<div class="look-worn-photo"><img data-ref="' + escapeHtml(im.photo_ref) + '" data-size="thumb" alt="Look puesto"></div>';
        }).join('') + '</div>' : '') +
        '<div class="look-items">' + items.map(function (g) { return escapeHtml(g.nombre); }).join(' \u00B7 ') + '</div>' +
        renderFeedbackRow(o.id) +
      '</div>';
    }
    html += '</div>';
  }
  var view = document.getElementById('viewLooks');
  view.innerHTML = html;
  fillThumbs(view);
}

function renderFeedbackRow(outfitId) {
  var fb = null;
  for (var i = 0; i < appData.outfitFeedback.length; i++) {
    if (appData.outfitFeedback[i].outfit_id === outfitId) { fb = appData.outfitFeedback[i]; break; }
  }
  var opts = [['me_encanta', 'Me encanta'], ['me_gusta', 'Me gusta'], ['no_me_convence', 'No me convence']];
  return '<div class="feedback-row">' + opts.map(function (o) {
    return '<button type="button" class="feedback-btn' + (fb && fb.valoracion === o[0] ? ' selected' : '') + '" data-feedback="' + escapeHtml(outfitId) + '" data-valoracion="' + o[0] + '">' + o[1] + '</button>';
  }).join('') + '</div>';
}

function setFeedback(outfitId, valoracion) {
  var idx = -1;
  for (var i = 0; i < appData.outfitFeedback.length; i++) if (appData.outfitFeedback[i].outfit_id === outfitId) { idx = i; break; }
  var existing = idx !== -1 ? appData.outfitFeedback[idx] : null;
  if (existing && existing.valoracion === valoracion) {
    appData.outfitFeedback.splice(idx, 1);
  } else if (existing) {
    existing.valoracion = valoracion;
    existing.created_at = new Date().toISOString();
  } else {
    appData.outfitFeedback.push({ id: uid('fb'), outfit_id: outfitId, valoracion: valoracion, created_at: new Date().toISOString() });
  }
  showToast('Valoraci\u00F3n guardada: el motor ajustar\u00E1 sus reglas');
  saveToSupabase().then(renderCurrentView);
}

function openLookModal(id, presetItems) {
  var o = id ? findOutfit(id) : null;
  lookModalState = {
    id: o ? o.id : null,
    selected: o ? (o.items || []).slice() : (presetItems ? presetItems.slice() : []),
    images: o && Array.isArray(o.images) ? o.images.slice() : []
  };
  document.getElementById('lookModalTitle').textContent = o ? 'Editar look' : 'Nuevo look';
  document.getElementById('inputLookNombre').value = o ? (o.nombre || '') : '';
  document.getElementById('inputLookOcasion').value = o ? (o.ocasion || '') : (ui.estilistaOcasion || '');
  document.getElementById('inputLookEstilo').value = o ? (o.estilo || '') : '';
  document.getElementById('inputLookTemporada').value = o ? (o.temporada || '') : (ui.estilistaTemporada || '');
  document.getElementById('inputLookNotas').value = o ? (o.notas || '') : '';
  document.getElementById('chkLookFavorito').checked = !!(o && o.favorito);
  renderLookSelector();
  renderLookFotosStrip();
  openModal('modalLook');
}

function renderLookFotosStrip() {
  var strip = document.getElementById('lookFotosStrip');
  if (!strip) return;
  var imgs = lookModalState.images || [];
  strip.innerHTML = imgs.map(function (im, i) {
    return '<div class="prenda-foto-item"><img data-ref="' + escapeHtml(im.photo_ref) + '" data-size="thumb" alt="Foto del look">' +
      '<button type="button" class="prenda-foto-del" data-del-look-foto="' + i + '">\u00D7</button></div>';
  }).join('');
  fillThumbs(strip);
}

function storeLookFiles(fileList) {
  var files = Array.prototype.slice.call(fileList || []).filter(function (f) {
    return f && f.type && f.type.indexOf('image/') === 0;
  });
  if (!files.length) return Promise.resolve();
  return PhotoStore.init().then(function () {
    return files.reduce(function (chain, file) {
      return chain.then(function () {
        return PhotoHash.sha256(file).then(function (ref) {
          for (var i = 0; i < lookModalState.images.length; i++) if (lookModalState.images[i].photo_ref === ref) return;
          return PhotoHash.analyze(file).then(function (info) {
            var imgObj = { photo_ref: ref, phash: info.phash, palette: info.palette, width: info.width, height: info.height };
            return PhotoStore.put(ref, 'thumb', info.thumb)
              .then(function () { return PhotoStore.put(ref, 'full', info.full); })
              .then(function () { lookModalState.images.push(imgObj); });
          });
        });
      });
    }, Promise.resolve());
  }).then(renderLookFotosStrip);
}

function renderLookSelector() {
  var el = document.getElementById('lookPrendasSelector');
  var html = '';
  Rules.CATEGORIAS.forEach(function (cat) {
    var items = appData.garments.filter(function (g) { return g.categoria === cat.id; });
    if (!items.length) return;
    html += '<div class="look-cat-group"><div class="look-cat-title">' + cat.icono + ' ' + cat.nombre + '</div><div class="look-cat-items">';
    items.forEach(function (g) {
      var sel = lookModalState.selected.indexOf(g.id) !== -1;
      var ref = firstRef(g);
      html += '<button type="button" class="look-pick' + (sel ? ' selected' : '') + '" data-pick-garment="' + escapeHtml(g.id) + '">' +
        (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="' + escapeHtml(g.nombre) + '">' : '<span class="look-pick-empty">?</span>') +
        '<span>' + escapeHtml(g.nombre) + '</span></button>';
    });
    html += '</div></div>';
  });
  if (!html) html = '<div class="empty-state"><p class="empty-title">Sin prendas clasificadas</p><p class="empty-sub">Clasifica tus prendas en Mi armario para componer looks</p></div>';
  el.innerHTML = html;
  fillThumbs(el);
}

function submitLookForm() {
  var nombre = document.getElementById('inputLookNombre').value.trim();
  if (!nombre) { showToast('Ponle un nombre al look'); return; }
  if (!lookModalState.selected.length) { showToast('Selecciona al menos una prenda'); return; }
  var fields = {
    nombre: nombre,
    items: lookModalState.selected.slice(),
    ocasion: document.getElementById('inputLookOcasion').value,
    estilo: document.getElementById('inputLookEstilo').value,
    temporada: document.getElementById('inputLookTemporada').value,
    notas: document.getElementById('inputLookNotas').value.trim(),
    favorito: document.getElementById('chkLookFavorito').checked,
    images: lookModalState.images.slice()
  };
  if (lookModalState.id) {
    var o = findOutfit(lookModalState.id);
    if (o) Object.assign(o, fields);
    showToast('Look actualizado');
  } else {
    appData.outfits.push(Object.assign({ id: uid('o'), created_at: new Date().toISOString() }, fields));
    showToast('Look guardado');
  }
  closeModal('modalLook');
  saveToSupabase().then(renderCurrentView);
}

function duplicateLook(id) {
  var o = findOutfit(id);
  if (!o) return;
  var copy = Object.assign({}, o, {
    id: uid('o'),
    nombre: (o.nombre || 'Look') + ' (copia)',
    items: (o.items || []).slice(),
    images: (o.images || []).slice(),
    favorito: false,
    created_at: new Date().toISOString()
  });
  appData.outfits.push(copy);
  showToast('Look duplicado');
  saveToSupabase().then(renderLooks);
}

function deleteLook(id) {
  showConfirm('\u00BF Eliminar este look?', function () {
    var target = findOutfit(id);
    var refs = target && target.images ? target.images.map(function (im) { return im.photo_ref; }) : [];
    appData.outfits = appData.outfits.filter(function (o) { return o.id !== id; });
    appData.outfitFeedback = appData.outfitFeedback.filter(function (f) { return f.outfit_id !== id; });
    appData.outfitCalendar = appData.outfitCalendar.filter(function (e) { return e.outfit_id !== id; });
    var remaining = {};
    appData.garments.forEach(function (g) { (g.images || []).forEach(function (im) { remaining[im.photo_ref] = true; }); });
    appData.outfits.forEach(function (o) { (o.images || []).forEach(function (im) { remaining[im.photo_ref] = true; }); });
    refs.forEach(function (r) { if (!remaining[r]) PhotoStore.remove(r); });
    saveToSupabase().then(renderCurrentView);
  });
}

function renderEstilista() {
  var canGenerate = appData.garments.length >= 3;
  if (ui.estilistaBase && !findGarment(ui.estilistaBase)) ui.estilistaBase = '';
  var baseOptions = '<option value="">Prenda protagonista (opcional)</option>';
  Rules.CATEGORIAS.forEach(function (cat) {
    if (cat.id === 'otro') return;
    var items = appData.garments.filter(function (g) { return g.categoria === cat.id; });
    if (!items.length) return;
    baseOptions += '<optgroup label="' + escapeHtml(cat.nombre) + '">' + items.map(function (g) {
      return '<option value="' + escapeHtml(g.id) + '"' + (ui.estilistaBase === g.id ? ' selected' : '') + '>' + escapeHtml(g.nombre) + '</option>';
    }).join('') + '</optgroup>';
  });
  var html = '<div class="import-card"><div class="import-card-top">' +
    '<div><div class="import-title">Mi estilista</div><div class="import-sub">Motor determinista local: sin IA, sin env\u00EDo de fotos</div></div>' +
    '<button class="btn btn-primary" id="btnQuickOutfit"' + (canGenerate ? '' : ' disabled') + '>No s\u00E9 qu\u00E9 ponerme</button></div>' +
    '<div class="filter-row">' +
      '<select id="estOcasion" class="form-select">' + Rules.OCASIONES.map(function (o) {
        return '<option value="' + escapeHtml(o) + '"' + (ui.estilistaOcasion === o ? ' selected' : '') + '>' + escapeHtml(o) + '</option>';
      }).join('') + '</select>' +
      '<select id="estEstilo" class="form-select"><option value="">Cualquier estilo</option>' + Rules.ESTILOS.map(function (s) {
        return '<option value="' + escapeHtml(s) + '"' + (ui.estilistaEstilo === s ? ' selected' : '') + '>' + escapeHtml(s) + '</option>';
      }).join('') + '</select>' +
      '<select id="estTemporada" class="form-select"><option value="">Seg\u00FAn clima / temporada</option>' + Rules.TEMPORADAS.map(function (t) {
        return '<option value="' + escapeHtml(t) + '"' + (ui.estilistaTemporada === t ? ' selected' : '') + '>' + escapeHtml(t) + '</option>';
      }).join('') + '</select>' +
      '<input type="number" id="estTemp" class="filter-input" style="max-width:110px" placeholder="Temp \u00B0C" value="' + escapeHtml(ui.estilistaTemp) + '">' +
    '</div>' +
    '<div class="filter-row">' +
      '<select id="estFormalidad" class="form-select"><option value="">Formalidad: cualquiera</option>' +
        [['baja', 'Formalidad baja (relajada)'], ['media', 'Formalidad media'], ['alta', 'Formalidad alta']].map(function (f) {
          return '<option value="' + f[0] + '"' + (ui.estilistaFormalidad === f[0] ? ' selected' : '') + '>' + f[1] + '</option>';
        }).join('') +
      '</select>' +
      '<select id="estModo" class="form-select"><option value="">Sin preferencia especial</option>' +
        [['favoritas', 'Priorizar favoritas'], ['poco_usadas', 'Aprovechar poco usadas'], ['sorpresa', 'Sorpr\u00E9ndeme']].map(function (m) {
          return '<option value="' + m[0] + '"' + (ui.estilistaModo === m[0] ? ' selected' : '') + '>' + escapeHtml(m[1]) + '</option>';
        }).join('') +
      '</select>' +
      '<select id="estBase" class="form-select">' + baseOptions + '</select>' +
    '</div>' +
    '<div class="weather-bar"><span id="weatherStatus">' + escapeHtml(ui.weatherStatus || 'Temperatura opcional: introd\u00FAcela o usa tu ubicaci\u00F3n') + '</span>' +
      '<button class="btn btn-secondary btn-sm" id="btnWeather">Usar mi ubicaci\u00F3n</button></div>' +
  '</div>';

  if (!canGenerate) {
    html += '<div class="phase-card"><div class="phase-title">Faltan prendas para proponer looks</div>' +
      '<p class="phase-text">Necesitas calzado y (superior + inferior) o un vestido, con su categor\u00EDa asignada. Clasifica tu armario y vuelve aqu\u00ED.</p></div>';
  } else if (ui.estilistaMensaje) {
    html += '<div class="phase-card"><div class="phase-title">Sin propuesta</div><p class="phase-text">' + escapeHtml(ui.estilistaMensaje) + '</p></div>';
  }

  if (ui.estilistaResultados && ui.estilistaResultados.length) {
    html += '<div class="section-head-row"><h2 class="section-title">Propuestas del motor</h2>' +
      '<button class="btn btn-secondary btn-sm" id="btnMoreOutfits">M\u00E1s alternativas</button></div><div class="looks-grid">';
    for (var i = 0; i < ui.estilistaResultados.length; i++) {
      var prop = ui.estilistaResultados[i];
      var items = prop.items.map(findGarment).filter(Boolean);
      html += '<div class="look-card proposal-card">' +
        '<div class="look-card-head"><div><div class="look-name">Propuesta ' + (i + 1) + '</div>' +
        '<div class="look-sub">Afinidad ' + prop.score + (ui.estilistaTemp !== '' ? ' \u00B7 ' + escapeHtml(ui.estilistaTemp) + '\u00B0C' : '') + '</div></div>' +
        '<button class="btn btn-primary btn-sm" data-save-proposal="' + i + '">Guardar look</button></div>' +
        '<div class="look-thumbs">' + items.map(function (g) {
          var ref = firstRef(g);
          return '<div class="look-thumb" title="' + escapeHtml(g.nombre) + '">' +
            (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="' + escapeHtml(g.nombre) + '">' : '<span>?</span>') + '</div>';
        }).join('') + '</div>' +
        '<div class="look-items">' + items.map(function (g) { return escapeHtml(g.nombre); }).join(' \u00B7 ') + '</div>' +
        (prop.reasons.length ? '<div class="reason-list">' + prop.reasons.slice(0, 4).map(function (r) {
          return '<span class="reason">' + escapeHtml(r) + '</span>';
        }).join('') + '</div>' : '') +
      '</div>';
    }
    html += '</div>';
  }
  var view = document.getElementById('viewEstilista');
  view.innerHTML = html;
  fillThumbs(view);
}

function currentEstilistaOptions(excludeKeys) {
  var temp = ui.estilistaTemp === '' ? null : Number(ui.estilistaTemp);
  var tempVal = temp != null && !isNaN(temp) ? temp : null;
  var temporada = ui.estilistaTemporada || (tempVal != null ? Rules.weatherSeason(tempVal) : '');
  return {
    ocasion: ui.estilistaOcasion,
    estilo: ui.estilistaEstilo,
    temporada: temporada,
    temp: tempVal,
    formalidad: ui.estilistaFormalidad || '',
    mode: ui.estilistaModo || '',
    baseGarmentId: ui.estilistaBase || '',
    excludeKeys: excludeKeys || []
  };
}

function generateProposals(count, append) {
  var exclude = [];
  if (append && ui.estilistaResultados) {
    exclude = ui.estilistaResultados.map(function (p) { return p.items.slice().sort().join('|'); });
  }
  var res = Rules.generateOutfits(appData, currentEstilistaOptions(exclude), count || 3);
  if (res.insufficient) {
    if (append) showToast(res.message);
    else { ui.estilistaResultados = null; ui.estilistaMensaje = res.message; }
  } else if (!res.outfits.length) {
    if (append) showToast('No hay m\u00E1s alternativas con esos criterios');
    else { ui.estilistaResultados = null; ui.estilistaMensaje = 'No se han encontrado combinaciones con esos criterios.'; }
  } else {
    ui.estilistaResultados = append ? (ui.estilistaResultados || []).concat(res.outfits) : res.outfits;
    ui.estilistaMensaje = '';
  }
  renderEstilista();
}

function fetchWeather() {
  if (!navigator.geolocation) {
    ui.weatherStatus = 'La geolocalizaci\u00F3n no est\u00E1 disponible; introduce la temperatura manualmente.';
    renderEstilista();
    return;
  }
  ui.weatherStatus = 'Consultando Open-Meteo\u2026';
  renderEstilista();
  navigator.geolocation.getCurrentPosition(function (pos) {
    var lat = pos.coords.latitude, lon = pos.coords.longitude;
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon + '&current=temperature_2m';
    fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (json) {
      var t = json && json.current && json.current.temperature_2m;
      if (t == null) throw new Error('Sin temperatura');
      ui.estilistaTemp = String(Math.round(t));
      ui.weatherStatus = 'Temperatura actual: ' + Math.round(t) + '\u00B0C (Open-Meteo) \u00B7 Temporada: ' + (Rules.weatherSeason(t) || '?');
      ui.estilistaResultados = null;
      renderEstilista();
    }).catch(function () {
      ui.weatherStatus = 'No se pudo consultar Open-Meteo; introduce la temperatura manualmente.';
      renderEstilista();
    });
  }, function () {
    ui.weatherStatus = 'Permiso de ubicaci\u00F3n denegado; introduce la temperatura manualmente.';
    renderEstilista();
  }, { timeout: 8000 });
}

function renderStyleProfile() {
  var prefs = appData.stylePreferences;
  var stats = Rules.computeFeedbackStats(appData);
  var insp = Array.isArray(prefs.inspirationImages) ? prefs.inspirationImages : [];
  var inspHtml = insp.map(function (im, i) {
    return '<div class="prenda-foto-item"><img data-ref="' + escapeHtml(im.photo_ref) + '" data-size="thumb" alt="Inspiraci\u00F3n">' +
      '<button type="button" class="prenda-foto-del" data-del-profile-foto="' + i + '">\u00D7</button></div>';
  }).join('');
  var html = '<h2 class="section-title">Perfil de estilo (preferencias)</h2>' +
    '<div class="config-card">' +
      '<div class="config-row"><span class="config-label">Valoraciones registradas</span><span class="config-value">' + stats.count + '</span></div>' +
    '</div>' +
    '<div class="profile-group"><div class="profile-label">Descripci\u00F3n de mi estilo</div>' +
      '<textarea id="inputStyleProfileText" class="profile-textarea" rows="3" placeholder="Describe tu estilo, proporciones que te favorecen, prendas que evitas...">' + escapeHtml(prefs.profileText || '') + '</textarea>' +
      '<button type="button" class="btn btn-primary btn-sm" id="btnSaveProfile">Guardar perfil</button>' +
    '</div>' +
    '<div class="profile-group"><div class="profile-label">Fotos de inspiraci\u00F3n</div>' +
      '<div id="profileInspStrip" class="prenda-fotos-strip">' + inspHtml + '</div>' +
      '<button type="button" class="btn btn-secondary btn-sm" id="btnAddProfileInsp">+ A\u00F1adir fotos</button>' +
      '<input type="file" id="fileInputProfileInsp" accept="image/*" multiple class="hidden">' +
      '<p class="profile-note">Se guardan solo en este dispositivo, igual que las fotos de tus prendas.</p>' +
    '</div>' +
    '<div class="profile-group"><div class="profile-label">Colores que te gustan</div><div class="chip-grid" id="prefLikedColors">' +
      Rules.COLORES.map(function (c) { return chipHtml('prefLikedColors', c.id, '<span class="chip-dot" style="background:' + c.hex + '"></span>' + c.nombre, (prefs.likedColors || []).indexOf(c.id) !== -1); }).join('') +
    '</div></div>' +
    '<div class="profile-group"><div class="profile-label">Colores que descartas</div><div class="chip-grid" id="prefDislikedColors">' +
      Rules.COLORES.map(function (c) { return chipHtml('prefDislikedColors', c.id, '<span class="chip-dot" style="background:' + c.hex + '"></span>' + c.nombre, (prefs.dislikedColors || []).indexOf(c.id) !== -1); }).join('') +
    '</div></div>' +
    '<div class="profile-group"><div class="profile-label">Estilos que te gustan</div><div class="chip-grid" id="prefLikedStyles">' +
      Rules.ESTILOS.map(function (s) { return chipHtml('prefLikedStyles', s, s, (prefs.likedStyles || []).indexOf(s) !== -1); }).join('') +
    '</div></div>' +
    '<div class="profile-group"><div class="profile-label">Estilos que descartas</div><div class="chip-grid" id="prefDislikedStyles">' +
      Rules.ESTILOS.map(function (s) { return chipHtml('prefDislikedStyles', s, s, (prefs.dislikedStyles || []).indexOf(s) !== -1); }).join('') +
    '</div></div>' +
    '<p class="profile-note">Estas preferencias y tus valoraciones de looks ajustan los pesos del motor de reglas local, sin IA.</p>';
  return html;
}

var WISH_ESTADO_LABELS = { pendiente: 'Pendiente', adquirida: 'Adquirida', descartada: 'Descartada' };
var WISH_PRIORIDAD_LABELS = { imprescindible: 'Imprescindible', 'muy recomendable': 'Muy recomendable', interesante: 'Interesante', tendencia: 'Tendencia' };

function categoriaLabel(id) {
  var c = Rules.CATEGORIAS.filter(function (x) { return x.id === id; })[0];
  return c ? c.nombre : (id || 'Sin categor\u00EDa');
}

function wishEstadoLabel(estado) {
  return WISH_ESTADO_LABELS[estado] || estado || 'Pendiente';
}

function wishPrioridadLabel(p) {
  return WISH_PRIORIDAD_LABELS[p] || p || 'Interesante';
}

function renderMiniGarments(ids, max) {
  var html = '';
  var limit = max || 4;
  (ids || []).slice(0, limit).forEach(function (id) {
    var g = findGarment(id);
    if (!g) return;
    var ref = firstRef(g);
    html += '<span class="mini-garment">' + (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="">' : '') + escapeHtml(g.nombre) + '</span>';
  });
  if ((ids || []).length > limit) html += '<span class="mini-more">+' + ((ids || []).length - limit) + '</span>';
  return html;
}

function diagnosisSignature(diag) {
  return JSON.stringify({
    g: appData.garments.length,
    o: appData.outfits.length,
    f: appData.outfitFeedback.length,
    c: appData.outfitCalendar.length,
    w: appData.wishlist.length,
    t: appData.tendencias.length,
    ids: diag.findings.map(function (f) { return f.id; }),
    str: diag.fortalezas.map(function (f) { return f.titulo; }),
    und: diag.underused.map(function (u) { return u.garment_id; }),
    res: diag.resumen
  });
}

function ensureDiagnosisSnapshot(diag, force) {
  if (!Array.isArray(appData.diagnoses)) appData.diagnoses = [];
  var sig = diagnosisSignature(diag);
  var latest = appData.diagnoses[0];
  if (!force && latest && latest.signature === sig) return latest.fecha;
  var snap = {
    id: uid('diag'),
    fecha: new Date().toISOString(),
    resumen: diag.resumen,
    totalPrendas: diag.totalPrendas,
    clasificadas: diag.clasificadas,
    totalLooks: diag.totalLooks,
    prendasSinUsar: diag.prendasSinUsar,
    potentialCombinations: diag.potentialCombinations,
    signature: sig
  };
  appData.diagnoses.unshift(snap);
  if (appData.diagnoses.length > 20) appData.diagnoses = appData.diagnoses.slice(0, 20);
  saveToSupabase();
  return snap.fecha;
}

function tendenciaGarments(t) {
  var text = [t.titulo, t.notas].join(' ').toLowerCase();
  var seen = {};
  var out = [];
  appData.garments.forEach(function (g) {
    var hit = false;
    var colId = g.colorPrincipal && g.colorPrincipal.id;
    if (colId) {
      var c = Rules.COLORES.filter(function (x) { return x.id === colId; })[0];
      if (c && text.indexOf(c.nombre.toLowerCase()) !== -1) hit = true;
    }
    if (!hit) {
      (g.estilos || []).forEach(function (st) {
        if (text.indexOf(String(st).toLowerCase()) !== -1) hit = true;
      });
    }
    if (hit && !seen[g.id]) { seen[g.id] = true; out.push(g); }
  });
  return out;
}

function matchTendencia(t) {
  var text = [t.titulo, t.notas].join(' ').toLowerCase();
  var hits = 0;
  Rules.ESTILOS.forEach(function (s) { if (text.indexOf(s) !== -1) hits++; });
  Rules.COLORES.forEach(function (c) {
    if (text.indexOf(c.nombre.toLowerCase()) !== -1 && appData.garments.some(function (g) { return g.colorPrincipal && g.colorPrincipal.id === c.id; })) hits++;
  });
  return hits ? hits + ' coincidencia(s) local(es) con tu armario' : 'Sin coincidencias detectadas por texto/paleta';
}

function renderInspiracion() {
  var diag = Rules.buildDiagnosis(appData);
  var gaps = Rules.buildGaps(appData, diag);
  var html = '<div class="tabs">' +
    [['diagnostico', 'Diagn\u00F3stico'], ['gaps', 'Gaps / Wishlist'], ['tendencias', 'Tendencias'], ['estilo', 'Mi estilo']].map(function (t) {
      return '<button class="tab' + (ui.inspiracionTab === t[0] ? ' active' : '') + '" data-insp-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div>';

  if (ui.inspiracionTab === 'diagnostico') {
    var updatedAt = ensureDiagnosisSnapshot(diag, false);
    var dismissedCount = (appData.diagnosisDismissed || []).length;
    html += '<div class="import-card"><div class="import-card-top">' +
      '<div><div class="import-title">Wardrobe Diagnosis</div>' +
      '<div class="import-sub">\u00DAltima actualizaci\u00F3n: ' + escapeHtml(formatDate(updatedAt)) + '</div></div>' +
      '<div class="head-actions">' +
        (dismissedCount ? '<button class="btn btn-secondary btn-sm" data-reset-dismissed>Restablecer descartes (' + dismissedCount + ')</button>' : '') +
        '<button class="btn btn-primary btn-sm" data-refresh-diag>Actualizar diagn\u00F3stico</button>' +
      '</div></div></div>';

    html += '<div class="diag-summary">' +
      '<div class="diag-metric"><strong>' + diag.totalPrendas + '</strong><span>Prendas</span></div>' +
      '<div class="diag-metric"><strong>' + diag.clasificadas + '</strong><span>Clasificadas</span></div>' +
      '<div class="diag-metric"><strong>' + diag.totalLooks + '</strong><span>Looks</span></div>' +
      '<div class="diag-metric"><strong>' + diag.prendasSinUsar + '</strong><span>Sin usar</span></div>' +
      '<div class="diag-metric"><strong>' + diag.potentialCombinations + '</strong><span>Combinaciones te\u00F3ricas</span></div></div>';
    html += '<div class="diag-card"><p class="diag-resumen">' + escapeHtml(diag.resumen) + '</p>' +
      '<p class="profile-note">' + escapeHtml(diag.aviso) + ' Las combinaciones te\u00F3ricas son una estimaci\u00F3n matem\u00E1tica de categor\u00EDas, no outfits validados.</p></div>';

    if (diag.fortalezas.length) {
      html += '<h2 class="section-title">Puntos fuertes</h2><div class="findings-list">' +
        diag.fortalezas.map(function (f) {
          return '<div class="finding-card fortaleza"><strong>' + escapeHtml(f.titulo) + '</strong><p>' + escapeHtml(f.detalle) + '</p></div>';
        }).join('') + '</div>';
    }

    var visible = diag.findings.filter(function (f) { return (appData.diagnosisDismissed || []).indexOf(f.id) === -1; });
    var carencias = visible.filter(function (f) { return f.tipo !== 'oportunidad'; });
    var oportunidades = visible.filter(function (f) { return f.tipo === 'oportunidad'; });

    html += '<h2 class="section-title">Desequilibrios y carencias</h2>';
    if (!carencias.length) {
      html += '<div class="empty-state"><p class="empty-title">Sin desequilibrios pendientes</p><p class="empty-sub">No hay alertas activas con los datos actuales</p></div>';
    } else {
      html += '<div class="findings-list">' + carencias.map(function (f) {
        return '<div class="finding-card ' + escapeHtml(f.nivel) + '">' +
          '<div class="finding-head"><strong>' + escapeHtml(f.titulo) + '</strong>' +
          '<button class="icon-btn" data-dismiss-finding="' + escapeHtml(f.id) + '" title="Descartar">\u00D7</button></div>' +
          '<p>' + escapeHtml(f.detalle) + '</p>' +
          (f.garment_ids && f.garment_ids.length ? '<div class="reason-list">' + renderMiniGarments(f.garment_ids, 6) + '</div>' : '') +
        '</div>';
      }).join('') + '</div>';
    }

    if (diag.underused.length) {
      html += '<h2 class="section-title">Prendas desaprovechadas</h2><div class="findings-list">' + diag.underused.map(function (u) {
        var g = findGarment(u.garment_id);
        if (!g) return '';
        var ref = firstRef(g);
        var prefIds = [u.garment_id].concat(u.partners.slice(0, 1).map(function (p) { return p.id; }));
        return '<div class="finding-card info underused-card">' +
          '<div class="underused-head"><div class="underused-thumb">' +
            (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="' + escapeHtml(g.nombre) + '">' : '') +
          '</div><div><strong>' + escapeHtml(g.nombre) + '</strong>' +
          '<p class="profile-note">' + escapeHtml(categoriaLabel(g.categoria)) + ' \u00B7 ' + u.total_partners + ' posible(s) pareja(s) \u00B7 uso: ' + (u.usage || 0) + '</p>' +
          '<p>' + (u.partners.length ? 'Puede funcionar con ' + u.partners.map(function (p) { return escapeHtml(p.nombre); }).join(', ') + '.' : 'Revisa su categor\u00EDa o etiquetas para encontrar pareja.') + '</p>' +
          (u.reason ? '<p class="profile-note">' + escapeHtml(u.reason) + '</p>' : '') +
          (u.partners.length ? '<button class="btn btn-secondary btn-sm" data-look-prefix="' + escapeHtml(prefIds.join(',')) + '">Crear look con esta prenda</button>' : '') +
          '</div></div></div>';
      }).join('') + '</div>';
    }

    html += '<h2 class="section-title">Oportunidades de estilismo</h2>';
    if (!oportunidades.length) {
      html += '<div class="empty-state"><p class="empty-title">Sin oportunidades nuevas</p><p class="empty-sub">Guarda m\u00E1s prendas o looks para descubrir combinaciones</p></div>';
    } else {
      html += '<div class="findings-list">' + oportunidades.map(function (f) {
        var btn = f.garment_ids && f.garment_ids.length >= 2
          ? '<button class="btn btn-secondary btn-sm" data-look-prefix="' + escapeHtml(f.garment_ids.slice().join(',')) + '">Crear look</button>'
          : '';
        return '<div class="finding-card oportunidad">' +
          '<div class="finding-head"><strong>' + escapeHtml(f.titulo) + '</strong>' +
          '<span class="finding-tools">' + btn +
          '<button class="icon-btn" data-dismiss-finding="' + escapeHtml(f.id) + '" title="Descartar">\u00D7</button></span></div>' +
          '<p>' + escapeHtml(f.detalle) + '</p>' +
          (f.garment_ids && f.garment_ids.length ? '<div class="reason-list">' + renderMiniGarments(f.garment_ids, 4) + '</div>' : '') +
        '</div>';
      }).join('') + '</div>';
    }

    html += '<h2 class="section-title">Plan de mejora</h2><div class="findings-list">';
    if (diag.plan && diag.plan.length) {
      diag.plan.forEach(function (p) {
        html += '<div class="finding-card info"><strong>Sin comprar \u00B7 ' + escapeHtml(p.titulo) + '</strong><p>' + escapeHtml(p.detalle) + '</p>' +
          (p.garment_ids && p.garment_ids.length >= 2 ? '<button class="btn btn-secondary btn-sm" data-look-prefix="' + escapeHtml(p.garment_ids.slice().join(',')) + '">Crear look</button>' : '') + '</div>';
      });
    }
    if (gaps.recommendations.length) {
      gaps.recommendations.slice(0, 3).forEach(function (r) {
        var idx = gaps.recommendations.indexOf(r);
        html += '<div class="finding-card oportunidad"><div class="finding-head"><strong>' + escapeHtml(r.descripcion) + '</strong>' +
          '<button class="btn btn-primary btn-sm" data-add-gap="' + idx + '">A\u00F1adir a wishlist</button></div>' +
          '<p>' + escapeHtml(wishPrioridadLabel(r.prioridad)) + ' \u00B7 ' + escapeHtml(r.justificacion) + '</p>' +
          (r.garment_ids && r.garment_ids.length ? '<div class="reason-list">' + renderMiniGarments(r.garment_ids, 4) + '</div>' : '') + '</div>';
      });
    } else {
      html += '<div class="finding-card info"><strong>Sin compras urgentes</strong><p>Con los datos actuales no detectamos carencias funcionales claras. No necesitas comprar por obligaci\u00F3n; las sugerencias de tendencia son opcionales.</p></div>';
    }
    html += '</div>';
  } else if (ui.inspiracionTab === 'gaps') {
    html += '<div class="import-card"><div class="import-card-top">' +
      '<div><div class="import-title">Wardrobe Gaps</div><div class="import-sub">Sugerencias calculadas a partir de tus huecos reales; t\u00FA decides qu\u00E9 a\u00F1adir</div></div>' +
      '<button class="btn btn-primary" id="btnNewWish">+ A\u00F1adir a wishlist</button></div></div>';
    if (gaps.recommendations.length) {
      html += '<h2 class="section-title">Recomendaciones autom\u00E1ticas (' + gaps.recommendations.length + ')</h2><div class="findings-list">';
      gaps.recommendations.forEach(function (r, idx) {
        html += '<div class="finding-card oportunidad"><div class="finding-head"><strong>' + escapeHtml(r.descripcion) + '</strong>' +
          '<span class="finding-tools"><button class="btn btn-primary btn-sm" data-add-gap="' + idx + '">A\u00F1adir</button>' +
          '<button class="btn-link danger" data-dismiss-gap="' + idx + '">Descartar</button></span></div>' +
          '<p class="wish-meta">' + escapeHtml(categoriaLabel(r.categoria)) + ' \u00B7 ' + escapeHtml(wishPrioridadLabel(r.prioridad)) +
            (r.combinaciones_estimadas ? ' \u00B7 ~' + r.combinaciones_estimadas + ' combinaci\u00F3n(es) potencial(es)' : '') + '</p>' +
          '<p>' + escapeHtml(r.justificacion) + '</p>' +
          (r.garment_ids && r.garment_ids.length ? '<div class="reason-list">' + renderMiniGarments(r.garment_ids, 6) + '</div>' : '') +
        '</div>';
      });
      html += '</div>';
    } else {
      html += '<div class="finding-card info"><strong>Sin carencias autom\u00E1ticas pendientes</strong><p>Tu armario cubre las categor\u00EDas y proporciones b\u00E1sicas seg\u00FAn las reglas locales. Si tienes una necesidad concreta, a\u00F1\u00E1dela manualmente a la wishlist.</p></div>';
    }

    var pendingBudget = 0, acquiredBudget = 0, pendingCount = 0, acquiredCount = 0;
    appData.wishlist.forEach(function (w) {
      if (w.estado === 'adquirida') { acquiredCount++; if (w.precio) acquiredBudget += Number(w.precio) || 0; }
      else if (w.estado !== 'descartada') { pendingCount++; if (w.precio) pendingBudget += Number(w.precio) || 0; }
    });
    html += '<h2 class="section-title">Tu wishlist (' + appData.wishlist.length + ')</h2>';
    html += '<div class="diag-summary">' +
      '<div class="diag-metric"><strong>' + pendingCount + '</strong><span>Pendientes</span></div>' +
      '<div class="diag-metric"><strong>' + acquiredCount + '</strong><span>Adquiridas</span></div>' +
      '<div class="diag-metric"><strong>' + pendingBudget.toFixed(2) + ' \u20AC</strong><span>Presupuesto pendiente</span></div>' +
      '<div class="diag-metric"><strong>' + acquiredBudget.toFixed(2) + ' \u20AC</strong><span>Gasto adquirido</span></div></div>';
    if (!appData.wishlist.length) {
      html += '<div class="empty-state"><p class="empty-title">Wishlist vac\u00EDa</p><p class="empty-sub">Guarda una recomendaci\u00F3n o a\u00F1ade una necesidad manual</p></div>';
    } else {
      html += '<div class="findings-list">';
      appData.wishlist.forEach(function (w) {
        var linked = w.garment_id ? findGarment(w.garment_id) : null;
        var actions = '';
        if (w.estado === 'pendiente') actions += '<button class="btn btn-primary btn-sm" data-wish-estado="adquirida" data-wish-id="' + escapeHtml(w.id) + '">Marcar adquirida</button>';
        if (w.estado === 'adquirida' && !w.garment_id) actions += '<button class="btn btn-primary btn-sm" data-add-wish-wardrobe="' + escapeHtml(w.id) + '">A\u00F1adir al armario</button>';
        if (w.estado !== 'descartada') actions += '<button class="btn-link" data-wish-estado="descartada" data-wish-id="' + escapeHtml(w.id) + '">Descartar</button>';
        else actions += '<button class="btn-link" data-wish-estado="pendiente" data-wish-id="' + escapeHtml(w.id) + '">Reactivar</button>';
        actions += '<button class="btn-link" data-edit-wish="' + escapeHtml(w.id) + '">Editar</button>' +
          '<button class="btn-link danger" data-del-wish="' + escapeHtml(w.id) + '">Eliminar</button>';
        html += '<div class="finding-card ' + (w.estado === 'descartada' ? 'info' : w.estado === 'adquirida' ? 'fortaleza' : 'oportunidad') + '">' +
          '<div class="finding-head"><strong>' + escapeHtml(w.descripcion) + '</strong>' +
          '<span class="wish-badge ' + escapeHtml(w.estado || 'pendiente') + '">' + escapeHtml(wishEstadoLabel(w.estado)) + '</span></div>' +
          '<p class="wish-meta">' + escapeHtml(categoriaLabel(w.categoria)) +
            ' \u00B7 ' + escapeHtml(wishPrioridadLabel(w.prioridad)) +
            (w.precio != null && w.precio !== '' ? ' \u00B7 ' + Number(w.precio).toFixed(2) + ' \u20AC' : '') + '</p>' +
          (w.justificacion ? '<p class="wish-just">' + escapeHtml(w.justificacion) + '</p>' : '') +
          (w.notas ? '<p class="wish-notas">Notas: ' + escapeHtml(w.notas) + '</p>' : '') +
          (w.garment_ids && w.garment_ids.length ? '<div class="reason-list">' + renderMiniGarments(w.garment_ids, 4) + '</div>' : '') +
          (linked ? '<p class="wish-linked">En tu armario: <strong>' + escapeHtml(linked.nombre) + '</strong></p>' : '') +
          '<div class="wish-actions">' + actions + '</div></div>';
      });
      html += '</div>';
    }
    if (gaps.opportunities.length) {
      html += '<h2 class="section-title">Combinaciones sin probar</h2><div class="findings-list">' +
        gaps.opportunities.map(function (o) {
          return '<div class="finding-card oportunidad"><strong>' + escapeHtml(o.titulo) + '</strong><p>' + escapeHtml(o.detalle) + '</p>' +
            (o.garment_ids && o.garment_ids.length >= 2 ? '<button class="btn btn-secondary btn-sm" data-look-prefix="' + escapeHtml(o.garment_ids.slice().join(',')) + '">Crear look</button>' : '') + '</div>';
        }).join('') + '</div>';
    }
  } else if (ui.inspiracionTab === 'tendencias') {
    html += '<div class="import-card"><div class="import-card-top">' +
      '<div><div class="import-title">Referencias de tendencias</div><div class="import-sub">Tus fuentes manuales, contrastadas con tu armario sin IA</div></div>' +
      '<button class="btn btn-primary" id="btnNewTendencia">+ Nueva referencia</button></div></div>';
    if (!appData.tendencias.length) {
      html += '<div class="phase-card"><div class="phase-title">Sin referencias guardadas</div>' +
        '<p class="phase-text">A\u00F1ade revistas, tiendas o enlaces que te inspiren y compara paletas y estilos con tus prendas.</p></div>';
    } else {
      html += '<div class="findings-list">';
      appData.tendencias.forEach(function (t) {
        var matches = tendenciaGarments(t);
        html += '<div class="finding-card info"><div class="finding-head"><strong>' + escapeHtml(t.titulo) + '</strong>' +
          '<div><button class="icon-btn" data-edit-tend="' + escapeHtml(t.id) + '" title="Editar">\u270E</button>' +
          '<button class="icon-btn danger" data-del-tend="' + escapeHtml(t.id) + '" title="Eliminar">\u00D7</button></div></div>' +
          '<p class="wish-meta">' + escapeHtml(t.medio || 'Sin medio') + (t.fecha ? ' \u00B7 ' + escapeHtml(t.fecha) : '') + '</p>' +
          (t.notas ? '<p>' + escapeHtml(t.notas) + '</p>' : '') +
          (t.url ? '<p><a href="' + escapeHtml(t.url) + '" target="_blank" rel="noopener noreferrer">Abrir enlace</a></p>' : '') +
          '<div class="reason-list"><span class="reason">' + escapeHtml(matchTendencia(t)) + '</span></div>' +
          (matches.length ? '<div class="reason-list">' + matches.slice(0, 6).map(function (g) {
            var ref = firstRef(g);
            return '<span class="mini-garment">' + (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="">' : '') + escapeHtml(g.nombre) + '</span>';
          }).join('') + '</div>' : '') +
        '</div>';
      });
      html += '</div>';
    }
  } else {
    var prefs = appData.stylePreferences || {};
    var insp = Array.isArray(prefs.inspirationImages) ? prefs.inspirationImages : [];
    html += '<div class="import-card"><div class="import-card-top">' +
      '<div><div class="import-title">Mi estilo</div><div class="import-sub">Tu perfil, preferencias y fotos de inspiraci\u00F3n</div></div>' +
      '<button class="btn btn-secondary" id="btnGoConfig">Editar en Configuraci\u00F3n</button></div></div>';
    html += '<div class="profile-group"><div class="profile-label">Descripci\u00F3n de mi estilo</div>' +
      '<p>' + (prefs.profileText ? escapeHtml(prefs.profileText) : '<span class="profile-note">A\u00FAn no has escrito una descripci\u00F3n de tu estilo.</span>') + '</p></div>';
    var likedC = prefs.likedColors || [], dislikedC = prefs.dislikedColors || [];
    var likedS = prefs.likedStyles || [], dislikedS = prefs.dislikedStyles || [];
    html += '<div class="profile-group"><div class="profile-label">Colores y estilos que te gustan</div><div class="chip-grid">' +
      likedC.map(function (id) { var c = Rules.COLORES.filter(function (x) { return x.id === id; })[0]; return c ? '<span class="chip selected">' + escapeHtml(c.nombre) + '</span>' : ''; }).join('') +
      likedS.map(function (s) { return '<span class="chip selected">' + escapeHtml(s) + '</span>'; }).join('') +
      (!likedC.length && !likedS.length ? '<span class="profile-note">Sin preferencias marcadas todav\u00EDa.</span>' : '') + '</div></div>';
    if (dislikedC.length || dislikedS.length) {
      html += '<div class="profile-group"><div class="profile-label">Evitar</div><div class="chip-grid">' +
        dislikedC.map(function (id) { var c = Rules.COLORES.filter(function (x) { return x.id === id; })[0]; return c ? '<span class="chip">' + escapeHtml(c.nombre) + '</span>' : ''; }).join('') +
        dislikedS.map(function (s) { return '<span class="chip">' + escapeHtml(s) + '</span>'; }).join('') + '</div></div>';
    }
    html += '<div class="profile-group"><div class="profile-label">Fotos de inspiraci\u00F3n (' + insp.length + ')</div>';
    if (!insp.length) html += '<p class="profile-note">A\u00F1ade fotos de looks que te gusten desde Configuraci\u00F3n; se guardan solo en este dispositivo.</p>';
    else html += '<div class="insp-grid">' + insp.map(function (im) {
      return '<div class="insp-photo"><img data-ref="' + escapeHtml(im.photo_ref) + '" data-size="thumb" alt="Inspiraci\u00F3n"></div>';
    }).join('') + '</div>';
    html += '</div>';
  }
  var view = document.getElementById('viewInspiracion');
  view.innerHTML = html;
  fillThumbs(view);
}

function openWishlistModal(id, preset) {
  wishlistEditId = id || null;
  wishlistPreset = (!id && preset) ? preset : null;
  var w = id ? appData.wishlist.filter(function (x) { return x.id === id; })[0] : preset;
  document.getElementById('wishlistModalTitle').textContent = id ? 'Editar recomendaci\u00F3n' : 'Nueva recomendaci\u00F3n';
  document.getElementById('inputWishDescripcion').value = w ? (w.descripcion || '') : '';
  document.getElementById('inputWishCategoria').value = w ? (w.categoria || 'superior') : 'superior';
  document.getElementById('inputWishPrioridad').value = w ? (w.prioridad || 'interesante') : 'interesante';
  document.getElementById('inputWishEstado').value = w ? (w.estado || 'pendiente') : 'pendiente';
  document.getElementById('inputWishPrecio').value = w && w.precio != null ? w.precio : '';
  document.getElementById('inputWishJustificacion').value = w ? (w.justificacion || '') : '';
  var notasEl = document.getElementById('inputWishNotas');
  if (notasEl) notasEl.value = w ? (w.notas || '') : '';
  openModal('modalWishlist');
}

function submitWishlistForm() {
  var desc = document.getElementById('inputWishDescripcion').value.trim();
  if (!desc) { showToast('Describe qu\u00E9 necesitas'); return; }
  var fields = {
    descripcion: desc,
    categoria: document.getElementById('inputWishCategoria').value,
    prioridad: document.getElementById('inputWishPrioridad').value,
    estado: document.getElementById('inputWishEstado').value,
    precio: document.getElementById('inputWishPrecio').value ? Number(document.getElementById('inputWishPrecio').value) : null,
    justificacion: document.getElementById('inputWishJustificacion').value.trim(),
    notas: document.getElementById('inputWishNotas') ? document.getElementById('inputWishNotas').value.trim() : ''
  };
  if (wishlistEditId) {
    var w = appData.wishlist.filter(function (x) { return x.id === wishlistEditId; })[0];
    if (w) Object.assign(w, fields);
  } else {
    var extra = wishlistPreset ? {
      clave: wishlistPreset.clave || ('manual_' + desc.toLowerCase().slice(0, 40)),
      origen: wishlistPreset.origen || 'manual',
      garment_ids: Array.isArray(wishlistPreset.garment_ids) ? wishlistPreset.garment_ids.slice() : []
    } : { clave: 'manual_' + desc.toLowerCase().slice(0, 40), origen: 'manual', garment_ids: [] };
    appData.wishlist.push(Object.assign({ id: uid('w'), created_at: new Date().toISOString() }, extra, fields));
  }
  wishlistPreset = null;
  closeModal('modalWishlist');
  saveToSupabase().then(renderInspiracion);
}

function setWishlistEstado(id, estado) {
  var w = appData.wishlist.filter(function (x) { return x.id === id; })[0];
  if (!w) return;
  w.estado = estado;
  if (estado === 'adquirida' && !w.garment_id) {
    saveToSupabase().then(renderInspiracion);
    showConfirm('¿Añadir también «' + w.descripcion + '» a tu armario?', function () {
      addWishToWardrobe(id);
    }, 'Añadir al armario');
  } else {
    saveToSupabase().then(renderInspiracion);
  }
}

function addWishToWardrobe(id) {
  var w = appData.wishlist.filter(function (x) { return x.id === id; })[0];
  if (!w) return;
  if (w.garment_id && findGarment(w.garment_id)) {
    showToast('Esta recomendación ya está en tu armario');
    return;
  }
  var notas = [];
  if (w.justificacion) notas.push(w.justificacion);
  if (w.notas) notas.push('Notas wishlist: ' + w.notas);
  var colorPrincipal = null;
  var wishText = ((w.descripcion || '') + ' ' + (w.notas || '')).toLowerCase();
  for (var ci = 0; ci < Rules.COLORES.length && !colorPrincipal; ci++) {
    var col = Rules.COLORES[ci];
    if (wishText.indexOf(col.nombre.toLowerCase()) !== -1) {
      var rgb = Rules.hexToRgb(col.hex);
      if (rgb) colorPrincipal = { id: col.id, nombre: col.nombre, hex: col.hex, r: rgb.r, g: rgb.g, b: rgb.b, neutro: col.neutro };
    }
  }
  var g = {
    id: newGarmentId(),
    nombre: w.descripcion,
    categoria: w.categoria || '',
    subcategoria: '',
    colorPrincipal: colorPrincipal,
    temporadas: ['todo el año'],
    estilos: [],
    tejido: '',
    corte: '',
    volumen: '',
    estampado: '',
    marca: '',
    notas: notas.join('\n'),
    favorito: false,
    images: [],
    wishlist_id: w.id,
    created_at: new Date().toISOString()
  };
  appData.garments.push(g);
  w.garment_id = g.id;
  w.estado = 'adquirida';
  showToast('Prenda añadida al armario');
  saveToSupabase().then(renderInspiracion);
}

function openTendenciaModal(id) {
  tendenciaEditId = id || null;
  var t = id ? appData.tendencias.filter(function (x) { return x.id === id; })[0] : null;
  document.getElementById('tendenciaModalTitle').textContent = id ? 'Editar referencia' : 'Nueva referencia';
  document.getElementById('inputTendenciaTitulo').value = t ? (t.titulo || '') : '';
  document.getElementById('inputTendenciaMedio').value = t ? (t.medio || '') : '';
  document.getElementById('inputTendenciaUrl').value = t ? (t.url || '') : '';
  document.getElementById('inputTendenciaFecha').value = t ? (t.fecha || '') : '';
  document.getElementById('inputTendenciaNotas').value = t ? (t.notas || '') : '';
  openModal('modalTendencia');
}

function submitTendenciaForm() {
  var titulo = document.getElementById('inputTendenciaTitulo').value.trim();
  if (!titulo) { showToast('Describe la referencia'); return; }
  var fields = {
    titulo: titulo,
    medio: document.getElementById('inputTendenciaMedio').value.trim(),
    url: document.getElementById('inputTendenciaUrl').value.trim(),
    fecha: document.getElementById('inputTendenciaFecha').value,
    notas: document.getElementById('inputTendenciaNotas').value.trim()
  };
  if (tendenciaEditId) {
    var t = appData.tendencias.filter(function (x) { return x.id === tendenciaEditId; })[0];
    if (t) Object.assign(t, fields);
  } else {
    appData.tendencias.push(Object.assign({ id: uid('t'), created_at: new Date().toISOString() }, fields));
  }
  closeModal('modalTendencia');
  saveToSupabase().then(renderInspiracion);
}

function monthLabel(ym) {
  var parts = ym.split('-');
  var d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
  return d.toLocaleString('es-ES', { month: 'long', year: 'numeric' });
}

function shiftMonth(ym, delta) {
  var parts = ym.split('-');
  var d = new Date(Number(parts[0]), Number(parts[1]) - 1 + delta, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function pad2(n) { return n < 10 ? '0' + n : '' + n; }

function agendaDayKey(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); }

function agendaDateLabel(fecha) {
  if (!fecha) return '';
  var parts = fecha.split('-');
  var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
}

function renderAgenda() {
  var mes = ui.agendaMes;
  var parts = mes.split('-');
  var year = Number(parts[0]), month = Number(parts[1]);
  var entries = appData.outfitCalendar.filter(function (e) { return (e.fecha || '').indexOf(mes) === 0; })
    .sort(function (a, b) { return (a.fecha || '').localeCompare(b.fecha || '') || (a.id || '').localeCompare(b.id || ''); });
  var html = '<div class="import-card"><div class="import-card-top">' +
    '<div><div class="import-title">Mi agenda</div><div class="import-sub">' + appData.outfitCalendar.length + ' registros de looks planificados, usados o eventos</div></div>' +
    '<button class="btn btn-primary" id="btnNewAgenda">+ A\u00F1adir / planificar</button></div>' +
    '<div class="month-nav"><button class="icon-btn" id="btnPrevMonth" aria-label="Mes anterior">&#8249;</button>' +
    '<strong>' + escapeHtml(monthLabel(mes)) + '</strong>' +
    '<button class="icon-btn" id="btnNextMonth" aria-label="Mes siguiente">&#8250;</button></div></div>';

  var byDate = {};
  entries.forEach(function (e) {
    if (!byDate[e.fecha]) byDate[e.fecha] = [];
    byDate[e.fecha].push(e);
  });
  var firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  var daysInMonth = new Date(year, month, 0).getDate();
  var todayKey = new Date().toISOString().slice(0, 10);
  html += '<div class="agenda-calendar"><div class="cal-weekdays">' +
    ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(function (d) { return '<span>' + d + '</span>'; }).join('') +
    '</div><div class="cal-grid">';
  for (var b = 0; b < firstWeekday; b++) html += '<span class="cal-day empty"></span>';
  for (var day = 1; day <= daysInMonth; day++) {
    var key = agendaDayKey(year, month, day);
    var dayEntries = byDate[key] || [];
    var pills = '';
    dayEntries.slice(0, 2).forEach(function (e) {
      var o = e.outfit_id ? findOutfit(e.outfit_id) : null;
      var label = e.evento ? e.evento : (o ? o.nombre : (e.outfit_id ? 'Look eliminado' : 'Plan'));
      pills += '<span class="cal-pill' + (e.evento ? ' event' : '') + '">' + escapeHtml(label) + '</span>';
    });
    if (dayEntries.length > 2) pills += '<span class="cal-more">+' + (dayEntries.length - 2) + '</span>';
    html += '<button type="button" class="cal-day' + (dayEntries.length ? ' has-items' : '') + (key === todayKey ? ' today' : '') + '" data-agenda-day="' + key + '">' +
      '<span class="cal-day-num">' + day + '</span>' + pills + '</button>';
  }
  html += '</div></div>';

  if (!entries.length) {
    html += '<div class="phase-card"><div class="phase-title">Sin planes en ' + escapeHtml(monthLabel(mes)) + '</div>' +
      '<p class="phase-text">' + (appData.outfits.length ? 'Pulsa un d\u00EDa del calendario o a\u00F1ade un look para planificarlo.' : 'Crea un look en Mis looks o planifica un evento; tambi\u00E9n puedes asignar un look m\u00E1s adelante.') + '</p></div>';
  } else {
    html += '<h2 class="section-title">Planes de ' + escapeHtml(monthLabel(mes)) + '</h2><div class="findings-list">';
    entries.forEach(function (e) {
      var o = e.outfit_id ? findOutfit(e.outfit_id) : null;
      var items = o ? (o.items || []).map(findGarment).filter(Boolean) : [];
      var repeated = false;
      if (e.outfit_id) {
        repeated = appData.outfitCalendar.some(function (other) {
          if (other.id === e.id || other.outfit_id !== e.outfit_id || !other.fecha) return false;
          var d1 = new Date(e.fecha + 'T00:00:00').getTime();
          var d2 = new Date(other.fecha + 'T00:00:00').getTime();
          var diff = Math.abs(d1 - d2) / 86400000;
          return diff > 0 && diff <= 3;
        });
      }
      html += '<div class="finding-card info"><div class="finding-head"><strong>' + escapeHtml(agendaDateLabel(e.fecha)) +
        ' \u00B7 ' + (e.evento ? escapeHtml(e.evento) : (o ? escapeHtml(o.nombre) : (e.outfit_id ? 'Look eliminado' : 'Sin look asignado'))) + '</strong>' +
        '<span class="finding-tools">' + (repeated ? '<span class="wish-badge descartada">Repetido en 3 d\u00EDas</span>' : '') +
        '<button class="icon-btn" data-edit-agenda="' + escapeHtml(e.id) + '" title="Editar">\u270E</button>' +
        '<button class="icon-btn danger" data-del-agenda="' + escapeHtml(e.id) + '" title="Eliminar">\u00D7</button></span></div>' +
        (e.nota ? '<p>' + escapeHtml(e.nota) + '</p>' : '') +
        (items.length ? '<div class="look-thumbs">' + items.map(function (g) {
          var ref = firstRef(g);
          return '<div class="look-thumb" title="' + escapeHtml(g.nombre) + '">' +
            (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="' + escapeHtml(g.nombre) + '">' : '<span>?</span>') + '</div>';
        }).join('') + '</div>' : '') +
        '</div>';
    });
    html += '</div>';
  }

  var past = appData.outfitCalendar.filter(function (e) { return e.fecha && e.fecha <= todayKey; })
    .sort(function (a, b) { return (b.fecha || '').localeCompare(a.fecha || ''); }).slice(0, 8);
  if (past.length) {
    html += '<h2 class="section-title">Historial de usos</h2><div class="findings-list">' + past.map(function (e) {
      var o = e.outfit_id ? findOutfit(e.outfit_id) : null;
      return '<div class="history-row"><strong>' + escapeHtml(e.fecha) + '</strong> \u00B7 ' +
        (e.evento ? escapeHtml(e.evento) : (o ? escapeHtml(o.nombre) : (e.outfit_id ? 'Look eliminado' : 'Sin look'))) + '</div>';
    }).join('') + '</div>';
  }

  if (appData.outfitCalendar.length) {
    var usage = {};
    appData.outfitCalendar.forEach(function (e) {
      var o = findOutfit(e.outfit_id);
      if (o) (o.items || []).forEach(function (id) { usage[id] = (usage[id] || 0) + 1; });
    });
    var top = Object.keys(usage).sort(function (a, b) { return usage[b] - usage[a]; }).slice(0, 5);
    html += '<h2 class="section-title">Prendas m\u00E1s usadas en agenda</h2><div class="reason-list">' +
      top.map(function (id) {
        var g = findGarment(id);
        return g ? '<span class="reason">' + escapeHtml(g.nombre) + ' (' + usage[id] + ')</span>' : '';
      }).join('') + '</div>';
  }
  var view = document.getElementById('viewAgenda');
  view.innerHTML = html;
  fillThumbs(view);
}

function openAgendaModal(id, presetDate) {
  var existing = id ? appData.outfitCalendar.filter(function (x) { return x.id === id; })[0] : null;
  var lookOptions = '<option value="">Sin look asignado (solo evento / plan)</option>' + appData.outfits.map(function (o) {
    return '<option value="' + escapeHtml(o.id) + '"' + (existing && existing.outfit_id === o.id ? ' selected' : '') + '>' + escapeHtml(o.nombre) + '</option>';
  }).join('');
  var dateVal = existing ? existing.fecha : (presetDate || new Date().toISOString().slice(0, 10));
  var html = '<div class="modal" id="modalAgenda"><div class="modal-overlay" data-close="modalAgenda"></div>' +
    '<div class="modal-panel"><div class="modal-header"><h2>' + (existing ? 'Editar en la agenda' : 'A\u00F1adir a la agenda') + '</h2>' +
    '<button class="modal-close" data-close="modalAgenda" aria-label="Cerrar">&#x2715;</button></div>' +
    '<form id="agendaForm"><div class="form-group"><label for="inputAgendaFecha">Fecha</label><input type="date" id="inputAgendaFecha" value="' + escapeHtml(dateVal) + '" required></div>' +
    '<div class="form-group"><label for="inputAgendaLook">Look</label><select id="inputAgendaLook" class="form-select">' + lookOptions + '</select></div>' +
    '<div class="form-group"><label for="inputAgendaEvento">Evento / viaje / plan</label><input type="text" id="inputAgendaEvento" placeholder="Ej: Viaje a Sevilla, cena, trabajo" value="' + escapeHtml(existing ? (existing.evento || '') : '') + '"></div>' +
    '<div class="form-group"><label for="inputAgendaNota">Nota</label><input type="text" id="inputAgendaNota" placeholder="Opcional" value="' + escapeHtml(existing ? (existing.nota || '') : '') + '"></div>' +
    '<button type="submit" class="btn btn-primary btn-block">' + (existing ? 'Guardar cambios' : 'Guardar') + '</button></form></div></div>';
  var host = document.getElementById('modalHost') || document.body;
  var temp = document.createElement('div');
  temp.innerHTML = html;
  var el = temp.firstElementChild;
  host.appendChild(el);
  el.classList.add('open');
  document.body.style.overflow = 'hidden';
  el.addEventListener('click', function (e) {
    if (e.target.matches('[data-close]')) {
      el.remove();
      document.body.style.overflow = '';
    }
  });
  el.querySelector('#agendaForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var fecha = document.getElementById('inputAgendaFecha').value;
    if (!fecha) { showToast('Elige una fecha'); return; }
    var fields = {
      fecha: fecha,
      outfit_id: document.getElementById('inputAgendaLook').value || '',
      evento: document.getElementById('inputAgendaEvento').value.trim(),
      nota: document.getElementById('inputAgendaNota').value.trim()
    };
    if (existing) Object.assign(existing, fields);
    else appData.outfitCalendar.push(Object.assign({ id: uid('cal') }, fields));
    ui.agendaMes = fecha.slice(0, 7);
    el.remove();
    document.body.style.overflow = '';
    saveToSupabase().then(renderAgenda);
  });
}

function storeProfileInspirationFiles(fileList) {
  var files = Array.prototype.slice.call(fileList || []).filter(function (f) {
    return f && f.type && f.type.indexOf('image/') === 0;
  });
  if (!files.length) return Promise.resolve();
  if (!Array.isArray(appData.stylePreferences.inspirationImages)) appData.stylePreferences.inspirationImages = [];
  var target = appData.stylePreferences.inspirationImages;
  var added = 0;
  return PhotoStore.init().then(function () {
    return files.reduce(function (chain, file) {
      return chain.then(function () {
        return PhotoHash.sha256(file).then(function (ref) {
          for (var i = 0; i < target.length; i++) if (target[i].photo_ref === ref) return;
          return PhotoHash.analyze(file).then(function (info) {
            return PhotoStore.put(ref, 'thumb', info.thumb)
              .then(function () { return PhotoStore.put(ref, 'full', info.full); })
              .then(function () {
                target.push({ photo_ref: ref, phash: info.phash, palette: info.palette, width: info.width, height: info.height });
                added++;
              });
          });
        });
      });
    }, Promise.resolve());
  }).then(function () {
    if (added) showToast('Inspiraci\u00F3n a\u00F1adida');
    return saveToSupabase().then(renderConfig);
  });
}

function renderConfig() {
  var updated = lastSavedAt ? lastSavedAt.toLocaleString('es-ES') : 'Sin sincronizar';
  var syncHtml = lastSyncError
    ? '<span class="config-value config-error">' + escapeHtml('Error: ' + lastSyncError) + '</span>'
    : '<span class="config-value">Correcta</span>';
  var html = '<div class="config-card">' +
    '<div class="config-row"><span class="config-label">Usuario</span><span class="config-value">' + escapeHtml(currentUserEmail || '') + '</span></div>' +
    '<div class="config-row"><span class="config-label">Datos</span><span class="config-value">Separados por cuenta</span></div>' +
    '<div class="config-row"><span class="config-label">Versi\u00F3n de datos</span><span class="config-value">' + appData.version + '</span></div>' +
    '<div class="config-row"><span class="config-label">Prendas</span><span class="config-value">' + appData.garments.length + '</span></div>' +
    '<div class="config-row"><span class="config-label">Looks</span><span class="config-value">' + appData.outfits.length + '</span></div>' +
    '<div class="config-row"><span class="config-label">Fotos locales</span><span class="config-value">' + allImages().length + ' (' + escapeHtml(PhotoStore.backend || '...') + ')</span></div>' +
    '<div class="config-row"><span class="config-label">Las fotos se guardan</span><span class="config-value">Solo en este dispositivo (por cuenta)</span></div>' +
    '<div class="config-row"><span class="config-label">\u00DAltima importaci\u00F3n</span><span class="config-value">' + escapeHtml(formatDate(appData.photoSyncStatus.lastImport)) + '</span></div>' +
    '<div class="config-row"><span class="config-label">Sincronizaci\u00F3n de datos</span>' + syncHtml + '</div>' +
    '<div class="config-row"><span class="config-label">\u00DAltima sincronizaci\u00F3n</span><span class="config-value">' + escapeHtml(updated) + '</span></div>' +
    '</div>' +
    renderStyleProfile() +
    '<button class="btn btn-secondary btn-logout" id="btnLogout">Cerrar sesi\u00F3n</button>';
  document.getElementById('configContent').innerHTML = html;
  fillThumbs(document.getElementById('configContent'));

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
  ids.forEach(function(id) { document.getElementById(id).classList.remove('active'); });
  var viewEl = document.getElementById('view' + view.charAt(0).toUpperCase() + view.slice(1));
  if (viewEl) viewEl.classList.add('active');
  document.getElementById('headerTitle').textContent = VIEWS[view].title;
  document.getElementById('btnConfig').classList.toggle('active', view === 'config');
  refreshCurrentView();
}

function refreshCurrentView() {
  if (currentView === 'armario') renderArmario();
  else if (currentView === 'looks') renderLooks();
  else if (currentView === 'estilista') renderEstilista();
  else if (currentView === 'inspiracion') renderInspiracion();
  else if (currentView === 'agenda') renderAgenda();
  else if (currentView === 'config') renderConfig();
}

function renderCurrentView() { refreshCurrentView(); }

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
  openModal('modalUsuario');
  setTimeout(function() { document.getElementById('inviteEmail').focus(); }, 350);
}

function saveUsuario() {
  var input = document.getElementById('inviteEmail');
  var email = input.value.trim();
  if (!email || email.indexOf('@') === -1) { showToast('Email no v\u00E1lido'); return; }
  if (!supabaseClient) return;
  var oldEmail = document.getElementById('editUsuarioEmail').value;
  var doInsert = function() {
    supabaseClient.from('allowed_emails').insert({ app_id: APP_ID, email: email }).then(function(res) {
      if (res.error) showToast('Error al guardar: ' + res.error.message);
      else { closeModal('modalUsuario'); renderUsuarios(); showToast(oldEmail ? 'Usuario actualizado' : 'Usuario a\u00F1adido'); }
    });
  };
  if (oldEmail && oldEmail !== email) {
    supabaseClient.from('allowed_emails').delete().eq('app_id', APP_ID).eq('email', oldEmail).then(function(res) {
      if (res.error) showToast('Error al actualizar');
      else doInsert();
    });
  } else doInsert();
}

function removeUsuario(email) {
  showConfirm('\u00BF Eliminar a ' + email + '?', function() {
    supabaseClient.from('allowed_emails').delete().eq('app_id', APP_ID).eq('email', email).then(function(res) {
      if (res.error) showToast('Error al eliminar');
      else { renderUsuarios(); showToast('Usuario eliminado'); }
    });
  });
}

function logout() {
  supabaseUnsubscribe();
  if (supabaseClient) supabaseClient.auth.signOut();
  if (PhotoStore.reset) PhotoStore.reset();
  currentUserEmail = null;
  currentUserId = null;
  lastSavedAt = null;
  lastSyncError = '';
  lastSyncErrorShown = '';
  lastSyncedUserId = null;
  lastSyncedSignature = null;
  renderSyncBanner();
  reviewQueue = [];
  importBusy = false;
  importProgress = '';
  garmentThumbUrls = {};
  prendaModalState = { id: null, images: [], pendingFiles: [] };
  lookModalState = { id: null, selected: [], images: [] };
  wishlistEditId = null;
  wishlistPreset = null;
  tendenciaEditId = null;
  ui.estilistaResultados = null;
  ui.estilistaMensaje = '';
  appData = createEmptyData();
  showLogin();
}

function toggleChip(key, value) {
  var prop = null;
  if (key === 'categoria') prop = '_prendaCategorias';
  else if (key === 'colorPrincipal') prop = '_prendaColorPrincipal';
  else if (key === 'coloresSecundarios') prop = '_prendaColoresSec';
  else if (key === 'estilos') prop = '_prendaEstilos';
  else if (key === 'temporadas') prop = '_prendaTemporadas';
  else prop = key;
  if (['prefLikedColors', 'prefDislikedColors', 'prefLikedStyles', 'prefDislikedStyles'].indexOf(key) !== -1) {
    var arr = appData.stylePreferences[key] || [];
    var i = arr.indexOf(value);
    if (i !== -1) arr.splice(i, 1); else arr.push(value);
    appData.stylePreferences[key] = arr;
    saveToSupabase().then(renderConfig);
    return;
  }
  if (key === 'categoria' || key === 'coloresSecundarios' || key === 'estilos' || key === 'temporadas') {
    var list = window[prop] || [];
    if (key === 'categoria') {
      window[prop] = list[0] === value ? [] : [value];
    } else {
      var idx = list.indexOf(value);
      if (idx !== -1) list.splice(idx, 1); else list.push(value);
      window[prop] = list;
    }
  } else {
    window[prop] = window[prop] === value ? '' : value;
    if (key === 'colorPrincipal' && value !== 'custom') document.getElementById('inputColorCustom').value = (Rules.COLORES.filter(function (c) { return c.id === value; })[0] || {}).hex || '#2ecc71';
  }
  renderPrendaChips();
  if (key === 'categoria') updateCategorySuggestion();
}

function bindGlobalEvents() {
  document.getElementById('btnGoogleLogin').addEventListener('click', handleGoogleLogin);

  document.querySelectorAll('.nav-item').forEach(function(item) {
    item.addEventListener('click', function() { switchView(this.dataset.view); });
  });
  document.getElementById('btnConfig').addEventListener('click', function() {
    switchView(currentView === 'config' ? 'armario' : 'config');
  });
  document.getElementById('btnLogo').addEventListener('click', function() { switchView('armario'); });

  document.querySelectorAll('[data-close]').forEach(function(el) {
    el.addEventListener('click', function () {
      var id = this.dataset.close;
      if (id === 'modalConfirm') closeConfirm();
      else closeModal(id);
    });
  });

  document.getElementById('fileInputROP').addEventListener('change', function () {
    if (this.files && this.files.length) handleFiles(this.files);
    this.value = '';
  });
  document.getElementById('fileInputPrenda').addEventListener('change', function () {
    if (this.files && this.files.length) storePrendaFiles(this.files);
    this.value = '';
  });
  document.getElementById('btnAddPrendaFotos').addEventListener('click', function () {
    document.getElementById('fileInputPrenda').click();
  });
  document.getElementById('fileInputLook').addEventListener('change', function () {
    if (this.files && this.files.length) storeLookFiles(this.files);
    this.value = '';
  });
  document.getElementById('btnAddLookFotos').addEventListener('click', function () {
    document.getElementById('fileInputLook').click();
  });
  document.getElementById('prendaForm').addEventListener('submit', function (e) {
    e.preventDefault(); submitPrendaForm();
  });
  document.getElementById('inputPrendaNombre').addEventListener('input', updateCategorySuggestion);
  document.getElementById('inputColorCustom').addEventListener('input', function () {
    window._prendaColorPrincipal = 'custom';
    renderPrendaChips();
  });
  document.getElementById('prendaModalTitle').parentElement.addEventListener('click', function (e) {
    var chip = e.target.closest('[data-chip]');
    if (chip) toggleChip(chip.dataset.chip, chip.dataset.value);
  });
  document.getElementById('categorySuggestion').addEventListener('click', function (e) {
    if (e.target.id === 'btnApplySuggestion') {
      window._prendaCategorias = [this.dataset.suggestion];
      renderPrendaChips();
      updateCategorySuggestion();
    }
  });
  document.getElementById('paletaSugerencias').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-paleta-id]');
    if (!btn) return;
    if (btn.dataset.paletaId) {
      window._prendaColorPrincipal = btn.dataset.paletaId;
      var c = Rules.COLORES.filter(function (x) { return x.id === btn.dataset.paletaId; })[0];
      if (c) document.getElementById('inputColorCustom').value = c.hex;
    } else {
      window._prendaColorPrincipal = 'custom';
      document.getElementById('inputColorCustom').value = btn.dataset.paletaHex;
    }
    renderPrendaChips();
  });
  document.getElementById('prendaFotosStrip').addEventListener('click', function (e) {
    var del = e.target.closest('[data-del-foto]');
    if (!del) return;
    var idx = parseInt(del.dataset.delFoto, 10);
    var removed = prendaModalState.images.splice(idx, 1)[0];
    if (removed && prendaModalState.images.every(function (im) { return im.photo_ref !== removed.photo_ref; })) {
      var used = allImages().some(function (x) { return x.image.photo_ref === removed.photo_ref; });
      if (!used) PhotoStore.remove(removed.photo_ref);
    }
    renderPrendaFotosStrip();
  });

  document.getElementById('lookFotosStrip').addEventListener('click', function (e) {
    var del = e.target.closest('[data-del-look-foto]');
    if (!del) return;
    var idx = parseInt(del.dataset.delLookFoto, 10);
    var removed = lookModalState.images.splice(idx, 1)[0];
    if (removed && lookModalState.images.every(function (im) { return im.photo_ref !== removed.photo_ref; })) {
      var used = allImages().some(function (x) { return x.image.photo_ref === removed.photo_ref; }) ||
        appData.outfits.some(function (o) { return (o.images || []).some(function (im) { return im.photo_ref === removed.photo_ref; }); });
      if (!used) PhotoStore.remove(removed.photo_ref);
    }
    renderLookFotosStrip();
  });
  document.getElementById('lookForm').addEventListener('submit', function (e) { e.preventDefault(); submitLookForm(); });
  document.getElementById('lookPrendasSelector').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-pick-garment]');
    if (!btn) return;
    var id = btn.dataset.pickGarment;
    var idx = lookModalState.selected.indexOf(id);
    if (idx !== -1) lookModalState.selected.splice(idx, 1); else lookModalState.selected.push(id);
    renderLookSelector();
  });

  document.getElementById('wishlistForm').addEventListener('submit', function (e) { e.preventDefault(); submitWishlistForm(); });
  document.getElementById('tendenciaForm').addEventListener('submit', function (e) { e.preventDefault(); submitTendenciaForm(); });
  document.getElementById('usuarioForm').addEventListener('submit', function (e) { e.preventDefault(); saveUsuario(); });

  document.getElementById('btnConfirmOk').addEventListener('click', function () {
    if (confirmCallback) confirmCallback();
    closeConfirm();
  });
  document.getElementById('btnConfirmCancel').addEventListener('click', closeConfirm);

  document.getElementById('usuariosList').addEventListener('click', function(e) {
    if (e.target.closest('.btn-delete')) removeUsuario(e.target.closest('.btn-delete').dataset.email);
    else if (e.target.closest('.btn-edit')) openUsuarioModal(e.target.closest('.btn-edit').dataset.email);
  });

  document.getElementById('mainContent').addEventListener('click', function (e) {
    var t = e.target;
    var btn;
    if ((btn = t.closest('#btnLogout'))) { logout(); return; }
    if ((btn = t.closest('#btnNewLook'))) { openLookModal(null); return; }
    if ((btn = t.closest('[data-edit-look]'))) { openLookModal(btn.dataset.editLook); return; }
    if ((btn = t.closest('[data-dup-look]'))) { duplicateLook(btn.dataset.dupLook); return; }
    if ((btn = t.closest('[data-del-look]'))) { deleteLook(btn.dataset.delLook); return; }
    if ((btn = t.closest('[data-fav-look]'))) {
      var o = findOutfit(btn.dataset.favLook);
      if (o) { o.favorito = !o.favorito; saveToSupabase().then(renderCurrentView); }
      return;
    }
    if ((btn = t.closest('[data-feedback]'))) { setFeedback(btn.dataset.feedback, btn.dataset.valoracion); return; }
    if ((btn = t.closest('#btnQuickOutfit'))) { generateProposals(3, false); return; }
    if ((btn = t.closest('#btnMoreOutfits'))) { generateProposals(3, true); return; }
    if ((btn = t.closest('#btnWeather'))) { fetchWeather(); return; }
    if ((btn = t.closest('[data-save-proposal]'))) {
      var p = ui.estilistaResultados[parseInt(btn.dataset.saveProposal, 10)];
      if (p) openLookModal(null, p.items);
      return;
    }
    if ((btn = t.closest('[data-insp-tab]'))) { ui.inspiracionTab = btn.dataset.inspTab; renderInspiracion(); return; }
    if ((btn = t.closest('[data-dismiss-finding]'))) {
      if ((appData.diagnosisDismissed || []).indexOf(btn.dataset.dismissFinding) === -1) appData.diagnosisDismissed.push(btn.dataset.dismissFinding);
      saveToSupabase().then(renderInspiracion);
      return;
    }
    if ((btn = t.closest('[data-reset-dismissed]'))) {
      appData.diagnosisDismissed = [];
      saveToSupabase().then(renderInspiracion);
      showToast('Hallazgos restablecidos');
      return;
    }
    if ((btn = t.closest('[data-refresh-diag]'))) {
      var freshDiag = Rules.buildDiagnosis(appData);
      ensureDiagnosisSnapshot(freshDiag, true);
      showToast('Diagnóstico actualizado');
      renderInspiracion();
      return;
    }
    if ((btn = t.closest('#btnGoConfig'))) { switchView('config'); return; }
    if ((btn = t.closest('[data-look-prefix]'))) {
      var pref = (btn.dataset.lookPrefix || '').split(',').filter(function (x) { return !!x && !!findGarment(x); });
      if (pref.length) openLookModal(null, pref);
      return;
    }
    if ((btn = t.closest('[data-wish-estado]'))) {
      setWishlistEstado(btn.dataset.wishId, btn.dataset.wishEstado);
      return;
    }
    if ((btn = t.closest('[data-add-wish-wardrobe]'))) {
      addWishToWardrobe(btn.dataset.addWishWardrobe);
      return;
    }
    if ((btn = t.closest('#btnNewWish'))) { openWishlistModal(null); return; }
    if ((btn = t.closest('[data-add-gap]'))) {
      var diag = Rules.buildDiagnosis(appData);
      var rec = Rules.buildGaps(appData, diag).recommendations[parseInt(btn.dataset.addGap, 10)];
      if (rec) openWishlistModal(null, rec);
      return;
    }
    if ((btn = t.closest('[data-dismiss-gap]'))) {
      var dg = Rules.buildDiagnosis(appData);
      var dismissedRec = Rules.buildGaps(appData, dg).recommendations[parseInt(btn.dataset.dismissGap, 10)];
      if (dismissedRec) {
        var copyRec = Object.assign({}, dismissedRec, {
          id: uid('w'), estado: 'descartada', descartada_at: new Date().toISOString(), created_at: new Date().toISOString()
        });
        copyRec.garment_ids = (dismissedRec.garment_ids || []).slice();
        appData.wishlist.push(copyRec);
        saveToSupabase().then(renderInspiracion);
        showToast('Recomendaci\u00F3n descartada');
      }
      return;
    }
    if ((btn = t.closest('[data-edit-wish]'))) { openWishlistModal(btn.dataset.editWish); return; }
    if ((btn = t.closest('[data-del-wish]'))) {
      var wid = btn.dataset.delWish;
      showConfirm('\u00BF Eliminar esta recomendaci\u00F3n?', function () {
        appData.wishlist = appData.wishlist.filter(function (w) { return w.id !== wid; });
        saveToSupabase().then(renderInspiracion);
      });
      return;
    }
    if ((btn = t.closest('#btnNewTendencia'))) { openTendenciaModal(null); return; }
    if ((btn = t.closest('[data-edit-tend]'))) { openTendenciaModal(btn.dataset.editTend); return; }
    if ((btn = t.closest('[data-del-tend]'))) {
      var tid = btn.dataset.delTend;
      showConfirm('\u00BF Eliminar esta referencia?', function () {
        appData.tendencias = appData.tendencias.filter(function (x) { return x.id !== tid; });
        saveToSupabase().then(renderInspiracion);
      });
      return;
    }
    if ((btn = t.closest('#btnPrevMonth'))) { ui.agendaMes = shiftMonth(ui.agendaMes, -1); renderAgenda(); return; }
    if ((btn = t.closest('#btnNextMonth'))) { ui.agendaMes = shiftMonth(ui.agendaMes, 1); renderAgenda(); return; }
    if ((btn = t.closest('#btnNewAgenda'))) { openAgendaModal(null); return; }
    if ((btn = t.closest('[data-agenda-day]'))) { openAgendaModal(null, btn.dataset.agendaDay); return; }
    if ((btn = t.closest('[data-edit-agenda]'))) { openAgendaModal(btn.dataset.editAgenda); return; }
    if ((btn = t.closest('[data-del-agenda]'))) {
      var cid = btn.dataset.delAgenda;
      showConfirm('\u00BF Eliminar este registro de la agenda?', function () {
        appData.outfitCalendar = appData.outfitCalendar.filter(function (x) { return x.id !== cid; });
        saveToSupabase().then(renderAgenda);
      });
      return;
    }
  });

  document.getElementById('mainContent').addEventListener('input', function (e) {
    var el = e.target;
    if (el.id === 'lookSearch') {
      ui.lookSearch = el.value;
      var pos = el.selectionStart;
      renderLooks();
      var input = document.getElementById('lookSearch');
      if (input) { input.focus(); input.setSelectionRange(pos, pos); }
    }
  });

  document.getElementById('mainContent').addEventListener('change', function (e) {
    var el = e.target;
    if (el.id === 'lookFiltro') { ui.lookFiltro = el.value; renderLooks(); }
    else if (el.id === 'estOcasion') { ui.estilistaOcasion = el.value; ui.estilistaResultados = null; renderEstilista(); }
    else if (el.id === 'estEstilo') { ui.estilistaEstilo = el.value; ui.estilistaResultados = null; renderEstilista(); }
    else if (el.id === 'estTemporada') { ui.estilistaTemporada = el.value; ui.estilistaResultados = null; renderEstilista(); }
    else if (el.id === 'estTemp') { ui.estilistaTemp = el.value; ui.estilistaResultados = null; renderEstilista(); }
    else if (el.id === 'estFormalidad') { ui.estilistaFormalidad = el.value; ui.estilistaResultados = null; renderEstilista(); }
    else if (el.id === 'estModo') { ui.estilistaModo = el.value; ui.estilistaResultados = null; renderEstilista(); }
    else if (el.id === 'estBase') { ui.estilistaBase = el.value; ui.estilistaResultados = null; renderEstilista(); }
  });

  document.getElementById('configContent').addEventListener('click', function (e) {
    var chip = e.target.closest('[data-chip]');
    if (chip) { toggleChip(chip.dataset.chip, chip.dataset.value); return; }
    var delProf = e.target.closest('[data-del-profile-foto]');
    if (delProf) {
      var idx = parseInt(delProf.dataset.delProfileFoto, 10);
      var insp = appData.stylePreferences.inspirationImages || [];
      var removed = insp.splice(idx, 1)[0];
      if (removed) {
        var used = allImages().some(function (x) { return x.image.photo_ref === removed.photo_ref; }) ||
          appData.outfits.some(function (o) { return (o.images || []).some(function (im) { return im.photo_ref === removed.photo_ref; }); }) ||
          insp.some(function (im) { return im.photo_ref === removed.photo_ref; });
        if (!used) PhotoStore.remove(removed.photo_ref);
      }
      saveToSupabase().then(renderConfig);
      return;
    }
    if (e.target.closest('#btnSaveProfile')) {
      appData.stylePreferences.profileText = document.getElementById('inputStyleProfileText').value.trim();
      saveToSupabase().then(function () { showToast('Perfil guardado'); });
      return;
    }
    if (e.target.closest('#btnAddProfileInsp')) {
      var input = document.getElementById('fileInputProfileInsp');
      if (input) input.click();
      return;
    }
  });

  document.getElementById('configContent').addEventListener('input', function (e) {
    if (e.target.id === 'inputStyleProfileText') {
      appData.stylePreferences.profileText = e.target.value;
    }
  });

  document.getElementById('configContent').addEventListener('change', function (e) {
    if (e.target.id === 'fileInputProfileInsp' && e.target.files && e.target.files.length) {
      storeProfileInspirationFiles(e.target.files);
      e.target.value = '';
    } else if (e.target.id === 'inputStyleProfileText') {
      appData.stylePreferences.profileText = e.target.value.trim();
      saveToSupabase().then(function () { showToast('Perfil guardado'); });
    }
  });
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
  populatePrendaSelects();
  bindGlobalEvents();

  checkSession().then(function(user) {
    if (user && user.id) {
      currentUserEmail = user.email;
      currentUserId = user.id;
      if (PhotoStore.configure) PhotoStore.configure(currentUserEmail === ADMIN_EMAIL ? null : currentUserId);
      PhotoStore.init().then(function () {
        if (navigator.storage && navigator.storage.persist) return navigator.storage.persist();
      }).catch(function () {});
      loadData().then(function() {
        supabaseSubscribe();
        hideLogin();
        switchView('armario');
      });
    } else {
      showLogin();
    }
  });
}

document.addEventListener('DOMContentLoaded', init);
