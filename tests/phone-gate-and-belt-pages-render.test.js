'use strict';
// ════════════════════════════════════════════════════════════════════════
// PHONE: THE GATE PAGE AND THE BELT PAGE, DRAWN (v24262)
//
// The real app.html at 390x844 and 360x740, in English, French, German and
// Arabic: every page of tests/render/phone-pages.mjs (a gate with a flight,
// boarding, empty, unknown; a belt with bags, with flights to come, empty,
// unknown; Montreal; a flight moved away; one gate number in two terminals; one
// belt of flights from three) opens from its link, with nothing sideways,
// nothing cut, no word over two lines, every target 44 px or more and every
// mark at least as tall as the text beside it. The two choices that are the
// tightest are read in Portuguese too, and the belt in Japanese and Spanish. Arabic runs
// right to left with the codes and times left to right. Every host but this checkout is unreachable
// (tests/render/words.mjs serve/browser), and every answer comes from the
// page's own fixtures. It skips when no Chrome or Chromium is installed, and
// outside CI unless PHONE_RENDER=1 (a Mac someone is working on).
// ════════════════════════════════════════════════════════════════════════
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const FOUR = ['en', 'fr', 'de', 'ar'], LANGS = FOUR.concat('pt', 'ja', 'es');
const url = (f) => pathToFileURL(path.join(__dirname, 'render', f)).href;

test('the phone pages of a gate and a belt: nothing cut, nothing sideways, in four languages at two sizes', { timeout: 6 * 60 * 1000 }, async (t) => {
  if (!process.env.CI && process.env.PHONE_RENDER !== '1') { t.skip('CI only (PHONE_RENDER=1 runs it here)'); return; }
  const { serve, browser, CHROME } = await import(url('words.mjs'));
  if (!CHROME) { t.skip('no Chrome or Chromium installed'); return; }
  const P = await import(url('phone-pages.mjs'));
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const b = await browser(330);
  const faults = [];
  let pages = 0;
  try {
    const { targetInfos } = await b.send('Target.getTargets');
    const page = targetInfos.find((x) => x.type === 'page');
    const tid = page ? page.targetId : (await b.send('Target.createTarget', { url: 'about:blank' })).targetId;
    const { sessionId } = await b.send('Target.attachToTarget', { targetId: tid, flatten: true });
    const S = (m, p, ms) => b.send(m, p, sessionId, ms);
    const ev = async (expression) => {
      const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, 40000);
      if (r && r.exceptionDetails) throw new Error('page threw: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r && r.result && r.result.value;
    };
    await S('Page.enable');
    let last = null;
    for (const [width, height] of [[390, 844], [360, 740]]) {
      await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
      for (const lang of LANGS) for (const [ap, q, arrivals, then, more] of P.PAGES) {
        if (!FOUR.includes(lang) && !(more || []).includes(lang)) continue;
        const what = `${ap} ${q} (${arrivals}${then ? ', changed' : ''}) in ${lang} at ${width}x${height}`;
        if (last) await S('Page.removeScriptToEvaluateOnNewDocument', { identifier: last });
        last = (await S('Page.addScriptToEvaluateOnNewDocument', { source: P.BOOT({ lang, arrivals, theme: width === 390 ? 'light' : 'dark' }) })).identifier;
        const from = await ev('performance.timeOrigin');
        await S('Page.navigate', { url: `${base}/app.html?ap=${ap}&${q}` });
        for (let i = 0; i < 200 && await ev('performance.timeOrigin').catch(() => from) === from; i++) await new Promise((r) => setTimeout(r, 25));
        assert.equal(await ev(P.READY), 1, what + ': the page opens from its link');
        // what comes to the page is measured once it is drawn: the rows have
        // content-visibility:auto, and before their first frame they stand in a
        // box of the size they are guessed at, one part over another
        if (then) await ev(`new Promise(function(ok){${then};requestAnimationFrame(function(){requestAnimationFrame(function(){ok(1);});});})`);
        for (const f of await ev(P.MEASURE)) faults.push(what + ': ' + f);
        const seen = await ev(`({ dir: document.documentElement.dir || 'ltr', url: location.search, asked: window.Asked,
          num: (document.querySelector('.pl-num') || {}).textContent || '', h: document.querySelectorAll('.pl-h').length,
          ltr: [].map.call(document.querySelectorAll('.pl-num,.pl-sub .fno,.pl-when .hh'), (e) => getComputedStyle(e).direction).every((d) => d === 'ltr') })`);
        assert.equal(seen.num, q.split('=')[1], what);
        assert.ok(seen.url.includes(q), what + ': the address keeps it: ' + seen.url);
        assert.equal(seen.dir, lang === 'ar' ? 'rtl' : 'ltr', what);
        assert.equal(seen.ltr, true, what + ': codes and times read left to right');
        assert.ok(!seen.asked.some((x) => /adsb|fr24|\/reg|opinfo|fltrack|follow/.test(x)), what + ': ' + seen.asked.join(' '));
        pages++;
      }
    }
    // v24273: on the narrow phones the widest flight number stays on the line of
    // every lettering, and a city keeps its code: a moved flight has the least room
    for (const [width, height] of [[320, 640], [360, 740]]) for (const [ap, q, arrivals, then] of [P.PAGES.find((p) => /^gate=/.test(p[1]) && p[3]), P.PAGES.find((p) => /^belt=2$/.test(p[1]))]) {
      await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
      await S('Page.removeScriptToEvaluateOnNewDocument', { identifier: last });
      last = (await S('Page.addScriptToEvaluateOnNewDocument', { source: P.BOOT({ lang: 'en', arrivals, theme: width === 320 ? 'light' : 'dark' }) })).identifier;
      const from = await ev('performance.timeOrigin');
      await S('Page.navigate', { url: `${base}/app.html?ap=${ap}&${q}` });
      for (let i = 0; i < 200 && await ev('performance.timeOrigin').catch(() => from) === from; i++) await new Promise((r) => setTimeout(r, 25));
      assert.equal(await ev(P.READY), 1, `${ap} ${q} at ${width}`);
      const r = await ev(`(async function(){ ${then || ''};
        const frame=()=>new Promise((ok)=>requestAnimationFrame(()=>requestAnimationFrame(ok))); await frame();
        const box=document.querySelector('${then ? '.plr.mv' : '.pl-card.m'}'), al=box.querySelector('.al'), city=box.querySelector('.city,.pl-city');
        const add=(m,html)=>{const d=m.cloneNode(false);d.innerHTML=html;m.parentNode.appendChild(d);return d;};
        const rows=Object.keys(AIRLINE).filter((c)=>wmUrls(c)).map((c)=>[c,add(al,plName({airline:c,flight:c+'8888'}))]);
        await Promise.all(rows.flatMap((x)=>[...x[1].querySelectorAll('img')].map((g)=>g.complete?1:Promise.race([g.decode().catch(()=>{}),new Promise((ok)=>setTimeout(ok,4000))])))); await frame();
        const under=rows.filter((x)=>{const w=[...x[1].querySelectorAll('.wm')].find((y)=>y.getClientRects().length);return w&&x[1].querySelector('.fno').getBoundingClientRect().top>=w.getBoundingClientRect().bottom-2;}).map((x)=>x[0]);
        const end=(t)=>{const g=document.createRange();g.setStart(t,t.data.length-1);g.setEnd(t,t.data.length);return g.getBoundingClientRect().top;};
        const apart=['YYG','YFC','PHL','YZF','IAD','MSP'].map((c)=>add(city,placeHtml(cardPlace({cityIata:c,cityName:CITY[c],stops:[]}),[c]))).filter((e)=>{const k=e.querySelector('.pl-k'),t=k.previousSibling;return Math.abs(end(t.nodeType===3?t:t.lastChild)-end(k.firstChild))>4;}).map((e)=>e.textContent);
        return {n:rows.length,under,apart};})()`);
      assert.ok(r.n > 60, 'the letterings were tried: ' + r.n);
      assert.deepEqual([r.under, r.apart], [[], []], `${ap} ${q} at ${width}: a number under its lettering, or a code away from its city`);
    }
    assert.deepEqual(faults, [], faults.slice(0, 20).join('\n'));
    assert.equal(pages, 2 * P.PAGES.reduce((n, p) => n + FOUR.length + (p[4] || []).length, 0));
    assert.deepEqual(b.errors.filter((e) => !/Failed to load resource/.test(e)), []);
  } finally {
    b.close();
    server.close();
    if (server.closeAllConnections) server.closeAllConnections();
  }
});
