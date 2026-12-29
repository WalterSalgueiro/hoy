const K = require('./comun.js'); const { ver, dato, srv } = K; const S = (x) => new Promise((r) => setTimeout(r, x)); const fs = require('fs'); fs.mkdirSync('/tmp/vid', { recursive: true });
const I = K.iso, hoy = I(), hora = new Date(`${hoy}T09:10:00-03:00`), a = hora.getTime() - 864e5;
const T = (id, titulo, x) => srv.filas.set(`tareas:${id}`, { user_id: 'U1', tabla: 'tareas', id, actualizada: a, modificado: new Date(a).toISOString().replace('Z', '000+00:00'), datos: { id, actualizada: a, titulo, creada: a, completada: null, notas: '', estado: 'activa', padreId: 'hogar', ...x } });
const R = (id, t, x, clase = 'tilde') => T(id, t, { estado: 'rutina', regla: { frecuencia: 'diaria', clase, desde: I(-60) }, ...x });
const reg = (o) => Object.fromEntries(Object.entries(o).map(([n, v]) => [I(Number(n)), v]));
const todo = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [I(-i - 1), 'hecha']));
function base() {
  srv.filas.clear(); K.semilla(); for (const k of [...srv.filas.keys()]) if (/tareas:(t1|t2|t3|r1)|sesiones/.test(k)) srv.filas.delete(k);
  R('leer', 'Leer', { hora: '22:00', horaFin: '22:30', registro: { ...todo(27), ...reg({ '-1': undefined, '-3': 'salteada' }) } }); delete srv.filas.get('tareas:leer').datos.registro[I(-1)];
  R('alm', 'Almuerzo', { hora: '13:00', horaFin: '14:00' }, 'bloque'); R('gas', 'Revisar gastos', {});
  R('p1', 'Estirar', { duracion: 10, registro: todo(27) }); R('p2', 'Desayuno', { duracion: 20, registro: todo(27) }); R('p3', 'Escritorio', { duracion: 5, registro: { ...todo(27), ...reg({ '-2': undefined }) } }); delete srv.filas.get('tareas:p3').datos.registro[I(-2)];
  R('gr', 'Arranque', { hora: '07:00', esGrupo: true, pasos: ['p1', 'p2', 'p3'] });
  R('vac', 'Guitarra', { hora: '19:00', pausada: I(-10), vuelve: I(-4), registro: reg({ '-1': 'hecha' }) });
}
const op = { hora, hasTouch: true, isMobile: true, viewport: { width: 384, height: 860 } };
(async () => {
  const b = await K.chromium.launch(); const parte = process.argv[2];
  if (parte === 'compu') {
    base(); const p = await K.pagina(b, 'compu', { hora }, "localStorage.setItem('vistaObj','rutinas');"); p.setDefaultTimeout(6000);
    await p.evaluate(() => document.querySelector('[data-a=abrirRutinas]')?.click()); await S(500);
    const f = (id) => p.locator(`.panorama [data-ru-fila="${id}"], .ra-fila[data-ru-fila="${id}"]`).first();
    if (!(await f('gr').count())) console.log('sin vista ampliada', await p.$$eval('[data-a]', (e) => [...new Set(e.map((x) => x.dataset.a))].join()));
    ver('a medias en la compu', await f('gr').locator('.ru-sem i.m').count() === 1); ver('pausa vencida: activa y sin contar', await f('vac').locator('.ru-sem').count() === 1 && /1\/4/.test(await f('vac').innerText()), await f('vac').innerText());
    await p.screenshot({ path: '/tmp/vid/rc1.png' });
    await f('leer').locator('[data-a=pausarRutina]').click({ force: true }); await S(300); await p.screenshot({ path: '/tmp/vid/rc2.png' }); await p.fill('#selector-desde input[type=date]', I(5)); await p.click('#selector-desde [data-fecha]'); await S(1800);
    ver('compu: pausa con fecha', dato('leer').pausada === hoy && dato('leer').vuelve === I(5), dato('leer')); ver('muestra cuándo vuelve', /vuelve el/.test(await f('leer').innerText()), await f('leer').innerText());
    await f('leer').locator('[data-a=pausarRutina]').click({ force: true }); await S(1800); ver('reanuda', !dato('leer').pausada && !dato('leer').vuelve, dato('leer'));
    await f('leer').locator('[data-a=reglaRutina]').click({ force: true }); await S(200); await p.locator('.regla-rutina .rr-dia').first().click(); await p.click('.regla-rutina [data-guardar]'); await S(1800); ver('compu: guarda la regla anterior', dato('leer').reglasAntes?.length === 1 && dato('leer').reglasAntes[0].hasta === hoy, dato('leer'));
    await p.context().close(); await b.close(); return K.fin();
  }
  base(); const p = await K.pagina(b, 'movil', { ...op, ...(parte === 'claro' ? {} : {}) }, parte === 'claro' ? "localStorage.setItem('temaMovil','claro');" : ''); p.setDefaultTimeout(5000); let n = 0; const foto = () => p.screenshot({ path: `/tmp/vid/r${parte || ''}${++n}.png` });
  const txt = (s) => p.innerText(s); const toca = async (s, ms = 1300) => { await p.locator(s).first().tap(); await S(ms); }; const caja = (id) => `.rut-caja:has([data-a=rutAbrir][data-id=${id}])`; const dia = (d) => `.rut-cal [data-dia="${d}"]`;
  await toca('[data-p=rutinas]', 200); await foto();
  ver('lista', await p.locator('.rut-caja').count() === 5 && /5 activas/.test(await txt('.rut-resumen')), await txt('.rut-resumen')); ver('fijos hoy', /2 h 5 min/.test(await txt('.rut-resumen')), await txt('.rut-resumen')); ver('sin puntos en bloque', !(await p.locator(caja('alm') + ' .rut-7').count()));
  ver('grupo 5 de 6', /5 de 6/.test(await txt(caja('gr'))), await txt(caja('gr'))); ver('pausa vencida no cuenta', /1 de 4/.test(await txt(caja('vac'))), await txt(caja('vac')));
  await toca(caja('gr') + ' .rut-flecha', 150); ver('pasos con su cuenta', /Escritorio[\s\S]*5 de 6/.test(await txt('.rut-pasos')) && /6 de 6/.test(await txt('.rut-pasos')), await txt('.rut-pasos')); await foto();
  if (parte === 'claro') { await toca('[data-a=rutAbrir][data-id=gr]', 200); await foto(); await toca('[data-a=rutEditar]', 200); await foto(); await b.close(); return K.fin(); }
  // ficha y corrección
  await toca('[data-a=rutAbrir][data-id=leer]', 200); await foto(); ver('ficha', /de 22:00 a 22:30/.test(await txt('.rut-frase')) && await p.locator('.rut-cal button').count() === 28);
  const c0 = await txt('.rut-cal-cab'); await toca(dia(I(-1))); ver('corrige ayer', dato('leer').registro[I(-1)] === 'hecha' && await txt('.rut-cal-cab') !== c0, [c0, await txt('.rut-cal-cab')]); await toca(dia(I(-1))); ver('salteada', dato('leer').registro[I(-1)] === 'salteada'); await toca(dia(I(-1))); ver('sin hacer', !dato('leer').registro[I(-1)]);
  // solo hoy
  await toca('[data-a=rutEditar]', 200); await foto(); await toca('[data-v=hoy]', 100); await p.fill('[name=ini]', '20:00'); await p.fill('[name=fin]', '20:45'); ver('frase', /Hoy, de 20:00 a 20:45. Los demás/.test(await txt('.rut-previa')), await txt('.rut-previa')); await toca('[data-guardar]'); ver('solo hoy', dato('leer').horasDia[hoy].hora === '20:00' && dato('leer').hora === '22:00' && /Solo hoy: de 20:00/.test(await txt('.rut')), dato('leer'));
  // de ahora en más
  const antes = await txt('.rut-cal-cab'); await toca('[data-a=rutEditar]', 200); await toca('[data-v=semanal]', 100); await toca('[data-guardar]', 300); ver('pide días', /al menos un día/.test(await txt('#aviso-movil')) && await p.locator('#hoja-rutina').count() === 1); const D = new Date(`${hoy}T12:00`).getDay(); await toca(`[data-dia-sem="${D}"]`, 100); await p.fill('[name=ini]', '21:00'); await p.fill('[name=titulo]', 'Leer un rato'); await foto(); await toca('[data-guardar]');
  const L = dato('leer'); ver('regla, hora y nombre', L.regla.frecuencia === 'semanal' && L.regla.dias.join() === String(D) && L.hora === '21:00' && L.titulo === 'Leer un rato' && !L.horasDia[hoy], L); ver('los días anteriores no cambian', L.reglasAntes[0].hasta === hoy && await txt('.rut-cal-cab') === antes, [antes, await txt('.rut-cal-cab')]);
  await toca('#aviso-movil button'); ver('deshacer', dato('leer').titulo === 'Leer' && dato('leer').regla.frecuencia === 'diaria' && !dato('leer').reglasAntes, dato('leer'));
  // saltear, pausa
  await toca('[data-a=rutSaltear]'); ver('saltea hoy', dato('leer').registro[hoy] === 'salteada'); await toca('[data-a=rutSaltear]'); ver('hoy sí', !dato('leer').registro[hoy]);
  await toca('[data-a=rutPausar]', 200); await foto(); await toca('#hoja-rutina [data-vuelve]:not([data-vuelve=""])'); ver('pausa una semana', dato('leer').pausada === hoy && dato('leer').vuelve === I(7) && /vuelve sola/.test(await txt('.rut')), dato('leer'));
  await p.evaluate(() => history.back()); await S(250); ver('atrás: lista', await p.locator('.rut-nueva').count() === 1 && /En pausa[\s\S]*Leer[\s\S]*Vuelve el/.test(await txt('.rut')), await txt('.rut'));
  await toca('[data-p=hoy]', 200); ver('no está en Hoy', !(await p.locator('[data-id^="r:leer"]').count())); await toca('[data-p=rutinas]', 150); await toca('[data-a=rutAbrir][data-id=leer]', 150); await toca('[data-a=rutPausar]'); ver('reanuda', !dato('leer').pausada && !dato('leer').vuelve);
  await toca('[data-a=rutVolver]', 150); await toca('[data-a=rutAbrir][data-id=alm]', 150); ver('bloque: sin calendario', !(await p.locator('.rut-cal').count())); await toca('[data-a=rutVolver]', 150);
  // grupo
  await toca('[data-a=rutAbrir][data-id=gr]', 200); await foto(); ver('día a medias', await p.locator(dia(I(-2)) + '.m').count() === 1); await toca(dia(I(-2)), 200); await foto(); ver('hoja del día', /2 de 3 pasos hechos/.test(await txt('#hoja-rutina'))); await toca('[data-todos]'); ver('todos hechos', dato('p3').registro[I(-2)] === 'hecha' && /3 de 3/.test(await txt('#hoja-rutina')) && await p.locator(dia(I(-2)) + '.h').count() === 1);
  await toca('#hoja-rutina [data-paso=p1][data-v=""]'); ver('paso sin hacer', !dato('p1').registro[I(-2)] && await p.locator(dia(I(-2)) + '.m').count() === 1); await p.evaluate(() => history.back()); await S(250); ver('atrás cierra la hoja', !(await p.locator('#hoja-rutina').count()) && await p.locator('.rut-cal').count() === 1);
  await toca('[data-a=rutPaso][data-id=p3]', 200); await foto(); await toca('[data-dur="5"]'); ver('duración', dato('p3').duracion === 10 && /10 min/.test(await txt('.rut-dur')), dato('p3').duracion); await toca(`#hoja-rutina [data-dia="${I(-3)}"]`); ver('corrige un paso', dato('p3').registro[I(-3)] === 'salteada'); await toca('[data-sacar]'); ver('sacar', dato('gr').pasos.join() === 'p1,p2'); await toca('#aviso-movil button'); ver('sacar: deshacer', dato('gr').pasos.join() === 'p1,p2,p3');
  await toca('[data-a=rutSubir][data-id=p3]'); ver('subir', dato('gr').pasos.join() === 'p1,p3,p2'); await p.fill('.rut-paso-input', 'Tender la cama'); await p.keyboard.press('Enter'); await S(1300); const np = [...srv.filas.values()].map((x) => x.datos).find((x) => x.titulo === 'Tender la cama'); ver('paso nuevo', dato('gr').pasos[3] === np?.id && np.estado === 'rutina', np);
  await toca('[data-a=rutSumar][data-id=gas]'); ver('sumar rutina', dato('gr').pasos.includes('gas')); await foto();
  await toca('[data-a=rutSaltear]'); ver('saltear el grupo', dato('gr').registro[hoy] === 'salteada'); await toca('[data-p=hoy]', 200); ver('grupo fuera de Hoy', !(await p.locator('.grupo-ru').count())); await toca('[data-p=rutinas]', 200); await toca('[data-a=rutAbrir][data-id=gr]', 200);
  await toca('[data-a=rutFicha]', 300); ver('ficha con notas', await p.locator('#hoja-ficha .fi-caja-notas').count() === 1); await toca('#hoja-ficha .fi-cerrar', 200);
  await toca('[data-a=rutEliminar]'); ver('eliminar grupo', dato('gr').estado === 'descartada' && /5 pasos quedan/.test(await txt('#aviso-movil')), await txt('#aviso-movil')); await foto(); await toca('#aviso-movil button'); ver('eliminar: deshacer', dato('gr').estado === 'rutina');
  // crear
  await toca('[data-a=rutNueva]', 200); await toca('[data-guardar]', 200); ver('falta el nombre', /Falta el nombre/.test(await txt('#aviso-movil'))); await p.fill('[name=titulo]', 'Regar'); await toca('[data-v=cadaN]', 100); await p.fill('[name=cada]', '3'); ver('conserva el nombre', await p.inputValue('[name=titulo]') === 'Regar' && /Cada 3 días, sin hora fija/.test(await txt('.rut-previa')), await txt('.rut-previa')); await foto(); await toca('[data-guardar]'); const nr = [...srv.filas.values()].map((x) => x.datos).find((x) => x.titulo === 'Regar' && x.estado === 'rutina'); ver('rutina creada', nr?.regla.cada === 3 && nr.regla.desde === hoy, nr);
  await toca('[data-a=rutNueva]', 200); await toca('[data-campo=grupo][data-v="1"]', 100); await p.fill('[name=titulo]', 'Cierre'); await toca('[data-guardar]'); ver('grupo creado y abierto', /Cierre/.test(await txt('.rut-nombre')) && /no tiene pasos/.test(await txt('.rut'))); await p.fill('.rut-paso-input', 'Apagar luces'); await toca('.rut-form button'); await toca('[data-p=hoy]', 200); ver('aparece en Hoy', /Cierre/.test(await txt('.pendientes')));
  await toca('[data-a=cambiarVista]', 200); ver('simple: sin pestañas', !(await p.locator('.pestanas').count()));
  await b.close(); K.fin();
})().catch((e) => { console.log('ERR', e.message.slice(0, 600), K.errores); process.exit(1); });
