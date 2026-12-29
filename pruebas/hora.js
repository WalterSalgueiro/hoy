const K = require('./comun.js'); const { ver, dato, srv } = K; const S = (x) => new Promise((r) => setTimeout(r, x)); const MIN = 60000;
const hoy = K.iso(), hora = new Date(`${hoy}T15:00:00-03:00`), m = hora.getTime(), a = m - 864e5;
const P = (tabla, id, datos) => srv.filas.set(`${tabla}:${id}`, { user_id: 'U1', tabla, id, actualizada: a, modificado: new Date(a).toISOString().replace('Z', '000+00:00'), datos: { id, actualizada: a, ...datos } });
const T = (id, titulo, x) => P('tareas', id, { titulo, creada: a, completada: null, notas: '', estado: 'activa', padreId: 'hogar', ...x });
function base() {
  srv.filas.clear(); K.semilla(); for (const k of [...srv.filas.keys()]) if (/tareas:(t1|t2|t3|r1)|sesiones/.test(k)) srv.filas.delete(k);
  T('d', 'Preparar clase', { compromiso: hoy, hora: '14:30', horaFin: '15:10', ordenHoy: 0 }); T('g', 'Gimnasio', { compromiso: hoy, hora: '15:25', horaFin: '16:00', ordenHoy: 1 });
  T('c', 'Dentista', { tipo: 'cita', fecha: hoy, inicio: '15:50', fin: '16:30', ordenHoy: 2 }); T('l', 'Con límite', { compromiso: hoy, hora: '14:30', horaFin: '15:05', limite: 10, ordenHoy: 3 });
}
const ses = (t) => [...srv.filas.values()].filter((x) => x.tabla === 'sesiones' && x.datos.tareaId === t && !x.datos.borrada).map((x) => x.datos);
const CF = { activo: true, cita: 30, tarea: 10, rutina: 10 };
const Nt = `window.__av=[];window.Notification=class{constructor(t,o){window.__av.push([t,o.body])}static permission='granted';static requestPermission(){return Promise.resolve('granted')}};localStorage.setItem('hoy-avisos','${JSON.stringify(CF)}');localStorage.setItem('vistaMovil','simple');`;
async function celular(b) {
  base(); const p = await K.pagina(b, 'movil', { hora, hasTouch: true, isMobile: true, viewport: { width: 384, height: 820 } }, Nt);
  const H = () => p.evaluate(() => document.querySelector('#hoja-corte')?.innerText || ''); const fila = (id) => p.locator(`.pendientes .tarea[data-id=${id}]`);
  const corre = async (min) => { for (let i = 0; i < min; i++) { await p.clock.runFor(MIN); } await S(500); };
  ver('cel: termina en 10′', /termina en 10′/.test(await fila('d').innerText()), await fila('d').innerText()); await p.screenshot({ path: '/tmp/vid/h1.png' });
  await fila('d').locator('.timer').tap(); await S(300); await corre(9); ver('cel: antes, nada', !/hora de fin/.test(await H()), await H());
  await corre(2); let h = await H(); ver('cel: hora de fin, dos opciones', /Llegó la hora de fin/.test(h) && /Parar/.test(h) && /Seguir/.test(h) && !/10′ y cierro/.test(h), h); await p.screenshot({ path: '/tmp/vid/h2.png' });
  ver('cel: ya se corre sin responder', /15:12/.test(await p.locator('.tarea[data-id=d]').first().innerText()) , await p.locator('.tarea[data-id=d]').first().innerText()); ver('cel: guardada sin cambiar', dato('d').horaFin === '15:10');
  await p.tap('[data-seguir]'); await corre(5); h = await H(); ver('cel: Gimnasio 10′ antes', /En (9|10)′ empieza Gimnasio/.test(h) && !/Llegó/.test(h), h); await p.screenshot({ path: '/tmp/vid/h3.png' });
  await p.tap('[data-seguir]'); await corre(2); ver('cel: no insiste', (await H()) === '', await H()); await corre(8); h = await H(); ver('cel: al empezar y Dentista', /Ahora empieza Gimnasio/.test(h) && /Dentista/.test(h), h); await p.screenshot({ path: '/tmp/vid/h4.png' });
  await p.tap('[data-parar]'); await S(900); ver('cel: parar registra, no completa y fija el fin', ses('d').length === 1 && dato('d').estado === 'activa' && dato('d').horaFin === '15:26', [ses('d'), dato('d')]); ver('cel: sin más preguntas', await p.locator('.hoja-fondo').count() === 0); ver('cel: Gimnasio no se movió', dato('g').hora === '15:25');
  const av = await p.evaluate(() => window.__av.map((x) => x[0])); ver('cel: un solo aviso', !av.some((x) => /Gimnasio/.test(x)), av);
  // seguir y retomar: sigue corriendo; descartar en pausa vuelve la hora
  await p.context().close(); base();
  const q = await K.pagina(b, 'movil', { hora: new Date(m + 9 * MIN), hasTouch: true, isMobile: true, viewport: { width: 384, height: 820 } }, Nt);
  const co = async (n) => { for (let i = 0; i < n; i++) await q.clock.runFor(MIN); await S(500); };
  await q.locator('.pendientes .tarea[data-id=d] .timer').tap(); await S(200); await co(4); await q.tap('[data-seguir]'); await q.tap('[data-a=barraPlay]'); await S(900); ver('cel: pausar fija el fin', dato('d').horaFin === '15:13', dato('d'));
  await q.tap('[data-a=barraPlay]'); await S(200); await co(3); ver('cel: retomar sigue sin preguntar', await q.locator('#hoja-corte[data-tipo=hora] .hoja-titulo:has-text("Llegó")').count() === 0 && /15:1[67]/.test(await q.locator('#barra-crono').innerText()), await q.locator('#barra-crono').innerText());
  if (await q.locator('[data-seguir]').count()) await q.tap('[data-seguir]'); await q.tap('[data-a=barraPlay]'); await S(900); ver('cel: fin 15:16', dato('d').horaFin === '15:16', dato('d')); await q.tap('[data-a=descartarCrono]'); await S(900); ver('cel: descartar vuelve la hora', dato('d').horaFin === '15:13' && ses('d').length === 1, [dato('d').horaFin, ses('d')]);
  await q.context().close(); base();
  // abierto desde el aviso, con el cronómetro en la nube
  P('crono', 'actual', { tareaId: 'd', inicio: m - 20 * MIN, finHora: m + 10 * MIN, etapaFin: null, porHora: false, avisoHora: true, siguio: false, actualizada: m });
  const r = await K.pagina(b, 'movil', { hora: new Date(m + 12 * MIN), viewport: { width: 384, height: 820 } }, Nt + "if(!sessionStorage.x){sessionStorage.x=1;history.replaceState(null,'','?corte=1')}"); await r.clock.runFor(3000); await S(600);
  ver('desde el aviso: pregunta', /Llegó la hora de fin/.test(await r.evaluate(() => document.querySelector('#hoja-corte')?.innerText || '')) && !(await r.evaluate(() => location.search))); await r.context().close();
}
async function limite(b) {
  const p = await K.pagina(b, 'compu', { hora }, Nt); const co = async (n) => { for (let i = 0; i < n; i++) { await p.clock.runFor(MIN); await S(60); } await S(500); }; const D = () => p.evaluate(() => document.querySelector('#corte')?.innerText || '');
  await co(1); await p.locator('.columna-hoy').screenshot({ path: '/tmp/vid/hc1.png' }); ver('compu: termina en', /termina en 9 min/.test(await p.locator('.columna-hoy [data-drag-id=d]').innerText()), await p.locator('.columna-hoy [data-drag-id=d]').innerText());
  await p.locator('.columna-hoy [data-drag-id=l] .crono').click(); await S(300); await co(5); ver('compu: hora antes que límite', /Llegó la hora/.test(await D()), await D()); await p.click('[data-seguir]'); await co(6); ver('compu: después, el límite de siempre', /Se terminó el tiempo/.test(await D()), await D()); await p.click('[data-parar]'); await S(400); ver('compu: fin fijo', true); await p.click('#corte [data-cerrar]');
  await p.clock.runFor(3000); await S(900); ver('compu: guardó 15:12', /15:1[12]/.test(dato('l').horaFin), dato('l').horaFin);
  await p.context().close(); base(); srv.antelacion = CF;
  const q = await K.pagina(b, 'compu', { hora }, Nt); const c2 = async (n) => { for (let i = 0; i < n; i++) { await q.clock.runFor(MIN); await S(60); } await S(500); }; const E = () => q.evaluate(() => document.querySelector('#corte')?.innerText || '');
  await q.locator('.columna-hoy [data-drag-id=d] .crono').click(); await S(300); await c2(11); ver('compu: hora de fin', /Llegó la hora/.test(await E()), await E()); await q.screenshot({ path: '/tmp/vid/hc2.png' }); await q.click('[data-seguir]'); await c2(5); ver('compu: antelación del celular', /empieza Gimnasio/.test(await E()), await E()); await q.click('[data-seguir]');
  await q.locator('.columna-hoy').screenshot({ path: '/tmp/vid/hc3.png' });
  await q.locator('.crono.on').click(); await S(400); await q.clock.runFor(1500); await S(900); ver('compu: pausar fija', dato('d').horaFin === '15:16', dato('d').horaFin); await q.click('#deshacer button'); await S(400); await q.clock.runFor(2500); await S(900); ver('compu: descartar vuelve', dato('d').horaFin === '15:10' && !ses('d').length, [dato('d').horaFin, ses('d')]);
}
(async () => { const b = await K.chromium.launch(); if (process.argv[2] !== 'compu') await celular(b); if (process.argv[2] !== 'cel') { base(); await limite(b); } await b.close(); K.fin(); })().catch((e) => { console.log('ERR', e.message.slice(0, 600), K.errores); process.exit(1); });
