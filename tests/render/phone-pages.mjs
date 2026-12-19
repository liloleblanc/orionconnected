// ━━ THE PHONE'S GATE PAGE AND BELT PAGE, DRAWN (v24262) ━━━━━━━━━━━━━━━━━━━
//
// app.html?ap=YQM&gate=4 and ?ap=YQM&belt=2 on a phone's screen, with a day of
// made-up flights under a fixed clock (17:20 in Moncton and 16:20 in Montréal,
// 18 December 2026). Every answer the page asks for is given inside the page
// (BOOT takes window.fetch over): nothing is asked of any host, and what is
// not in this file answers 404.
//
// MEASURE reads the page that is open, and names every fault a reader would
// see: anything wider than the screen, a text cut by its box, a word broken
// over two lines, a button under 44 px, small type, a mark lower than the
// text beside it, two things over each other, a symbol out of its size.
//
// tests/phone-gate-and-belt-pages-render.test.js runs it.

export const NOW = Date.UTC(2026, 11, 18, 21, 20);
const NAMES = { AC: 'Air Canada', PD: 'Porter Airlines', WS: 'WestJet', TS: 'Air Transat', AF: 'Air France', DL: 'Delta Air Lines' };
const CITY = { YUL: 'Montréal', YYZ: 'Toronto', YOW: 'Ottawa', YYC: 'Calgary', YHZ: 'Halifax', YTZ: 'Toronto' };
const WALL = NOW / 1000 - 4 * 3600;   // Moncton's wall clock, as its feed writes it
const at = (hm) => { const [h, m] = hm.split(':').map(Number); return Math.floor(WALL / 86400) * 86400 + h * 3600 + m * 60; };
const clock = (t) => { const d = new Date(t * 1000); const h = d.getUTCHours(); return (h % 12 || 12) + ':' + String(d.getUTCMinutes()).padStart(2, '0') + (h >= 12 ? ' PM' : ' AM'); };
// a row of cyqm.ca: scheduled at hm (24-hour, day: 1 for tomorrow), its new time new
function yqm(al, num, ap, hm, gate, status, o = {}) {
  const t = at(hm) + (o.day || 0) * 86400;
  return { flightId: al + num, airlineCode: al, flightNumber: String(num), airlineName: NAMES[al], airportCode: ap, airportCity: CITY[ap],
    localTimestamp: t, scheduledTime: clock(t), actualTime: clock(o.now ? at(o.now) : t), status, gate, terminal: null, ...(o.more || {}) };
}
const down = (hm, st) => ({ more: { liveDown: { t: at(hm) + 4 * 3600, w: at(hm), st } }, now: hm });
// a row of Montréal's feed
function yul(kind, no, name, ap, city, hm, gate, belt, word, now) {
  return { FlightId: '[1' + no, PublicDisplayFlightNumber: no, AirlineName: name, AirportIataCode: ap, AirportName: city, ArrivalOrDeparture: kind,
    ScheduledTime: '2026-12-18T' + hm + ':00', FormattedScheduledTime: hm, FormatedEstimatedBlockTime: now || hm, TerminalGate: gate, TerminalBelt: belt, OperationalStatusDescription: word };
}
const DEP = [
  yqm('WS', 815, 'YYC', '15:00', '2', 'Departed at 3:02 PM', { now: '15:02' }),
  yqm('PD', 2294, 'YOW', '17:45', '3', 'Boarding'),
  yqm('AC', 8897, 'YUL', '18:05', '4', 'Delayed', { now: '18:25' }),
  yqm('AC', 8901, 'YHZ', '18:30', '5', 'Cancelled'),
  yqm('WS', 813, 'YYC', '19:10', '1', 'On Time'),
  yqm('AC', 1987, 'YYZ', '20:30', '4', 'On Time'),
  yqm('PD', 2296, 'YTZ', '21:00', '3', 'On Time'),
  yqm('AC', 649, 'YYZ', '05:30', '4', 'On Time', { day: 1 }),
];
const ARR = [
  yqm('PD', 2293, 'YOW', '17:05', '3', 'Arrived at 5:02 PM', down('17:02', 1)),
  yqm('AC', 7954, 'YUL', '17:15', '4', 'Arrived at 5:10 PM', down('17:10', 1)),
];
const COMING = [
  yqm('WS', 812, 'YYC', '18:20', '1', 'On Time'),
  yqm('AC', 1986, 'YYZ', '19:45', '4', 'Delayed', { now: '20:10' }),
  yqm('AC', 650, 'YYZ', '23:55', '4', 'On Time'),
];
const YUL = [
  yul('D', 'AC870', 'Air Canada', 'CDG', 'Paris', '18:40', '53', null, 'On time'),
  yul('D', 'AF349', 'Air France', 'CDG', 'Paris', '20:10', '53', null, 'On time'),
  yul('D', 'TS730', 'Air Transat', 'PVR', 'Puerto Vallarta', '17:30', '53', null, 'Delayed', '21:30'),
  yul('D', 'DL5044', 'Delta', 'MSP', 'Minneapolis', '17:55', '73', null, 'On time'),
  yul('A', 'AC871', 'Air Canada', 'CDG', 'Paris', '15:55', '53', '7', 'Arrived', '16:01'),
  yul('A', 'TS731', 'Air Transat', 'PUJ', 'Punta Cana', '16:50', '57', '7', 'Delayed', '17:35'),
  yul('A', 'AF344', 'Air France', 'CDG', 'Paris', '18:05', '51', '7', 'On time'),
];
// a row of an airport whose feed the worker writes in the boards' own shape:
// New York JFK (gate 5 in terminals 1 and 8, two doors) and Houston (belt C12,
// one belt, its flights from gates of three terminals)
function row(no, name, city, place, hm, zone, o) {
  const t = new Date(Date.UTC(2026, 11, 18, +hm.slice(0, 2) + zone, +hm.slice(3))).toISOString();
  const here = { airport: { iata: o.ap, icao: 'K' + o.ap }, terminal: o.terminal,
    scheduledTime: { utc: t.slice(0, 10) + ' ' + t.slice(11, 16) + 'Z', local: `2026-12-18 ${hm}-0${zone}:00` } };
  const far = { airport: { iata: city, name: place } };
  if (o.gate) here.gate = o.gate;
  if (o.belt) here.baggageBelt = o.belt;
  return { number: no, status: o.status || 'scheduled', codeshareStatus: 'IsOperator', airline: { iata: no.slice(0, 2), name },
    departure: o.belt ? far : here, arrival: o.belt ? here : far };
}
const JFK = [
  row('AA100', 'American Airlines', 'LHR', 'London', '18:30', 5, { ap: 'JFK', terminal: '8', gate: '5' }),
  row('AF11', 'Air France', 'CDG', 'Paris', '19:10', 5, { ap: 'JFK', terminal: '1', gate: '5' }),
];
const IAH = [
  row('UA2491', 'United', 'DEN', 'Denver', '15:50', 6, { ap: 'IAH', terminal: 'C', belt: 'C12' }),
  row('UA1735', 'United', 'ORD', 'Chicago', '16:25', 6, { ap: 'IAH', terminal: 'E', belt: 'C12' }),
  row('UA6120', 'United', 'AUS', 'Austin', '17:05', 6, { ap: 'IAH', terminal: 'A', belt: 'C12' }),
];
// arrivals: 'down', two on the belt and three to come; 'coming', only those to come
export function answers(arrivals) {
  return {
    '/yqm/flights/departures': { flights: DEP },
    '/yqm/flights/arrivals': { flights: arrivals === 'coming' ? COMING : ARR.concat(COMING) },
    '/flights/yul?direction=dep': { list: YUL }, '/flights/yul?direction=arr': { list: YUL },
    '/api/airport-config/YQM': { font: 'possibility', theme: 'custom', customColors: { hdr: '#28364d' }, logo: { url: '/logos/airports/mark-CYQM-colour.svg' } },
    '/flights/airports/iata/JFK/': { departures: JFK, arrivals: [] }, '/flights/panynj': { departures: [], arrivals: [] },
    '/flights/airports/iata/IAH/': { departures: [], arrivals: IAH },
    '/api/airport-config/YUL': { theme: 'custom', customColors: { hdr: '#27272a' } },
    '/flights/cached/': { flights: [] },
    '/acinfo?f=AC8897': { type: 'DH8D', basis: 'usual' }, '/acinfo?f=AC870': { type: 'B77W', basis: 'usual' },
    '/acinfo?f=PD': { type: 'E295', basis: 'usual' }, '/acinfo?f=WS': { type: 'B738', basis: 'usual' }, '/acinfo': { type: 'A320', basis: 'usual' },
    '/wxcurrent': { current: { temperature_2m: -6 } },
  };
}
// Run before the page's own code: the fixed clock, the language, light or
// dark, and every answer. Asked keeps what the page asked for.
export function BOOT(o) {
  return `(function(){
  var R=Date,off=${NOW}-R.now();
  function D(){var a=[].slice.call(arguments);if(!new.target)return new R(R.now()+off).toString();return a.length?new (Function.prototype.bind.apply(R,[null].concat(a)))():new R(R.now()+off);}
  D.prototype=R.prototype;D.now=function(){return R.now()+off;};D.UTC=R.UTC;D.parse=R.parse;window.Date=D;
  try{localStorage.setItem('app_lang',${JSON.stringify(o.lang)});localStorage.setItem('app_theme',${JSON.stringify(o.theme || 'light')});}catch(e){}
  var A=${JSON.stringify(answers(o.arrivals))},own=window.fetch;window.Asked=[];
  window.fetch=function(u,i){
    var x=new URL(typeof u==='string'?u:u.url,location.href),p=x.pathname+x.search;
    for(var k in A)if(p.indexOf(k)===0){window.Asked.push(p);return Promise.resolve(new Response(JSON.stringify(A[k]),{status:200,headers:{'Content-Type':'application/json'}}));}
    if(x.origin===location.origin&&/\\.(json|js|svg)$/.test(x.pathname))return own.call(window,u,i);
    window.Asked.push('404 '+x.host+p);return Promise.resolve(new Response('{}',{status:404}));
  };
})()`;
}
// the page open and its list in
export const READY = `new Promise(function(ok){var t=Date.now();(function poll(){
  var b=document.getElementById('plBody');
  if(typeof LOADED!=='undefined'&&LOADED&&PL&&b&&b.querySelector('.pl-btn')&&!b.querySelector('.sk')&&!document.fonts.status.match(/loading/))return setTimeout(function(){plFit();ok(1);},350);
  if(Date.now()-t>20000)return ok(0);setTimeout(poll,100);})();})`;
export const MEASURE = `(function(){
  var page=document.getElementById('plPage'),W=innerWidth,out=[];
  if(document.documentElement.scrollWidth>W||page.scrollWidth>page.clientWidth)out.push('sideways: '+document.documentElement.scrollWidth+'/'+page.scrollWidth+' of '+W);
  var say=function(w,e,t){out.push(w+' <'+(e.className||e.tagName)+'> '+String(t||'').trim().slice(0,50));};
  var tw=document.createTreeWalker(page,NodeFilter.SHOW_TEXT,null),n,r=document.createRange();
  while((n=tw.nextNode())){
    var t=n.nodeValue,e=n.parentElement;if(!t.trim()||!e||/^(SCRIPT|STYLE)$/.test(e.tagName))continue;
    var cs=getComputedStyle(e);if(cs.visibility==='hidden'||!e.getClientRects().length)continue;
    r.selectNodeContents(n);var b=r.getBoundingClientRect();if(b.width<1)continue;
    if(b.left<-0.5||b.right>W+0.5)say('off the screen',e,t);
    for(var a=e;a&&a!==page;a=a.parentElement){var o=getComputedStyle(a);if(o.overflowX==='visible'&&o.overflowY==='visible')continue;
      var c=a.getBoundingClientRect();if(b.left<c.left-1||b.right>c.right+1||b.top<c.top-3||b.bottom>c.bottom+3){say('cut by <'+(a.className||a.tagName)+'>',e,t);break;}}
    // (the AM or PM beside a time, the word over a gate box and the status on a
    // row's pill are the list's own sizes; the credit of the weather is no news)
    if(parseFloat(cs.fontSize)<(e.tagName==='SMALL'?8.5:e.closest('.slot .k,.st')?13:15)&&!e.closest('.dt-credit'))say('small type '+cs.fontSize,e,t);
    var re=/[\\p{Script=Latin}\\p{Script=Arabic}\\p{N}]+/gu,m;
    while((m=re.exec(t))){r.setStart(n,m.index);r.setEnd(n,m.index+m[0].length);var q=[].slice.call(r.getClientRects()).filter(function(x){return x.width>0.5;});
      if(q.some(function(x){return Math.abs(x.top-q[0].top)>4;}))say('a word over two lines',e,m[0]);}
  }
  // (the rule above reads words with spaces or letters of their own: the one
  // word of the sign is whole in every script, on one line and in its place)
  page.querySelectorAll('.pl-what .w').forEach(function(e){r.selectNodeContents(e);var q=[].slice.call(r.getClientRects()).filter(function(x){return x.width>0.5;});
    if(q.some(function(x){return Math.abs(x.top-q[0].top)>4;}))say('the word of the sign over two lines',e,e.textContent);
    if(e.scrollWidth>e.clientWidth+1)say('the word of the sign out of its place',e,e.textContent);});
  page.querySelectorAll('button,[role="button"]').forEach(function(e){var b=e.getBoundingClientRect();if(b.width<44||b.height<44)say('a target of '+Math.round(b.width)+'x'+Math.round(b.height),e,e.textContent);});
  page.querySelectorAll('.pl-mk,.plr .al').forEach(function(e){var i=e.querySelector('img,svg');if(!i)return;var h=0,j=i.getBoundingClientRect().height;
    e.querySelectorAll('span,div').forEach(function(s){if(!s.children.length&&s.textContent.trim())h=Math.max(h,parseFloat(getComputedStyle(s).fontSize));});
    if(j&&h&&j<h-0.5)say('a mark of '+Math.round(j)+' beside text of '+h,e,e.textContent);});
  // a gate or a belt wider than the box it stands in
  page.querySelectorAll('.slot .v').forEach(function(e){r.selectNodeContents(e);var b=r.getBoundingClientRect(),c=e.parentElement.getBoundingClientRect();
    if(b.left<c.left+1||b.right>c.right-1)say('a gate out of its box, '+Math.round(b.width)+' in '+Math.round(c.width),e,e.textContent);});
  // two things of one row over each other, and a symbol out of its size
  page.querySelectorAll('.plr,.pl-card,.pl-sign').forEach(function(c){
    var k=[].slice.call(c.querySelectorAll('.tl,.hh,.gt,.tcol,.al,.city,.sub,.st,.slot,.pl-mk,.pl-city,.pl-sub,.pl-when,.dt-hero,.pl-what,.pl-num')).map(function(e){return [e,e.getBoundingClientRect()];});
    for(var i=0;i<k.length;i++)for(var j=i+1;j<k.length;j++){var a=k[i][1],b=k[j][1];if(k[i][0].contains(k[j][0])||k[j][0].contains(k[i][0]))continue;
      if(/pl-city/.test(k[i][0].className+k[j][0].className))continue;   // (its box is padded over its neighbours; its text is read above)
      if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>2&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2)say('over <'+k[j][0].className+'>',k[i][0],k[i][0].textContent);}});
  page.querySelectorAll('.tsv,.tic,.ic').forEach(function(e){var b=e.getBoundingClientRect();if(b.width>66||b.height>66)say('a symbol of '+Math.round(b.width)+'x'+Math.round(b.height),e.parentElement,'');});
  return out;
})()`;
// What can come to an open page: a flight moved to another gate (its notice),
// with a short gate, and boarding at a gate of four or five characters
const moved = (gate, more = '') => `(function(){var f=FLIGHTS.find(function(f){return f.flight==='AC1987';});f.gate='${gate}';${more}plDraw();})()`;
const MOVED = moved('5');
// The pages the check opens: the link, the arrivals of the day, what comes to
// the page, and the languages it is read in beside the four (Japanese, whose
// word for a belt is the longest, beside a belt of three characters)
export const PAGES = [
  ['YQM', 'gate=4', 'down'], ['YQM', 'gate=3', 'down'], ['YQM', 'gate=2', 'down'], ['YQM', 'gate=14', 'down'],
  ['YQM', 'belt=2', 'down', '', ['es']], ['YQM', 'belt=2', 'coming'], ['YQM', 'belt=1', 'coming'], ['YQM', 'belt=9', 'down', '', ['es']],
  ['YUL', 'gate=53', 'down'], ['YUL', 'belt=7', 'down'], ['YQM', 'gate=4', 'down', MOVED, ['pt']],
  ['YQM', 'gate=4', 'down', moved('E71B', "f.state='boarding';"), ['pt']], ['YQM', 'gate=4', 'down', moved('C241A', "f.state='boarding';"), ['pt']], ['JFK', 'gate=5', 'down', '', ['pt']], ['IAH', 'belt=C12', 'down', '', ['ja', 'es']],
];
