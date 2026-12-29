// Reglas de "Sí o sí hoy" y del reinicio del cumplimiento, sin pantalla.
import * as SS from '../fuente/src/siosi.js';
import * as A from '../fuente/src/agenda.js';
let mal = 0; const ver = (n, ok, d) => { if (!ok) mal++; console.log(ok ? 'ok  ' : 'MAL ', n, ok ? '' : JSON.stringify(d)); };
const H = '2026-12-23';
let ts = ['a', 'b', 'c', 'd'].map((id) => ({ id, titulo: id.toUpperCase(), estado: 'activa', compromiso: H }));
const poner = (cs) => { ts = ts.map((t) => ({ ...t, ...(cs.find((c) => c.id === t.id) || {}) })); };
const T = (id) => ts.find((t) => t.id === id);
const marcar = (id, l) => { const r = SS.alMarcar(ts, T(id), l, H); poner(r.cambios); return r.texto; };
const est = () => { const l = SS.lugares(ts, H); return [l.uno?.id, l.dos?.id, l.hechas.map((x) => x.id).join('')].join('/'); };
const hacer = (id, si = true) => poner([{ id, estado: si ? 'completada' : 'activa' }]);
marcar('a', 'uno'); ver('una sola', est() === 'a//', est());
ver('ofrece Después solo si hay otra', SS.opciones(ts, T('a'), H).length === 1 && SS.opciones(ts, T('b'), H).length === 2);
marcar('b', 'dos'); ver('las dos', est() === 'a/b/', est());
const x = marcar('c', 'uno'); ver('la nueva entra, baja la que estaba y sale la segunda', est() === 'c/a/' && !T('b').siosi && x === 'Sí o sí hoy: C · "A" baja a Después · "B" vuelve a la lista', [est(), x]);
hacer('c'); ver('al completar la primera sube la segunda', est() === 'a//c', est());
hacer('c', false); ver('al destildarla vuelve a su lugar', est() === 'c/a/', est());
hacer('a'); ver('completar la segunda no toca la primera', est() === 'c//a', est()); hacer('a', false);
hacer('c'); marcar('d', 'uno'); ver('nueva primera después de una hecha', est() === 'd/a/c', est());
hacer('c', false); ver('la hecha destildada vuelve primera', est().startsWith('c/d'), est()); hacer('c');
marcar('d', 'dos'); ver('intercambia', est() === 'a/d/c', est()); marcar('d', 'uno'); ver('y vuelve', est() === 'd/a/c', est());
poner([{ id: 'b', compromiso: '2026-12-30', desde: '2026-12-30' }]); marcar('b', 'dos'); ver('sin fecha para hoy: pasa a hoy', T('b').compromiso === H && T('b').desde === null && est() === 'd/b/c', [est(), T('b')]);
const M = '2026-12-24'; ver('al otro día quedan primeras, en orden', SS.quedaron(ts, M).map((t) => t.id).join('') === 'db' && !SS.lugares(ts, M).uno, SS.quedaron(ts, M));
ver('las marcadas van primeras', SS.primeroLasMarcadas(ts.filter((t) => t.estado === 'activa'), M).map((t) => t.id).join('').startsWith('db'));

const ls = [['x', '9:00'], ['a'], ['y', '10:00'], ['b'], ['c'], ['d']].map(([id, hora]) => ({ id, hora })), ord = (l) => SS.enOrden(ls, l, (t) => t.hora).map((t) => t.id).join('');
ver('sin hora: primeras entre lo que no tiene hora', ord({ uno: { id: 'd' }, dos: { id: 'a' } }) === 'xydabc', ord({ uno: { id: 'd' }, dos: { id: 'a' } }));
ver('con hora: en su lugar', ord({ uno: { id: 'y' }, dos: null }) === 'xaybcd');

// Reinicio
const dia = (n) => A.isoMas(H, n), reg = (d) => Object.fromEntries(d.map((n) => [dia(n), 'hecha']));
const c0 = new Date(`${dia(-30)}T10:00`).getTime(), regla = { frecuencia: 'diaria', clase: 'tilde', desde: dia(-30) };
const p1 = { id: 'p1', estado: 'rutina', creada: c0, regla, registro: reg([-3, -2, -1]) }, p2 = { ...p1, id: 'p2', registro: reg([-2]) };
let g = { id: 'g', estado: 'rutina', esGrupo: true, creada: c0, regla, pasos: ['p1', 'p2'] };
const sem = () => { const s = A.semanaGrupo(g, [g, p1, p2], H); return `${s.hechas}/${s.tocaban} ${s.dias.join('')}`; };
ver('antes: 1 de 6', sem().startsWith('1/6'), sem());
ver('se puede reiniciar', A.sePuedeReiniciar(g, H));
const g0 = g; g = { ...g, ...A.alReiniciar(g, H) }; ver('grupo reiniciado: arranca de cero', sem() === '0/0 xxxxxxp', sem());
ver('los pasos también', A.semanaRutina(p1, H, g).dias.join('') === 'xxxxxxp', A.semanaRutina(p1, H, g));
ver('ya reiniciado: no se ofrece', !A.sePuedeReiniciar(g, H));
g = { ...g, ...A.alCambiarRegla(g, g.regla, H, dia(-30)) }; ver('volver a la fecha de antes: cuenta de nuevo', sem().startsWith('1/6'), sem()); g = g0;
const r = { ...p1, ...A.alReiniciar(p1, H) }; ver('rutina suelta reiniciada', A.semanaRutina(r, H).dias.join('') === 'xxxxxxp' && r.registro[dia(-1)] === 'hecha');
ver('hoy hecha: 1 de 1', A.semanaRutina({ ...r, registro: { ...r.registro, [H]: 'hecha' } }, H).hechas === 1);
ver('las de solo horario no se reinician', !A.sePuedeReiniciar({ ...p1, regla: { ...regla, clase: 'bloque' } }, H));
console.log(mal ? `FALLARON ${mal}` : 'TODO BIEN');
