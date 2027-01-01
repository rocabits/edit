var PhotoStore = (function () {
  var DIR_BASE = 'edit-photos';
  var DB_BASE = 'edit-photos-db';
  var STORE_NAME = 'blobs';
  var dirName = DIR_BASE;
  var dbName = DB_BASE;
  var activeScope = null;
  var opfsDir = null;
  var idb = null;
  var urlCache = {};
  var backend = null;
  var IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function sanitizeScope(scope) {
    return String(scope || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  }

  function revokeUrls() {
    Object.keys(urlCache).forEach(function (key) {
      try { URL.revokeObjectURL(urlCache[key]); } catch(e) {}
    });
    urlCache = {};
  }

  function configure(scope) {
    scope = scope || null;
    if (scope === activeScope) return;
    revokeUrls();
    activeScope = scope;
    var suffix = scope ? '-' + sanitizeScope(scope) : '';
    dirName = DIR_BASE + suffix;
    dbName = DB_BASE + suffix;
    opfsDir = null;
    idb = null;
    backend = null;
  }

  function reset() {
    revokeUrls();
    activeScope = null;
    dirName = DIR_BASE;
    dbName = DB_BASE;
    opfsDir = null;
    idb = null;
    backend = null;
  }

  function openIdb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function ensureIdb() {
    if (idb) return Promise.resolve(idb);
    return openIdb().then(function (db) { idb = db; return db; });
  }

  function opfsWriteKey(key, blob) {
    if (!opfsDir) return Promise.reject(new Error('Sin OPFS'));
    return opfsDir.getFileHandle(key, { create: true })
      .then(function (fh) {
        if (!fh || typeof fh.createWritable !== 'function') throw new Error('OPFS sin escritura');
        return fh.createWritable();
      })
      .then(function (w) {
        return w.write(blob).then(function () { return w.close(); });
      });
  }

  function opfsGetKey(key) {
    if (!opfsDir) return Promise.resolve(null);
    return opfsDir.getFileHandle(key)
      .then(function (fh) { return fh.getFile(); })
      .catch(function () { return null; });
  }

  function opfsRemoveKey(key) {
    if (!opfsDir) return Promise.resolve();
    return opfsDir.removeEntry(key).catch(function () {});
  }

  function idbPutKey(key, blob) {
    return ensureIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(blob, key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function idbGetKey(key) {
    return ensureIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readonly');
        var req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function () { return null; });
  }

  function idbRemoveKey(key) {
    if (!idb) return Promise.resolve();
    return new Promise(function (resolve) {
      var tx = idb.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
  }

  function probeOpfs(dir) {
    var key = '__edit_probe__';
    var data = new Blob(['ok'], { type: 'text/plain' });
    return opfsWriteKey.call(null, key, data)
      .then(function () { return dir.getFileHandle(key); })
      .then(function (fh) { return fh.getFile(); })
      .then(function (file) {
        if (file && file.text) return file.text();
        return new Promise(function (resolve, reject) {
          var reader = new FileReader();
          reader.onload = function () { resolve(reader.result); };
          reader.onerror = function () { reject(reader.error); };
          reader.readAsText(file);
        });
      })
      .then(function (txt) {
        if (txt !== 'ok') throw new Error('OPFS lectura incorrecta');
        return true;
      })
      .catch(function () { return false; })
      .then(function (ok) {
        try { dir.removeEntry(key).catch(function () {}); } catch (e) {}
        return ok;
      });
  }

  function openOpfsDir() {
    if (!navigator.storage || !navigator.storage.getDirectory) return Promise.resolve(null);
    try {
      return Promise.resolve(navigator.storage.getDirectory()).then(function (root) {
        return root.getDirectoryHandle(dirName, { create: true });
      }).catch(function () { return null; });
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  function init() {
    if (backend) return Promise.resolve(backend);
    var opfsPromise = openOpfsDir();
    return opfsPromise.then(function (handle) {
      opfsDir = handle;
      // En iOS usamos IndexedDB como almacén principal y OPFS solo como respaldo de lectura.
      if (IS_IOS || !opfsDir) {
        return ensureIdb().then(function () {
          backend = 'indexeddb';
          return backend;
        }).catch(function () {
          if (opfsDir) { backend = 'opfs'; return backend; }
          throw new Error('Sin almacenamiento local');
        });
      }
      return probeOpfs(opfsDir).then(function (ok) {
        if (ok) {
          backend = 'opfs';
          return backend;
        }
        return ensureIdb().then(function () {
          backend = 'indexeddb';
          return backend;
        });
      });
    });
  }

  function keyFor(ref, size) {
    return size + '_' + ref + '.webp';
  }

  function put(ref, size, blob) {
    var key = keyFor(ref, size);
    if (urlCache[key]) {
      try { URL.revokeObjectURL(urlCache[key]); } catch (e) {}
      delete urlCache[key];
    }
    return init().then(function () {
      if (backend === 'opfs') {
        return opfsWriteKey(key, blob).catch(function () {
          return idbPutKey(key, blob).then(function () { backend = 'indexeddb'; });
        });
      }
      return idbPutKey(key, blob).catch(function () {
        if (!opfsDir) throw new Error('Sin almacenamiento local');
        return opfsWriteKey(key, blob);
      });
    });
  }

  function get(ref, size) {
    return init().then(function () {
      var key = keyFor(ref, size);
      var first = backend === 'opfs' ? opfsGetKey(key) : idbGetKey(key);
      var second = backend === 'opfs' ? idbGetKey(key) : opfsGetKey(key);
      return first.then(function (blob) { return blob || second; });
    });
  }

  function remove(ref) {
    var sizes = ['thumb', 'full'];
    var tasks = sizes.map(function (size) {
      var key = keyFor(ref, size);
      if (urlCache[key]) {
        URL.revokeObjectURL(urlCache[key]);
        delete urlCache[key];
      }
      return init().then(function () {
        var removals = [opfsRemoveKey(key)];
        if (idb) removals.push(idbRemoveKey(key));
        return Promise.all(removals);
      });
    });
    return Promise.all(tasks);
  }

  function getUrl(ref, size) {
    size = size || 'thumb';
    var key = keyFor(ref, size);
    if (urlCache[key]) return Promise.resolve(urlCache[key]);
    return get(ref, size).then(function (blob) {
      if (!blob) return '';
      var url = URL.createObjectURL(blob);
      urlCache[key] = url;
      return url;
    });
  }

  return {
    configure: configure,
    reset: reset,
    init: init,
    put: put,
    get: get,
    remove: remove,
    getUrl: getUrl,
    get backend() { return backend; }
  };
})();

var PhotoHash = (function () {
  var SIZE = 32;
  var LOW = 8;
  var cosX = [];
  var cosY = [];
  for (var u = 0; u < LOW; u++) {
    cosX[u] = [];
    cosY[u] = [];
    for (var x = 0; x < SIZE; x++) {
      cosX[u][x] = Math.cos((2 * x + 1) * u * Math.PI / (2 * SIZE)) * (u === 0 ? 1 / Math.sqrt(2) : 1);
      cosY[u][x] = cosX[u][x];
    }
  }

  function sha256(blob) {
    return blob.arrayBuffer().then(function (buf) {
      return crypto.subtle.digest('SHA-256', buf);
    }).then(function (digest) {
      var bytes = new Uint8Array(digest);
      var hex = '';
      for (var i = 0; i < bytes.length; i++) {
        hex += ('0' + bytes[i].toString(16)).slice(-2);
      }
      return hex;
    });
  }

  function loadImage(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('No se pudo leer la imagen'));
      };
      img.src = url;
    });
  }

  function drawScaled(img, maxDim) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var scale = Math.min(1, maxDim / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, cw, ch);
    return canvas;
  }

  function toBlob(canvas, quality) {
    var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var type = isIOS ? 'image/jpeg' : 'image/webp';
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        if (blob) return resolve(blob);
        canvas.toBlob(function (fallback) {
          if (fallback) return resolve(fallback);
          canvas.toBlob(function (png) { resolve(png); }, 'image/png');
        }, 'image/jpeg', quality);
      }, type, quality);
    });
  }

  function analyze(blob) {
    return loadImage(blob).then(function (img) {
      var w = img.naturalWidth || img.width;
      var h = img.naturalHeight || img.height;
      var small = document.createElement('canvas');
      small.width = SIZE;
      small.height = SIZE;
      var sctx = small.getContext('2d');
      sctx.drawImage(img, 0, 0, SIZE, SIZE);
      var data = sctx.getImageData(0, 0, SIZE, SIZE).data;
      var gray = new Float64Array(SIZE * SIZE);
      var buckets = {};
      for (var i = 0; i < SIZE * SIZE; i++) {
        var r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
        gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
        var key = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
        buckets[key] = (buckets[key] || 0) + 1;
      }
      var coeffs = [];
      for (var v = 0; v < LOW; v++) {
        for (var u = 0; u < LOW; u++) {
          if (u === 0 && v === 0) continue;
          var sum = 0;
          for (var y = 0; y < SIZE; y++) {
            var row = y * SIZE;
            var cy = cosY[v][y];
            for (var x = 0; x < SIZE; x++) {
              sum += gray[row + x] * cosX[u][x] * cy;
            }
          }
          coeffs.push(sum / 4);
        }
      }
      var sorted = coeffs.slice().sort(function (a, b) { return a - b; });
      var median = sorted[Math.floor(sorted.length / 2)];
      var bits = '';
      for (var c = 0; c < coeffs.length; c++) bits += coeffs[c] > median ? '1' : '0';
      var phash = '';
      for (var p = 0; p < bits.length; p += 4) {
        phash += parseInt(bits.substr(p, 4), 2).toString(16);
      }
      var top = Object.keys(buckets).sort(function (a, b) { return buckets[b] - buckets[a]; }).slice(0, 3);
      var palette = top.map(function (k) {
        var num = parseInt(k, 10);
        var rr = ((num >> 8) & 15) * 17;
        var gg = ((num >> 4) & 15) * 17;
        var bb = (num & 15) * 17;
        return '#' + ('0' + rr.toString(16)).slice(-2) + ('0' + gg.toString(16)).slice(-2) + ('0' + bb.toString(16)).slice(-2);
      });
      return Promise.all([
        toBlob(drawScaled(img, 400), 0.75),
        toBlob(drawScaled(img, 1600), 0.82)
      ]).then(function (blobs) {
        return {
          phash: phash,
          palette: palette,
          width: w,
          height: h,
          thumb: blobs[0],
          full: blobs[1]
        };
      });
    });
  }

  function hamming(a, b) {
    if (!a || !b || a.length !== b.length) return 64;
    var table = [0,1,1,2,1,2,2,3,1,2,2,3,2,3,3,4];
    var dist = 0;
    for (var i = 0; i < a.length; i++) {
      var x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
      dist += table[x];
    }
    return dist;
  }

  return { sha256: sha256, analyze: analyze, hamming: hamming, loadImage: loadImage };
})();
