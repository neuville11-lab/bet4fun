(() => {
  'use strict';

  const DISPLAY_LIMIT = 10;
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
    const key = text(bookmaker).toLowerCase().replace(/\\s*\\(es\\)$/i, '').replace(/[^a-z]/g, '');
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

  function renderRows(opportunities) {
    return opportunities.slice(0, DISPLAY_LIMIT).map((item, index) => '<tr><td><span class="sb-index">' + String(index + 1).padStart(2, '0') + '</span><b class="sb-event">' + escapeHtml(item.event) + '</b></td><td><span class="sb-sport"><span class="sb-sport-icon">' + sportIcon(item.sport) + '</span>' + escapeHtml(item.sport) + '</span><small class="sb-competition">' + escapeHtml(item.competition) + '</small></td><td class="sb-date"><span class="sb-date-label">' + escapeHtml(dateLabel(item.startsAt)) + '</span><small class="sb-competition">Disponible hasta ' + escapeHtml(dateLabel(item.expiresAt)) + '</small></td><td class="sb-offers-cell">' + item.offers.map(renderOffer).join('') + '</td><td><strong class="sb-profit"><span>+</span>' + item.profitPct.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%</strong></td></tr>').join('');
  }

  async function init() {
    if (!$('page-surebet')) return;
    const rows = $('surebet-rows'), empty = $('surebet-empty'), status = $('surebet-import-status'), updated = $('surebet-updated'), count = $('surebet-count');
    if (!rows || !empty || !status || !updated || !count) return;
    let lastFeed = [];
    async function refresh() {
      try {
        const response = await fetch(DATA_URL + '?v=' + Date.now(), { cache: 'no-store' });
        if (!response.ok) throw new Error('No se pudo consultar la lista pública (' + response.status + ').');
        lastFeed = parseFeed(await response.json());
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

  window.BET4FUNSurebet = Object.freeze({ parseFeed });
  init();
})();
