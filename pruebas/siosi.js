// "Sí o sí hoy" y "Después", rutinas de solo horario ocultas en la vista simple y "Reiniciar desde hoy".
// node siosi.js cel | simple | compu [claro]
const { chromium, srv, pagina, ver, dato, iso, errores, fin } = require('./comun.js');
const modo = process.argv[2] || 'simple', claro = process.argv.includes('claro'), cel = modo !== 'compu';
const a = Date.now() - 40 * 864e5, hoy = iso(), ayer = iso(-1);
const T = (id, titulo, x) => ({ creada: a, actualizada: a, completada: null, notas: '', id, titulo, estado: 'activa', padreId: 'sueltas', ...x });
const dia = (clase, x = {}) => ({ estado: 'rutina', regla: { frecuencia: 'diaria', clase, desde: iso(-30) }, ...x });
const reg = (...d) => ({ registro: Object.fromEntries(d.map((n) => [iso(n), 'hecha'])) });
const S = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  [T('sueltas', 'Tareas sueltas', { padreId: null, objetivo: true, sistema: true, creada: 0 }),
    T('pil', 'Comprar pilas', { compromiso: hoy, ordenHoy: 1 }), T('for', 'Presentar el formulario', { compromiso: hoy, hora: '16:00', ordenHoy: 2 }),
    T('plo', 'Llamar al plomero', { compromiso: hoy, ordenHoy: 3 }), T('pap', 'Ordenar papeles', { ordenHoy: 4 }), T('reu', 'Preparar la charla', { compromiso: hoy, hora: '12:00', horaFin: '12:20', ordenHoy: 5 }),
    T('vie', 'Llevar la bici', { compromiso: ayer, siosi: { dia: ayer, orden: 0 } }), T('vi2', 'Vieja común', { compromiso: ayer }),
    T('alm', 'Almuerzo', dia('bloque', { hora: '11:30', horaFin: '12:40' })), T('des', 'Desayuno', dia('bloque', { hora: '10:00', horaFin: '11:00' })),
    T('lee', 'Leer', dia('tilde', reg(-3, -1))), T('p1', 'Estirar', dia('tilde', reg(-2, -1))), T('p2', 'Caminar', dia('tilde', reg(-1))), T('gru', 'Mañana activa', dia('tilde', { esGrupo: true, pasos: ['p1', 'p2'] })),
  ].forEach((x) => srv.filas.set(`tareas:${x.id}`, { user_id: 'U1', tabla: 'tareas', id: x.id, datos: x, actualizada: x.actualizada, modificado: new Date(a).toISOString() }));
  const b = await chromium.launch();
  const p = await pagina(b, cel ? 'movil' : 'compu', { hora: new Date(`${hoy}T10:45:00-03:00`), deviceScaleFactor: 1, colorScheme: claro ? 'light' : 'dark' }, cel ? `localStorage.setItem('vistaMovil','${modo === 'cel' ? 'avanzada' : 'simple'}');localStorage.setItem('temaMovil','${claro ? 'claro' : 'oscuro'}');localStorage.setItem('verHuecos','1');` : "localStorage.setItem('verHuecos','1');");
  const foto = (n) => p.screenshot({ path: `/tmp/vid/ss-${modo}${claro ? '-claro' : ''}-${n}.png` });
  const FILA = cel ? '.lista.pendientes > .ss-fila' : '[data-lista=hoy] > .ss-fila';
  const arriba = () => p.$$eval(FILA, (xs) => xs.map((x) => `${x.className.includes('ss-uno') ? '1' : '2'}:${x.dataset.id || x.dataset.dragId}`).sort().join(' ')); // qué está en cada lugar
  const lista = () => p.$eval(cel ? '.lista.pendientes' : '[data-lista=hoy]', (l) => [...l.children].map((x) => x.dataset.id || x.dataset.dragId || (x.dataset.huecoIni ? `libre ${x.textContent.match(/\d\d:\d\d–\d\d:\d\d/)}` : x.className)));
  const igual = async (n, f, q) => { const v = await f(); ver(n, q instanceof RegExp ? q.test(String(v)) : String(v) === String(q), v); };
  const aviso = () => p.$eval(cel ? '#aviso-movil span' : '#deshacer', (x) => x.textContent).catch(() => '');
  const deshacer = async () => { await p.click(cel ? '#aviso-movil button' : '#deshacer button >> nth=0'); await S(500); };
  const marcar = async (id, v) => {
    if (cel) {
      await p.click(`.pendientes [data-id="${id}"] .titulo`);
      await S(500); await p.click(`[data-siosi-v=${v}]`); await S(400); await foto('ficha'); await p.click('.fi-cerrar');
    } else { await p.click(`.columna-hoy [data-drag-id="${id}"]`, { button: 'right' }); await S(200); await foto('menu'); await p.click(`[data-m=siosi-${v}]`); }
    await S(600);
  };
  const espera = async (n, f, d) => { for (let i = 0; i < 25 && !f(); i++) await S(200); ver(n, !!f(), d?.() || ''); }; // la compu sube con una pausa
  const tildar = async (id) => { await p.click(cel ? `.lista.pendientes [data-id="${id}"] .caja` : `[data-lista=hoy] [data-drag-id="${id}"] .caja`); await S(600); };

  // En la avanzada no hay aviso al completar: se destilda en lo hecho.
  const destildar = async (id) => { if (modo === 'cel') { await p.click(`.diario [data-id="${id}"] .caja`); await S(600); } else await deshacer(); };

  await foto('0');
  // Lo que quedó de ayer
  await igual('pregunta por la que quedó sin hacer', () => p.$$eval('.ss-pregunta', (x) => x.map((y) => y.dataset.pregunta)), 'vie');
  await p.click(cel ? '.vj-cab' : '[data-a=verAtrasadas]'); await S(300);
  await igual('primera en Sin hacer, con la marca', () => p.$eval(cel ? '.viejas li' : '.atr-lista li', (x) => x.textContent), /Sí o sí.*Llevar la bici/s);
  await foto('viejas'); await p.click(cel ? '.vj-cab' : '[data-a=verAtrasadas]');
  await p.click('.ss-pregunta [data-v=no]'); await S(500); await espera('No: sigue en Sin hacer, sin marca', () => !dato('vie').siosi && dato('vie').compromiso === ayer); ver('y no pregunta más', !(await p.$('.ss-pregunta')));
  await deshacer(); await p.click('.ss-pregunta [data-v=si]'); await S(500); await igual('Sí: pasa a hoy en el primer lugar', arriba, '1:vie'); await espera('y su día es hoy', () => dato('vie').compromiso === hoy);
  await deshacer(); await igual('Deshacer la devuelve', arriba, '');

  if (modo === 'simple') {
    const l = (await lista()).join(' | ');
    ver('simple: sin las de solo horario', !/r:alm|r:des/.test(l), l);
    ver('su horario sigue ocupado', /libre 11:00–11:30/.test(l) && /libre 12:40–16:00/.test(l), l);
    ver('el choque se sigue marcando', !!(await p.$('.pendientes [data-id=reu] .marca-choque')));
    await igual('el número no las cuenta', () => p.$eval('.contador', (x) => x.textContent), '6');
  } else {
    const l = (await lista()).join(' | '); ver('acá se siguen viendo', /r:alm/.test(l) && /r:des/.test(l), l);
    if (cel) await igual('y se cuentan', () => p.$eval('.contador', (x) => x.textContent), '8');
  }

  // Marcar
  await marcar('for', 'uno'); await igual('primera marcada', arriba, '1:for');
  const ids = async () => (await lista()).filter((x) => /^(r:|\w{3}$)/.test(x)).map((x) => x.replace(/^r:(\w+):.*/, '$1')), sinLibres = async () => (await ids()).filter((x) => !['des', 'alm'].includes(x)).join();
  await igual('con hora: en su lugar, una sola vez', sinLibres, /^reu,for,/); ver('con su hora a la izquierda y la etiqueta', !!(await p.$(`${FILA} .hora-tarea, ${FILA} .f2-hora`)) && /Sí o sí hoy/.test(await p.$eval(FILA, (x) => x.textContent)));
  await marcar('plo', 'dos'); await igual('las dos', arriba, '1:for 2:plo'); await igual('sin hora: primera entre las sin hora', sinLibres, /^reu,for,plo,/); ver('nada fijo arriba ni repetido', (await p.$$('.siosi, .ss-arriba, .ss-hecha')).length === 0 && (await ids()).filter((x) => x === 'for').length === 1);
  await espera('guardado', () => dato('plo').siosi?.dia === hoy); await p.evaluate(() => scrollTo(0, 150)); await S(cel ? 6500 : 300); await foto('1');
  await marcar('pil', 'uno'); await igual('la nueva entra y baja la otra', arriba, '1:pil 2:for'); await igual('avisa', aviso, /Presentar el formulario" baja a Después · "Llamar al plomero" vuelve a la lista/);
  await deshacer(); await igual('Deshacer', arriba, '1:for 2:plo');
  await tildar('for'); await igual('completar la primera: sube la segunda, sin renglón de hecho', arriba, '1:plo'); await espera('completada', () => dato('for').estado === 'completada'); ver('la hecha ya no está destacada', !(await ids()).includes('for')); await foto('2');
  await destildar('for'); await igual('destildarla: vuelve a su lugar', arriba, '1:for 2:plo');
  await tildar('plo'); await igual('completar la segunda: la primera sigue', arriba, '1:for'); await destildar('plo');
  await marcar('for', 'uno'); await igual('elegirla de nuevo le quita la marca', arriba, '1:plo');
  if (!cel) { await p.click(`${FILA} .item-texto`); await S(600); ver('el nombre abre la ficha, con las opciones', !!(await p.$('.fi-acc [data-siosi-v=uno].on'))); await p.keyboard.press('Escape'); }

  // Reiniciar el cumplimiento
  if (modo === 'cel') {
    await p.click('[data-p=rutinas]'); await S(400); await p.click('[data-id=gru][data-a=rutVer], [data-id=gru]'); await S(400); await foto('grupo');
    await p.click('[data-a=rutReiniciar]'); await S(500); ver('grupo reiniciado', dato('gru').regla.desde === hoy && dato('p1').registro[ayer] === 'hecha', dato('gru').regla); ver('ya no se ofrece', !(await p.$('[data-a=rutReiniciar]'))); await foto('grupo2');
    await deshacer(); ver('Deshacer', dato('gru').regla.desde === iso(-30));
  } else if (modo === 'compu') {
    await p.click('[data-a=vistaObj][data-v=rutinas]'); await S(400);
    const desde = () => dato('gru').regla.desde;
    await p.locator('.columna-obj [data-a=menuRutina][data-id=gru]').first().click({ force: true }); await S(300); await foto('menu-ru');
    await p.click('[data-m=reiniciar]', { timeout: 3000 }); await espera('grupo reiniciado desde hoy', () => desde() === hoy, desde); await foto('ru');
    await p.locator('.columna-obj [data-a=menuRutina][data-id=gru]').first().click({ force: true }); await S(200); ver('ya no se ofrece', !(await p.$('[data-m=reiniciar]'))); await p.keyboard.press('Escape');
    await deshacer(); await espera('Deshacer', () => desde() === iso(-30), desde);
  }
  fin(); await b.close(); process.exit(0);
})().catch((e) => { console.log('ERR', e.message.slice(0, 600), errores); process.exit(1); });
