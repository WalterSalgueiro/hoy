const { chromium, srv, pagina, ver, semilla, iso, errores, fin } = require('./comun');
(async () => {
  semilla(); const a = Date.now() - 1e8;
  const T = (id, titulo, x) => srv.filas.set(`tareas:${id}`, { user_id: 'U1', tabla: 'tareas', id, actualizada: a, modificado: new Date().toISOString(), datos: { id, titulo, estado: 'rutina', padreId: 'alim', notas: '', creada: a, actualizada: a, completada: null, regla: { frecuencia: 'diaria', clase: 'tilde', desde: iso(-5) }, ...x } });
  T('g1', 'Arranque del día', { esGrupo: true, pasos: ['p1'], hora: null });
  T('p1', 'Revisar alacena, anotar faltantes o poca cantidad y armar lista de compras', { minutos: 15 });
  T('g2', 'Grupo de la noche con un nombre bastante largo para una sola línea', { esGrupo: true, pasos: ['p2', 'p3'], hora: '23:00' });
  T('p2', 'Paso con un nombre larguísimo que tampoco entra en una sola línea del teléfono', {}); T('p3', 'Corto', {});
  const b = await chromium.launch();
  for (const w of [320, 373, 412]) {
    const m = await pagina(b, 'movil', { viewport: { width: w, height: 830 } });
    const r = await m.evaluate(() => { const fuera = []; document.querySelectorAll('.lista .grupo-ru').forEach((t) => { const c = t.getBoundingClientRect(); t.querySelectorAll('*').forEach((n) => { const x = n.getBoundingClientRect(); if (x.width && (x.left < c.left - 5 || x.right > c.right + 5)) fuera.push(`${t.dataset.id} ${n.className} ${Math.round(x.left)}–${Math.round(x.right)}`); }); }); return { fuera, ancho: document.documentElement.scrollWidth, grupos: document.querySelectorAll('.grupo-ru').length }; });
    ver(`${w}px: nada se sale`, r.grupos === 2 && !r.fuera.length && r.ancho <= w, r);
    if (w === 373) await m.locator('.grupo-ru').first().scrollIntoViewIfNeeded(), await m.screenshot({ path: process.argv[2] || 'grupo.png' });
  }
  fin(); await b.close();
})().catch((e) => { console.log('CORTÓ', e.message.slice(0, 500), errores); process.exit(1); });
