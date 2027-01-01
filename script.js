var APP_ID = 'edit';
var STORAGE_KEY = 'edit-state';
var CACHE_KEY = 'edit-cache';
var ADMIN_EMAIL = 'roca.jlr@gmail.com';
var DATA_VERSION = 1;
var DATA_ENVELOPE_VERSION = 2;

var VIEWS = {
  armario: { title: 'Mi armario' },
  calendario: { title: 'Mi calendario' },
  looks: { title: 'Mis looks' },
  config: { title: 'Configuraci\u00F3n' },
  estilista: { title: 'Mi estilista' },
  inspiracion: { title: 'Inspiraci\u00F3n' },
  agenda: { title: 'Mi agenda' }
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
  lookFiltro: 'todos', lookSearch: '',
  lookGarmentFilter: [], lookCategoriaFiltro: ''
};

var prendaModalState = { id: null, images: [], pendingFiles: [], originalRefs: [], colorId: '', legacyColor: null, photoBusy: false, photoPromise: null, waitingPhoto: false, photoToken: null };
var lookModalState = { id: null, selected: [], images: [], photoBusy: false, photoPromise: null, waitingPhoto: false, photoToken: null };
var calendarModalState = { entryId: null, selected: [] };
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

function cleanAuthUrl() {
  if (!window.history || typeof window.history.replaceState !== 'function') return;
  var href = window.location.href || '';
  if (!window.location.hash && href.charAt(href.length - 1) !== '#') return;
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch (e) {}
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

function catalogCategories() {
  return (typeof WARDROBE_CATALOG !== 'undefined' && WARDROBE_CATALOG.categories) ? WARDROBE_CATALOG.categories : [];
}

function catalogColors() {
  return (typeof WARDROBE_CATALOG !== 'undefined' && WARDROBE_CATALOG.colors) ? WARDROBE_CATALOG.colors : [];
}

function catalogCategory(id) {
  var cats = catalogCategories();
  for (var i = 0; i < cats.length; i++) if (cats[i].id === id) return cats[i];
  return null;
}

function catalogColor(id) {
  var cols = catalogColors();
  for (var i = 0; i < cols.length; i++) if (cols[i].id === id) return cols[i];
  return null;
}

function normalizeCategoryId(cat) {
  if (!cat) return '';
  if (catalogCategory(cat)) return cat;
  var map = (typeof WARDROBE_CATALOG !== 'undefined' && WARDROBE_CATALOG.legacyCategoryMap) || {};
  return map[cat] || '';
}

function categoryOf(g) {
  return normalizeCategoryId(g && g.categoria);
}

function categoryLabelOf(g) {
  var c = catalogCategory(categoryOf(g));
  if (c) return c.nombre;
  return (g && g.categoria) ? String(g.categoria) : 'Sin categoría';
}

function subcategoriesForCategory(catId) {
  var c = catalogCategory(catId);
  if (c && Array.isArray(c.subcategorias)) return c.subcategorias.slice();
  return allCatalogSubcategories();
}

function allCatalogSubcategories() {
  var seen = {}, out = [];
  catalogCategories().forEach(function (c) {
    (c.subcategorias || []).forEach(function (s) {
      if (!seen[s]) { seen[s] = true; out.push(s); }
    });
  });
  return out;
}

function availableSubcategories(catId) {
  var values = catId ? subcategoriesForCategory(catId) : allCatalogSubcategories();
  activeGarments().forEach(function (g) {
    var sub = (g.subcategoria || '').trim();
    if (!sub || values.indexOf(sub) !== -1) return;
    if (catId && categoryOf(g) !== catId) return;
    values.push(sub);
  });
  return values;
}

function colorObjectFor(c) {
  if (!c) return null;
  var rgb = (Rules && Rules.hexToRgb ? Rules.hexToRgb(c.hex) : null) || { r: 0, g: 0, b: 0 };
  return { id: c.id, nombre: c.nombre, hex: c.hex, r: rgb.r, g: rgb.g, b: rgb.b, neutro: !!c.neutro };
}

function findCatalogColorByGarment(g) {
  var cp = g && g.colorPrincipal;
  if (!cp) return null;
  var byId = catalogColor(cp.id);
  if (byId) return byId;
  var byName = null;
  catalogColors().forEach(function (c) {
    if (!byName && cp.nombre && c.nombre.toLowerCase() === String(cp.nombre).toLowerCase()) byName = c;
  });
  if (byName) return byName;
  var byHex = null;
  catalogColors().forEach(function (c) {
    if (!byHex && cp.hex && !c.multicolor && c.hex.toLowerCase() === String(cp.hex).toLowerCase()) byHex = c;
  });
  return byHex;
}

function colorIdOf(g) {
  var c = findCatalogColorByGarment(g);
  if (c) return c.id;
  return (g && g.colorPrincipal && g.colorPrincipal.id) ? g.colorPrincipal.id : '';
}

function colorDisplayOf(g) {
  var c = findCatalogColorByGarment(g);
  if (c) return c.nombre;
  return (g && g.colorPrincipal && g.colorPrincipal.nombre) ? g.colorPrincipal.nombre : 'Sin color';
}

function garmentLabel(g) {
  if (!g) return 'Prenda';
  var sub = (g.subcategoria || '').trim();
  var col = colorDisplayOf(g);
  if (sub) return sub + (col && col !== 'Sin color' ? ' · ' + col : '');
  return g.nombre || sub || 'Prenda';
}

function activeGarments() {
  return appData.garments.filter(function (g) { return !g.deleted_at; });
}

function findActiveGarment(id) {
  var g = findGarment(id);
  return g && !g.deleted_at ? g : null;
}

function findCalendarEntry(id) {
  for (var i = 0; i < appData.outfitCalendar.length; i++) {
    if (appData.outfitCalendar[i].id === id) return appData.outfitCalendar[i];
  }
  return null;
}

function outfitItems(o) {
  return (o && Array.isArray(o.items) ? o.items : []).map(findGarment).filter(Boolean);
}

function outfitDates(o) {
  if (!o) return [];
  var seen = {};
  var dates = [];
  appData.outfitCalendar.forEach(function (e) {
    if (e.outfit_id === o.id && e.fecha && !seen[e.fecha]) {
      seen[e.fecha] = true;
      dates.push(e.fecha);
    }
  });
  dates.sort();
  return dates;
}

function outfitDatesLabel(o) {
  var dates = outfitDates(o);
  if (!dates.length) return '';
  if (dates.length === 1) return agendaDateLabel(dates[0]);
  return agendaDateLabel(dates[0]) + ' → ' + agendaDateLabel(dates[dates.length - 1]);
}

function todayDateKey() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function fullDateLabel(fecha) {
  if (!fecha) return '';
  var parts = fecha.split('-');
  var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function renderOutfitCollage(o, extraClass) {
  var items = outfitItems(o);
  var shown = items.slice(0, 4);
  var count = Math.max(1, Math.min(4, items.length || 1));
  var html = '<div class="outfit-collage ' + (extraClass || '') + ' count-' + count + '">';
  if (!items.length) {
    html += '<div class="outfit-collage-empty">Sin prendas</div>';
  } else {
    shown.forEach(function (g, idx) {
      var ref = firstRef(g);
      var more = (idx === 3 && items.length > 4) ? '<span class="collage-more">+' + (items.length - 4) + '</span>' : '';
      html += '<div class="collage-tile">' +
        (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="' + escapeHtml(garmentLabel(g)) + '">' : '<span class="collage-placeholder">' + escapeHtml((g.subcategoria || categoryLabelOf(g) || '?').slice(0, 1)) + '</span>') +
        more + '</div>';
    });
  }
  html += '</div>';
  return html;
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

function isPhotoRefUsed(ref) {
  if (!ref) return false;
  var i;
  for (i = 0; i < appData.garments.length; i++) {
    if ((appData.garments[i].images || []).some(function (im) { return im.photo_ref === ref; })) return true;
  }
  for (i = 0; i < appData.outfits.length; i++) {
    if ((appData.outfits[i].images || []).some(function (im) { return im.photo_ref === ref; })) return true;
  }
  var insp = appData.stylePreferences && appData.stylePreferences.inspirationImages;
  if (Array.isArray(insp) && insp.some(function (im) { return im.photo_ref === ref; })) return true;
  return false;
}

function deleteGarment(id) {
  var target = findGarment(id);
  if (!target) return;
  var uses = appData.outfits.filter(function (o) { return (o.items || []).indexOf(id) !== -1; });
  var msg = uses.length
    ? 'Esta prenda aparece en ' + uses.length + ' look(s). Se eliminar\u00E1 del armario, pero se conservar\u00E1 en el historial de looks. \u00BFContinuar?'
    : '\u00BF Eliminar esta prenda del armario y su fotograf\u00EDa?';
  showConfirm(msg, function () {
    var g = findGarment(id);
    if (!g) return;
    if (uses.length) {
      g.deleted_at = g.deleted_at || new Date().toISOString();
    } else {
      var refs = (g.images || []).map(function (im) { return im.photo_ref; });
      appData.garments = appData.garments.filter(function (x) { return x.id !== id; });
      refs.forEach(function (r) { if (!isPhotoRefUsed(r)) PhotoStore.remove(r); });
    }
    appData.photoSyncStatus.imported = allImages().length;
    closeModal('modalPrenda');
    saveToSupabase().then(function () { renderCurrentView(); });
  }, 'Eliminar');
}

function restoreGarment(id) {
  var g = findGarment(id);
  if (!g) return;
  delete g.deleted_at;
  appData.photoSyncStatus.imported = allImages().length;
  closeModal('modalPrenda');
  showToast('Prenda restaurada en el armario');
  saveToSupabase().then(function () { renderCurrentView(); });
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

function swatchStyle(c) {
  if (c && c.multicolor) return 'background:conic-gradient(#c0392b,#e0b43c,#438a5e,#2563eb,#7c5cbf,#c0392b)';
  return 'background:' + ((c && c.hex) ? c.hex : '#e5e7eb');
}

function colorSwatch(g) {
  var c = findCatalogColorByGarment(g) || (g && g.colorPrincipal);
  return '<span class="color-swatch" style="' + swatchStyle(c) + '" title="' + escapeHtml(colorDisplayOf(g)) + '"></span>';
}

function renderArmario() {
  var active = activeGarments();
  var photoCount = 0;
  active.forEach(function (g) { photoCount += (g.images || []).length; });

  var html = '<div class="page-head">' +
    '<div><div class="page-kicker">' + active.length + (active.length === 1 ? ' prenda' : ' prendas') + '</div>' +
    '<div class="page-sub">Tu colecci\u00F3n personal \u00B7 ' + photoCount + (photoCount === 1 ? ' foto local' : ' fotos locales') + '</div></div>' +
  '</div>';

  if (active.length) {
    var subValues = availableSubcategories(ui.filterCategoria);
    var extraColors = [];
    active.forEach(function (g) {
      var c = findCatalogColorByGarment(g);
      if (!c && g.colorPrincipal && g.colorPrincipal.id && !extraColors.some(function (x) { return x.id === g.colorPrincipal.id; })) {
        extraColors.push({ id: g.colorPrincipal.id, nombre: g.colorPrincipal.nombre || 'Otro', hex: g.colorPrincipal.hex || '#ccc' });
      }
    });
    html += '<div class="filters-card">' +
      '<div class="filter-row">' +
        '<select id="filterCategoria" class="form-select" aria-label="Filtrar por categor\u00EDa"><option value="">Categor\u00EDa: todas</option>' +
          catalogCategories().map(function (c) {
            return '<option value="' + escapeHtml(c.id) + '"' + (ui.filterCategoria === c.id ? ' selected' : '') + '>' + escapeHtml(c.nombre) + '</option>';
          }).join('') +
        '</select>' +
        '<select id="filterSubcategoria" class="form-select" aria-label="Filtrar por subcategor\u00EDa"><option value="">Subcategor\u00EDa: todas</option>' +
          subValues.map(function (s) {
            return '<option value="' + escapeHtml(s) + '"' + (ui.filterSubcategoria === s ? ' selected' : '') + '>' + escapeHtml(s) + '</option>';
          }).join('') +
        '</select>' +
        '<select id="filterColor" class="form-select" aria-label="Filtrar por color"><option value="">Color: todos</option>' +
          catalogColors().concat(extraColors).map(function (c) {
            return '<option value="' + escapeHtml(c.id) + '"' + (ui.filterColor === c.id ? ' selected' : '') + '>' + escapeHtml(c.nombre) + '</option>';
          }).join('') +
        '</select>' +
      '</div>' +
      (hasActiveFilters() ? '<div class="filter-row filter-actions"><button class="btn btn-secondary btn-sm" id="btnClearFilters">Limpiar filtros</button></div>' : '') +
    '</div>';
  }

  var list = filterGarments();
  if (!active.length) {
    html += '<div class="phase-card editorial-empty"><div class="phase-icon"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20.38 3.46L16 2a4 4 0 01-8 0L3.62 3.46a2 2 0 00-1.34 2.23l.58 3.47a1 1 0 00.99.84H6v10a2 2 0 002 2h8a2 2 0 002-2V10h2.15a1 1 0 00.99-.84l.58-3.47a2 2 0 00-1.34-2.23z"/></svg></div>' +
      '<div class="phase-title">Tu armario est\u00E1 vac\u00EDo</div>' +
      '<p class="phase-text">A\u00F1ade tu primera prenda con una fotograf\u00EDa de tu galer\u00EDa y clasif\u00EDcala en categor\u00EDa, subcategor\u00EDa y color.</p></div>';
  } else if (!list.length) {
    html += '<div class="phase-card editorial-empty"><div class="phase-title">Sin resultados</div>' +
      '<p class="phase-text">Prueba a quitar alg\u00FAn filtro para ver todo tu armario.</p>' +
      '<button class="btn btn-secondary" id="btnClearFiltersEmpty">Limpiar filtros</button></div>';
  } else {
    html += '<div class="garments-grid" id="garmentsGrid">';
    list.forEach(function (g) {
      var ref = firstRef(g);
      html += '<button type="button" class="garment-card" data-open-garment="' + escapeHtml(g.id) + '">' +
        '<div class="garment-photo">' +
          (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="' + escapeHtml(garmentLabel(g)) + '">' : '<span class="garment-no-photo">Sin foto</span>') +
        '</div>' +
        '<div class="garment-info">' +
          '<div class="garment-cat">' + escapeHtml(categoryLabelOf(g)) + '</div>' +
          '<div class="garment-sub">' + escapeHtml(g.subcategoria || g.nombre || 'Sin subcategor\u00EDa') + '</div>' +
          '<div class="garment-color">' + colorSwatch(g) + '<span>' + escapeHtml(colorDisplayOf(g)) + '</span></div>' +
        '</div>' +
      '</button>';
    });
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
  return !!(ui.filterCategoria || ui.filterSubcategoria || ui.filterColor);
}

function filterGarments() {
  return activeGarments().filter(function (g) {
    if (ui.filterCategoria && categoryOf(g) !== ui.filterCategoria) return false;
    if (ui.filterSubcategoria && (g.subcategoria || '') !== ui.filterSubcategoria) return false;
    if (ui.filterColor && colorIdOf(g) !== ui.filterColor) return false;
    return true;
  }).sort(function (a, b) {
    return (b.created_at || '').localeCompare(a.created_at || '');
  });
}

function clearArmarioFilters() {
  ui.filterCategoria = '';
  ui.filterSubcategoria = '';
  ui.filterColor = '';
}

function bindArmarioEvents() {
  var cat = document.getElementById('filterCategoria');
  if (cat) cat.addEventListener('change', function () {
    ui.filterCategoria = this.value;
    if (ui.filterSubcategoria) {
      var valid = availableSubcategories(ui.filterCategoria);
      if (valid.indexOf(ui.filterSubcategoria) === -1) ui.filterSubcategoria = '';
    }
    renderArmario();
  });
  var sub = document.getElementById('filterSubcategoria');
  if (sub) sub.addEventListener('change', function () { ui.filterSubcategoria = this.value; renderArmario(); });
  var col = document.getElementById('filterColor');
  if (col) col.addEventListener('change', function () { ui.filterColor = this.value; renderArmario(); });

  var clear = document.getElementById('btnClearFilters');
  if (clear) clear.addEventListener('click', function () { clearArmarioFilters(); renderArmario(); });
  var clearEmpty = document.getElementById('btnClearFiltersEmpty');
  if (clearEmpty) clearEmpty.addEventListener('click', function () { clearArmarioFilters(); renderArmario(); });

  var grid = document.getElementById('garmentsGrid');
  if (grid) grid.addEventListener('click', function (e) {
    var card = e.target.closest('[data-open-garment]');
    if (card) openPrendaModal(card.dataset.openGarment);
  });
}

function populatePrendaSubcategorySelect(currentValue, allowLegacy) {
  var catSel = document.getElementById('inputPrendaCategoria');
  var subSel = document.getElementById('inputPrendaSubcategoria');
  if (!catSel || !subSel) return;
  var catId = catSel.value;
  var values = catId ? subcategoriesForCategory(catId) : [];
  var extra = currentValue && values.indexOf(currentValue) === -1 ? currentValue : '';
  var html = '<option value="">' + (catId ? 'Selecciona subcategor\u00EDa' : 'Elige primero la categor\u00EDa') + '</option>';
  values.forEach(function (v) {
    html += '<option value="' + escapeHtml(v) + '">' + escapeHtml(v) + '</option>';
  });
  if (extra && allowLegacy) {
    html += '<option value="' + escapeHtml(extra) + '">' + escapeHtml(extra) + ' (actual)</option>';
  }
  subSel.innerHTML = html;
  subSel.disabled = !catId;
  if (currentValue && (values.indexOf(currentValue) !== -1 || (allowLegacy && extra))) subSel.value = currentValue;
}

function renderColorPicker() {
  var host = document.getElementById('colorPickerGrid');
  if (!host) return;
  var colors = catalogColors().slice();
  var legacy = prendaModalState.legacyColor;
  if (legacy && !colors.some(function (c) { return c.id === legacy.id || (legacy.id === '__legacy__' && false); })) {
    var legacyId = legacy.id || '__legacy__';
    if (!colors.some(function (c) { return c.id === legacyId; })) {
      colors.unshift({ id: legacyId, nombre: legacy.nombre || 'Color actual', hex: legacy.hex || '#cccccc', legacy: true });
    }
  }
  host.innerHTML = colors.map(function (c) {
    var selected = prendaModalState.colorId === c.id;
    return '<button type="button" class="color-option' + (selected ? ' selected' : '') + '" data-pick-color="' + escapeHtml(c.id) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' +
      '<span class="color-dot" style="' + swatchStyle(c) + '"></span>' +
      '<span>' + escapeHtml(c.nombre) + '</span>' +
    '</button>';
  }).join('');
}

function renderPrendaFotoPreview() {
  var host = document.getElementById('prendaFotoPreview');
  if (!host) return;
  var img = prendaModalState.images[0];
  if (prendaModalState.photoBusy) {
    host.innerHTML = '<span>Procesando fotograf\u00EDa\u2026</span>';
    host.classList.remove('has-photo');
  } else {
    host.innerHTML = img
      ? '<img data-ref="' + escapeHtml(img.photo_ref) + '" data-size="full" alt="Fotograf\u00EDa de la prenda">'
      : '<span>Sin fotograf\u00EDa</span>';
    host.classList.toggle('has-photo', !!img);
    fillThumbs(host);
  }
  var addBtn = document.getElementById('btnAddPrendaFotos');
  if (addBtn) addBtn.textContent = img ? 'Sustituir fotograf\u00EDa' : 'Elegir fotograf\u00EDa';
  var remBtn = document.getElementById('btnRemovePrendaFoto');
  if (remBtn) remBtn.classList.toggle('hidden', !img || prendaModalState.photoBusy);
}

function openPrendaModal(id) {
  var g = id ? findGarment(id) : null;
  var originalRefs = g && g.images ? g.images.map(function (im) { return im.photo_ref; }) : [];
  prendaModalState = {
    id: g ? g.id : null,
    images: g && g.images ? g.images.slice(0, 1) : [],
    originalRefs: originalRefs,
    pendingFiles: [],
    colorId: '',
    legacyColor: null,
    photoBusy: false,
    photoPromise: null,
    waitingPhoto: false,
    photoToken: null
  };
  document.getElementById('prendaModalTitle').textContent = g ? 'Ficha de prenda' : 'A\u00F1adir prenda';
  var catSel = document.getElementById('inputPrendaCategoria');
  catSel.innerHTML = '<option value="">Selecciona categor\u00EDa</option>' + catalogCategories().map(function (c) {
    return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.nombre) + '</option>';
  }).join('');
  var catId = g ? categoryOf(g) : '';
  catSel.value = catId;
  populatePrendaSubcategorySelect(g ? (g.subcategoria || '') : '', true);

  var c = g ? findCatalogColorByGarment(g) : null;
  if (c) {
    prendaModalState.colorId = c.id;
    prendaModalState.legacyColor = null;
  } else if (g && g.colorPrincipal) {
    prendaModalState.legacyColor = Object.assign({}, g.colorPrincipal);
    prendaModalState.colorId = g.colorPrincipal.id || '__legacy__';
  } else {
    prendaModalState.colorId = '';
    prendaModalState.legacyColor = null;
  }
  renderColorPicker();
  renderPrendaFotoPreview();

  var danger = document.getElementById('prendaDangerActions');
  if (danger) danger.classList.toggle('hidden', !g);
  var delBtn = document.getElementById('btnDeletePrenda');
  if (delBtn) delBtn.classList.toggle('hidden', !!(g && g.deleted_at));
  var restoreBtn = document.getElementById('btnRestorePrenda');
  if (restoreBtn) restoreBtn.classList.toggle('hidden', !(g && g.deleted_at));
  var note = document.getElementById('prendaDeletedNote');
  if (note) note.classList.toggle('hidden', !(g && g.deleted_at));
  openModal('modalPrenda');
}

function populatePrendaSelects() {
  function fill(id, values) {
    var el = document.getElementById(id);
    if (!el) return;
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

function storePrendaFiles(fileList) {
  var files = Array.prototype.slice.call(fileList || []).filter(function (f) {
    return f && f.type && f.type.indexOf('image/') === 0;
  });
  if (!files.length) return Promise.resolve();
  var file = files[0];
  var state = prendaModalState;
  var token = {};
  state.photoBusy = true;
  state.waitingPhoto = false;
  state.photoToken = token;
  renderPrendaFotoPreview();
  var task = PhotoStore.init().then(function () {
    return PhotoHash.sha256(file);
  }).then(function (ref) {
    var current = state.images[0];
    if (current && current.photo_ref === ref) return null;
    return PhotoHash.analyze(file).then(function (info) {
      if (state.photoToken !== token) return;
      var imgObj = { photo_ref: ref, phash: info.phash, palette: info.palette, width: info.width, height: info.height };
      return PhotoStore.put(ref, 'thumb', info.thumb)
        .then(function () { return PhotoStore.put(ref, 'full', info.full); })
        .then(function () {
          if (state.photoToken !== token) return;
          state.images = [imgObj];
        });
    });
  }).catch(function () {
    showToast('No se pudo leer la imagen');
  }).then(function () {
    if (state.photoToken !== token) return;
    state.photoBusy = false;
    state.photoPromise = null;
    if (prendaModalState === state) renderPrendaFotoPreview();
  });
  state.photoPromise = task;
  return task;
}

function selectedPrendaColor() {
  var id = prendaModalState.colorId;
  if (!id) return null;
  var c = catalogColor(id);
  if (c) return colorObjectFor(c);
  var legacy = prendaModalState.legacyColor;
  if (legacy && (legacy.id || '__legacy__') === id) return Object.assign({}, legacy);
  return null;
}

function submitPrendaForm() {
  var state = prendaModalState;
  if (state.photoPromise) {
    if (!state.waitingPhoto) {
      state.waitingPhoto = true;
      state.photoPromise.then(function () {
        state.waitingPhoto = false;
        if (prendaModalState === state && document.getElementById('modalPrenda').classList.contains('open')) submitPrendaForm();
      });
    }
    return;
  }
  var categoria = document.getElementById('inputPrendaCategoria').value;
  var subcategoria = document.getElementById('inputPrendaSubcategoria').value;
  if (!catalogCategory(categoria)) { showToast('Selecciona una categor\u00EDa'); return; }
  if (!subcategoria) { showToast('Selecciona una subcategor\u00EDa'); return; }
  var color = selectedPrendaColor();
  if (!color) { showToast('Selecciona un color'); return; }

  var images = prendaModalState.images.slice();
  var oldRefs = prendaModalState.originalRefs.slice();
  if (prendaModalState.id) {
    var g = findGarment(prendaModalState.id);
    if (!g) return;
    g.categoria = categoria;
    g.subcategoria = subcategoria;
    g.colorPrincipal = color;
    g.images = images;
    oldRefs.forEach(function (ref) {
      var still = images.some(function (im) { return im.photo_ref === ref; });
      if (!still && !isPhotoRefUsed(ref)) PhotoStore.remove(ref);
    });
    showToast('Prenda actualizada');
  } else {
    appData.garments.push({
      id: newGarmentId(),
      nombre: subcategoria + ' \u00B7 ' + (color.nombre || ''),
      categoria: categoria,
      subcategoria: subcategoria,
      colorPrincipal: color,
      coloresSecundarios: [],
      estampado: '',
      tejido: '',
      corte: '',
      volumen: '',
      estilos: [],
      temporadas: [],
      marca: '',
      notas: '',
      favorito: false,
      images: images,
      created_at: new Date().toISOString()
    });
    showToast('Prenda a\u00F1adida');
  }
  appData.photoSyncStatus.imported = allImages().length;
  closeModal('modalPrenda');
  saveToSupabase().then(function () { renderCurrentView(); });
}

function outfitMatchesFilter(o) {
  var items = Array.isArray(o.items) ? o.items : [];
  var selected = (ui.lookGarmentFilter || []).filter(function (id) { return !!findGarment(id); });
  for (var i = 0; i < selected.length; i++) {
    if (items.indexOf(selected[i]) === -1) return false;
  }
  var catFilter = ui.lookCategoriaFiltro || '';
  if (catFilter) {
    var ok = items.some(function (id) {
      var g = findGarment(id);
      return g && categoryOf(g) === catFilter;
    });
    if (!ok) return false;
  }
  return true;
}

function renderLooks() {
  var selected = (ui.lookGarmentFilter || []).filter(function (id) { return !!findGarment(id); });
  ui.lookGarmentFilter = selected;
  var catFilter = ui.lookCategoriaFiltro || '';
  var hasFilters = selected.length > 0 || !!catFilter;
  var total = appData.outfits.length;

  var html = '<div class="page-head">' +
    '<div><div class="page-kicker">' + total + (total === 1 ? ' look' : ' looks') + '</div>' +
    '<div class="page-sub">Archivo visual de tus conjuntos</div></div>' +
  '</div>';

  var active = activeGarments();
  var deletedGarments = appData.garments.filter(function (g) { return !!g.deleted_at; });
  html += '<div class="filters-card looks-filter-card">' +
    '<div class="filter-row">' +
      '<select id="lookGarmentFilter" class="form-select" aria-label="Filtrar looks por prenda">' +
        '<option value="">Filtrar por prenda\u2026</option>' +
        catalogCategories().map(function (cat) {
          var items = active.filter(function (g) { return categoryOf(g) === cat.id; });
          if (!items.length) return '';
          return '<optgroup label="' + escapeHtml(cat.nombre) + '">' + items.map(function (g) {
            return '<option value="' + escapeHtml(g.id) + '">' + escapeHtml(garmentLabel(g)) + '</option>';
          }).join('') + '</optgroup>';
        }).join('') +
        (deletedGarments.length ? '<optgroup label="Eliminadas del armario">' + deletedGarments.map(function (g) {
          return '<option value="' + escapeHtml(g.id) + '">' + escapeHtml(garmentLabel(g)) + '</option>';
        }).join('') + '</optgroup>' : '') +
      '</select>' +
      '<select id="lookCategoriaFiltro" class="form-select" aria-label="Filtrar looks por categor\u00EDa">' +
        '<option value="">Categor\u00EDa: cualquiera</option>' +
        catalogCategories().map(function (c) {
          return '<option value="' + escapeHtml(c.id) + '"' + (catFilter === c.id ? ' selected' : '') + '>' + escapeHtml(c.nombre) + '</option>';
        }).join('') +
      '</select>' +
      (hasFilters ? '<button class="btn btn-secondary btn-sm" id="btnClearLookFilters">Limpiar filtros</button>' : '') +
    '</div>' +
    (selected.length ? '<div class="look-filter-selected">' + selected.map(function (id) {
      var g = findGarment(id);
      return '<button type="button" class="filter-chip" data-remove-look-garment="' + escapeHtml(id) + '">' +
        '<span>' + escapeHtml(garmentLabel(g)) + '</span><span aria-hidden="true">\u00D7</span></button>';
    }).join('') + '</div>' : '') +
  '</div>';

  var list = appData.outfits.filter(outfitMatchesFilter).slice();
  list.sort(function (a, b) { return (b.created_at || '').localeCompare(a.created_at || ''); });

  if (!list.length) {
    if (!total) {
      html += '<div class="phase-card editorial-empty"><div class="phase-title">A\u00FAn no hay looks</div>' +
        '<p class="phase-text">Crea un conjunto con prendas de tu armario o reg\u00EDstralo desde el calendario.</p></div>';
    } else {
      html += '<div class="phase-card editorial-empty"><div class="phase-title">Sin resultados</div>' +
        '<p class="phase-text">Ning\u00FAn look coincide con los filtros seleccionados.</p>' +
        '<button class="btn btn-secondary" id="btnClearLookFiltersEmpty">Limpiar filtros</button></div>';
    }
  } else {
    html += '<div class="looks-grid">';
    list.forEach(function (o) {
      var items = (o.items || []);
      var dateLabel = outfitDatesLabel(o);
      var cardVisual;
      if (!outfitItems(o).length && Array.isArray(o.images) && o.images.length) {
        cardVisual = '<div class="outfit-collage look-card-collage count-1"><div class="collage-tile"><img data-ref="' + escapeHtml(o.images[0].photo_ref) + '" data-size="thumb" alt="Foto del look"></div></div>';
      } else {
        cardVisual = renderOutfitCollage(o, 'look-card-collage');
      }
      html += '<button type="button" class="look-card" data-open-look="' + escapeHtml(o.id) + '">' +
        cardVisual +
        '<div class="look-card-body">' +
          '<div class="look-name">' + escapeHtml(o.nombre || 'Look sin nombre') + '</div>' +
          '<div class="look-card-meta">' + (dateLabel ? escapeHtml(dateLabel) + ' \u00B7 ' : '') + items.length + (items.length === 1 ? ' prenda' : ' prendas') + '</div>' +
        '</div>' +
      '</button>';
    });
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
  showToast('Valoraci\u00F3n guardada');
  saveToSupabase().then(renderCurrentView);
}

function renderGarmentPicker(hostId, selected) {
  var host = document.getElementById(hostId);
  if (!host) return;
  var active = activeGarments();
  var html = '';
  catalogCategories().forEach(function (cat) {
    var items = active.filter(function (g) { return categoryOf(g) === cat.id; });
    if (!items.length) return;
    html += '<div class="look-cat-group"><div class="look-cat-title">' + escapeHtml(cat.nombre) + '</div><div class="look-cat-items">';
    items.forEach(function (g) {
      var isSel = selected.indexOf(g.id) !== -1;
      var ref = firstRef(g);
      html += '<button type="button" class="look-pick' + (isSel ? ' selected' : '') + '" data-pick-garment="' + escapeHtml(g.id) + '" aria-pressed="' + (isSel ? 'true' : 'false') + '">' +
        (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="' + escapeHtml(garmentLabel(g)) + '">' : '<span class="look-pick-empty">' + escapeHtml((g.subcategoria || categoryLabelOf(g) || '?').slice(0, 1)) + '</span>') +
        '<span>' + escapeHtml(garmentLabel(g)) + '</span></button>';
    });
    html += '</div></div>';
  });
  var removedSelected = selected.map(findGarment).filter(function (g) { return g && g.deleted_at; });
  if (removedSelected.length) {
    html += '<div class="look-cat-group"><div class="look-cat-title">En el look \u00B7 eliminadas del armario</div><div class="look-cat-items">';
    removedSelected.forEach(function (g) {
      var ref = firstRef(g);
      html += '<button type="button" class="look-pick selected" data-pick-garment="' + escapeHtml(g.id) + '" aria-pressed="true">' +
        (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="' + escapeHtml(garmentLabel(g)) + '">' : '<span class="look-pick-empty">' + escapeHtml((g.subcategoria || '?').slice(0, 1)) + '</span>') +
        '<span>' + escapeHtml(garmentLabel(g)) + '</span></button>';
    });
    html += '</div></div>';
  }
  if (!html) html = '<div class="empty-state"><p class="empty-title">Sin prendas en el armario</p><p class="empty-sub">A\u00F1ade prendas en Armario para componer looks.</p></div>';
  host.innerHTML = html;
  fillThumbs(host);
}

function renderLookSelector() {
  renderGarmentPicker('lookPrendasSelector', lookModalState.selected || []);
}

function openLookModal(id, presetItems) {
  var o = id ? findOutfit(id) : null;
  lookModalState = {
    id: o ? o.id : null,
    selected: o ? (o.items || []).slice() : (presetItems ? presetItems.slice() : []),
    images: o && Array.isArray(o.images) ? o.images.slice() : [],
    photoBusy: false,
    photoPromise: null,
    waitingPhoto: false,
    photoToken: null
  };
  document.getElementById('lookModalTitle').textContent = o ? 'Editar look' : 'Nuevo look';
  document.getElementById('inputLookNombre').value = o ? (o.nombre || '') : '';
  document.getElementById('inputLookNotas').value = o ? (o.notas || '') : '';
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
  }).join('') + (lookModalState.photoBusy ? '<span class="look-photo-busy">Procesando fotograf\u00EDa\u2026</span>' : '');
  fillThumbs(strip);
}

function storeLookFiles(fileList) {
  var files = Array.prototype.slice.call(fileList || []).filter(function (f) {
    return f && f.type && f.type.indexOf('image/') === 0;
  });
  if (!files.length) return Promise.resolve();
  var state = lookModalState;
  var token = {};
  state.photoBusy = true;
  state.waitingPhoto = false;
  state.photoToken = token;
  renderLookFotosStrip();
  var task = PhotoStore.init().then(function () {
    return files.reduce(function (chain, file) {
      return chain.then(function () {
        if (state.photoToken !== token) return;
        return PhotoHash.sha256(file).then(function (ref) {
          for (var i = 0; i < state.images.length; i++) if (state.images[i].photo_ref === ref) return;
          return PhotoHash.analyze(file).then(function (info) {
            if (state.photoToken !== token) return;
            var imgObj = { photo_ref: ref, phash: info.phash, palette: info.palette, width: info.width, height: info.height };
            return PhotoStore.put(ref, 'thumb', info.thumb)
              .then(function () { return PhotoStore.put(ref, 'full', info.full); })
              .then(function () {
                if (state.photoToken !== token) return;
                state.images.push(imgObj);
              });
          });
        });
      });
    }, Promise.resolve());
  }).catch(function () {
    showToast('No se pudo leer la imagen');
  }).then(function () {
    if (state.photoToken !== token) return;
    state.photoBusy = false;
    state.photoPromise = null;
    if (lookModalState === state) renderLookFotosStrip();
  });
  state.photoPromise = task;
  return task;
}

function submitLookForm() {
  var state = lookModalState;
  if (state.photoPromise) {
    if (!state.waitingPhoto) {
      state.waitingPhoto = true;
      state.photoPromise.then(function () {
        state.waitingPhoto = false;
        if (lookModalState === state && document.getElementById('modalLook').classList.contains('open')) submitLookForm();
      });
    }
    return;
  }
  var nombre = document.getElementById('inputLookNombre').value.trim();
  if (!lookModalState.selected.length) { showToast('Selecciona al menos una prenda'); return; }
  var fields = {
    nombre: nombre,
    items: lookModalState.selected.slice(),
    notas: document.getElementById('inputLookNotas').value.trim(),
    images: lookModalState.images.slice()
  };
  if (lookModalState.id) {
    var o = findOutfit(lookModalState.id);
    if (o) Object.assign(o, fields);
    showToast('Look actualizado');
  } else {
    appData.outfits.push(Object.assign({
      id: uid('o'),
      created_at: new Date().toISOString(),
      ocasion: '',
      estilo: '',
      temporada: '',
      favorito: false
    }, fields));
    showToast('Look guardado');
  }
  closeModal('modalLook');
  saveToSupabase().then(function () { renderCurrentView(); });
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
  saveToSupabase().then(renderCurrentView);
}

function deleteLook(id) {
  var target = findOutfit(id);
  if (!target) return;
  var entries = appData.outfitCalendar.filter(function (e) { return e.outfit_id === id; });
  var msg = entries.length
    ? '\u00BFEliminar este look? Tambi\u00E9n se eliminar\u00E1n ' + entries.length + ' registro(s) del calendario.'
    : '\u00BFEliminar este look?';
  showConfirm(msg, function () {
    var refs = target && target.images ? target.images.map(function (im) { return im.photo_ref; }) : [];
    appData.outfits = appData.outfits.filter(function (o) { return o.id !== id; });
    appData.outfitFeedback = appData.outfitFeedback.filter(function (f) { return f.outfit_id !== id; });
    appData.outfitCalendar = appData.outfitCalendar.filter(function (e) { return e.outfit_id !== id; });
    closeModal('modalLookDetalle');
    refs.forEach(function (r) { if (!isPhotoRefUsed(r)) PhotoStore.remove(r); });
    saveToSupabase().then(function () { renderCurrentView(); });
  }, 'Eliminar');
}

function openLookDetail(id) {
  var o = findOutfit(id);
  if (!o) return;
  var items = outfitItems(o);
  var dates = outfitDates(o);
  var entries = appData.outfitCalendar.filter(function (e) { return e.outfit_id === o.id; })
    .sort(function (a, b) { return (a.fecha || '').localeCompare(b.fecha || ''); });
  var body = document.getElementById('lookDetailBody');
  document.getElementById('lookDetailTitle').textContent = o.nombre || 'Look';
  var html = renderOutfitCollage(o, 'look-detail-collage');
  if (dates.length) {
    html += '<div class="detail-block"><div class="detail-label">Usado en</div><div class="detail-date-list">' +
      entries.map(function (e) {
        return '<div class="detail-date-row"><span>' + escapeHtml(fullDateLabel(e.fecha)) + '</span>' +
          ((e.nota || e.notas) ? '<em>' + escapeHtml(e.nota || e.notas) + '</em>' : '') + '</div>';
      }).join('') + '</div></div>';
  } else {
    html += '<div class="detail-block"><div class="detail-label">Usado en</div><div class="detail-empty">Sin fechas registradas</div></div>';
  }
  if (o.notas) html += '<div class="detail-block"><div class="detail-label">Notas</div><p class="detail-notes">' + escapeHtml(o.notas) + '</p></div>';
  html += '<div class="detail-block"><div class="detail-label">Prendas ' + (items.length ? '(' + items.length + ')' : '') + '</div>';
  if (items.length) {
    html += '<div class="detail-garments">' + items.map(function (g) {
      var ref = firstRef(g);
      return '<button type="button" class="detail-garment" data-detail-garment="' + escapeHtml(g.id) + '">' +
        '<span class="detail-garment-photo">' + (ref ? '<img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt="' + escapeHtml(garmentLabel(g)) + '">' : '<span>' + escapeHtml((g.subcategoria || '?').slice(0, 1)) + '</span>') + '</span>' +
        '<span class="detail-garment-text"><strong>' + escapeHtml(g.subcategoria || g.nombre || 'Prenda') + '</strong>' +
        '<small>' + escapeHtml(categoryLabelOf(g)) + ' \u00B7 ' + escapeHtml(colorDisplayOf(g)) + (g.deleted_at ? ' \u00B7 Eliminada' : '') + '</small></span>' +
      '</button>';
    }).join('') + '</div>';
  } else {
    html += '<div class="detail-empty">Sin prendas</div>';
  }
  html += '</div>';
  if (o.images && o.images.length) {
    html += '<div class="detail-block"><div class="detail-label">Fotos del conjunto</div><div class="look-worn-row">' +
      o.images.map(function (im) { return '<div class="look-worn-photo"><img data-ref="' + escapeHtml(im.photo_ref) + '" data-size="thumb" alt="Look"></div>'; }).join('') + '</div></div>';
  }
  html += '<div class="detail-actions">' +
    '<button type="button" class="btn btn-primary btn-sm" data-edit-look-detail="' + escapeHtml(o.id) + '">Editar prendas</button>' +
    '<button type="button" class="btn btn-secondary btn-sm" data-register-look-detail="' + escapeHtml(o.id) + '">Registrar en calendario</button>' +
    '<button type="button" class="btn btn-danger-soft btn-sm" data-delete-look-detail="' + escapeHtml(o.id) + '">Eliminar</button>' +
  '</div>';
  body.innerHTML = html;
  fillThumbs(body);
  openModal('modalLookDetalle');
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

function entriesForDate(dateKey) {
  return appData.outfitCalendar.filter(function (e) { return e.fecha === dateKey; })
    .sort(function (a, b) { return (a.created_at || '').localeCompare(b.created_at || '') || (a.id || '').localeCompare(b.id || ''); });
}

function calendarDayThumb(entries) {
  var ref = '';
  for (var i = 0; i < entries.length && !ref; i++) {
    var o = entries[i].outfit_id ? findOutfit(entries[i].outfit_id) : null;
    var items = o ? outfitItems(o) : [];
    for (var j = 0; j < items.length && !ref; j++) {
      if (firstRef(items[j])) ref = firstRef(items[j]);
    }
  }
  if (ref) return '<span class="calendar-thumb"><img data-ref="' + escapeHtml(ref) + '" data-size="thumb" alt=""></span>';
  return '<span class="calendar-marker"></span>';
}

function renderCalendario() {
  var mes = ui.agendaMes || todayDateKey().slice(0, 7);
  ui.agendaMes = mes;
  var parts = mes.split('-');
  var year = Number(parts[0]), month = Number(parts[1]);
  var monthEntries = appData.outfitCalendar.filter(function (e) { return (e.fecha || '').indexOf(mes) === 0; });
  var byDate = {};
  monthEntries.forEach(function (e) {
    if (!byDate[e.fecha]) byDate[e.fecha] = [];
    byDate[e.fecha].push(e);
  });
  var firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  var daysInMonth = new Date(year, month, 0).getDate();
  var todayKey = todayDateKey();

  var html = '<div class="page-head">' +
    '<div><div class="page-kicker">' + appData.outfitCalendar.length + (appData.outfitCalendar.length === 1 ? ' registro' : ' registros') + '</div>' +
    '<div class="page-sub">Los looks que te has puesto, d\u00EDa a d\u00EDa</div></div>' +
  '</div>';

  html += '<div class="calendar-card">' +
    '<div class="month-nav">' +
      '<button class="icon-btn" id="btnCalPrev" aria-label="Mes anterior">&#8249;</button>' +
      '<strong>' + escapeHtml(monthLabel(mes)) + '</strong>' +
      '<button class="icon-btn" id="btnCalNext" aria-label="Mes siguiente">&#8250;</button>' +
    '</div>' +
    '<div class="calendar-weekdays">' + ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(function (d) { return '<span>' + d + '</span>'; }).join('') + '</div>' +
    '<div class="calendar-grid">';
  for (var b = 0; b < firstWeekday; b++) html += '<span class="calendar-day-empty"></span>';
  for (var day = 1; day <= daysInMonth; day++) {
    var dateKey = year + '-' + pad2(month) + '-' + pad2(day);
    var dayEntries = byDate[dateKey] || [];
    html += '<button type="button" class="calendar-day' + (dayEntries.length ? ' has-look' : '') + (dateKey === todayKey ? ' today' : '') + '" data-calendar-day="' + dateKey + '" aria-label="' + dateKey + '">' +
      '<span class="calendar-day-num">' + day + '</span>' +
      (dayEntries.length ? calendarDayThumb(dayEntries) : '') +
      (dayEntries.length > 1 ? '<span class="calendar-day-count">' + dayEntries.length + '</span>' : '') +
    '</button>';
  }
  html += '</div>' +
    '<p class="calendar-hint">Toca un d\u00EDa para consultar o registrar los looks de esa fecha.</p>' +
  '</div>';

  var view = document.getElementById('viewCalendario');
  if (!view) return;
  view.innerHTML = html;
  fillThumbs(view);
}

function calendarEntryCardHtml(e) {
  var o = e.outfit_id ? findOutfit(e.outfit_id) : null;
  var note = e.nota || e.notas || '';
  var html = '<div class="day-entry-card">';
  if (o) {
    html += '<div class="day-entry-main">' +
      renderOutfitCollage(o, 'day-entry-collage') +
      '<div class="day-entry-info">' +
        '<div class="day-entry-name">' + escapeHtml(o.nombre || 'Look sin nombre') + '</div>' +
        '<div class="day-entry-count">' + (o.items || []).length + (o.items && o.items.length === 1 ? ' prenda' : ' prendas') + '</div>' +
        (note ? '<p class="day-entry-note">' + escapeHtml(note) + '</p>' : '') +
      '</div>' +
    '</div>';
  } else {
    html += '<div class="day-entry-legacy">' +
      '<div class="day-entry-name">' + escapeHtml(e.evento || 'Sin look asignado') + '</div>' +
      (note ? '<p class="day-entry-note">' + escapeHtml(note) + '</p>' : '') +
    '</div>';
  }
  html += '<div class="day-entry-actions">' +
    (o ? '<button type="button" class="btn btn-secondary btn-sm" data-open-look-entry="' + escapeHtml(o.id) + '">Ver look</button>' : '') +
    '<button type="button" class="btn btn-secondary btn-sm" data-edit-entry="' + escapeHtml(e.id) + '">Editar</button>' +
    '<button type="button" class="btn-link danger" data-del-entry="' + escapeHtml(e.id) + '">Eliminar</button>' +
  '</div></div>';
  return html;
}

function openCalendarDay(dateKey) {
  var entries = entriesForDate(dateKey);
  var parts = dateKey.split('-');
  var date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  var label = date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  var html = '<div class="day-modal-head"><div class="detail-label">' + escapeHtml(label) + '</div></div>';
  if (!entries.length) {
    html += '<div class="detail-empty day-empty">A\u00FAn no hay ning\u00FAn look registrado este d\u00EDa.</div>';
  } else {
    html += '<div class="day-entries">' + entries.map(calendarEntryCardHtml).join('') + '</div>';
  }
  html += '<button type="button" class="btn btn-primary btn-block" data-add-entry="' + escapeHtml(dateKey) + '">+ A\u00F1adir look</button>';
  var body = document.getElementById('diaModalBody');
  document.getElementById('diaModalTitle').textContent = 'Looks del d\u00EDa';
  body.innerHTML = html;
  fillThumbs(body);
  document.getElementById('modalDia').dataset.date = dateKey;
  openModal('modalDia');
}

function renderCalendarPicker() {
  renderGarmentPicker('calPrendasSelector', calendarModalState.selected || []);
}

function updateCalendarModalFields() {
  var sel = document.getElementById('inputCalLook');
  var block = document.getElementById('calNuevoLookBlock');
  var showNew = sel && sel.value === '__new__';
  if (block) block.classList.toggle('hidden', !showNew);
  if (showNew) renderCalendarPicker();
}

function openCalendarioModal(entryId, opts) {
  opts = opts || {};
  var existing = entryId ? findCalendarEntry(entryId) : null;
  var existingLookId = existing && existing.outfit_id && findOutfit(existing.outfit_id) ? existing.outfit_id : '';
  var presetLookId = opts.lookId && findOutfit(opts.lookId) ? opts.lookId : '';
  calendarModalState = {
    entryId: existing ? existing.id : null,
    selected: []
  };
  document.getElementById('calendarioModalTitle').textContent = existing ? 'Editar registro' : 'A\u00F1adir look al calendario';
  document.getElementById('inputCalFecha').value = existing ? (existing.fecha || todayDateKey()) : (opts.fecha || todayDateKey());
  var sel = document.getElementById('inputCalLook');
  var looks = appData.outfits.slice().sort(function (a, b) { return (b.created_at || '').localeCompare(a.created_at || ''); });
  var options = '<option value="__new__">+ Crear nuevo look</option>';
  if (existing && !existing.outfit_id) options += '<option value="__none__">Sin look (solo nota / evento)</option>';
  options += looks.map(function (o) {
    return '<option value="' + escapeHtml(o.id) + '">' + escapeHtml(o.nombre || 'Look sin nombre') + '</option>';
  }).join('');
  sel.innerHTML = options;
  if (presetLookId) sel.value = presetLookId;
  else if (existingLookId) sel.value = existingLookId;
  else if (existing && !existing.outfit_id) sel.value = '__none__';
  else sel.value = '__new__';
  document.getElementById('inputCalNota').value = existing ? (existing.nota || existing.notas || '') : '';
  document.getElementById('inputCalLookNombre').value = '';
  document.getElementById('inputCalLookNotas').value = '';
  updateCalendarModalFields();
  openModal('modalCalendario');
}

function submitCalendarioForm() {
  var fecha = document.getElementById('inputCalFecha').value;
  if (!fecha) { showToast('Elige una fecha'); return; }
  var lookVal = document.getElementById('inputCalLook').value;
  var nota = document.getElementById('inputCalNota').value.trim();
  var outfitId = '';
  if (lookVal === '__none__') {
    outfitId = '';
  } else if (lookVal === '__new__') {
    if (!calendarModalState.selected.length) { showToast('Selecciona al menos una prenda'); return; }
    var nuevo = {
      id: uid('o'),
      created_at: new Date().toISOString(),
      nombre: document.getElementById('inputCalLookNombre').value.trim(),
      items: calendarModalState.selected.slice(),
      notas: document.getElementById('inputCalLookNotas').value.trim(),
      images: [],
      ocasion: '',
      estilo: '',
      temporada: '',
      favorito: false
    };
    appData.outfits.push(nuevo);
    outfitId = nuevo.id;
  } else {
    outfitId = lookVal;
    if (!findOutfit(outfitId)) { showToast('Selecciona un look v\u00E1lido'); return; }
  }
  var existing = calendarModalState.entryId ? findCalendarEntry(calendarModalState.entryId) : null;
  if (existing) {
    existing.fecha = fecha;
    existing.outfit_id = outfitId;
    existing.nota = nota;
    showToast('Registro actualizado');
  } else {
    appData.outfitCalendar.push({
      id: uid('cal'),
      fecha: fecha,
      outfit_id: outfitId,
      evento: '',
      nota: nota,
      created_at: new Date().toISOString()
    });
    showToast('Look registrado en el calendario');
  }
  ui.agendaMes = fecha.slice(0, 7);
  closeModal('modalCalendario');
  saveToSupabase().then(function () { renderCurrentView(); });
}

function deleteCalendarEntry(id) {
  var entry = findCalendarEntry(id);
  if (!entry) return;
  var dateKey = entry.fecha;
  showConfirm('\u00BFEliminar este registro del calendario?', function () {
    appData.outfitCalendar = appData.outfitCalendar.filter(function (e) { return e.id !== id; });
    saveToSupabase().then(function () {
      renderCurrentView();
      var dia = document.getElementById('modalDia');
      if (dia && dia.classList.contains('open') && dateKey) openCalendarDay(dateKey);
    });
  }, 'Eliminar');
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

function collectPhotoRefs(data) {
  var refs = {};
  function walk(value, depth) {
    if (!value || typeof value !== 'object' || depth > 20) return;
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) walk(value[i], depth + 1);
      return;
    }
    if (typeof value.photo_ref === 'string' && value.photo_ref) refs[value.photo_ref] = true;
    Object.keys(value).forEach(function (key) {
      if (key !== 'photo_ref') walk(value[key], depth + 1);
    });
  }
  walk(data, 0);
  return Object.keys(refs);
}

function checkLocalPhotos() {
  var refs = collectPhotoRefs(appData);
  var total = refs.length;
  var missing = 0;
  return refs.reduce(function (chain, ref) {
    return chain.then(function () {
      return PhotoStore.getUrl(ref, 'thumb').then(function (url) {
        if (!url) missing++;
      }).catch(function () { missing++; });
    });
  }, Promise.resolve()).then(function () {
    return { total: total, missing: missing };
  });
}

function blobToDataUrl(blob) {
  return new Promise(function (resolve, reject) {
    var reader = new FileReader();
    reader.onload = function () { resolve(reader.result); };
    reader.onerror = function () { reject(reader.error); };
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl) {
  return new Promise(function (resolve, reject) {
    try {
      var parts = String(dataUrl).split(',');
      var match = parts[0].match(/data:([^;]+)/);
      var mime = match ? match[1] : 'application/octet-stream';
      var binary = atob(parts[1] || '');
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      resolve(new Blob([bytes], { type: mime }));
    } catch (e) { reject(e); }
  });
}

function triggerBackupDownload(filename, blob) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(function () {
    a.remove();
    try { URL.revokeObjectURL(url); } catch (e) {}
  }, 60000);
}

function saveBackupFile(filename, text) {
  var blob = new Blob([text], { type: 'application/json' });
  if (window.File && navigator.canShare) {
    try {
      var file = new File([blob], filename, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'Copia de fotos de EDIT' }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          triggerBackupDownload(filename, blob);
        });
        return;
      }
    } catch (e) {}
  }
  triggerBackupDownload(filename, blob);
}

function exportLocalPhotos() {
  var refs = collectPhotoRefs(appData);
  if (!refs.length) { showToast('No hay fotos para exportar'); return; }
  showToast('Preparando copia de fotos\u2026');
  var photos = {};
  var chain = Promise.resolve();
  refs.forEach(function (ref) {
    chain = chain.then(function () {
      return Promise.all([PhotoStore.get(ref, 'thumb'), PhotoStore.get(ref, 'full')]).then(function (blobs) {
        var entry = {};
        var tasks = [];
        if (blobs[0]) tasks.push(blobToDataUrl(blobs[0]).then(function (dataUrl) { entry.thumb = dataUrl; }));
        if (blobs[1]) tasks.push(blobToDataUrl(blobs[1]).then(function (dataUrl) { entry.full = dataUrl; }));
        return Promise.all(tasks).then(function () {
          if (entry.thumb || entry.full) photos[ref] = entry;
        });
      }).catch(function () {});
    });
  });
  chain.then(function () {
    var count = Object.keys(photos).length;
    if (!count) { showToast('No hay fotos locales para exportar'); return; }
    var payload = {
      app: 'EDIT',
      type: 'photos-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      photos: photos
    };
    var filename = 'edit-fotos-' + new Date().toISOString().slice(0, 10) + '.json';
    saveBackupFile(filename, JSON.stringify(payload));
    showToast('Copia lista: ' + count + (count === 1 ? ' foto' : ' fotos'));
  });
}

function importLocalPhotos(file) {
  if (!file) return;
  showToast('Importando fotos\u2026');
  var reader = new FileReader();
  reader.onload = function () {
    var payload = null;
    try { payload = JSON.parse(reader.result); } catch (e) {}
    if (!payload || payload.type !== 'photos-backup' || !payload.photos || typeof payload.photos !== 'object') {
      showToast('Archivo de fotos no v\u00E1lido');
      return;
    }
    var refs = Object.keys(payload.photos);
    var imported = 0;
    var errors = 0;
    var chain = Promise.resolve();
    refs.forEach(function (ref) {
      ['thumb', 'full'].forEach(function (size) {
        var dataUrl = payload.photos[ref] && payload.photos[ref][size];
        if (!dataUrl || String(dataUrl).indexOf('data:') !== 0) return;
        chain = chain.then(function () {
          return dataUrlToBlob(dataUrl).then(function (blob) {
            return PhotoStore.put(ref, size, blob).then(function () { imported++; });
          }).catch(function () { errors++; });
        });
      });
    });
    chain.then(function () {
      if (!imported) { showToast('No se pudo importar ninguna foto'); return; }
      garmentThumbUrls = {};
      showToast('Fotos importadas: ' + imported + (errors ? ' (' + errors + ' con error)' : ''));
      renderCurrentView();
    });
  };
  reader.onerror = function () { showToast('No se pudo leer el archivo'); };
  reader.readAsText(file);
}

function renderConfig() {
  var updated = lastSavedAt ? lastSavedAt.toLocaleString('es-ES') : 'Sin sincronizar';
  var photoTotal = collectPhotoRefs(appData).length;
  var syncHtml = lastSyncError
    ? '<span class="config-value config-error">' + escapeHtml('Error: ' + lastSyncError) + '</span>'
    : '<span class="config-value">Correcta</span>';
  var html = '<div class="config-card">' +
    '<div class="config-row"><span class="config-label">Usuario</span><span class="config-value">' + escapeHtml(currentUserEmail || '') + '</span></div>' +
    '<div class="config-row"><span class="config-label">Datos</span><span class="config-value">Separados por cuenta</span></div>' +
    '<div class="config-row"><span class="config-label">Prendas</span><span class="config-value">' + activeGarments().length + '</span></div>' +
    '<div class="config-row"><span class="config-label">Looks</span><span class="config-value">' + appData.outfits.length + '</span></div>' +
    '<div class="config-row"><span class="config-label">Registros de calendario</span><span class="config-value">' + appData.outfitCalendar.length + '</span></div>' +
    '<div class="config-row"><span class="config-label">Fotos locales</span><span class="config-value">' + photoTotal + ' (' + escapeHtml(PhotoStore.backend || '...') + ')</span></div>' +
    '<div class="config-row"><span class="config-label">Disponibles en este dispositivo</span><span class="config-value" id="localPhotoStatus">Comprobando\u2026</span></div>' +
    '<div class="config-row"><span class="config-label">Las fotos se guardan</span><span class="config-value">Solo en este dispositivo (por cuenta)</span></div>' +
    '<div class="config-row"><span class="config-label">Sincronizaci\u00F3n de datos</span>' + syncHtml + '</div>' +
    '<div class="config-row"><span class="config-label">\u00DAltima sincronizaci\u00F3n</span><span class="config-value">' + escapeHtml(updated) + '</span></div>' +
    '</div>' +
    '<div class="config-actions">' +
      '<button class="btn btn-secondary" id="btnExportPhotos">Exportar fotos</button>' +
      '<button class="btn btn-secondary" id="btnImportPhotos">Importar fotos</button>' +
      '<input type="file" id="fileInputImportPhotos" accept="application/json,.json" class="hidden">' +
    '</div>' +
    '<p class="config-note">En iPhone, la app instalada y Chrome no comparten las fotos locales. Exporta desde donde se vean y luego importa aquí. La copia es un archivo local, no se sube a la nube.</p>' +
    '<button class="btn btn-primary btn-logout" id="btnLogout">Cerrar sesi\u00F3n</button>';
  document.getElementById('configContent').innerHTML = html;
  fillThumbs(document.getElementById('configContent'));
  var statusEl = document.getElementById('localPhotoStatus');
  if (statusEl) {
    checkLocalPhotos().then(function (res) {
      if (document.getElementById('localPhotoStatus') !== statusEl) return;
      if (!res.total) statusEl.textContent = 'No hay fotos';
      else if (!res.missing) statusEl.textContent = res.total + ' disponibles';
      else statusEl.textContent = res.missing + ' de ' + res.total + ' faltan';
    });
  }
}

function switchView(view) {
  if (view === 'usuarios' && currentUserEmail !== ADMIN_EMAIL) view = 'armario';
  currentView = view;
  var navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(function(item) {
    item.classList.toggle('active', item.dataset.view === view);
  });
  var ids = ['viewArmario', 'viewCalendario', 'viewLooks', 'viewEstilista', 'viewInspiracion', 'viewAgenda', 'viewUsuarios', 'viewConfig'];
  ids.forEach(function(id) { var el = document.getElementById(id); if (el) el.classList.remove('active'); });
  var viewEl = document.getElementById('view' + view.charAt(0).toUpperCase() + view.slice(1));
  if (viewEl) viewEl.classList.add('active');
  document.getElementById('headerTitle').textContent = view === 'config' ? 'EDIT: Ajustes' : 'EDIT';
  var bottomNav = document.getElementById('bottomNav');
  if (bottomNav) bottomNav.style.display = view === 'usuarios' ? 'none' : '';
  var back = document.getElementById('btnBack');
  if (back) back.classList.toggle('visible', view === 'usuarios' || view === 'config');
  var fab = document.getElementById('fabAdd');
  if (fab) fab.style.display = ['armario', 'calendario', 'looks', 'usuarios'].indexOf(view) !== -1 ? 'flex' : 'none';
  refreshCurrentView();
}

function refreshCurrentView() {
  if (currentView === 'armario') renderArmario();
  else if (currentView === 'calendario') renderCalendario();
  else if (currentView === 'looks') renderLooks();
  else if (currentView === 'estilista') renderEstilista();
  else if (currentView === 'inspiracion') renderInspiracion();
  else if (currentView === 'agenda') renderAgenda();
  else if (currentView === 'usuarios') renderUsuarios();
  else if (currentView === 'config') renderConfig();
}

function renderCurrentView() { refreshCurrentView(); }

function renderUsuarios() {
  if (!supabaseClient) return;
  supabaseClient.from('allowed_emails').select('email').eq('app_id', APP_ID).then(function(res) {
    var total = res.data ? res.data.length : 0;
    document.getElementById('headerTitle').textContent = 'EDIT: Usuarios (' + total + ')';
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
  prendaModalState = { id: null, images: [], pendingFiles: [], originalRefs: [], colorId: '', legacyColor: null, photoBusy: false, photoPromise: null, waitingPhoto: false, photoToken: null };
  lookModalState = { id: null, selected: [], images: [] };
  calendarModalState = { entryId: null, selected: [] };
  ui.lookGarmentFilter = [];
  ui.lookCategoriaFiltro = '';
  ui.filterCategoria = '';
  ui.filterSubcategoria = '';
  ui.filterColor = '';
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
    var customEl = document.getElementById('inputColorCustom');
    if (key === 'colorPrincipal' && value !== 'custom' && customEl) customEl.value = (Rules.COLORES.filter(function (c) { return c.id === value; })[0] || {}).hex || '#2ecc71';
  }
  if (typeof renderPrendaChips === 'function') renderPrendaChips();
  if (key === 'categoria' && typeof updateCategorySuggestion === 'function') updateCategorySuggestion();
}

function bindGlobalEvents() {
  document.getElementById('btnGoogleLogin').addEventListener('click', handleGoogleLogin);

  document.querySelectorAll('.nav-item').forEach(function(item) {
    item.addEventListener('click', function() { switchView(this.dataset.view); });
  });
  document.getElementById('btnLogo').addEventListener('click', function() {
    var usersBtn = document.getElementById('btnMenuUsuarios');
    if (usersBtn) usersBtn.classList.toggle('hidden', currentUserEmail !== ADMIN_EMAIL);
    openModal('modalCuenta');
  });
  document.getElementById('btnMenuUsuarios').addEventListener('click', function() {
    closeModal('modalCuenta');
    switchView('usuarios');
  });
  document.getElementById('btnMenuConfig').addEventListener('click', function() {
    closeModal('modalCuenta');
    switchView('config');
  });
  document.getElementById('btnBack').addEventListener('click', function() {
    if (currentView === 'usuarios' || currentView === 'config') switchView('armario');
  });
  document.getElementById('fabAdd').addEventListener('click', function() {
    if (currentView === 'armario') openPrendaModal(null);
    else if (currentView === 'calendario') openCalendarioModal(null, { fecha: todayDateKey() });
    else if (currentView === 'looks') openLookModal(null);
    else if (currentView === 'usuarios') openUsuarioModal();
  });

  document.querySelectorAll('[data-close]').forEach(function(el) {
    el.addEventListener('click', function () {
      var id = this.dataset.close;
      if (id === 'modalConfirm') closeConfirm();
      else closeModal(id);
    });
  });

  var fileROP = document.getElementById('fileInputROP');
  if (fileROP) fileROP.addEventListener('change', function () {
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
  var removeFotoBtn = document.getElementById('btnRemovePrendaFoto');
  if (removeFotoBtn) removeFotoBtn.addEventListener('click', function () {
    var removed = prendaModalState.images[0];
    prendaModalState.images = [];
    if (removed && prendaModalState.originalRefs.indexOf(removed.photo_ref) === -1 && !isPhotoRefUsed(removed.photo_ref)) {
      PhotoStore.remove(removed.photo_ref);
    }
    renderPrendaFotoPreview();
  });
  document.getElementById('prendaForm').addEventListener('submit', function (e) {
    e.preventDefault(); submitPrendaForm();
  });
  var catSelect = document.getElementById('inputPrendaCategoria');
  if (catSelect) catSelect.addEventListener('change', function () {
    populatePrendaSubcategorySelect('', false);
  });
  var colorGrid = document.getElementById('colorPickerGrid');
  if (colorGrid) colorGrid.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-pick-color]');
    if (!btn) return;
    prendaModalState.colorId = btn.dataset.pickColor;
    renderColorPicker();
  });
  var deletePrendaBtn = document.getElementById('btnDeletePrenda');
  if (deletePrendaBtn) deletePrendaBtn.addEventListener('click', function () {
    if (prendaModalState.id) deleteGarment(prendaModalState.id);
  });
  var restorePrendaBtn = document.getElementById('btnRestorePrenda');
  if (restorePrendaBtn) restorePrendaBtn.addEventListener('click', function () {
    if (prendaModalState.id) restoreGarment(prendaModalState.id);
  });

  document.getElementById('fileInputLook').addEventListener('change', function () {
    if (this.files && this.files.length) storeLookFiles(this.files);
    this.value = '';
  });
  document.getElementById('btnAddLookFotos').addEventListener('click', function () {
    document.getElementById('fileInputLook').click();
  });
  document.getElementById('lookFotosStrip').addEventListener('click', function (e) {
    var del = e.target.closest('[data-del-look-foto]');
    if (!del) return;
    var idx = parseInt(del.dataset.delLookFoto, 10);
    var removed = lookModalState.images.splice(idx, 1)[0];
    if (removed && !isPhotoRefUsed(removed.photo_ref)) PhotoStore.remove(removed.photo_ref);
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

  document.getElementById('modalLookDetalle').addEventListener('click', function (e) {
    var btn;
    if ((btn = e.target.closest('[data-detail-garment]'))) {
      var gid = btn.dataset.detailGarment;
      closeModal('modalLookDetalle');
      openPrendaModal(gid);
      return;
    }
    if ((btn = e.target.closest('[data-edit-look-detail]'))) {
      var oid = btn.dataset.editLookDetail;
      closeModal('modalLookDetalle');
      openLookModal(oid);
      return;
    }
    if ((btn = e.target.closest('[data-register-look-detail]'))) {
      var lid = btn.dataset.registerLookDetail;
      closeModal('modalLookDetalle');
      openCalendarioModal(null, { lookId: lid });
      return;
    }
    if ((btn = e.target.closest('[data-delete-look-detail]'))) {
      deleteLook(btn.dataset.deleteLookDetail);
    }
  });

  document.getElementById('modalDia').addEventListener('click', function (e) {
    var btn;
    if ((btn = e.target.closest('[data-add-entry]'))) {
      var date = btn.dataset.addEntry;
      closeModal('modalDia');
      openCalendarioModal(null, { fecha: date });
      return;
    }
    if ((btn = e.target.closest('[data-edit-entry]'))) {
      var eid = btn.dataset.editEntry;
      closeModal('modalDia');
      openCalendarioModal(eid);
      return;
    }
    if ((btn = e.target.closest('[data-del-entry]'))) {
      deleteCalendarEntry(btn.dataset.delEntry);
      return;
    }
    if ((btn = e.target.closest('[data-open-look-entry]'))) {
      var lid = btn.dataset.openLookEntry;
      closeModal('modalDia');
      openLookDetail(lid);
    }
  });

  document.getElementById('calendarioForm').addEventListener('submit', function (e) {
    e.preventDefault();
    submitCalendarioForm();
  });
  document.getElementById('inputCalLook').addEventListener('change', updateCalendarModalFields);
  document.getElementById('calPrendasSelector').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-pick-garment]');
    if (!btn) return;
    var id = btn.dataset.pickGarment;
    var idx = calendarModalState.selected.indexOf(id);
    if (idx !== -1) calendarModalState.selected.splice(idx, 1); else calendarModalState.selected.push(id);
    renderCalendarPicker();
  });

  var wishlistForm = document.getElementById('wishlistForm');
  if (wishlistForm) wishlistForm.addEventListener('submit', function (e) { e.preventDefault(); submitWishlistForm(); });
  var tendenciaForm = document.getElementById('tendenciaForm');
  if (tendenciaForm) tendenciaForm.addEventListener('submit', function (e) { e.preventDefault(); submitTendenciaForm(); });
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
    if ((btn = t.closest('#btnNuevoUsuario'))) { openUsuarioModal(); return; }
    if ((btn = t.closest('#btnNewLook')) || (btn = t.closest('#btnNewLookEmpty'))) { openLookModal(null); return; }
    if ((btn = t.closest('#btnCalAddLook'))) { openCalendarioModal(null, { fecha: todayDateKey() }); return; }
    if ((btn = t.closest('#btnCalPrev'))) { ui.agendaMes = shiftMonth(ui.agendaMes, -1); renderCalendario(); return; }
    if ((btn = t.closest('#btnCalNext'))) { ui.agendaMes = shiftMonth(ui.agendaMes, 1); renderCalendario(); return; }
    if ((btn = t.closest('[data-calendar-day]'))) { openCalendarDay(btn.dataset.calendarDay); return; }
    if ((btn = t.closest('[data-open-look]'))) { openLookDetail(btn.dataset.openLook); return; }
    if ((btn = t.closest('[data-remove-look-garment]'))) {
      var rid = btn.dataset.removeLookGarment;
      ui.lookGarmentFilter = (ui.lookGarmentFilter || []).filter(function (id) { return id !== rid; });
      renderLooks();
      return;
    }
    if ((btn = t.closest('#btnClearLookFilters')) || (btn = t.closest('#btnClearLookFiltersEmpty'))) {
      ui.lookGarmentFilter = [];
      ui.lookCategoriaFiltro = '';
      renderLooks();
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
    if ((btn = t.closest('#btnGoConfig'))) { switchView('config'); return; }
  });

  document.getElementById('mainContent').addEventListener('change', function (e) {
    var el = e.target;
    if (el.id === 'lookGarmentFilter') {
      var id = el.value;
      if (id) {
        ui.lookGarmentFilter = ui.lookGarmentFilter || [];
        if (ui.lookGarmentFilter.indexOf(id) === -1) ui.lookGarmentFilter.push(id);
        renderLooks();
      }
    } else if (el.id === 'lookCategoriaFiltro') {
      ui.lookCategoriaFiltro = el.value;
      renderLooks();
    }
  });

  var configContent = document.getElementById('configContent');
  configContent.addEventListener('click', function (e) {
    var chip = e.target.closest('[data-chip]');
    if (chip) { toggleChip(chip.dataset.chip, chip.dataset.value); return; }
    var delProf = e.target.closest('[data-del-profile-foto]');
    if (delProf) {
      var idx = parseInt(delProf.dataset.delProfileFoto, 10);
      var insp = appData.stylePreferences.inspirationImages || [];
      var removed = insp.splice(idx, 1)[0];
      if (removed && !isPhotoRefUsed(removed.photo_ref)) PhotoStore.remove(removed.photo_ref);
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
    if (e.target.closest('#btnExportPhotos')) { exportLocalPhotos(); return; }
    if (e.target.closest('#btnImportPhotos')) {
      var importInput = document.getElementById('fileInputImportPhotos');
      if (importInput) importInput.click();
      return;
    }
  });

  configContent.addEventListener('input', function (e) {
    if (e.target.id === 'inputStyleProfileText') {
      appData.stylePreferences.profileText = e.target.value;
    }
  });

  configContent.addEventListener('change', function (e) {
    if (e.target.id === 'fileInputProfileInsp' && e.target.files && e.target.files.length) {
      storeProfileInspirationFiles(e.target.files);
      e.target.value = '';
    } else if (e.target.id === 'fileInputImportPhotos' && e.target.files && e.target.files.length) {
      importLocalPhotos(e.target.files[0]);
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


function initPullToRefresh() {
  var ua = navigator.userAgent || '';
  var isAndroid = /Android/i.test(ua);
  var isIOS = /iPad|iPhone|iPod/.test(ua) ||
    (!isAndroid && /Macintosh/i.test(ua) && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var standalone = (window.navigator.standalone === true) ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  if (!standalone || !isIOS || isAndroid) return;

  var indicator = document.createElement('div');
  indicator.id = 'pullRefresh';
  indicator.className = 'pull-refresh';
  indicator.setAttribute('aria-hidden', 'true');
  indicator.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
  var app = document.getElementById('app');
  if (!app) return;
  app.appendChild(indicator);
  indicator.style.display = 'flex';

  var THRESHOLD = 70;
  var MAX_PULL = 120;
  var startY = 0;
  var startX = 0;
  var distance = 0;
  var pulling = false;
  var locked = false;
  var reloading = false;

  function hide() {
    indicator.classList.remove('visible', 'ready');
    indicator.style.transform = '';
  }

  function onStart(e) {
    if (reloading || e.touches.length !== 1) return;
    if (window.scrollY > 0 || document.documentElement.scrollTop > 0) return;
    if (document.querySelector('.modal.open')) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    pulling = true;
    locked = false;
    distance = 0;
    startY = e.touches[0].clientY;
    startX = e.touches[0].clientX;
  }

  function onMove(e) {
    if (!pulling || reloading || e.touches.length !== 1) return;
    var dy = e.touches[0].clientY - startY;
    var dx = e.touches[0].clientX - startX;
    if (!locked) {
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
        pulling = false;
        hide();
        return;
      }
      if (dy <= 0) {
        pulling = false;
        hide();
        return;
      }
      if (dy > 6) locked = true;
    }
    if (!locked) return;
    if (window.scrollY > 0 || document.documentElement.scrollTop > 0) {
      pulling = false;
      hide();
      return;
    }
    e.preventDefault();
    distance = Math.min(MAX_PULL, dy * 0.5);
    var offset = -70 + Math.min(distance, THRESHOLD);
    indicator.style.transform = 'translate(-50%, ' + offset.toFixed(1) + 'px)';
    indicator.classList.add('visible');
    if (distance >= THRESHOLD) {
      indicator.classList.add('ready');
    } else {
      indicator.classList.remove('ready');
    }
  }

  function onEnd() {
    if (!pulling) return;
    pulling = false;
    if (distance >= THRESHOLD) {
      reloading = true;
      indicator.classList.remove('ready');
      indicator.classList.add('visible', 'reloading');
      window.setTimeout(function () { window.location.reload(); }, 180);
    } else {
      hide();
    }
  }

  document.addEventListener('touchstart', onStart, { passive: true });
  document.addEventListener('touchmove', onMove, { passive: false });
  document.addEventListener('touchend', onEnd, { passive: true });
  document.addEventListener('touchcancel', function () {
    pulling = false;
    if (!reloading) hide();
  }, { passive: true });
}

function init() {
  initSupabase();
  populatePrendaSelects();
  bindGlobalEvents();
  initPullToRefresh();

  checkSession().then(function(user) {
    cleanAuthUrl();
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
