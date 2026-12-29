const K = require('./comun.js'); const { ver, dato, srv } = K; const S = (x) => new Promise((r) => setTimeout(r, x)); require('fs').mkdirSync('/tmp/vid', { recursive: true });
const I = K.iso, hoy = I(), hora = new Date(`${hoy}T09:10:00-03:00`), a = hora.getTime() - 3 * 864e5;
const T = (id, titulo, x) => srv.filas.set(`tareas:${id}`, { user_id: 'U1', tabla: 'tareas', id, actualizada: a, modificado: new Date(a).toISOString().replace('Z', '000+00:00'), datos: { id, actualizada: a, titulo, creada: a, completada: null, notas: '', estado: 'activa', padreId: 'sueltas', ...x } });
const R = (id, t, x) => T(id, t, { estado: 'rutina', regla: { frecuencia: 'diaria', clase: 'tilde', desde: I(-60) }, ...x });
srv.filas.clear(); K.semilla(); for (const k of [...srv.filas.keys()]) if (/tareas:(t1|t2|t3|r1|viaje|alim)|sesiones/.test(k)) srv.filas.delete(k);
const O = (id, t, x) => T(id, t, { objetivo: true, padreId: 'hogar', ...x });
O('cur', 'Terminar el curso', { hasta: I(9), atraso: 2, resultado: 'Certificado' }); T('c1', 'Entregar el trabajo final', { padreId: 'cur' });
O('bal', 'Arreglar el balcón', { hasta: I(50), atraso: 1 }); T('b1', 'Pedir presupuesto', { padreId: 'bal' });
O('via', 'Viaje al sur', { padreId: null, hasta: I(70) }); T('v1', 'Comprar los pasajes con tiempo', { padreId: 'via', compromiso: I(2) });
O('coc', 'Renovar la cocina', { resultado: 'Cocina lista' }); T('k1', 'Medir', { padreId: 'coc' }); O('nue', 'Biblioteca', { resultado: 'Libros ordenados' });
O('ali', 'Alimentación', {}); R('ra', 'Preparar viandas', { padreId: 'ali' });
R('p1', 'Peinarse', { duracion: 10 }); R('p2', 'Leer', {}); R('gr', 'Cierre del día', { hora: '21:30', esGrupo: true, pasos: ['p1', 'p2'] }); R('su', 'Ducha', {});
(async () => {
  const claro = process.argv[2] === 'claro', b = await K.chromium.launch(), p = await K.pagina(b, 'compu', { hora, ...(claro ? { colorScheme: 'light' } : {}) }, "if(!localStorage.getItem('vistaObj'))localStorage.setItem('vistaObj','objetivos');"); p.setDefaultTimeout(6000);
  let n = 0; const foto = () => p.screenshot({ path: `/tmp/vid/f-${claro ? 'c' : 'o'}${++n}.png` });
  // minutos de un paso
  await p.click('.pestana[data-v=rutinas]'); await S(400); const r = (id) => p.locator(`.ru-fila[data-ru-fila="${id}"]`).first(), min = (id) => r(id).locator('.ru-min');
  if (!(await r('p1').count())) { await r('gr').locator('button').first().click(); await S(300); }
  ver('solo en pasos', await min('p1').count() === 1 && !(await min('gr').count()) && !(await min('su').count()));
  await min('p1').click(); await S(150); await foto(); await p.keyboard.type('25'); await p.keyboard.press('Enter'); await S(3000); ver('minutos', dato('p1').duracion === 25 && /40′/.test(await r('gr').innerText()) && /22:10/.test(await r('gr').innerText()), [dato('p1').duracion, await r('gr').innerText()]);
  await min('p1').click(); await p.keyboard.type('90'); await p.keyboard.press('Escape'); await S(300); ver('Esc no cambia', /25/.test(await min('p1').innerText()));
  await min('p2').click(); await p.keyboard.type('0'); await p.keyboard.press('Enter'); await S(300); ver('0 no cambia', await min('p2').count() === 1 && !/^0/.test(await min('p2').innerText()), await min('p2').innerText());
  await p.locator('[data-a=agregarPaso][data-id=gr]').first().click(); await S(200); await p.keyboard.type('Dientes 5'); ver('texto del botón', /"Dientes" · 5/.test(await p.innerText('.so-crear')), await p.innerText('.so-crear')); await foto(); await p.keyboard.press('Enter'); await S(500);
  await p.keyboard.type('Ordenar'); await p.keyboard.press('Enter'); await S(500); await p.keyboard.type('Ducha 7'); await p.keyboard.press('Enter'); await S(3000);
  const ps = dato('gr').pasos.map((x) => dato(x)); ver('pasos con minutos', ps.map((x) => `${x.titulo} ${x.duracion ?? '-'}`).join() === 'Peinarse 25,Leer -,Dientes 5,Ordenar 10,Ducha 7', ps.map((x) => [x.titulo, x.duracion])); await p.keyboard.press('Escape'); await foto();
  await p.locator('[data-a=abrirRutinas]').first().click(); await S(400); const g = p.locator('.panorama .ru-min').first(); await g.click(); await p.keyboard.type('12'); await p.keyboard.press('Enter'); await S(3000); await foto(); ver('ampliada', dato('p1').duracion === 12, dato('p1').duracion);
  ver('sin errores', !K.errores.length, K.errores); await b.close(); K.fin();
})().catch((e) => { console.log('ERR', e.message.slice(0, 600), K.errores); process.exit(1); });
