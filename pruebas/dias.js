const K = require('./comun.js'); const { ver, dato, srv } = K; const S = (x) => new Promise((r) => setTimeout(r, x)); require('fs').mkdirSync('/tmp/vid', { recursive: true });
const I = K.iso, hoy = I(), hora = new Date(`${hoy}T09:10:00-03:00`), a = hora.getTime() - 5 * 864e5;
const T = (id, titulo, x) => srv.filas.set(`tareas:${id}`, { user_id: 'U1', tabla: 'tareas', id, actualizada: a, modificado: new Date(a).toISOString().replace('Z', '000+00:00'), datos: { id, actualizada: a, titulo, creada: a, completada: null, notas: '', estado: 'activa', padreId: 'sueltas', ...x } });
const f = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.,]/g, '') + (iso.slice(0, 4) === hoy.slice(0, 4) ? '' : ` ${iso.slice(0, 4)}`);
K.semilla(); for (const k of ['t1', 't2', 'r1']) srv.filas.delete(`tareas:${k}`); srv.filas.delete('sesiones:s1');
for (const [i, n] of [[1, 1], [2, 2], [3, 3], [4, 4]]) T(`v${i}`, `Vieja ${i}`, { compromiso: I(-n), padreId: 'alim' });
T('fut', 'Pagar el seguro', { compromiso: I(4), padreId: 'eco' }); T('cv', 'Cita', { tipo: 'cita', fecha: hoy, inicio: '20:00', fin: '20:30' });
T('dif', 'Diferida', { desde: I(5), padreId: 'eco' }); T('i3', 'Idea tres', { padreId: null, estado: 'sin_clasificar' }); T('i4', 'Idea cuatro', { padreId: null, estado: 'sin_clasificar' });
const R = (id, t, x) => T(id, t, { estado: 'rutina', regla: { frecuencia: 'diaria', clase: 'tilde', desde: I(-20) }, hora: '21:00', ...x });
R('ru', 'Leer', { registro: { [I(-1)]: 'hecha' } }); R('g', 'Arranque', { esGrupo: true, pasos: ['pa'], hora: '07:00' }); R('pa', 'Estirar', {});
const ATAJOS = 'Hoy|Mañana|Pasado mañana|Otro día…';
(async () => {
  const b = await K.chromium.launch(); const compu = process.argv[2] === 'compu';
  const p = compu ? await K.pagina(b, 'compu', { hora }, "localStorage.setItem('vistaObj','rutinas');") : await K.pagina(b, 'movil', { hora, hasTouch: true, isMobile: true, viewport: { width: 360, height: 780 } });
  p.setDefaultTimeout(5000); let n = 0; const foto = () => p.screenshot({ path: `/tmp/vid/d${compu ? 'c' : 'm'}${++n}.png` });
  const filas = async (s) => (await p.$$eval(`${s} button, ${s} label`, (e) => e.map((x) => (x.querySelector('span')?.textContent || x.childNodes[0]?.textContent || '').trim()))).join('|');
  if (!compu) {
    const toca = async (s, ms = 1300) => { await p.locator(s).first().tap(); await S(ms); }; const aviso = () => p.innerText('#aviso-movil');
    await toca('.vj-cab', 200); await foto(); const v = await filas('.viejas li:first-child .vj-acc'); ver('viejas: atajos', v.startsWith(`${ATAJOS}|Sin fecha|+ hora`), v);
    ver('viejas: no se sale', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.vj-acc button')].every((x) => x.scrollWidth <= x.clientWidth + 1)));
    await toca(`[data-a=viejaA][data-id=v1][data-v="${I(2)}"]`); ver('pasado mañana', dato('v1').compromiso === I(2) && (await aviso()).includes(`el ${f(I(2))}`), await aviso());
    await p.locator('[data-elige=vieja][data-id=v2]').fill(I(6)); await S(1300); ver('otro día', dato('v2').compromiso === I(6), dato('v2').compromiso);
    await p.locator('[data-elige=vieja][data-id=v3]').fill(I(-9)); await S(1300); ver('no deja ir al pasado', dato('v3').compromiso === I(-3) && /desde hoy/.test(await aviso()));
    await toca('[data-a=viejaA][data-id=v3][data-v=""]'); ver('sin fecha', !dato('v3').compromiso);
    await p.locator('.pendientes [data-id=t3] .titulo').first().tap(); await S(300); await toca('[data-horario]', 250); await toca('[data-mas]', 150); await foto();
    const h = await filas('.hh-mas .hh-fila'); ver('horario: atajos', h === `${ATAJOS}|Sin fecha`, h);
    await p.locator('#hoja-horario [name=ini]').fill('10:00'); await p.locator('#hoja-horario [name=fecha]').fill(I(9)); await S(150); await foto(); ver('horario: el día elegido se ve', (await filas('.hh-mas .hh-fila')).includes(f(I(9))));
    await p.locator('#hoja-horario [name=fecha]').fill(I(-2)); await toca('#hoja-horario .primario', 300); ver('horario: sin fechas pasadas', dato('t3').compromiso === hoy && /desde hoy/.test(await aviso()) && await p.locator('#hoja-horario').count() === 1, await aviso());
    await toca(`#hoja-horario [data-dia="${I(1)}"]`, 100); await toca('#hoja-horario .primario'); ver('horario: mañana', dato('t3').compromiso === I(1) && dato('t3').hora === '10:00' && /mañana/.test(await aviso()), await aviso());
    await toca('[data-p=bandeja]', 300); const cl = async (id) => { await p.locator(`.tarea.idea[data-id=${id}] .texto`).first().tap(); await S(250); };
    await cl('i3'); await foto(); const c = await filas('#hoja-clasificar .hh-fila:first-of-type'); ver('clasificar: atajos', c.includes(`${ATAJOS}|Sin fecha`), c);
    await toca('#hoja-clasificar [data-sinfecha]'); ver('clasificar: sin fecha', dato('i3').estado === 'activa' && !dato('i3').compromiso, dato('i3')); await cl('i4'); await p.locator('#hoja-clasificar [name=fecha]').fill(I(3)); await S(1300); ver('clasificar: otro día', dato('i4').compromiso === I(3) && (await aviso()).includes(f(I(3))), await aviso());
    // rutinas
    await toca('[data-p=rutinas]', 200); await toca('[data-a=rutNueva]', 200); await p.fill('#hoja-rutina [name=titulo]', 'Curso'); ver('empieza hoy por defecto', await p.inputValue('#hoja-rutina [name=empieza]') === hoy);
    await p.fill('#hoja-rutina [name=empieza]', I(3)); ver('la frase lo dice', (await p.innerText('.rut-previa')).includes(`Empieza el ${f(I(3))}`)); await foto(); await toca('[data-guardar]'); await foto();
    const cu = [...srv.filas.values()].map((x) => x.datos).find((x) => x?.titulo === 'Curso'); ver('guardada', cu?.regla.desde === I(3), cu); ver('la lista dice cuándo empieza', (await p.innerText('.rut')).includes(`Empieza el ${f(I(3))}`)); ver('no cuenta como activa', /2 activas/.test(await p.innerText('.rut-resumen')), await p.innerText('.rut-resumen'));
    await toca('[data-p=hoy]', 200); ver('no está en Hoy', !(await p.locator('.titulo', { hasText: 'Curso' }).count())); await toca(`[data-a=irDia][data-v="${I(3)}"]`, 300); ver('está el día que empieza', await p.locator('.titulo', { hasText: 'Curso' }).count() === 1); await foto();
    await toca('[data-p=rutinas]', 200); await toca('[data-a=rutAbrir][data-id=ru]', 200); await toca('[data-a=rutEditar]', 200); await p.fill('#hoja-rutina [name=empieza]', I(-3)); await toca('[data-guardar]'); ver('cuenta desde el inicio', /1 de 3/.test(await p.innerText('.rut-cal-cab')) && dato('ru').regla.desde === I(-3), await p.innerText('.rut-cal-cab'));
    await toca('[data-a=rutEditar]', 200); await toca('[data-v=cadaN]', 100); ver('cada tantos: desde hoy', await p.inputValue('#hoja-rutina [name=empieza]') === hoy); await p.fill('#hoja-rutina [name=empieza]', I(2)); await p.fill('#hoja-rutina [name=cada]', '3'); ver('no pisa lo elegido', await p.inputValue('#hoja-rutina [name=empieza]') === I(2)); await foto(); await toca('[data-guardar]'); await foto(); ver('cada 3 desde ese día', dato('ru').regla.desde === I(2) && dato('ru').regla.cada === 3, dato('ru').regla);
    await toca('[data-a=rutVolver]', 150); await toca('[data-a=rutAbrir][data-id=g]', 200); await toca('[data-a=rutEditar]', 200); await p.fill('#hoja-rutina [name=empieza]', I(2)); await toca('[data-guardar]'); await foto(); ver('grupo por empezar: ni él ni sus pasos cuentan', /Sin datos/.test(await p.innerText('.rut-cal-cab')) , await p.innerText('.rut'));
    await p.evaluate(() => history.back()); await S(200); await toca('[data-a=rutAbrir][data-id=ru]', 200); await toca('[data-a=rutFicha]', 300); ver('ficha: empieza', await p.inputValue('#hoja-ficha [name=empieza]') === I(2)); await p.locator('#hoja-ficha [name=empieza]').scrollIntoViewIfNeeded(); await foto(); await p.fill('#hoja-ficha [name=empieza]', I(1)); await p.locator('#hoja-ficha [name=empieza]').blur(); await S(1300); ver('ficha: lo cambia', dato('ru').regla.desde === I(1), dato('ru').regla);
  } else {
    const aviso = () => p.evaluate(() => document.querySelector('.aviso.visible, .aviso, #aviso, .toast')?.innerText || '');
    await p.click('.atr-cab'); await S(300); await foto(); const v = await filas('.atrasadas:not(.vencen) li:first-child .atr-acciones'); ver('atrasadas: atajos', v.startsWith(`${ATAJOS}|Sin fecha|+ hora`), v);
    await p.click(`[data-a=atrasadaA][data-id=v1][data-v="${I(1)}"]`); await S(1800); ver('mañana', dato('v1').compromiso === I(1)); await p.locator('[data-atrasada=v2]').fill(I(6)); await S(1800); ver('otro día', dato('v2').compromiso === I(6));
    const F = '.columna-hoy [data-drag-id=t3]'; await p.hover(F); await p.click(`${F} [data-a=reprogramar]`); await S(200); await foto(); const m = (await p.innerText('.menu-fila')).replace(/\n+/g, '|'); ver('reprogramar', /^Hoy\|.*Mañana\|.*Pasado mañana\|.*Otro día…\|.*Sin fecha\|.*hora/.test(m) && m.includes(f(I(2))), m); await p.keyboard.press('Escape');
    await p.hover(F); await p.evaluate(() => document.querySelector('.columna-hoy [data-drag-id=t3] [data-a=horario]')?.click()); await S(200); if (await p.locator('.horario [data-mas]:visible').count()) await p.click('.horario [data-mas]'); await S(100); await foto(); const h = await filas('.hz-mas .hz-fila'); ver('horario: atajos', h === `${ATAJOS}|Sin fecha`, h);
    await p.locator('.horario [name=fecha]').fill(I(-4)); await S(1500); ver('sin fechas pasadas', dato('t3').compromiso === hoy, dato('t3').compromiso); await p.keyboard.press('Escape');
    await p.evaluate(() => document.querySelector('[data-a=clasificar][data-id=i3]')?.click()); await S(250); const c = await filas('.menu-clasificar .mc-fila:first-of-type'); await foto(); ver('clasificar: atajos', c.includes(`${ATAJOS}|Sin fecha`), c); if (await p.locator('.menu-clasificar').count()) { await p.click(`.menu-clasificar [data-dia="${I(2)}"]`); await S(1800); ver('clasificar', dato('i3').compromiso === I(2)); }
    // rutinas
    const menu = async (id) => { await p.evaluate((x) => document.querySelector(`[data-ru-fila="${x}"] [data-a=menuRutina]`).click(), id); await S(150); await p.click('.menu-rutina [data-m=regla]'); await S(200); };
    await menu('ru'); await foto(); ver('regla: empieza', await p.inputValue('.regla-rutina [name=empieza]') === I(-20)); await p.fill('.regla-rutina [name=empieza]', I(3)); await p.click('.regla-rutina [data-guardar]'); await S(1800); ver('guardada', dato('ru').regla.desde === I(3), dato('ru').regla);
    ver('la lista lo dice', (await p.innerText('[data-ru-fila=ru]')).includes(`empieza el ${f(I(3))}`), await p.innerText('[data-ru-fila=ru]')); ver('sale de Hoy', !(await p.locator('.columna-hoy [data-drag-id^="r:ru"]').count())); await foto();
    await p.evaluate(() => document.querySelector('[data-a=abrirRutinas]')?.click()); await S(300); await foto(); await p.evaluate(() => document.querySelector('[data-a=cerrarRutinas]')?.click()); await S(200);
    await p.click(`[data-a=dia][data-v="${I(3)}"]`); await S(300); ver('aparece el día que empieza', await p.locator('.columna-hoy [data-drag-id^="r:ru"]').count() === 1); await p.locator('.columna-hoy [data-drag-id^="r:ru"] [data-ficha]').first().click(); await S(300); ver('ficha: empieza', await p.inputValue('.ficha [name=empieza]') === I(3)); await foto();
    await p.fill('.ficha [name=empieza]', I(2)); await S(1800); ver('ficha: lo cambia', dato('ru').regla.desde === I(2), dato('ru').regla);
    await p.keyboard.press('Escape'); await p.evaluate(() => { localStorage.setItem('vistaObj', 'tareas'); }); await p.reload(); await S(1200); await foto();
  }
  await b.close(); K.fin();
})().catch((e) => { console.log('MAL excepción', e.message.slice(0, 600)); process.exit(1); });
