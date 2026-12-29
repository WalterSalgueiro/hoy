const K = require('./comun.js'); const { ver, dato, srv } = K; const S = (x) => new Promise((r) => setTimeout(r, x)); require('fs').mkdirSync('/tmp/vid', { recursive: true });
const I = K.iso, hoy = I(), hora = new Date(`${hoy}T06:10:00-03:00`), a = hora.getTime() - 864e5;
const T = (id, titulo, x) => srv.filas.set(`tareas:${id}`, { user_id: 'U1', tabla: 'tareas', id, actualizada: a, modificado: new Date(a).toISOString().replace('Z', '000+00:00'), datos: { id, actualizada: a, titulo, creada: a, completada: null, notas: '', estado: 'activa', padreId: 'hogar', ...x } });
const R = (id, t, x, clase = 'tilde') => T(id, t, { estado: 'rutina', regla: { frecuencia: 'diaria', clase, desde: I(-60) }, ...x });
srv.filas.clear(); K.semilla(); for (const k of [...srv.filas.keys()]) if (/tareas:(t1|t2|t3|r1)|sesiones/.test(k)) srv.filas.delete(k);
R('vac', 'Arranque del día', { hora: '06:00', esGrupo: true, pasos: [] });
R('gim', 'Gim', { hora: '07:00', horaFin: '08:15', regla: { frecuencia: 'semanal', dias: [1, 2, 3, 4, 5, 6], clase: 'tilde', desde: I(-60) } });
R('des', 'Merienda. Preparar. Tomar', { hora: '09:00', horaFin: '09:40' }, 'bloque'); R('cen', 'Merienda. Prepararla ya', { hora: '19:30', horaFin: '21:00' }, 'bloque');
R('p1', 'Ordenar el escritorio', { duracion: 10 }); R('p2', 'Leer', { duracion: 20 }); R('gr', 'Cierre del día', { hora: '21:30', esGrupo: true, pasos: ['p1', 'p2'] });
R('pz', 'Bloque en pausa', { hora: '15:00', horaFin: '16:00', pausada: I(-2) }, 'bloque');
(async () => {
  const b = await K.chromium.launch(), parte = process.argv[2] || '';
  if (parte.startsWith('compu')) {
    const p = await K.pagina(b, 'compu', { hora, viewport: { width: 2000, height: 900 }, ...(parte === 'compuclaro' ? { colorScheme: 'light' } : {}) }, "localStorage.setItem('vistaObj','rutinas');"); p.setDefaultTimeout(6000);
    await S(400); await p.screenshot({ path: `/tmp/vid/t-ancha${parte}1.png` });
    const f = (id) => p.locator(`.ru-fila[data-ru-fila="${id}"]`).first(), t = (id) => f(id).innerText();
    ver('grupo', /Grupo · 2 pasos/.test(await t('gr')), await t('gr')); ver('tilda', /Se tilda/.test(await t('gim'))); ver('fija', /Solo horario/.test(await t('des')) && !/solo bloque/.test(await t('des')), await t('des')); ver('fija sin cumplimiento', !(await f('des').locator('.ru-sem').count())); ver('paso sin tipo', !/Se tilda/.test(await t('p1')));
    ver('sin ☀ en grupos', !/☀ (Cierre|Comienzo|Grupo)/.test(await p.innerText('body')));
    ver('horario completo', /09:00\s*–09:40/.test(await t('des')) && /21:30\s*–22:00/.test(await t('gr')), await t('gr')); ver('sin repetir', !/Todos los días/.test(await t('des')) && /Cuidado del Hogar/.test(await t('des')) && /L-M-X-J-V-S/.test(await t('gim')));
    const pct = () => p.innerText('.ru-resumen'); ver('porcentaje solo de lo que se tilda', /· 0% esta semana/.test(await pct()), await pct());
    ver('vacío limpio', await f('vac').locator('.ru-sin-pasos').count() === 1 && !(await f('vac').locator('.ru-sem').count()) && !/—/.test(await t('vac')), await t('vac'));
    // pasos nuevos, uno tras otro
    await f('vac').locator('.ru-sin-pasos').click(); await S(200); ver('foco para escribir', await p.evaluate(() => document.activeElement.classList.contains('so-buscar'))); await p.keyboard.type('Tomar agua'); await p.screenshot({ path: `/tmp/vid/t-ancha${parte}3.png` }); await p.keyboard.press('Enter'); await S(500);
    ver('se reabre', await p.evaluate(() => document.activeElement.classList.contains('so-buscar') && !document.activeElement.value)); await p.keyboard.type('Estirar'); await p.click('.so-crear'); await S(500); await p.keyboard.type('gim'); await p.keyboard.press('Enter'); await S(3000);
    const ps = dato('vac').pasos; ver('dos nuevos y uno que existía', ps.length === 3 && dato(ps[0]).titulo === 'Tomar agua' && dato(ps[0]).duracion === 10 && dato(ps[1]).titulo === 'Estirar' && ps[2] === 'gim', dato('vac')); await p.screenshot({ path: `/tmp/vid/t-ancha${parte}4.png` });
    // crear por tipo
    const n = () => p.locator('.ru-fila').count(), n0 = await n(); await p.keyboard.press('Escape');
    await p.click('[data-a=tipoRutina][data-v=grupo]'); await p.click('.ru-crear'); await S(300); ver('pide el nombre', await n() === n0 && /Falta el nombre del grupo/.test(await p.innerText('body')));
    await p.fill('#nueva-rutina', 'Tarde libre'); await p.keyboard.press('Enter'); await S(500); ver('grupo creado, listo para cargar', /Agregar paso a Tarde libre/.test(await p.innerText('#selector-desde'))); await p.keyboard.press('Escape');
    await p.fill('#nueva-rutina', 'Siesta'); await p.click('[data-a=tipoRutina][data-v=bloque]'); ver('no pierde lo escrito', await p.inputValue('#nueva-rutina') === 'Siesta'); await p.click('.ru-crear'); await S(300); await p.locator('#selector-desde [data-dest]').first().click(); await S(700); await p.screenshot({ path: `/tmp/vid/t-ancha${parte}5.png` });
    await S(2500); const si = [...srv.filas.values()].map((x) => x.datos).find((x) => x.titulo === 'Siesta'); ver('solo horario', si?.regla?.clase === 'bloque', si); await p.keyboard.press('Escape'); await S(200);
    await p.fill('#nueva-rutina', 'Regar'); await p.keyboard.press('Enter'); await S(300); await p.locator('#selector-desde [data-dest]').first().click(); await S(3000); const re = [...srv.filas.values()].map((x) => x.datos).find((x) => x.titulo === 'Regar'); ver('por defecto se tilda', re?.regla?.clase === 'tilde', re); await p.keyboard.press('Escape');
    await p.locator('[data-a=abrirRutinas]').first().click(); await S(400); await p.screenshot({ path: `/tmp/vid/t-ancha${parte}2.png` });
    await p.locator('.panorama .ru-sin-pasos').click(); await S(200); await p.keyboard.type('Leer un rato'); await p.keyboard.press('Enter'); await S(500); ver('ampliada: paso nuevo', /Leer un rato/.test(await p.innerText('.panorama')) && await p.locator('#selector-desde').count() === 1);
    await b.close(); return K.fin();
  }
  const p = await K.pagina(b, 'movil', { hora, hasTouch: true, isMobile: true, viewport: { width: parte === 'angosto' ? 360 : 390, height: 940 } }, parte === 'claro' ? "localStorage.setItem('temaMovil','claro');" : ''); p.setDefaultTimeout(5000); let n = 0;
  const foto = () => p.screenshot({ path: `/tmp/vid/t-m${parte}${++n}.png` }), caja = (id) => `.rut-caja:has([data-a=rutAbrir][data-id=${id}])`, t = async (id) => (await p.innerText(caja(id))).replace(/\u00a0/g, ' '), toca = async (s, ms = 300) => { await p.locator(s).first().tap(); await S(ms); };
  await foto(); await toca('[data-p=rutinas]'); await foto();
  ver('grupo', /Grupo · 2 pasos · 30 min/.test(await t('gr')), await t('gr')); ver('tilda', /Se tilda · 1 h 15 min/.test(await t('gim')), await t('gim')); ver('fija', /Solo horario · Todos los días · 40 min/.test(await t('des')), await t('des')); ver('pausada', /Solo horario · Hasta que la reanudes/.test(await t('pz')), await t('pz'));
  ver('iconos', await p.locator(caja('gr') + ' .ico-tipo').count() === 1 && await p.locator(caja('des') + ' .ico-tipo').count() === 1 && !(await p.locator(caja('gim') + ' .ico-tipo').count()));
  ver('no se sale', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await toca('[data-a=rutCargar]'); ver('foco', await p.evaluate(() => document.activeElement.classList.contains('rut-paso-input'))); await p.keyboard.type('Tomar agua'); await foto(); await p.keyboard.press('Enter'); await S(1300);
  const id = dato('vac').pasos[0]; ver('primer paso', dato('vac').pasos.length === 1 && dato(id).titulo === 'Tomar agua' && /Grupo · 1 paso ·/.test(await t('vac')), await t('vac')); ver('sigue abierto con foco', await p.evaluate(() => document.activeElement.classList.contains('rut-paso-input') && !document.activeElement.value));
  await p.keyboard.type('Estirar'); await toca('[data-a=rutListo]', 1300); ver('Listo agrega lo escrito', dato('vac').pasos.length === 2 && !(await p.locator('.rut-carga').count())); await foto();
  await toca('[data-a=rutAbrir][data-id=vac]'); ver('la ficha sigue andando', /Pasos · 20 min/.test(await p.innerText('.rut'))); await p.fill('.rut-paso-input', 'Tercero'); await p.keyboard.press('Enter'); await S(1300); ver('paso desde la ficha', dato('vac').pasos.length === 3);
  await toca('[data-p=hoy]'); await foto(); ver('en Hoy', await p.locator('.grupo-ru .ico-tipo').count() === 2 && !/☀ (Cierre|Comienzo)/.test(await p.innerText('body')));
  await toca('[data-a=cambiarVista]'); await foto(); ver('simple con ícono', await p.locator('.grupo-ru.simple .ico-tipo').count() === 2);
  await b.close(); K.fin();
})().catch((e) => { console.log('ERR', e.message.slice(0, 600), K.errores); process.exit(1); });
