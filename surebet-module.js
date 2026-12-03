(() => {
  'use strict';

  const DISPLAY_LIMIT = 10;
  const calculatorStates = new Map();
  const calculatorExpanded = new Map();
  let currentOpportunities = [];
  const DATA_URL = 'surebet-data.json';
  const $ = id => document.getElementById(id);
  const BOOKMAKER_URLS = Object.freeze({
    jokerbet: 'https://www.jokerbet.es/',
    winamax: 'https://www.winamax.es/'
  });
  const platformUrl = (value, bookmaker) => {
    const candidate = text(value);
    if (candidate) {
      try {
        const url = new URL(candidate);
        if (url.protocol === 'https:') return url.href;
      } catch {}
    }
    const key = text(bookmaker).toLowerCase().split('(')[0].replace(/[^a-z]/g, '');
    return BOOKMAKER_URLS[key] || '';
  };
  const text = value => String(value ?? '').trim();
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const number = value => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
    const parsed = Number(text(value).replace(/\s/g, '').replace(',', '.').replace(/%$/, ''));
    return Number.isFinite(parsed) ? parsed : NaN;
  };
  const dateLabel = value => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Sin fecha' : new Intl.DateTimeFormat('es-ES', {
      weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
    }).format(date);
  };
  const first = (record, keys) => {
    for (const key of keys) if (record?.[key] !== undefined && record[key] !== null && text(record[key]) !== '') return record[key];
    return '';
  };

  function parseFeed(input) {
    const source = Array.isArray(input) ? input : input?.opportunities ?? input?.surebets;
    if (!Array.isArray(source)) throw new Error('El archivo público no contiene una lista de oportunidades.');
    return source.map((raw, index) => {
      const event = text(first(raw, ['event', 'match', 'partido']));
      const sport = text(first(raw, ['sport', 'deporte'])) || 'Sin especificar';
      const competition = text(first(raw, ['competition', 'league', 'competicion'])) || 'Sin competición';
      const startsAt = text(first(raw, ['startsAt', 'eventAt', 'date', 'fecha']));
      const expiresAt = text(first(raw, ['expiresAt', 'expires_at', 'caduca', 'expiry'])) || startsAt;
      const profitPct = number(first(raw, ['profitPct', 'profitPercent', 'roi', 'beneficioPct']));
      const rawOffers = first(raw, ['offers', 'quotes', 'legs', 'cuotas']);
      if (!event || !Number.isFinite(Date.parse(startsAt)) || !Number.isFinite(Date.parse(expiresAt)) || !Number.isFinite(profitPct) || !Array.isArray(rawOffers) || rawOffers.length < 2) {
        throw new Error('La oportunidad ' + (index + 1) + ' no tiene partido, fecha, caducidad, beneficio o cuotas válidos.');
      }
      const offers = rawOffers.map((offer, offerIndex) => {
        const sideRaw = text(first(offer, ['side', 'direction', 'lado', 'tipo'])).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const side = ['favor', 'a favor', 'back', 'for', 'f'].includes(sideRaw) ? 'favor' : ['contra', 'a la contra', 'lay', 'against', 'c'].includes(sideRaw) ? 'contra' : '';
        const bookmaker = text(first(offer, ['bookmaker', 'bookie', 'house', 'casa']));
        const market = text(first(offer, ['market', 'selection', 'mercado', 'seleccion']));
        const odds = number(first(offer, ['odds', 'quote', 'cuota', 'price']));
        if (!side || !bookmaker || !market || !Number.isFinite(odds) || odds <= 1) throw new Error('La cuota ' + (offerIndex + 1) + ' del partido «' + event + '» no es válida.');
        return { side, bookmaker, market, odds, platformUrl: platformUrl(first(offer, ['platformUrl', 'url', 'bookmakerUrl', 'link']), bookmaker) };
      });
      return { id: text(raw.id) || 'opp-' + index, event, sport, competition, startsAt, expiresAt, profitPct, offers };
    });
  }

  const sportIcon = sport => {
    const key = text(sport).toLowerCase();
    if (key.includes('dard')) return '🎯';
    if (key.includes('fútbol') || key.includes('futbol')) return '⚽';
    if (key.includes('baloncesto')) return '🏀';
    if (key.includes('hockey')) return '🏒';
    if (key.includes('tenis')) return '🎾';
    if (key.includes('voleibol')) return '🏐';
    return '🏟️';
  };

  function renderOffer(offer) {
    const bookmaker = offer.platformUrl
      ? '<a class="sb-bookmaker-link" href="' + escapeHtml(offer.platformUrl) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(offer.bookmaker) + '<span aria-hidden="true">↗</span></a>'
      : '<b class="sb-bookmaker-link">' + escapeHtml(offer.bookmaker) + '</b>';
    return '<div class="sb-offer"><div class="sb-offer-top"><span class="sb-side ' + offer.side + '">' + (offer.side === 'favor' ? 'A FAVOR' : 'A LA CONTRA') + '</span>' + bookmaker + '<strong class="sb-odds">' + offer.odds.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 3 }) + '</strong></div><span class="sb-market">' + escapeHtml(offer.market) + '</span></div>';
  }

  const roundMoney = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  const formatMoney = value => '€' + Number(value || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const formatInput = (value, digits) => Number(value || 0).toFixed(digits).replace('.', ',');
  const signedMoney = value => (value > 0 ? '+' : '') + formatMoney(value);

  function equalStakes(total, odds) {
    const inverseSum = odds.reduce((sum, odd) => sum + 1 / odd, 0);
    if (!inverseSum || !Number.isFinite(inverseSum)) return odds.map(() => 0);
    const stakes = odds.map(odd => roundMoney(total * (1 / odd) / inverseSum));
    if (stakes.length) stakes[stakes.length - 1] = roundMoney(total - stakes.slice(0, -1).reduce((sum, stake) => sum + stake, 0));
    return stakes;
  }

  function calculatorState(item) {
    let state = calculatorStates.get(item.id);
    if (!state || state.odds.length !== item.offers.length) {
      state = { odds: item.offers.map(offer => offer.odds), stakes: [], total: 100, mode: 'equal' };
      calculatorStates.set(item.id, state);
    }
    if (state.mode === 'equal') state.stakes = equalStakes(state.total, state.odds);
    return state;
  }

  function scenarioResults(state) {
    const total = roundMoney(state.stakes.reduce((sum, stake) => sum + stake, 0));
    return state.stakes.map((stake, index) => {
      const gross = roundMoney(stake * state.odds[index]);
      return { gross, net: roundMoney(gross - total), total };
    });
  }

  function renderCalculator(item, index) {
    if (item.offers.some(offer => offer.side !== 'favor')) {
      return '<tr class="sb-calculator-row"><td colspan="5"><div class="sb-calc-warning"><b>Calculadora no disponible para esta oportunidad</b><span>Incluye una apuesta a la contra. El cálculo debe tener en cuenta la responsabilidad y comisión del exchange para ser fiable.</span></div></td></tr>';
    }
    const state = calculatorState(item);
    if (!calculatorExpanded.has(item.id)) calculatorExpanded.set(item.id, index === 0);
    const isOpen = calculatorExpanded.get(item.id);
    const initialResults = scenarioResults(state);
    const minimumNet = initialResults.length ? Math.min(...initialResults.map(result => result.net)) : 0;
    const total = initialResults[0]?.total || 0;
    const roi = total ? minimumNet / total * 100 : 0;
    const legControls = item.offers.map((offer, legIndex) =>
      '<div class="sb-calc-leg"><div class="sb-calc-leg-name"><b>' + escapeHtml(offer.bookmaker) + '</b><small>' + escapeHtml(offer.market) + '</small></div><label>Cuota<input type="text" inputmode="decimal" autocomplete="off" data-calc-id="' + escapeHtml(item.id) + '" data-calc-odds data-calc-index="' + legIndex + '" value="' + formatInput(state.odds[legIndex], 4) + '"></label><label>Importe (€)<input type="text" inputmode="decimal" autocomplete="off" data-calc-id="' + escapeHtml(item.id) + '" data-calc-stake data-calc-index="' + legIndex + '" value="' + formatInput(state.stakes[legIndex], 2) + '"></label></div>'
    ).join('');
    const outcomes = item.offers.map((offer, outcomeIndex) => {
      const result = initialResults[outcomeIndex];
      return '<article class="sb-calc-outcome"><b>Si se cumple</b><span>' + escapeHtml(offer.market) + '</span><small>Retorno bruto</small><strong data-calc-gross="' + outcomeIndex + '">' + formatMoney(result.gross) + '</strong><small>Beneficio neto</small><b class="sb-calc-net" data-calc-net="' + outcomeIndex + '">' + signedMoney(result.net) + '</b></article>';
    }).join('');
    return '<tr class="sb-calculator-row"><td colspan="5"><details class="sb-calculator" data-calc-details="' + escapeHtml(item.id) + '"' + (isOpen ? ' open' : '') + '><summary><span class="sb-calc-title">🧮 Calculadora interactiva</span><span class="sb-calc-summary-profit">Reparte tu inversión y compara resultados <i>⌄</i></span></summary><div class="sb-calculator-body"><div class="sb-calc-total"><label>Inversión total <input type="text" inputmode="decimal" autocomplete="off" data-calc-id="' + escapeHtml(item.id) + '" data-calc-total value="' + formatInput(state.total, 2) + '"></label><input class="sb-calc-range" type="range" min="1" max="' + Math.max(1000, Math.ceil(state.total / 1000) * 1000) + '" step="1" data-calc-id="' + escapeHtml(item.id) + '" data-calc-range value="' + state.total + '" aria-label="Cambiar inversión total"></div><p class="sb-calc-error" data-calc-error role="status"></p><div class="sb-calc-leg-list">' + legControls + '</div><div class="sb-calc-overview"><span data-calc-caption>' + (state.mode === 'equal' ? 'Reparto equilibrado estimado' : 'Resultado con tus importes') + '</span><b data-calc-summary-total>' + formatMoney(total) + ' invertidos</b><strong data-calc-summary-net>' + signedMoney(minimumNet) + '</strong><small>mínimo estimado · <span data-calc-summary-roi>' + roi.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%</span></small></div><div class="sb-calc-scenarios">' + outcomes + '</div><p class="sb-calc-disclaimer">Estimación suponiendo selecciones opuestas y liquidación equivalente. Las cuotas pueden cambiar; comprueba el importe y las reglas de cada casa antes de apostar.</p></div></details></td></tr>';
  }

  function renderRows(opportunities) {
    return opportunities.slice(0, DISPLAY_LIMIT).map((item, index) => {
      const mainRow = '<tr><td><span class="sb-index">' + String(index + 1).padStart(2, '0') + '</span><b class="sb-event">' + escapeHtml(item.event) + '</b></td><td><span class="sb-sport"><span class="sb-sport-icon">' + sportIcon(item.sport) + '</span>' + escapeHtml(item.sport) + '</span><small class="sb-competition">' + escapeHtml(item.competition) + '</small></td><td class="sb-date"><span class="sb-date-label">' + escapeHtml(dateLabel(item.startsAt)) + '</span><small class="sb-competition">Disponible hasta ' + escapeHtml(dateLabel(item.expiresAt)) + '</small></td><td class="sb-offers-cell">' + item.offers.map(renderOffer).join('') + '</td><td><strong class="sb-profit"><span>+</span>' + item.profitPct.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%</strong></td></tr>';
      return mainRow + renderCalculator(item, index);
    }).join('');
  }

  function updateCalculatorView(root, item, state, activeInput) {
    const total = roundMoney(state.stakes.reduce((sum, stake) => sum + stake, 0));
    state.total = total;
    const results = scenarioResults(state);
    const minimumNet = results.length ? Math.min(...results.map(result => result.net)) : 0;
    const roi = total ? minimumNet / total * 100 : 0;
    root.querySelectorAll('[data-calc-odds]').forEach(input => {
      const index = Number(input.dataset.calcIndex);
      if (input !== activeInput) input.value = formatInput(state.odds[index], 4);
    });
    root.querySelectorAll('[data-calc-stake]').forEach(input => {
      const index = Number(input.dataset.calcIndex);
      if (input !== activeInput) input.value = formatInput(state.stakes[index], 2);
    });
    root.querySelectorAll('[data-calc-total]').forEach(input => { if (input !== activeInput) input.value = formatInput(total, 2); });
    root.querySelectorAll('[data-calc-range]').forEach(input => {
      if (input !== activeInput) input.value = String(total);
      input.max = String(Math.max(1000, Math.ceil(total / 1000) * 1000));
    });
    results.forEach((result, index) => {
      const gross = root.querySelector('[data-calc-gross="' + index + '"]');
      const net = root.querySelector('[data-calc-net="' + index + '"]');
      if (gross) gross.textContent = formatMoney(result.gross);
      if (net) {
        net.textContent = signedMoney(result.net);
        net.classList.toggle('negative', result.net < 0);
      }
    });
    const totalOutput = root.querySelector('[data-calc-summary-total]');
    const netOutput = root.querySelector('[data-calc-summary-net]');
    const roiOutput = root.querySelector('[data-calc-summary-roi]');
    const caption = root.querySelector('[data-calc-caption]');
    if (totalOutput) totalOutput.textContent = formatMoney(total) + ' invertidos';
    if (netOutput) {
      netOutput.textContent = signedMoney(minimumNet);
      netOutput.classList.toggle('negative', minimumNet < 0);
    }
    if (roiOutput) roiOutput.textContent = roi.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
    if (caption) caption.textContent = state.mode === 'equal' ? 'Reparto equilibrado estimado' : 'Resultado con tus importes';
  }

  function bindCalculator(rows) {
    rows.addEventListener('toggle', event => {
      const details = event.target;
      if (details instanceof HTMLDetailsElement && details.matches('[data-calc-details]')) {
        calculatorExpanded.set(details.dataset.calcDetails, details.open);
      }
    }, true);
    rows.addEventListener('input', event => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement)) return;
      const isTotal = input.hasAttribute('data-calc-total') || input.hasAttribute('data-calc-range');
      const isOdds = input.hasAttribute('data-calc-odds');
      const isStake = input.hasAttribute('data-calc-stake');
      if (!isTotal && !isOdds && !isStake) return;
      const itemId = input.dataset.calcId;
      const item = currentOpportunities.find(opportunity => opportunity.id === itemId);
      const root = input.closest('.sb-calculator');
      if (!item || !root) return;
      const state = calculatorState(item);
      const value = number(input.value);
      if (!Number.isFinite(value) || value < 0 || ((isOdds) && value <= 1)) {
        const error = root.querySelector('[data-calc-error]');
        if (error) error.textContent = isOdds ? 'La cuota debe ser mayor que 1.' : 'Introduce un importe válido.';
        return;
      }
      const error = root.querySelector('[data-calc-error]');
      if (error) error.textContent = '';
      const index = Number(input.dataset.calcIndex);
      if (isTotal) {
        if (value <= 0) return;
        state.total = value;
        state.mode = 'equal';
        state.stakes = equalStakes(value, state.odds);
      } else if (isOdds) {
        state.odds[index] = value;
        if (state.mode === 'equal') state.stakes = equalStakes(state.total, state.odds);
      } else {
        state.stakes[index] = roundMoney(value);
        state.mode = 'manual';
      }
      updateCalculatorView(root, item, state, input);
    });
  }

  async function init() {
    if (!$('page-surebet')) return;
    const rows = $('surebet-rows'), empty = $('surebet-empty'), status = $('surebet-import-status'), updated = $('surebet-updated'), count = $('surebet-count');
    if (!rows || !empty || !status || !updated || !count) return;
    bindCalculator(rows);
    let lastFeed = [];
    async function refresh() {
      try {
        const response = await fetch(DATA_URL + '?v=' + Date.now(), { cache: 'no-store' });
        if (!response.ok) throw new Error('No se pudo consultar la lista pública (' + response.status + ').');
        lastFeed = parseFeed(await response.json());
        currentOpportunities = lastFeed;
        const now = Date.now();
        const active = lastFeed.filter(item => Date.parse(item.expiresAt) > now).slice(0, DISPLAY_LIMIT);
        rows.innerHTML = renderRows(active);
        empty.hidden = active.length > 0;
        status.textContent = active.length ? active.length + ' oportunidades disponibles.' : 'No hay oportunidades vigentes en este momento.';
        count.textContent = active.length ? 'Mostrando ' + active.length + ' oportunidades activas.' : 'Las nuevas oportunidades aparecerán aquí.';
        updated.textContent = 'Última actualización: ' + new Intl.DateTimeFormat('es-ES', {hour:'2-digit', minute:'2-digit', second:'2-digit'}).format(new Date());
      } catch (error) {
        rows.innerHTML = renderRows(lastFeed.filter(item => Date.parse(item.expiresAt) > Date.now()).slice(0, DISPLAY_LIMIT));
        status.textContent = error?.message || 'No se pudo actualizar la lista.';
        updated.textContent = 'Última actualización: —';
      }
    }
    await refresh();
    window.setInterval(refresh, 60_000);
  }

  window.BET4FUNSurebet = Object.freeze({ parseFeed, get current() { return currentOpportunities; } });
  init();
})();
