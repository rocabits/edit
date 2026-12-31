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
    var prefs = state.stylePreferences || {};
    var usage = buildUsage(state);
    var stats = computeFeedbackStats(state);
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
    var neutralCount = 0;
    var strengths = [];
    function add(tipo, nivel, titulo, detalle, ids, oids, key) {
      findings.push({
        id: 'd_' + (key || (tipo + '_' + (findings.length + 1))),
        tipo: tipo, nivel: nivel, titulo: titulo, detalle: detalle,
        garment_ids: ids || [], outfit_ids: oids || [], descartado: false
      });
    }
    function addStrength(titulo, detalle) {
      strengths.push({ titulo: titulo, detalle: detalle });
    }

    if (classified.length < 3) {
      add('datos', 'info', 'Aún hay pocos datos', 'Completa la ficha de tus prendas para obtener un diagnóstico útil.', [], [], 'pocos_datos');
      addStrength('Primer paso', 'Clasifica al menos 3 prendas para empezar a obtener conclusiones fiables.');
    } else {
      var core = ['superior', 'inferior', 'calzado'];
      for (var c = 0; c < core.length; c++) {
        if (!counts.categoria[core[c]]) {
          add('carencia', 'alerta', 'Falta ' + core[c], 'No tienes ninguna prenda clasificada como ' + core[c] + '.', [], [], 'falta_' + core[c]);
        }
      }
      var seasons = ['primavera', 'verano', 'otoño', 'invierno'];
      var coveredSeasons = 0;
      for (var s = 0; s < seasons.length; s++) {
        if (!counts.temporada[seasons[s]] && !counts.temporada['todo el año']) {
          add('temporada', 'alerta', 'Sin prendas para ' + seasons[s], 'Ninguna prenda declarada para ' + seasons[s] + '.', [], [], 'temporada_' + seasons[s]);
        } else {
          coveredSeasons++;
        }
      }
      if (orphans.length) {
        add('uso', 'oportunidad', orphans.length + ' prendas sin usar', 'No aparecen en ningún look guardado ni en la agenda.', orphans.slice(0, 12).map(function (g) { return g.id; }), [], 'prendas_sin_usar');
      }
      var colorKeys = Object.keys(counts.color);
      if (colorKeys.length && colorKeys.length < 3) {
        add('color', 'info', 'Paleta reducida', 'Solo ' + colorKeys.length + ' color(es) declarados en el armario.', [], [], 'paleta_reducida');
      }
      for (var g2 = 0; g2 < classified.length; g2++) if (isNeutral(classified[g2])) neutralCount++;
      if (classified.length >= 8 && neutralCount / classified.length > 0.85) {
        add('color', 'info', 'Armario muy neutro', Math.round(neutralCount / classified.length * 100) + '% de prendas son neutras; un acento ampliaría combinaciones.', [], [], 'armario_neutro');
      }
      if (outfits.length === 0) {
        add('habitos', 'info', 'Sin looks guardados', 'Guarda looks para analizar tus hábitos y oportunidades reales.', [], [], 'sin_looks');
      } else {
        var mainSlots = 0;
        for (var u = 0; u < outfits.length; u++) if ((outfits[u].items || []).length >= 3) mainSlots++;
        if (mainSlots / outfits.length < 0.5) {
          add('habitos', 'info', 'Looks incompletos', 'Más de la mitad de tus looks tienen menos de 3 prendas.', [], outfits.slice(0, 8).map(function (x) { return x.id; }), 'looks_incompletos');
        }
      }
      if (feedback.length === 0) {
        add('feedback', 'info', 'Sin valoraciones', 'Valora tus looks para que el motor ajuste colores y combinaciones.', [], [], 'sin_valoraciones');
      }

      var topCount = counts.categoria.superior || 0;
      var bottomCount = counts.categoria.inferior || 0;
      var shoeCount = counts.categoria.calzado || 0;
      if (topCount >= 5 && bottomCount >= 1 && topCount >= bottomCount * 3) {
        add('equilibrio', 'info', 'Muchas partes superiores para pocos inferiores', 'Tienes ' + topCount + ' superiores y solo ' + bottomCount + ' inferiores; algunos superiores pueden quedarse sin pareja.', [], [], 'ratio_superior_inferior');
      } else if (bottomCount >= 5 && topCount >= 1 && bottomCount >= topCount * 3) {
        add('equilibrio', 'info', 'Muchos inferiores para pocos superiores', 'Tienes ' + bottomCount + ' inferiores y solo ' + topCount + ' superiores; algunos inferiores pueden quedarse sin pareja.', [], [], 'ratio_inferior_superior');
      }
      if (shoeCount === 1 && classified.length >= 6) {
        add('equilibrio', 'info', 'Un único par de calzado', 'Todas tus combinaciones dependen del mismo calzado; añadir otro par multiplicaría tus opciones reales.', [], [], 'poco_calzado');
      }

      var groups = {};
      for (var dg = 0; dg < classified.length; dg++) {
        var dgar = classified[dg];
        var dkey = (dgar.categoria || '') + '|' + (dgar.colorPrincipal ? dgar.colorPrincipal.id : 'sin_color');
        if (!groups[dkey]) groups[dkey] = [];
        groups[dkey].push(dgar);
      }
      var dupIds = [];
      Object.keys(groups).forEach(function (k) {
        if (groups[k].length >= 3) groups[k].slice(0, 4).forEach(function (g) { dupIds.push(g.id); });
      });
      if (dupIds.length) {
        add('variedad', 'info', 'Prendas muy similares', 'Hay grupos de 3 o más prendas de la misma categoría y color. Revisa si aportan funciones distintas (tejido, corte, formalidad) o si son redundantes.', dupIds.slice(0, 8), [], 'prendas_similares');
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
        var pairKey = 'combo_' + unusedPairs[up].ids.slice().sort().join('_');
        add('oportunidad', 'oportunidad', 'Combinación sin probar', unusedPairs[up].label + ': compatible por temporada y color, aún no usada junta.', unusedPairs[up].ids, [], pairKey);
      }

      if (['superior', 'inferior', 'calzado'].every(function (k) { return !!counts.categoria[k]; })) {
        addStrength('Estructura base completa', 'Tienes superiores, inferiores y calzado para construir looks completos.');
      }
      if (counts.categoria.abrigo) {
        addStrength('Capas exteriores', 'Tu armario incluye ' + counts.categoria.abrigo + ' prenda(s) de abrigo o chaqueta para completar capas.');
      }
      if (colorKeys.length >= 4) {
        addStrength('Variedad cromática', 'Hay ' + colorKeys.length + ' colores distintos declarados; combina neutros con acentos.');
      }
      if (neutralCount > 0 && classified.length && neutralCount / classified.length >= 0.3 && neutralCount / classified.length <= 0.8) {
        addStrength('Base neutra combinable', Math.round(neutralCount / classified.length * 100) + '% de prendas neutras, una proporción versátil.');
      }
      if (coveredSeasons === 4) {
        addStrength('Cobertura de temporadas', 'Hay prendas declaradas para las cuatro estaciones o para todo el año.');
      }
      if (Object.keys(counts.tejido).length >= 3) {
        addStrength('Variedad de tejidos', 'Se han declarado ' + Object.keys(counts.tejido).length + ' tejidos distintos.');
      }
      if (outfits.length) {
        var topOcc = Object.keys(occasions).sort(function (a, b) { return occasions[b] - occasions[a]; })[0];
        addStrength('Hábitos registrados', outfits.length + ' look(s) guardado(s)' + (topOcc ? ', con predominio de ' + topOcc : '') + '.');
      }
      var positiveFeedback = feedback.filter(function (f) { return (FEEDBACK_VALUES[f.valoracion] || 0) > 0; }).length;
      if (positiveFeedback) {
        addStrength('Valoraciones positivas', positiveFeedback + ' de ' + feedback.length + ' valoraciones son positivas.');
      }
      if (classified.length && orphans.length / classified.length <= 0.3) {
        addStrength('Buen aprovechamiento', 'La mayoría de tus prendas clasificadas aparecen en algún look o en la agenda.');
      }
      var topUsed = Object.keys(usage).sort(function (a, b) { return usage[b] - usage[a]; })[0];
      if (topUsed) {
        for (var tg = 0; tg < garments.length; tg++) {
          if (garments[tg].id === topUsed) {
            addStrength('Prenda clave', garments[tg].nombre + ' es la prenda que más aparece en tus combinaciones y la agenda.');
            break;
          }
        }
      }
    }
    var dressCount = counts.categoria.vestido || 0;
    var coatCount = counts.categoria.abrigo || 0;
    var topC = counts.categoria.superior || 0;
    var bottomC = counts.categoria.inferior || 0;
    var shoeC = counts.categoria.calzado || 0;
    var theoreticalCombinations = 0;
    if (shoeC > 0) {
      var layerFactor = 1 + Math.min(2, coatCount);
      theoreticalCombinations = (topC * bottomC + dressCount) * shoeC * layerFactor;
    }

    var underused = [];
    var lowUse = classified.filter(function (g) { return (usage[g.id] || 0) > 0 && (usage[g.id] || 0) <= 1; })
      .sort(function (a, b) { return (usage[a.id] || 0) - (usage[b.id] || 0); });
    var candidates = orphans.concat(lowUse);
    for (var uu = 0; uu < candidates.length && underused.length < 6; uu++) {
      var ug = candidates[uu];
      var partners = [];
      for (var pp = 0; pp < classified.length; pp++) {
        var pg = classified[pp];
        if (pg.id === ug.id || pg.categoria === ug.categoria) continue;
        if (!seasonMatch(ug, pg)) continue;
        var un = isNeutral(ug), pn = isNeutral(pg);
        if (un || pn) partners.push({ id: pg.id, nombre: pg.nombre, categoria: pg.categoria });
      }
      var useCount = usage[ug.id] || 0;
      var prefInfo = garmentPreference(ug, prefs, stats);
      var reason = '';
      if (prefInfo.score < -1) reason = 'Choca con tus preferencias declaradas o valoraciones; valora si merece la pena conservarla.';
      else if (!partners.length) reason = 'No se han encontrado parejas compatibles por color y temporada.';
      else if (useCount === 0) reason = 'Aún no forma parte de ningún look guardado ni de la agenda.';
      else reason = 'Se usa poco en tus looks y en la agenda.';
      underused.push({
        garment_id: ug.id, nombre: ug.nombre, categoria: ug.categoria,
        usage: useCount, reason: reason,
        partners: partners.slice(0, 4), total_partners: partners.length
      });
    }

    var resumen;
    if (classified.length < 3) {
      resumen = 'Aún no hay suficientes prendas clasificadas para un diagnóstico fiable. Clasifica tus prendas y añade looks para empezar.';
    } else {
      resumen = 'Tu armario tiene ' + classified.length + ' prenda(s) clasificada(s), ' + outfits.length + ' look(s) guardado(s) y ' + orphans.length + ' prenda(s) sin usar. ' +
        (strengths.length ? 'Destaca: ' + strengths.slice(0, 2).map(function (s) { return s.titulo.toLowerCase(); }).join(' y ') + '.' : '');
    }

    var plan = [];
    if (classified.length < 3) {
      plan.push({ tipo: 'datos', titulo: 'Completa tu armario', detalle: 'Clasifica al menos 3 prendas (categoría, color y temporada) y guarda un par de looks para obtener un diagnóstico fiable.' });
    } else {
      for (var pl = 0; pl < Math.min(3, underused.length); pl++) {
        var uPlan = underused[pl];
        if (uPlan.reason && uPlan.reason.indexOf('Choca con tus preferencias') === 0) {
          plan.push({ tipo: 'sin_comprar', titulo: 'Decide si conservar ' + uPlan.nombre, detalle: uPlan.reason, garment_id: uPlan.garment_id });
          continue;
        }
        var partnerText = uPlan.partners.length ? ' Combínala con ' + uPlan.partners.slice(0, 2).map(function (p) { return p.nombre; }).join(' o ') + '.' : ' Revisa su categoría o etiquetas para encontrar pareja.';
        plan.push({ tipo: 'sin_comprar', titulo: 'Pon en uso ' + uPlan.nombre, detalle: 'Aparece en pocos looks o en ninguno.' + partnerText, garment_id: uPlan.garment_id });
      }
      var opps = findings.filter(function (f) { return f.tipo === 'oportunidad' && f.id.indexOf('d_combo_') === 0; });
      for (var po = 0; po < Math.min(2, opps.length); po++) {
        plan.push({ tipo: 'sin_comprar', titulo: 'Prueba ' + opps[po].titulo.toLowerCase(), detalle: opps[po].detalle, garment_ids: opps[po].garment_ids });
      }
      if (!orphans.length && outfits.length === 0) {
        plan.push({ tipo: 'sin_comprar', titulo: 'Guarda tu primer look', detalle: 'Crea un look con prendas que ya tienes para empezar a registrar tus hábitos y valoraciones.' });
      }
      if (!plan.length) {
        plan.push({ tipo: 'sin_comprar', titulo: 'Amplía tus combinaciones', detalle: 'Tu armario ya se está usando bien; prueba el estilista para generar alternativas sin comprar.' });
      }
    }

    return {
      fecha: new Date().toISOString(),
      totalPrendas: garments.length,
      clasificadas: classified.length,
      totalLooks: outfits.length,
      totalValoraciones: feedback.length,
      prendasSinUsar: orphans.length,
      potentialCombinations: theoreticalCombinations,
      counts: counts,
      occasions: occasions,
      findings: findings,
      fortalezas: strengths,
      underused: underused,
      plan: plan,
      resumen: resumen,
      aviso: 'Diagnóstico basado en reglas y tus datos reales, sin IA.'
    };
  }

  function buildGaps(state, diagnosis) {
    diagnosis = diagnosis || buildDiagnosis(state);
    var wishlist = state.wishlist || [];
    var garments = state.garments || [];
    var prefs = state.stylePreferences || {};
    var counts = diagnosis.counts || {};
    var catCounts = counts.categoria || {};
    var classified = garments.filter(function (g) { return !!g.categoria; });
    var recommendations = [];
    var discardedCats = {};
    for (var dw = 0; dw < wishlist.length; dw++) {
      if (wishlist[dw].estado === 'descartada' && wishlist[dw].categoria) {
        discardedCats[wishlist[dw].categoria] = (discardedCats[wishlist[dw].categoria] || 0) + 1;
      }
    }
    function already(key) {
      for (var i = 0; i < wishlist.length; i++) {
        if (wishlist[i].clave === key) return true;
      }
      return false;
    }
    function nameList(ids, max) {
      var names = [];
      for (var i = 0; i < (ids || []).length && names.length < (max || 4); i++) {
        for (var j = 0; j < garments.length; j++) {
          if (garments[j].id === ids[i]) { names.push(garments[j].nombre); break; }
        }
      }
      return names.join(', ');
    }
    function add(key, descripcion, categoria, prioridad, justificacion, ids, extra) {
      if (already(key)) return;
      extra = extra || {};
      if (prioridad !== 'imprescindible' && (discardedCats[categoria] || 0) >= 2) return;
      recommendations.push({
        clave: key, descripcion: descripcion, categoria: categoria,
        prioridad: prioridad, justificacion: justificacion,
        garment_ids: ids || [], estado: 'pendiente', origen: 'reglas',
        tipo: extra.tipo || 'funcional',
        combinaciones_estimadas: extra.combinaciones_estimadas || 0,
        ejemplos: extra.ejemplos || [],
        created_at: new Date().toISOString()
      });
    }

    var tops = garments.filter(function (g) { return g.categoria === 'superior'; });
    var bottoms = garments.filter(function (g) { return g.categoria === 'inferior'; });
    var shoes = garments.filter(function (g) { return g.categoria === 'calzado'; });
    var coats = garments.filter(function (g) { return g.categoria === 'abrigo'; });

    if (!catCounts.superior) {
      var cSup = bottoms.concat(shoes).slice(0, 6).map(function (g) { return g.id; });
      add('core_superior', 'Añadir una camisa o jersey versátil en color neutro', 'superior', 'imprescindible',
        'No hay prendas superiores clasificadas.' + (cSup.length ? ' Permitiría combinar ' + nameList(cSup, 4) + '.' : ''),
        cSup, { tipo: 'funcional', combinaciones_estimadas: bottoms.length * shoes.length });
    }
    if (!catCounts.inferior) {
      var cInf = tops.concat(shoes).slice(0, 6).map(function (g) { return g.id; });
      add('core_inferior', 'Añadir un pantalón o falda versátil en color neutro que combine con tus superiores', 'inferior', 'imprescindible',
        'No hay prendas inferiores clasificadas.' + (cInf.length ? ' Combinaría con ' + nameList(cInf, 4) + '.' : ''),
        cInf, { tipo: 'funcional', combinaciones_estimadas: tops.length * shoes.length });
    }
    if (!catCounts.calzado) {
      var cSho = tops.concat(bottoms).slice(0, 6).map(function (g) { return g.id; });
      add('core_calzado', 'Añadir un par de calzado neutro', 'calzado', 'imprescindible',
        'No hay calzado clasificado, así que no se pueden cerrar looks completos.' + (cSho.length ? ' Combina con ' + nameList(cSho, 4) + '.' : ''),
        cSho, { tipo: 'funcional', combinaciones_estimadas: tops.length * bottoms.length });
    }

    if (tops.length >= bottoms.length * 2 && bottoms.length >= 1) {
      var topIds = tops.slice(0, 6).map(function (g) { return g.id; });
      add('ratio_inferior', 'Añadir un pantalón o falda neutro que combine con tus superiores', 'inferior', 'muy recomendable',
        'Tienes ' + tops.length + ' prendas superiores y solo ' + bottoms.length + ' inferiores. Un inferior versátil combinaría con ' + nameList(topIds, 4) + ' entre otras.',
        topIds, { tipo: 'funcional', combinaciones_estimadas: tops.length });
    } else if (bottoms.length >= tops.length * 2 && tops.length >= 1) {
      var bottomIds = bottoms.slice(0, 6).map(function (g) { return g.id; });
      add('ratio_superior', 'Añadir una camisa o jersey versátil que combine con tus inferiores', 'superior', 'muy recomendable',
        'Tienes ' + bottoms.length + ' prendas inferiores y solo ' + tops.length + ' superiores. Un superior versátil combinaría con ' + nameList(bottomIds, 4) + ' entre otras.',
        bottomIds, { tipo: 'funcional', combinaciones_estimadas: bottoms.length });
    }

    if (!coats.length && classified.length >= 3) {
      var outerIds = classified.filter(function (g) { return ['superior', 'inferior', 'vestido'].indexOf(g.categoria) !== -1; }).slice(0, 6).map(function (g) { return g.id; });
      if (outerIds.length) {
        add('capa_exterior', 'Añadir una chaqueta o capa intermedia en tono neutro', 'abrigo', 'muy recomendable',
          'No tienes capas exteriores. Una chaqueta versátil aportaría una capa intermedia y combinaría con ' + nameList(outerIds, 4) + '.',
          outerIds, { tipo: 'estilistica', combinaciones_estimadas: outerIds.length });
      }
    }

    var seasons = ['primavera', 'verano', 'otoño', 'invierno'];
    for (var s = 0; s < seasons.length; s++) {
      if (!counts.temporada[seasons[s]] && !counts.temporada['todo el año']) {
        var sIds = classified.filter(function (g) { return isNeutral(g); }).slice(0, 5).map(function (g) { return g.id; });
        add('season_' + seasons[s], 'Prenda básica para ' + seasons[s], 'superior', 'muy recomendable',
          'Sin cobertura declarada para ' + seasons[s] + '.' + (sIds.length ? ' Encajaría con tus neutros ' + nameList(sIds, 3) + '.' : ''),
          sIds, { tipo: 'funcional', combinaciones_estimadas: sIds.length });
      }
    }

    var colorKeys = Object.keys(counts.color || {});
    var nonNeutral = colorKeys.filter(function (id) {
      var c = COLORES.filter(function (x) { return x.id === id; })[0];
      return c && !c.neutro;
    });
    if (diagnosis.clasificadas >= 5 && nonNeutral.length === 0) {
      var dislikedC = prefs.dislikedColors || [];
      var likedC = prefs.likedColors || [];
      var chosen = null;
      for (var lc = 0; lc < likedC.length && !chosen; lc++) {
        if (colorKeys.indexOf(likedC[lc]) === -1 && dislikedC.indexOf(likedC[lc]) === -1) {
          chosen = COLORES.filter(function (x) { return x.id === likedC[lc]; })[0] || null;
        }
      }
      if (!chosen) {
        chosen = COLORES.filter(function (x) { return !x.neutro && colorKeys.indexOf(x.id) === -1 && dislikedC.indexOf(x.id) === -1; })[0] || null;
      }
      if (chosen) {
        var neutralIds = classified.filter(function (g) { return isNeutral(g); }).slice(0, 5).map(function (g) { return g.id; });
        add('color_acento_' + chosen.id, 'Añadir una prenda de acento en tono ' + chosen.nombre, 'superior', 'interesante',
          'Tu armario usa solo colores neutros o casi. Un acento en ' + chosen.nombre + ' combinaría con ' + (nameList(neutralIds, 3) || 'tus prendas neutras') + ' y ampliaría las combinaciones.',
          neutralIds, { tipo: 'estilistica', combinaciones_estimadas: neutralIds.length });
      }
    }

    var occDefs = [
      { id: 'trabajo', styles: ['formal', 'clásico', 'smart casual', 'minimalista'], categoria: 'abrigo', desc: 'Añadir una chaqueta o blazer que permita completar looks de trabajo' },
      { id: 'formal', styles: ['formal', 'clásico'], categoria: 'calzado', desc: 'Añadir un calzado que permita looks formales' },
      { id: 'deporte', styles: ['deportivo', 'casual'], categoria: 'calzado', desc: 'Añadir calzado deportivo para looks de deporte' },
      { id: 'fiesta', styles: ['urbano', 'bohemio', 'formal', 'clásico'], categoria: 'vestido', desc: 'Añadir una prenda que permita looks de fiesta' },
      { id: 'viaje', styles: ['casual', 'deportivo', 'minimalista', 'urbano'], categoria: 'superior', desc: 'Añadir una prenda versátil para looks de viaje' }
    ];
    var occAdded = 0;
    for (var od = 0; od < occDefs.length && occAdded < 2; od++) {
      var def = occDefs[od];
      if (diagnosis.occasions && diagnosis.occasions[def.id]) continue;
      var hasStyles = classified.some(function (g) {
        return (g.estilos || []).some(function (st) { return def.styles.indexOf(st) !== -1; });
      });
      var liked = (prefs.likedStyles || []).some(function (st) { return def.styles.indexOf(st) !== -1; });
      if (!hasStyles && !liked) continue;
      var occIds = classified.filter(function (g) {
        return (g.estilos || []).some(function (st) { return def.styles.indexOf(st) !== -1; });
      }).slice(0, 5).map(function (g) { return g.id; });
      add('occ_' + def.id, def.desc, def.categoria, 'interesante',
        'Aún no tienes looks guardados para ' + def.id + '.' + (occIds.length ? ' Encajaría con ' + nameList(occIds, 3) + '.' : ''),
        occIds, { tipo: 'estilistica', combinaciones_estimadas: occIds.length });
      occAdded++;
    }

    var trendsUsed = 0;
    (state.tendencias || []).forEach(function (t) {
      if (trendsUsed >= 2) return;
      var text = ((t.titulo || '') + ' ' + (t.notas || '')).toLowerCase();
      var dislikedColors = prefs.dislikedColors || [];
      var matchedColor = null;
      for (var ci = 0; ci < COLORES.length && !matchedColor; ci++) {
        var col = COLORES[ci];
        if (dislikedColors.indexOf(col.id) !== -1) continue;
        if ((counts.color || {})[col.id]) continue;
        if (text.indexOf(col.nombre.toLowerCase()) !== -1) matchedColor = col;
      }
      if (matchedColor) {
        var tIds = classified.filter(function (g) { return matchedColor.neutro ? true : isNeutral(g); }).slice(0, 5).map(function (g) { return g.id; });
        add('trend_' + t.id + '_' + matchedColor.id, 'Añadir una prenda en tono ' + matchedColor.nombre + ' inspirada en «' + t.titulo + '»', matchedColor.neutro ? 'superior' : 'accesorio', 'tendencia',
          'Referencia de tendencia (' + (t.medio || 'sin medio') + (t.fecha ? ', ' + t.fecha : '') + '): propone el tono ' + matchedColor.nombre + ', que aún no está en tu armario.' + (tIds.length ? ' Combinaría con ' + nameList(tIds, 3) + '.' : ''),
          tIds, { tipo: 'tendencia', combinaciones_estimadas: tIds.length });
        trendsUsed++;
        return;
      }
      var dislikedStyles = prefs.dislikedStyles || [];
      var matchedStyle = null;
      for (var si = 0; si < ESTILOS.length && !matchedStyle; si++) {
        var sty = ESTILOS[si];
        if (dislikedStyles.indexOf(sty) !== -1) continue;
        if ((counts.estilo || {})[sty]) continue;
        if (text.indexOf(sty) !== -1) matchedStyle = sty;
      }
      if (matchedStyle) {
        add('trendstyle_' + t.id + '_' + matchedStyle, 'Añadir una prenda de estilo ' + matchedStyle + ' inspirada en «' + t.titulo + '»', 'superior', 'tendencia',
          'Referencia de tendencia (' + (t.medio || 'sin medio') + (t.fecha ? ', ' + t.fecha : '') + '): el estilo ' + matchedStyle + ' todavía no está representado en tu armario.',
          [], { tipo: 'tendencia', combinaciones_estimadas: 0 });
        trendsUsed++;
      }
    });

    return {
      recommendations: recommendations,
      opportunities: diagnosis.findings.filter(function (f) { return f.tipo === 'oportunidad'; }),
      underused: diagnosis.underused || []
    };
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
