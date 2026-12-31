var Rules = (function () {
  var COLORES = [
    { id: 'negro', nombre: 'Negro', hex: '#222222', neutro: true },
    { id: 'blanco', nombre: 'Blanco', hex: '#f5f5f5', neutro: true },
    { id: 'gris', nombre: 'Gris', hex: '#9ca3af', neutro: true },
    { id: 'beige', nombre: 'Beige', hex: '#d6c3a5', neutro: true },
    { id: 'marron', nombre: 'Marr\u00F3n', hex: '#7b4b2a', neutro: true },
    { id: 'azul', nombre: 'Azul', hex: '#2563eb', neutro: false },
    { id: 'azul_marino', nombre: 'Azul marino', hex: '#1e3a5f', neutro: true },
    { id: 'verde', nombre: 'Verde', hex: '#16a34a', neutro: false },
    { id: 'rojo', nombre: 'Rojo', hex: '#dc2626', neutro: false },
    { id: 'rosa', nombre: 'Rosa', hex: '#ec4899', neutro: false },
    { id: 'amarillo', nombre: 'Amarillo', hex: '#eab308', neutro: false },
    { id: 'morado', nombre: 'Morado', hex: '#8b5cf6', neutro: false },
    { id: 'naranja', nombre: 'Naranja', hex: '#f97316', neutro: false }
  ];

  var CATEGORIAS = [
    { id: 'superior', nombre: 'Superior', icono: '\u{1F455}' },
    { id: 'inferior', nombre: 'Inferior', icono: '\u{1F456}' },
    { id: 'vestido', nombre: 'Vestido', icono: '\u{1F457}' },
    { id: 'calzado', nombre: 'Calzado', icono: '\u{1F45F}' },
    { id: 'abrigo', nombre: 'Abrigo / capa', icono: '\u{1F9E5}' },
    { id: 'accesorio', nombre: 'Accesorio', icono: '\u{1F45D}' },
    { id: 'otro', nombre: 'Otro', icono: '\u2728' }
  ];

  var ESTAMPADOS = ['liso', 'rayas', 'cuadros', 'floral', 'geom\u00E9trico', 'logo', 'otro'];
  var TEJIDOS = ['algod\u00F3n', 'lino', 'lana', 'denim', 'seda', 'poli\u00E9ster', 'cuero', 'punto', 't\u00E9cnico', 'otro'];
  var CORTES = ['ajustado', 'recto', 'holgado', 'oversize', 'entallado', 'evas\u00E9'];
  var VOLUMENES = ['ligero', 'medio', 'voluminoso'];
  var ESTILOS = ['casual', 'smart casual', 'formal', 'deportivo', 'bohemio', 'minimalista', 'urbano', 'cl\u00E1sico'];
  var TEMPORADAS = ['primavera', 'verano', 'oto\u00F1o', 'invierno', 'todo el a\u00F1o'];
  var OCASIONES = ['diario', 'trabajo', 'formal', 'fin de semana', 'deporte', 'fiesta', 'viaje'];
  var PRIORIDADES = ['imprescindible', 'muy recomendable', 'interesante', 'tendencia'];
  var ESTADOS_WISH = ['pendiente', 'adquirida', 'descartada'];
  var FORMALIDADES = ['baja', 'media', 'alta'];
  var MODOS_ESTILISTA = ['favoritas', 'poco_usadas', 'sorpresa'];
  var FEEDBACK_VALUES = { me_encanta: 2, me_gusta: 1, no_me_convence: -1 };
  var OCASION_ESTILOS = {
    'diario': ['casual', 'minimalista', 'urbano', 'smart casual'],
    'trabajo': ['formal', 'cl\u00E1sico', 'smart casual', 'minimalista'],
    'formal': ['formal', 'cl\u00E1sico'],
    'fin de semana': ['casual', 'bohemio', 'urbano', 'deportivo'],
    'deporte': ['deportivo', 'casual'],
    'fiesta': ['urbano', 'bohemio', 'formal', 'cl\u00E1sico'],
    'viaje': ['casual', 'deportivo', 'minimalista', 'urbano']
  };
  var FORMALIDAD_ESTILOS = {
    'baja': { 'casual': 1.2, 'deportivo': 1.2, 'urbano': 0.8, 'bohemio': 0.8, 'minimalista': 0.3, 'smart casual': 0, 'formal': -1.2, 'cl\u00E1sico': -0.6 },
    'media': { 'smart casual': 1.2, 'minimalista': 0.8, 'casual': 0.6, 'cl\u00E1sico': 0.8, 'formal': 0.5, 'urbano': 0.2, 'bohemio': 0.2, 'deportivo': -0.8 },
    'alta': { 'formal': 1.4, 'cl\u00E1sico': 1.2, 'smart casual': 0.9, 'minimalista': 0.5, 'urbano': -0.3, 'casual': -0.8, 'bohemio': -0.4, 'deportivo': -1.4 }
  };

  function hexToRgb(hex) {
    if (!hex || typeof hex !== 'string') return null;
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var l = (max + min) / 2;
    var s = 0, h = 0;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return { h: h * 360, s: s, l: l };
  }

  function classifyColor(hex) {
    if (!hex) return null;
    var rgb = hexToRgb(hex);
    if (!rgb) return null;
    var best = null, bestDist = 999999;
    for (var i = 0; i < COLORES.length; i++) {
      var c = hexToRgb(COLORES[i].hex);
      var d = Math.pow(rgb.r - c.r, 2) + Math.pow(rgb.g - c.g, 2) + Math.pow(rgb.b - c.b, 2);
      if (d < bestDist) { bestDist = d; best = COLORES[i]; }
    }
    return best;
  }

  function colorRgb(c) {
    if (!c) return null;
    if (typeof c.r === 'number' && typeof c.g === 'number' && typeof c.b === 'number') {
      return { r: c.r, g: c.g, b: c.b };
    }
    return hexToRgb(c.hex);
  }

  function isNeutral(g) {
    var c = g.colorPrincipal;
    if (!c) return true;
    var rgb = colorRgb(c);
    if (c.neutro === true) return true;
    if (!rgb) return true;
    var hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    return hsl.s < 0.2 || hsl.l < 0.16 || hsl.l > 0.86;
  }

  function colorHue(g) {
    var c = g.colorPrincipal;
    if (!c || isNeutral(g)) return null;
    var rgb = colorRgb(c);
    if (!rgb) return null;
    return rgbToHsl(rgb.r, rgb.g, rgb.b).h;
  }

  function seasonsOf(g) {
    return Array.isArray(g.temporadas) && g.temporadas.length ? g.temporadas : ['todo el a\u00F1o'];
  }

  function seasonMatch(a, b) {
    var sa = seasonsOf(a), sb = seasonsOf(b);
    for (var i = 0; i < sa.length; i++) {
      if (sa[i] === 'todo el a\u00F1o' || sb.indexOf(sa[i]) !== -1) return true;
    }
    for (var j = 0; j < sb.length; j++) {
      if (sb[j] === 'todo el a\u00F1o') return true;
    }
    return false;
  }

  function weatherSeason(tempC) {
    if (tempC == null || isNaN(tempC)) return null;
    if (tempC < 10) return 'invierno';
    if (tempC < 17) return 'oto\u00F1o';
    if (tempC < 24) return 'primavera';
    return 'verano';
  }

  function needsCoat(tempC) {
    return tempC != null && !isNaN(tempC) && tempC < 17;
  }

  function computeFeedbackStats(state) {
    var stats = { color: {}, categoria: {}, corte: {}, tejido: {}, pair: {}, count: 0 };
    var feedback = state.outfitFeedback || [];
    var outfits = state.outfits || [];
    var garments = state.garments || [];
    function byId(id) {
      for (var i = 0; i < garments.length; i++) if (garments[i].id === id) return garments[i];
      return null;
    }
    function add(map, key, val) {
      if (!key) return;
      if (!map[key]) map[key] = { sum: 0, n: 0 };
      map[key].sum += val;
      map[key].n++;
    }
    for (var f = 0; f < feedback.length; f++) {
      var val = FEEDBACK_VALUES[feedback[f].valoracion];
      if (val == null) continue;
      stats.count++;
      var outfit = null;
      for (var o = 0; o < outfits.length; o++) if (outfits[o].id === feedback[f].outfit_id) { outfit = outfits[o]; break; }
      if (!outfit) continue;
      var items = (outfit.items || []).map(byId).filter(Boolean);
      for (var i = 0; i < items.length; i++) {
        var g = items[i];
        if (g.colorPrincipal) add(stats.color, g.colorPrincipal.id, val);
        add(stats.categoria, g.categoria, val);
        add(stats.corte, g.corte, val);
        add(stats.tejido, g.tejido, val);
        for (var j = i + 1; j < items.length; j++) {
          var key = [g.id, items[j].id].sort().join('|');
          add(stats.pair, key, val);
        }
      }
    }
    return stats;
  }

  function avg(map, key) {
    if (!map || !map[key] || !map[key].n) return 0;
    return map[key].sum / map[key].n;
  }

  function garmentPreference(g, prefs, stats) {
    prefs = prefs || {};
    var score = 0, reasons = [];
    var colorId = g.colorPrincipal ? g.colorPrincipal.id : null;
    var likes = prefs.likedColors || [], dislikes = prefs.dislikedColors || [];
    if (colorId && likes.indexOf(colorId) !== -1) { score += 1.5; reasons.push('Color favorito declarado'); }
    if (colorId && dislikes.indexOf(colorId) !== -1) { score -= 2.5; reasons.push('Color descartado en preferencias'); }
    var styleLikes = prefs.likedStyles || [], styleDislikes = prefs.dislikedStyles || [];
    var styles = g.estilos || [];
    for (var i = 0; i < styles.length; i++) {
      if (styleLikes.indexOf(styles[i]) !== -1) { score += 1; reasons.push('Estilo preferido'); break; }
    }
    for (var j = 0; j < styles.length; j++) {
      if (styleDislikes.indexOf(styles[j]) !== -1) { score -= 2; reasons.push('Estilo descartado'); break; }
    }
    if (g.favorito) { score += 0.5; }
    if (stats) {
      score += avg(stats.color, colorId) * 0.8;
      score += avg(stats.categoria, g.categoria) * 0.6;
      score += avg(stats.corte, g.corte) * 0.4;
      score += avg(stats.tejido, g.tejido) * 0.4;
    }
    return { score: score, reasons: reasons };
  }

  function isValidStructure(bySlot) {
    var hasDress = !!bySlot.vestido;
    var hasTop = !!bySlot.superior;
    var hasBottom = !!bySlot.inferior;
    var hasShoes = !!bySlot.calzado;
    if (hasDress && hasTop && hasBottom) return false;
    if (hasDress) return hasShoes;
    return hasTop && hasBottom && hasShoes;
  }

  function scoreOutfit(items, bySlot, state, options, stats, usage) {
    options = options || {};
    stats = stats || computeFeedbackStats(state);
    usage = usage || {};
    var score = 0, reasons = [];

    if (!isValidStructure(bySlot)) return { score: -999, reasons: [] };

    var allSeasonOk = true;
    for (var i = 0; i < items.length; i++) {
      if (options.temporada && !seasonsOf(items[i]).includes(options.temporada) && seasonsOf(items[i]).indexOf('todo el a\u00F1o') === -1) {
        allSeasonOk = false;
      }
      if (options.temporada && seasonMatch(items[i], { temporadas: [options.temporada] })) score += 1.2;
      var pref = garmentPreference(items[i], state.stylePreferences, stats);
      score += pref.score;
      for (var r = 0; r < pref.reasons.length; r++) {
        if (reasons.indexOf(pref.reasons[r]) === -1) reasons.push(pref.reasons[r]);
      }
    }
    if (!allSeasonOk) score -= 3;

    var neutrals = 0, accents = [], hues = [];
    for (var c = 0; c < items.length; c++) {
      if (isNeutral(items[c])) neutrals++;
      else {
        accents.push(items[c]);
        var hue = colorHue(items[c]);
        if (hue != null) hues.push(hue);
      }
    }
    if (accents.length <= 1 && neutrals >= 2) {
      score += 2.5;
      reasons.push('Armon\u00EDa: neutros + un acento');
    } else if (accents.length === 0) {
      score += 1.5;
      reasons.push('Armon\u00EDa monocroma neutra');
    } else if (accents.length === 2) {
      var diff = Math.abs(hues[0] - hues[1]);
      diff = Math.min(diff, 360 - diff);
      if (diff <= 45) { score += 2; reasons.push('Armon\u00EDa an\u00E1loga'); }
      else if (diff >= 140 && diff <= 220) { score += 1.5; reasons.push('Armon\u00EDa complementaria'); }
      else score -= 0.8;
    } else {
      score -= 2.5;
      reasons.push('Demasiados colores distintos');
    }

    var top = bySlot.superior, bottom = bySlot.inferior;
    if (top && bottom && top.volumen && bottom.volumen) {
      if (top.volumen !== bottom.volumen && top.volumen !== 'voluminoso' && bottom.volumen !== 'voluminoso') {
        score += 1.5;
        reasons.push('Contraste de vol\u00FAmenes');
      } else if (top.volumen === 'voluminoso' && bottom.volumen === 'voluminoso') {
        score -= 1.5;
        reasons.push('Volumen excesivo');
      }
    }

    if (options.ocasion) {
      var occStyles = OCASION_ESTILOS[options.ocasion];
      if (occStyles) {
        var occasionHits = 0;
        for (var o = 0; o < items.length; o++) {
          var styles = items[o].estilos || [];
          for (var oi = 0; oi < styles.length; oi++) {
            if (occStyles.indexOf(styles[oi]) !== -1) { occasionHits++; break; }
          }
        }
        if (occasionHits > 0) {
          score += 0.6 + 1.4 * (occasionHits / items.length);
          reasons.push('Coherente con ' + options.ocasion);
        }
      }
    }

    if (options.formalidad) {
      var fMap = FORMALIDAD_ESTILOS[options.formalidad];
      if (fMap) {
        var fScore = 0, fCount = 0;
        for (var fi = 0; fi < items.length; fi++) {
          var fStyles = items[fi].estilos || [];
          if (!fStyles.length) continue;
          var bestF = 0;
          for (var fj = 0; fj < fStyles.length; fj++) {
            var valF = fMap[fStyles[fj]];
            if (valF != null && (bestF === 0 || Math.abs(valF) > Math.abs(bestF))) bestF = valF;
          }
          fScore += bestF;
          fCount++;
        }
        if (fCount) {
          var fAvg = fScore / fCount;
          score += fAvg * 1.5;
          if (fAvg > 0.4) reasons.push('Adecuado a formalidad ' + options.formalidad);
        }
      }
    }

    if (options.mode === 'favoritas') {
      var favCount = 0;
      for (var fv = 0; fv < items.length; fv++) if (items[fv].favorito) favCount++;
      if (favCount) { score += favCount * 0.9; reasons.push('Incluye prendas favoritas'); }
    } else if (options.mode === 'poco_usadas') {
      var unusedCount = 0;
      for (var pu = 0; pu < items.length; pu++) if (!usage[items[pu].id]) unusedCount++;
      if (unusedCount) { score += unusedCount * 0.7; reasons.push('Aprovecha prendas poco usadas'); }
    }

    if (needsCoat(options.temp) && !bySlot.abrigo) score -= 1.5;
    if (!needsCoat(options.temp) && bySlot.abrigo && options.temp != null && options.temp > 22) score -= 1;

    var recentPenalty = 0;
    for (var u = 0; u < items.length; u++) {
      recentPenalty += Math.min(3, (usage[items[u].id] || 0) * 0.7);
    }
    if (recentPenalty > 0) score -= recentPenalty;

    for (var p = 0; p < items.length; p++) {
      for (var q = p + 1; q < items.length; q++) {
        var pk = [items[p].id, items[q].id].sort().join('|');
        var pv = avg(stats.pair, pk);
        if (pv !== 0) {
          score += pv * 0.9;
          if (pv > 0 && reasons.indexOf('Combinaci\u00F3n valorada positivamente') === -1) {
            reasons.push('Combinaci\u00F3n valorada positivamente');
          }
        }
      }
    }

    return { score: Math.round(score * 10) / 10, reasons: reasons };
  }

  function buildUsage(state) {
    var usage = {};
    var outfits = state.outfits || [];
    var cal = state.outfitCalendar || [];
    for (var i = 0; i < outfits.length; i++) {
      var items = outfits[i].items || [];
      for (var j = 0; j < items.length; j++) usage[items[j]] = (usage[items[j]] || 0) + 1;
    }
    var sorted = cal.slice().sort(function (a, b) { return (a.fecha || '').localeCompare(b.fecha || ''); });
    var recent = sorted.slice(-10);
    for (var k = 0; k < recent.length; k++) {
      var o = null;
      for (var m = 0; m < outfits.length; m++) if (outfits[m].id === recent[k].outfit_id) { o = outfits[m]; break; }
      if (o) {
        for (var n = 0; n < (o.items || []).length; n++) usage[o.items[n]] = (usage[o.items[n]] || 0) + 0.5;
      }
    }
    return usage;
  }

  function pickPool(garments, slot) {
    return garments.filter(function (g) { return g.categoria === slot; });
  }

  function generateOutfits(state, options, count) {
    count = count || 3;
    var garments = (state.garments || []).filter(function (g) {
      return ['superior', 'inferior', 'vestido', 'calzado', 'abrigo', 'accesorio'].indexOf(g.categoria) !== -1;
    });
    var tops = pickPool(garments, 'superior');
    var bottoms = pickPool(garments, 'inferior');
    var shoes = pickPool(garments, 'calzado');
    var dresses = pickPool(garments, 'vestido');
    var coats = pickPool(garments, 'abrigo');
    var accessories = pickPool(garments, 'accesorio');
    var stats = computeFeedbackStats(state);
    var usage = buildUsage(state);
    var combos = [];
    var maxCombos = 600;

    var baseGarment = null;
    if (options && options.baseGarmentId) {
      for (var bg = 0; bg < garments.length; bg++) {
        if (garments[bg].id === options.baseGarmentId) { baseGarment = garments[bg]; break; }
      }
      if (baseGarment) {
        var bcat = baseGarment.categoria;
        if (bcat === 'superior') tops = [baseGarment];
        else if (bcat === 'inferior') bottoms = [baseGarment];
        else if (bcat === 'vestido') dresses = [baseGarment];
        else if (bcat === 'calzado') shoes = [baseGarment];
        else if (bcat === 'abrigo') coats = [baseGarment];
        else if (bcat === 'accesorio') accessories = [baseGarment];
      }
    }
    if (shoes.length === 0 || ((tops.length === 0 || bottoms.length === 0) && dresses.length === 0)) {
      return {
        insufficient: true,
        message: baseGarment ? 'No hay suficientes prendas compatibles para combinar con ' + baseGarment.nombre + '.' : 'Necesitas al menos calzado y (superior + inferior) o un vestido con categor\u00EDa asignada.',
        outfits: []
      };
    }

    function addCombo(baseItems) {
      var bySlot = {};
      for (var i = 0; i < baseItems.length; i++) bySlot[baseItems[i].categoria] = baseItems[i];
      for (var c = 0; c < coats.length; c++) {
        var withCoat = baseItems.concat([coats[c]]);
        var coatSlot = Object.assign({}, bySlot, { abrigo: coats[c] });
        var sc = scoreOutfit(withCoat, coatSlot, state, options, stats, usage);
        combos.push({ items: withCoat, bySlot: coatSlot, score: sc.score, reasons: sc.reasons });
      }
      for (var a = 0; a < accessories.length; a++) {
        var withAcc = baseItems.concat([accessories[a]]);
        var accSlot = Object.assign({}, bySlot, { accesorio: accessories[a] });
        var sa = scoreOutfit(withAcc, accSlot, state, options, stats, usage);
        combos.push({ items: withAcc, bySlot: accSlot, score: sa.score, reasons: sa.reasons });
      }
      var s0 = scoreOutfit(baseItems, bySlot, state, options, stats, usage);
      combos.push({ items: baseItems, bySlot: bySlot, score: s0.score, reasons: s0.reasons });
    }

    for (var d = 0; d < dresses.length; d++) {
      for (var s = 0; s < shoes.length; s++) addCombo([dresses[d], shoes[s]]);
    }
    for (var t = 0; t < tops.length; t++) {
      for (var b = 0; b < bottoms.length; b++) {
        for (var sh = 0; sh < shoes.length; sh++) addCombo([tops[t], bottoms[b], shoes[sh]]);
      }
    }
    var surprise = options && options.mode === 'sorpresa';
    for (var ci = 0; ci < combos.length; ci++) {
      combos[ci]._sort = combos[ci].score + (surprise ? Math.random() * 3.5 : Math.random() * 0.2);
    }
    if (combos.length > maxCombos) {
      combos.sort(function (a, b) { return b._sort - a._sort; });
      combos = combos.slice(0, maxCombos);
    }
    combos.sort(function (a, b) { return b._sort - a._sort; });
    var exclude = {};
    if (options && Array.isArray(options.excludeKeys)) {
      for (var ex = 0; ex < options.excludeKeys.length; ex++) exclude[options.excludeKeys[ex]] = true;
    }
    var seen = {};
    var out = [];
    for (var k = 0; k < combos.length && out.length < count; k++) {
      if (combos[k].score < -100) continue;
      if (baseGarment) {
        var hasBase = false;
        for (var bi = 0; bi < combos[k].items.length; bi++) if (combos[k].items[bi].id === baseGarment.id) { hasBase = true; break; }
        if (!hasBase) continue;
      }
      var key = combos[k].items.map(function (g) { return g.id; }).sort().join('|');
      if (seen[key] || exclude[key]) continue;
      seen[key] = true;
      out.push({
        items: combos[k].items.map(function (g) { return g.id; }),
        score: combos[k].score,
        reasons: combos[k].reasons
      });
    }
    if (!out.length && baseGarment) {
      return { insufficient: true, message: 'No se han encontrado combinaciones completas con ' + baseGarment.nombre + '. Prueba a anadir prendas de otras categorias.', outfits: [] };
    }
    return { insufficient: false, outfits: out };
  }

  function countBy(arr, field) {
    var out = {};
    for (var i = 0; i < arr.length; i++) {
      var key = arr[i][field];
      if (Array.isArray(key)) {
        for (var j = 0; j < key.length; j++) out[key[j]] = (out[key[j]] || 0) + 1;
      } else if (key) out[key] = (out[key] || 0) + 1;
    }
    return out;
  }

  function buildDiagnosis(state) {
    var garments = state.garments || [];
    var outfits = state.outfits || [];
    var feedback = state.outfitFeedback || [];
    var usage = buildUsage(state);
    var counts = {
      categoria: countBy(garments, 'categoria'),
      color: countBy(garments.map(function (g) { return { color: g.colorPrincipal ? g.colorPrincipal.id : null }; }), 'color'),
      temporada: countBy(garments, 'temporadas'),
      tejido: countBy(garments, 'tejido'),
      estilo: countBy(garments, 'estilos')
    };
    var occasions = {};
    for (var o = 0; o < outfits.length; o++) {
      if (outfits[o].ocasion) occasions[outfits[o].ocasion] = (occasions[outfits[o].ocasion] || 0) + 1;
    }
    var orphans = garments.filter(function (g) { return !usage[g.id]; });
    var classified = garments.filter(function (g) { return !!g.categoria; });
    var findings = [];
    var fid = 1;
    function add(tipo, nivel, titulo, detalle, ids, oids) {
      findings.push({
        id: 'd' + (fid++), tipo: tipo, nivel: nivel, titulo: titulo, detalle: detalle,
        garment_ids: ids || [], outfit_ids: oids || [], descartado: false
      });
    }

    if (classified.length < 3) {
      add('datos', 'info', 'A\u00FAn hay pocos datos', 'Completa la ficha de tus prendas para obtener un diagn\u00F3stico \u00FAtil.', [], []);
    } else {
      var core = ['superior', 'inferior', 'calzado'];
      for (var c = 0; c < core.length; c++) {
        if (!counts.categoria[core[c]]) {
          add('carencia', 'alerta', 'Falta ' + core[c], 'No tienes ninguna prenda clasificada como ' + core[c] + '.', [], []);
        }
      }
      var seasons = ['primavera', 'verano', 'oto\u00F1o', 'invierno'];
      for (var s = 0; s < seasons.length; s++) {
        if (!counts.temporada[seasons[s]] && !counts.temporada['todo el a\u00F1o']) {
          add('temporada', 'alerta', 'Sin prendas para ' + seasons[s], 'Ninguna prenda declarada para ' + seasons[s] + '.', [], []);
        }
      }
      if (orphans.length) {
        add('uso', 'oportunidad', orphans.length + ' prendas sin usar', 'No aparecen en ning\u00FAn look guardado ni en la agenda.',
          orphans.slice(0, 12).map(function (g) { return g.id; }), []);
      }
      var colorKeys = Object.keys(counts.color);
      if (colorKeys.length && colorKeys.length < 3) {
        add('color', 'info', 'Paleta reducida', 'Solo ' + colorKeys.length + ' color(es) declarados en el armario.', [], []);
      }
      var neutros = 0;
      for (var g2 = 0; g2 < classified.length; g2++) if (isNeutral(classified[g2])) neutros++;
      if (classified.length >= 8 && neutros / classified.length > 0.85) {
        add('color', 'info', 'Armario muy neutro', (Math.round(neutros / classified.length * 100)) + '% de prendas son neutras; un acento ampliar\u00EDa combinaciones.', [], []);
      }
      if (outfits.length === 0) {
        add('habitos', 'info', 'Sin looks guardados', 'Guarda looks para analizar tus h\u00E1bitos y oportunidades reales.', [], []);
      } else {
        var mainSlots = 0;
        for (var u = 0; u < outfits.length; u++) if ((outfits[u].items || []).length >= 3) mainSlots++;
        if (mainSlots / outfits.length < 0.5) {
          add('habitos', 'info', 'Looks incompletos', 'M\u00E1s de la mitad de tus looks tienen menos de 3 prendas.', [], outfits.slice(0, 8).map(function (x) { return x.id; }));
        }
      }
      if (feedback.length === 0) {
        add('feedback', 'info', 'Sin valoraciones', 'Valora tus looks para que el motor ajuste colores y combinaciones.', [], []);
      }
      var usedPairs = {};
      for (var oi = 0; oi < outfits.length; oi++) {
        var its = outfits[oi].items || [];
        for (var pi = 0; pi < its.length; pi++) {
          for (var pj = pi + 1; pj < its.length; pj++) usedPairs[[its[pi], its[pj]].sort().join('|')] = true;
        }
      }
      var unusedPairs = [];
      var pairPool = classified.filter(function (g) { return ['superior', 'inferior', 'calzado', 'vestido', 'abrigo'].indexOf(g.categoria) !== -1; });
      for (var a = 0; a < pairPool.length && unusedPairs.length < 3; a++) {
        for (var b = a + 1; b < pairPool.length && unusedPairs.length < 3; b++) {
          var x = pairPool[a], y = pairPool[b];
          if (x.categoria === y.categoria) continue;
          if (!seasonMatch(x, y)) continue;
          var pk = [x.id, y.id].sort().join('|');
          if (usedPairs[pk]) continue;
          var nx = isNeutral(x), ny = isNeutral(y);
          if ((nx && !ny) || (!nx && ny) || (nx && ny)) {
            unusedPairs.push({ ids: [x.id, y.id], label: x.nombre + ' + ' + y.nombre });
          }
        }
      }
      for (var up = 0; up < unusedPairs.length; up++) {
        add('oportunidad', 'oportunidad', 'Combinaci\u00F3n sin probar', unusedPairs[up].label + ': compatible por temporada y color, a\u00FAn no usada junta.', unusedPairs[up].ids, []);
      }
    }
    return {
      fecha: new Date().toISOString(),
      totalPrendas: garments.length,
      clasificadas: classified.length,
      totalLooks: outfits.length,
      totalValoraciones: feedback.length,
      prendasSinUsar: orphans.length,
      counts: counts,
      occasions: occasions,
      findings: findings,
      aviso: 'Diagn\u00F3stico basado en reglas y tus datos reales, sin IA.'
    };
  }

  function buildGaps(state, diagnosis) {
    diagnosis = diagnosis || buildDiagnosis(state);
    var wishlist = state.wishlist || [];
    var counts = diagnosis.counts;
    var recommendations = [];
    function already(key) {
      for (var i = 0; i < wishlist.length; i++) {
        if (wishlist[i].estado !== 'descartada' && wishlist[i].clave === key) return true;
      }
      return false;
    }
    function add(key, descripcion, categoria, prioridad, justificacion, ids) {
      if (already(key)) return;
      recommendations.push({
        clave: key, descripcion: descripcion, categoria: categoria,
        prioridad: prioridad, justificacion: justificacion,
        garment_ids: ids || [], estado: 'pendiente', origen: 'reglas',
        created_at: new Date().toISOString()
      });
    }
    var core = [
      { cat: 'superior', label: 'superior vers\u00E1til en color neutro' },
      { cat: 'inferior', label: 'inferior vers\u00E1til que combine con tus superiores' },
      { cat: 'calzado', label: 'par de calzado neutro' }
    ];
    for (var i = 0; i < core.length; i++) {
      if (!counts.categoria[core[i].cat]) {
        add('core_' + core[i].cat, 'A\u00F1adir ' + core[i].label, core[i].cat, 'imprescindible',
          'No hay ninguna prenda de esta categor\u00EDa en el armario.', []);
      }
    }
    var seasons = ['invierno', 'oto\u00F1o', 'primavera', 'verano'];
    for (var s = 0; s < seasons.length; s++) {
      if (!counts.temporada[seasons[s]] && !counts.temporada['todo el a\u00F1o']) {
        add('season_' + seasons[s], 'Prenda b\u00E1sica para ' + seasons[s], 'superior', 'muy recomendable',
          'Sin cobertura declarada para ' + seasons[s] + '.', []);
      }
    }
    var colorKeys = Object.keys(counts.color);
    if (diagnosis.clasificadas >= 8 && colorKeys.length < 3) {
      add('color_accent', 'Prenda de acento en un color que te guste', 'accesorio', 'interesante',
        'Tu armario tiene poca variedad de colores declarados.', []);
    }
    var occ = ['trabajo', 'formal', 'deporte'];
    for (var o = 0; o < occ.length; o++) {
      if (!diagnosis.occasions[occ[o]] && state.stylePreferences && (state.stylePreferences.likedStyles || []).length) {
        add('occ_' + occ[o], 'Prenda que permita un look de ' + occ[o], 'superior', 'interesante',
          'A\u00FAn no tienes looks guardados para ' + occ[o] + '.', []);
      }
    }
    return { recommendations: recommendations, opportunities: diagnosis.findings.filter(function (f) { return f.tipo === 'oportunidad'; }) };
  }

  return {
    COLORES: COLORES, CATEGORIAS: CATEGORIAS, ESTAMPADOS: ESTAMPADOS, TEJIDOS: TEJIDOS,
    CORTES: CORTES, VOLUMENES: VOLUMENES, ESTILOS: ESTILOS, TEMPORADAS: TEMPORADAS,
    OCASIONES: OCASIONES, PRIORIDADES: PRIORIDADES, ESTADOS_WISH: ESTADOS_WISH,
    FORMALIDADES: FORMALIDADES, MODOS_ESTILISTA: MODOS_ESTILISTA,
    FEEDBACK_VALUES: FEEDBACK_VALUES,
    hexToRgb: hexToRgb, rgbToHsl: rgbToHsl, classifyColor: classifyColor, colorRgb: colorRgb,
    isNeutral: isNeutral, seasonMatch: seasonMatch, weatherSeason: weatherSeason,
    needsCoat: needsCoat, computeFeedbackStats: computeFeedbackStats,
    garmentPreference: garmentPreference, scoreOutfit: scoreOutfit,
    generateOutfits: generateOutfits, buildDiagnosis: buildDiagnosis, buildGaps: buildGaps
  };
})();
