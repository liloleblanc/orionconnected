(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OrionStudioAirports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const AIRPORTS = Object.freeze({
    yqm: Object.freeze({
      id: 'yqm',
      iata: 'YQM',
      name: 'Greater Moncton Roméo LeBlanc International Airport',
      timezone: 'America/Moncton',
      siteHost: 'yqm.orionconnected.com'
    })
  });

  function normalizeCode(value) {
    const code = String(value || '').trim().toLowerCase();
    return /^[a-z0-9]{3,4}$/.test(code) ? code : '';
  }

  function queryAirport(search) {
    try { return normalizeCode(new URLSearchParams(search || '').get('airport')); } catch (error) { return ''; }
  }

  // v24238 — ?ap= is how every link names the airport (the boards' own
  // rule, js/host-airport.js: ?ap= wins on any host). The old staff menu, the
  // settings page and the retired /designer address send people here with
  // it, so the Studio opens for the airport they came from.
  function apParam(search) {
    try { return normalizeCode(new URLSearchParams(search || '').get('ap')); } catch (error) { return ''; }
  }

  // The labels of our own sites, never an airport: js/host-airport.js
  // RESERVED, whole (tests/retire-template-designer.test.js holds them
  // equal). Without it fids.orionconnected.com/studio/ opened for an airport
  // called FIDS.
  const RESERVED = Object.freeze([
    'fids', 'www', 'api', 'app', 'apps', 'menu', 'admin', 'studio', 'tour',
    'screen', 'screens', 'mail', 'smtp', 'imap', 'pop', 'ftp', 'cdn', 'assets',
    'static', 'media', 'img', 'dev', 'test', 'stage', 'staging', 'beta', 'demo',
    'proxy', 'edge', 'ns', 'mx', 'vpn', 'git', 'docs', 'blog', 'shop', 'go'
  ]);
  const ZONES = Object.freeze(['.orionconnected.com', '.orionconnected.ca', '.orionconnected.app']);

  function hostAirport(hostname) {
    const host = String(hostname || '').toLowerCase().split(':')[0];
    if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1') return '';
    const zone = ZONES.find(function (item) { return host.length > item.length && host.slice(-item.length) === item; });
    if (!zone) return '';
    const label = host.slice(0, host.length - zone.length);
    if (label.indexOf('.') !== -1 || RESERVED.indexOf(label) !== -1) return '';
    return normalizeCode(label);
  }

  // The airport an older Studio (to v24232) named after a site of ours: it
  // took the last label before .orionconnected.com, so the designs made at
  // fids.orionconnected.com/studio/ were kept in this browser under "fids".
  // That label is never an airport now; the Studio moves what it kept to the
  // airport it opens for (studio-schema.js adoptStrandedDesigns). Empty for
  // any address that named a real airport, or none.
  function strandedLabel(hostname) {
    const host = String(hostname || '').toLowerCase().split(':')[0];
    const zone = '.orionconnected.com';
    if (host.length <= zone.length || host.slice(-zone.length) !== zone) return '';
    const label = normalizeCode(host.slice(0, -zone.length).split('.').pop());
    return label && RESERVED.indexOf(label) !== -1 ? label : '';
  }

  function contextForCode(code) {
    const normalized = normalizeCode(code) || 'yqm';
    if (AIRPORTS[normalized]) return Object.assign({}, AIRPORTS[normalized]);
    return {
      id: normalized,
      iata: normalized.toUpperCase(),
      // no name of its own: the canvas words it from the store
      // ('{IATA} Airport', BOARD_STR airportNamed) in the screen's language
      name: '',
      timezone: 'UTC',
      siteHost: normalized + '.orionconnected.com',
      provisional: true
    };
  }

  // ?ap= first, then the airport of the address, then (on a site of ours
  // that names none, such as fids.orionconnected.com) the airport this
  // browser last showed on a board (`remembered`, the boards' fids_airport),
  // then Moncton. ?airport= stays a local preview's.
  function resolve(hostname, search, remembered) {
    const host = String(hostname || '').toLowerCase().split(':')[0];
    const local = !host || host === 'localhost' || host === '127.0.0.1' || host === '::1';
    const asked = apParam(search);
    const fromHost = local ? '' : hostAirport(host);
    const kept = normalizeCode(remembered);
    const code = asked || (local ? queryAirport(search) : fromHost) || kept || 'yqm';
    const airport = contextForCode(code);
    airport.source = asked ? 'query' : local ? (queryAirport(search) ? 'local-query' : kept ? 'remembered' : 'local-default')
      : fromHost ? 'subdomain' : kept ? 'remembered' : 'site-default';
    return airport;
  }

  return { AIRPORTS, RESERVED, normalizeCode, contextForCode, hostAirport, strandedLabel, resolve };
});
