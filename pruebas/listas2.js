// Listas con casilla, desactivar y títulos; completar desde "Sin hacer"; y avisos sin permiso.
// node listas2.js compu | cel | simple
const { chromium, srv, pagina, ver, dato, iso, errores, fin } = require('./comun.js');
const modo = process.argv[2] || 'cel', cel = modo !== 'compu';
const a = Date.now() - 40 * 864e5, hoy = iso(), ayer = iso(-1);
const T = (id, titulo, x) => ({ creada: a, actualizada: a, completada: null, notas: '', id, titulo, estado: 'activa', padreId: 'sueltas', ...x });
const S = (ms) => new Promise((r) => setTimeout(r, ms));
const I = (id, txt, x = {}) => ({ id, txt, ...x }), F = { falta: true, faltaA: a };
(async () => {
  [T('sueltas', 'Tareas sueltas', { padreId: null, objetivo: true, sistema: true, creada: 0 }),
    T('sup', 'Súper', { estado: 'lista', padreId: null, items: [I('le', 'Leche', F), I('pa', 'Pan'), I('ye', 'Yerba', F)] }),
    T('com', 'Hacer las compras', { compromiso: hoy, listas: [{ id: 'sup', modo: 'falta', ok: [] }] }),
    T('v1', 'Comprar pilas', { compromiso: ayer, siosi: { dia: ayer, orden: 0 } }), T('v2', 'Llevar la bici', { compromiso: iso(-3), hora: '10:00', horaFin: '11:30' }),
  ].forEach((x) => srv.filas.set(`tareas:${x.id}`, { user_id: 'U1', tabla: 'tareas', id: x.id, datos: x, actualizada: x.actualizada, modificado: new Date(a).toISOString() }));
  const b = await chromium.launch();
  // El permiso de notificaciones se simula: window.PERMISO lo cambia, como si fueran los ajustes del celular.
  const permiso = `window.PERMISO=localStorage.getItem('permisoPrueba')||'default';window.AVISOS=[];window.Notification=class{constructor(t){if(window.PERMISO!=='granted')throw new TypeError('sin permiso');window.AVISOS.push(t)}static get permission(){return window.PERMISO}static async requestPermission(){window.PIDIO=1;return window.PERMISO=window.RESPONDE||'granted'}};`;
  const p = await pagina(b, cel ? 'movil' : 'compu', { hora: new Date(`${hoy}T10:45:00-03:00`) }, cel ? `${permiso}localStorage.setItem('vistaMovil','${modo === 'cel' ? 'avanzada' : 'simple'}');localStorage.setItem('hoy-avisos',JSON.stringify({activo:true,cita:30,tarea:10,rutina:10}));` : '');
  const foto = (n) => p.screenshot({ path: `/tmp/vid/l2-${modo}-${n}.png` });
  const espera = async (n, f, d) => { for (let i = 0; i < 30 && !f(); i++) await S(200); ver(n, !!f(), d?.() || ''); };
  const aviso = () => p.$eval(cel ? '#aviso-movil span' : '#deshacer', (x) => x.textContent).catch(() => '');
  const deshacer = async () => { await p.click(cel ? '#aviso-movil button' : '#deshacer button >> nth=0'); await S(500); };
  const hay = (s) => p.locator(s).count();

  // Avisos
  if (cel) {
    ver('Hoy dice que falta el permiso', /dejaron de funcionar/.test(await p.locator('.av-falta').innerText())); await foto('permiso');
    await p.evaluate(() => { window.PERMISO = 'denied'; }); await p.click('[data-a=permitirAvisos]'); await S(300);
    ver('bloqueados: explica cómo', /información de la app/.test(await p.locator('#hoja-avisos').innerText()) && !(await hay('[data-permitir]')) && !(await hay('[data-probar]'))); await foto('bloqueado');
    await p.evaluate(() => { window.PERMISO = 'granted'; document.dispatchEvent(new Event('visibilitychange')); }); await S(500);
    ver('al volver con el permiso, se corrige solo', !(await hay('.av-falta')) && !(await hay('.av-mal')));
    await p.click('[data-probar]'); await S(200); ver('Probar muestra el aviso', (await p.evaluate(() => window.AVISOS.join())) === 'Aviso de prueba');
    await p.evaluate(() => { window.PERMISO = 'default'; document.dispatchEvent(new Event('visibilitychange')); }); await S(400);
    ver('en el cuadro también está el botón', await hay('[data-permitir]') === 1); await p.click('[data-probar]'); await S(500); ver('Probar sin permiso lo pide', await p.evaluate(() => window.PIDIO === 1) && !(await hay('[data-permitir]')));
    await p.click('#hoja-avisos [data-cerrar]'); ver('sin cartel en Hoy', !(await hay('.av-falta')));
  }

  // Sin hacer
  const cab = cel ? '.vj-cab' : '.atr-cab', fila = (t) => p.locator(cel ? '.viejas li' : '.atr-fila', { hasText: t });
  await p.click(cab); await S(300); await foto('sinhacer');
  await fila('Comprar pilas').locator('.caja').click(); await S(500);
  ver('avisa en qué día', /^Completada ayer: Comprar pilas/.test(await aviso()), await aviso()); ver('sale de la lista y no pregunta más', !(await fila('Comprar pilas').count()) && !(await hay('.ss-pregunta')));
  const fin_ = (d, h) => new Date(`${d}T${h}:00-03:00`).getTime();
  await espera('hecha ayer, al final del día', () => dato('v1').estado === 'completada' && dato('v1').completada === fin_(ayer, '23:59'), () => dato('v1'));
  if (!cel) ver('no suma en Hecho hoy', !/pilas/.test(await p.locator('.columna-hecho').innerText()));
  await deshacer(); ver('Deshacer la devuelve', await fila('Comprar pilas').count() === 1); await espera('activa otra vez', () => dato('v1').estado === 'activa' && !dato('v1').completada);
  await fila('Llevar la bici').locator('.caja').click(); await espera('con horario: su hora de fin', () => dato('v2').completada === fin_(iso(-3), '11:30'), () => dato('v2')); ver('dice el día', /^Completada el /.test(await aviso()), await aviso());

  // Listas
  await p.click(modo === 'simple' ? '.fila-avisos[data-a=listas]' : cel ? '[data-p=listas]' : '[data-v=listas]'); await S(400);
  const it = (t) => p.locator('.ls-item', { hasText: t }), items = () => dato('sup').items, uno = (t) => items().find((x) => x.txt === t);
  const clases = () => p.$$eval('.ls-item', (e) => e.map((x) => x.className.replace('ls-item ', '')).join());
  ver('lo cargado se conserva', await clases() === 'falta,ok,falta', await clases()); ver('sin la etiqueta falta', !(await hay('.ls-pf')) && !/\bfalta\b/.test(await p.locator('.ls-items').innerText()));
  await it('Leche').locator('.ls-txt').click(); await S(400); ver('tocar tilda', await clases() === 'ok,ok,falta' && /Falta 1 de 3/.test(await p.locator('.ls-cab').innerText())); await espera('guardado', () => !uno('Leche').falta);
  await p.click('[data-ls=destildarTodo]'); await S(400); ver('Destildar todo', await clases() === 'falta,falta,falta' && !(await hay('[data-ls=destildarTodo]')));
  // nombre
  await it('Pan').locator('[data-ls=menu]').click(); await S(200); await foto('menu'); await it('Pan').locator('[data-ls=nombrar]').click(); await S(200);
  await p.keyboard.type('Pan integral'); await p.keyboard.press('Enter'); await S(500); ver('cambiar nombre', await it('Pan integral').count() === 1 && !(await hay('input.ls-txt'))); await espera('guardado', () => uno('Pan integral')?.falta);
  await it('Pan integral').locator('[data-ls=menu]').click(); await p.click('[data-ls=nombrar]'); await p.keyboard.type('Otro'); await p.keyboard.press('Escape'); await S(400); ver('Escape no lo cambia', await it('Pan integral').count() === 1 && !(await hay('input.ls-txt')));
  // desactivar
  await it('Yerba').locator('[data-ls=menu]').click(); await p.click('[data-ls=alternar]'); await S(400);
  ver('desactivado: atenuado, sin casilla, no cuenta', await clases() === 'falta,falta,off' && !(await it('Yerba').locator('.ls-caja').count()) && /Faltan 2 de 2/.test(await p.locator('.ls-cab').innerText()), await clases()); ver('avisa', /Desactivado: Yerba/.test(await aviso()));
  await p.click('[data-ls=tildarTodo]'); await S(300); ver('Tildar todo no lo toca', await clases() === 'ok,ok,off'); await espera('sigue desactivado', () => uno('Yerba').off && uno('Yerba').falta); await p.click('[data-ls=destildarTodo]'); await S(300);
  // títulos
  await p.click('[data-ls=titulo]'); await p.keyboard.type('Limpieza'); await p.keyboard.press('Enter'); await S(300); await p.keyboard.type('Lavandina'); await p.keyboard.press('Enter'); await S(400);
  ver('título y después ítem', await clases() === 'falta,falta,off,ls-tit,falta', await clases()); await p.keyboard.type('Vacío'); await p.click('[data-ls=titulo]'); await S(400); ver('con texto escrito, entra como título', /ls-tit$/.test(await clases())); ver('los títulos no cuentan', /Faltan 3 de 3/.test(await p.locator('.ls-cab').innerText()));
  await foto('lista'); await espera('nube', () => items().length === 6);
  await p.evaluate(() => document.activeElement.blur());
  ver('sin desborde', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // dentro de la tarea
  const abrir = async () => { if (modo === 'simple') await p.click('.cab-volver'); else if (cel) await p.click('[data-p=hoy]'); await S(300); await p.click(cel ? '.pendientes [data-id=com] .titulo' : '.columna-hoy [data-drag-id=com] .item-texto'); await S(500); };
  await abrir(); const orden = () => p.$$eval('.le-lista .le-tit, .le-lista .le-item', (e) => e.map((x) => (x.matches('.le-tit') ? `[${x.textContent}]` : x.querySelector('span').textContent)).join());
  ver('en la tarea: por título, sin el vacío ni el desactivado', await orden() === 'Leche,Pan integral,[Limpieza],Lavandina', await orden());
  await p.locator('.le-item', { hasText: 'Leche' }).click(); await S(400); ver('lo tildado queda en su grupo', await orden() === 'Pan integral,Leche,[Limpieza],Lavandina', await orden()); await p.locator('.le-lista').scrollIntoViewIfNeeded(); await foto('tarea');
  await p.fill('.le-nuevo input', 'yerba'); await p.press('.le-nuevo input', 'Enter'); await S(500); ver('volver a agregarlo lo reactiva', /Yerba/.test(await orden())); await espera('sin duplicar', () => !uno('Yerba').off && uno('Yerba').falta && items().length === 6, () => items());
  if (cel) await p.click('#hoja-ficha .fi-cerrar'); else { await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.mouse.click(5, 5); }
  await S(400);
  // borrar el título no borra sus ítems
  await p.click(modo === 'simple' ? '.fila-avisos[data-a=listas]' : cel ? '[data-p=listas]' : '[data-v=listas]'); await S(300);
  await p.locator('.ls-tit', { hasText: 'Limpieza' }).locator('[data-ls=menu]').click(); ver('un título no se desactiva', !(await hay('[data-ls=alternar]'))); await p.click('.ls-menu [data-ls=quitar]'); await S(400); ver('borrar el título deja sus ítems', await it('Lavandina').count() === 1 && !(await it('Limpieza').count()));
  fin(); await b.close(); process.exit(0);
})().catch((e) => { console.log('ERR', e.message.slice(0, 600), errores); process.exit(1); });
