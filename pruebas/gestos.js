// Deslizar a la derecha (mañana), mantener apretada (horario), "SIOS" al agregar, sin número azul y accesos directos del ícono.
// node gestos.js cel | simple | compu
const { chromium, srv, pagina, ver, dato, iso, errores, fin } = require('./comun.js');
const modo = process.argv[2] || 'simple', cel = modo !== 'compu';
const a = Date.now() - 40 * 864e5, hoy = iso(), manana = iso(1);
const T = (id, titulo, x) => ({ creada: a, actualizada: a, completada: null, notas: '', id, titulo, estado: 'activa', padreId: 'sueltas', ...x });
const S = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  [T('sueltas', 'Tareas sueltas', { padreId: null, objetivo: true, sistema: true, creada: 0 }),
    T('pil', 'Comprar pilas', { compromiso: hoy, ordenHoy: 1 }), T('for', 'Presentar el formulario', { compromiso: hoy, hora: '16:00', horaFin: '16:30', ordenHoy: 2 }),
    T('plo', 'Llamar al plomero', { compromiso: hoy, ordenHoy: 3 }), T('cit', 'Dentista', { padreId: null, tipo: 'cita', fecha: hoy, inicio: '15:00' }),
    T('lee', 'Leer', { estado: 'rutina', regla: { frecuencia: 'diaria', clase: 'tilde', desde: iso(-3) } }),
  ].forEach((x) => srv.filas.set(`tareas:${x.id}`, { user_id: 'U1', tabla: 'tareas', id: x.id, datos: x, actualizada: x.actualizada, modificado: new Date(a).toISOString() }));
  const b = await chromium.launch();
  const p = await pagina(b, cel ? 'movil' : 'compu', { hora: new Date(`${hoy}T10:45:00-03:00`) }, cel ? `localStorage.setItem('vistaMovil','${modo === 'cel' ? 'avanzada' : 'simple'}');` : '');
  const foto = (n) => p.screenshot({ path: `/tmp/vid/ge-${modo}-${n}.png` });
  const espera = async (n, f, d) => { for (let i = 0; i < 25 && !f(); i++) await S(200); ver(n, !!f(), d?.() || ''); };
  const aviso = () => p.$eval(cel ? '#aviso-movil span' : '#deshacer', (x) => x.textContent).catch(() => '');
  const deshacer = async () => { await p.click(cel ? '#aviso-movil button' : '#deshacer button >> nth=0'); await S(400); };
  const porNombre = (t) => [...srv.filas.values()].map((x) => x.datos).find((x) => x.titulo === t);
  const lugar = async () => (await p.$$eval('.ss-fila', (xs) => xs.map((x) => `${x.className.includes('ss-uno') ? 1 : 2}:${/pilas|plomero|luz|agua|gas/.exec(x.textContent)}`))).sort().join(' ');

  ver('sin número azul', !(await p.$(cel ? '.cab .contador' : '.columna-hecho .contador')));

  if (cel) {
    const cdp = await p.context().newCDPSession(p);
    const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const sel = (id) => `.lista.pendientes > [data-id^="${id}"]`;
    const punto = async (id) => { const l = p.locator(`${sel(id)} .titulo`).first(); await l.scrollIntoViewIfNeeded(); const r = await l.boundingBox(); return [Math.max(40, r.x + 12), r.y + r.height / 2]; };
    const desliza = async (id, dx, { antes, suelta = true } = {}) => { const [x0, y] = await punto(id), x = dx < 0 ? 200 : x0; await t('touchStart', x, y); for (let i = 1; i <= 10; i++) { await t('touchMove', x + dx * i / 10, y); await S(15); } await antes?.(); if (suelta) { await t('touchEnd'); await S(500); } };
    const aprieta = async (id, ms = 550) => { const [x, y] = await punto(id); await t('touchStart', x, y); await S(ms); await t('touchEnd'); await S(400); };
    const hay = (s) => p.locator(s).count();

    // Deslizar a la derecha
    await desliza('for', 70); ver('corto: vuelve a su lugar', dato('for').compromiso === hoy && !(await hay('#fondo-borrar')) && await p.$eval(sel('for'), (x) => x.style.transform) === '');
    await desliza('for', 190, { antes: () => foto('manana') }); ver('avisa con la hora', await aviso() === 'Pasada para mañana, 16:00', await aviso());
    await espera('a mañana, misma hora', () => dato('for').compromiso === manana && dato('for').hora === '16:00' && dato('for').horaFin === '16:30', () => dato('for')); ver('no queda en hoy', !(await hay(sel('for'))));
    await deshacer(); await espera('Deshacer la devuelve', () => dato('for').compromiso === hoy);
    await desliza('cit', 190); ver('una cita no se mueve', dato('cit').fecha === hoy && !(await hay('#fondo-borrar')));
    await desliza('r:lee', 190); ver('una rutina tampoco', await hay(sel('r:lee')) === 1 && !(await hay('#fondo-borrar')));
    await desliza('pil', -90); ver('a la izquierda sigue Eliminar', await p.locator('#fondo-borrar [data-borrar]').isVisible()); await foto('eliminar');
    await p.clock.runFor(31000); ver('la actualización no saca Eliminar', await hay('#fondo-borrar [data-borrar]') === 1);
    await desliza('pil', 190); ver('volver a la derecha solo la cierra', !(await hay('#fondo-borrar')) && dato('pil').compromiso === hoy);
    // La actualización de cada 30 segundos no corta el gesto
    await desliza('plo', 190, { suelta: false }); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.clock.runFor(31000); await S(500);
    ver('sigue a mitad de camino', /translateX\([1-9]/.test(await p.$eval(sel('plo'), (x) => x.style.transform)) && await hay('#fondo-borrar') === 1); await t('touchEnd'); await S(500);
    ver('sin hora: aviso', await aviso() === 'Pasada para mañana', await aviso()); await deshacer();

    // Mantener apretada
    await aprieta('plo'); ver('abre el horario', await hay('#hoja-horario') === 1); await foto('horario'); ver('y nada más', !(await hay('#hoja-ficha')));
    await p.evaluate(() => document.getElementById('hoja-horario')?.remove());
    await aprieta('for'); ver('con hora también', await hay('#hoja-horario') === 1); await p.evaluate(() => document.getElementById('hoja-horario')?.remove());
    await aprieta('cit'); ver('una cita no', !(await hay('#hoja-horario'))); await p.evaluate(() => document.querySelectorAll('.hoja-fondo').forEach((x) => x.remove()));
    await aprieta('plo', 60); ver('un toque abre la ficha, no el horario', await hay('#hoja-ficha') === 1 && !(await hay('#hoja-horario'))); await p.click('.fi-cerrar'); await S(400);
    if (modo === 'simple') {
      const orden = () => p.$$eval('.lista.pendientes > .tarea', (x) => x.map((y) => y.dataset.id.slice(0, 3)).join()); const o = await orden();
      const [x, y] = await punto('plo'), [, y2] = await punto('pil'); await t('touchStart', x, y); await S(500); for (let i = 1; i <= 14; i++) { await t('touchMove', x, y + (y2 - 14 - y) * i / 14); await S(30); } await S(200); await t('touchEnd'); await S(700);
      ver('apretada y movida cambia de lugar', await orden() !== o && !(await hay('#hoja-horario')), [o, await orden()]);
    }
  }

  // SIOS
  const agregar = async (txt, pista) => {
    if (cel) { await p.click('[data-a=agregar]'); await p.fill('#hoja-agregar [name=titulo]', txt); } else await p.fill('#ingreso-hoy', txt);
    const v = await p.$eval('.pista-sios', (x) => x.textContent); ver(`"${txt}" muestra "${pista}"`, v === pista, v); await foto('sios');
    await p.press(cel ? '#hoja-agregar [name=titulo]' : '#ingreso-hoy', 'Enter'); await S(900);
  };
  await agregar('Pagar la luz sios', '★ Sí o sí hoy'); ver('en el primer lugar', await lugar() === '1:luz', await lugar()); await espera('sin la palabra', () => porNombre('Pagar la luz')?.siosi);
  await deshacer(); ver('Deshacer saca la marca', await lugar() === '', await lugar()); await espera('y no la tarea', () => porNombre('Pagar la luz')?.estado === 'activa' && !porNombre('Pagar la luz').siosi);
  await agregar('SIOS pagar el agua', '★ Sí o sí hoy'); await agregar('Pagar el gas, Sios', '★ Después'); ver('la segunda, a Después', await lugar() === '1:agua 2:gas', await lugar());
  await agregar('Llamar por la luz sios', '★ Después'); ver('ocupados: reemplaza a Después', await lugar() === '1:agua 2:luz', await lugar()); ver('avisa', /Después: Llamar por la luz · "Pagar el gas" vuelve a la lista/.test(await aviso()), await aviso());
  if (!cel) ver('el cursor sigue en el campo', await p.evaluate(() => document.activeElement?.id) === 'ingreso-hoy');
  await agregar('Ver los siosis', ''); await agregar('sios', ''); await espera('sola, queda como nombre', () => porNombre('sios') && !porNombre('sios').siosi);
  await foto('lista');

  // Accesos directos
  if (cel) {
    const m = await (await fetch('http://localhost:4173/manifest-movil.webmanifest')).json(); ver('tres accesos', m.shortcuts.length === 3);
    for (const [i, tipo] of ['tarea', 'cita', 'info'].entries()) {
      const s = m.shortcuts[i], ic = await fetch(new URL(s.icons[0].src, 'http://localhost:4173/')); ver(`${tipo}: ícono`, ic.headers.get('content-type') === 'image/png');
      await p.goto(new URL(s.url, 'http://localhost:4173/').href); await S(900);
      ver(`${tipo}: cuadro abierto en su tipo, con el cursor`, await p.$eval('.chip-ag.on', (x) => x.dataset.tipo) === tipo && await p.evaluate(() => document.activeElement?.name) === 'titulo' && await p.locator('#hoja-agregar').count() === 1); ver('dirección limpia', !p.url().includes('agregar'));
      if (tipo === 'cita') await foto('acceso');
    }
    await p.click('[data-cerrar]'); ver('al cerrar queda en Hoy', await p.locator('.lista.pendientes').count() === 1 && !(await p.locator('#hoja-agregar').count()));
  }
  fin(); await b.close(); process.exit(0);
})().catch((e) => { console.log('ERR', e.message.slice(0, 600), errores); process.exit(1); });
