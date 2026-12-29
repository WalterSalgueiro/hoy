// Celular que arma la página ancha (como versión de escritorio): abrir "+" con teclado
const { chromium, pagina, ver, semilla, errores, fin } = require('./comun.js');
const init = `(() => { Object.defineProperty(screen, 'width', { get: () => 384 }); Object.defineProperty(screen, 'height', { get: () => 832 }); const vv = window.visualViewport; let tapa = 0;
  Object.defineProperty(vv, 'height', { get: () => innerHeight - tapa }); Object.defineProperty(vv, 'offsetTop', { get: () => window.__arriba || 0 });
  window.__teclado = (px, arriba = 0) => { tapa = px; window.__arriba = arriba; vv.dispatchEvent(new Event('resize')); dispatchEvent(new Event('resize')); };
  window.__zooms = []; new MutationObserver(() => window.__zooms.push(document.documentElement.style.zoom)).observe(document, { attributes: true, subtree: true, attributeFilter: ['style'] }); })();`;
(async () => {
  semilla(); const b = await chromium.launch();
  for (const [nombre, w, h] of [['ancha', 736, 1600], ['normal', 384, 832]]) {
    const p = await pagina(b, 'movil', { viewport: { width: w, height: h }, screen: { width: 384, height: 832 }, hasTouch: true }, init);
    await p.waitForTimeout(400);
    const z0 = await p.evaluate(() => document.documentElement.style.zoom || '1');
    console.log(nombre, 'zoom', z0);
    const dentro = (sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(), v = visualViewport; return { ok: r.top >= v.offsetTop - 1 && r.bottom <= v.offsetTop + v.height + 1 && r.width > innerWidth * 0.9, top: r.top, bottom: r.bottom, w: r.width, desde: v.offsetTop, hasta: v.offsetTop + v.height }; }, sel);
    await p.evaluate(() => [...document.querySelectorAll('.cab button')].find((x) => x.textContent.trim() === '+' || /agregar/i.test(x.title + x.ariaLabel)).click());
    await p.waitForSelector('#hoja-agregar');
    await p.evaluate(() => { window.__zooms.length = 0; });
    const k = Math.round(h * 0.5);
    for (const arriba of [0, Math.round(h * 0.3)]) {
      await p.evaluate(([k, a]) => __teclado(k, a), [k, arriba]); await p.waitForTimeout(500);
      const d = await dentro('#hoja-agregar .hoja'); ver(`${nombre}: la hoja se ve sobre el teclado (corrida ${arriba})`, d.ok, d);
    }
    if (arguments.length) await p.screenshot({ path: `/tmp/vid/t-${nombre}.png` });
    await p.evaluate(() => __teclado(0, 0)); await p.waitForTimeout(500);
    const zs = await p.evaluate(() => window.__zooms.filter((x, i, a) => x !== a[i - 1])); 
    ver(`${nombre}: el tamaño no cambia con el teclado`, !zs.some((z) => (z || '1') !== z0), zs);
    ver(`${nombre}: sin teclado sigue bien`, (await dentro('#hoja-agregar .hoja')).ok);
    await p.click('#hoja-agregar [data-cerrar]');
    // ficha
    await p.evaluate(() => { const t = [...document.querySelectorAll('.tarea')].find((x) => /Pedir turno/.test(x.textContent)); (t.querySelector('[data-accion="ficha"]') || t.querySelector('.titulo') || t).click(); });
    await p.waitForSelector('#hoja-ficha', { timeout: 4000 });
    const f1 = await dentro('#hoja-ficha .fi-cab'); ver(`${nombre}: encabezado de la ficha a la vista`, f1.ok, f1);
    await p.evaluate((k) => __teclado(k, 0), k); await p.waitForTimeout(400);
    const f2 = await dentro('#hoja-ficha .fi-cab'); ver(`${nombre}: encabezado con teclado`, f2.ok, f2);
    // giro: el tamaño se vuelve a calcular
    await p.evaluate(() => __teclado(0, 0)); await p.setViewportSize({ width: nombre === 'ancha' ? 900 : 384, height: h }); await p.waitForTimeout(600);
    const z = await p.evaluate(() => document.documentElement.style.zoom || '1'); ver(`${nombre}: si cambia el ancho, se recalcula`, nombre === 'ancha' ? z === '2.34' : z === '1', z);
    await p.context().close();
  }
  await b.close(); fin();
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
