import * as F from '../fuente/src/foco.js';
import * as L from '../fuente/src/logic.js';
let mal = 0; const ver = (n, ok, d) => { if (!ok) mal++; console.log(ok ? 'ok  ' : 'MAL ', n, ok ? '' : JSON.stringify(d)); };
const H = '2027-01-10', mas = (n) => new Date(Date.parse(`${H}T12:00Z`) + n * 864e5).toISOString().slice(0, 10), ms = (n) => Date.parse(`${H}T12:00Z`) + n * 864e5;
const j = (x) => F.juicio(x, H);
for (const [n, x, niv] of [
  ['pasó', { hasta: mas(-1), dia: H }, 0], ['14 sin plan', { hasta: mas(14) }, 0], ['15 sin plan', { hasta: mas(15) }, 1],
  ['30 grave', { hasta: mas(30), atraso: 2 }, 0], ['31 grave', { hasta: mas(31), atraso: 2 }, 1], ['30 complica', { hasta: mas(30), atraso: 1 }, 1],
  ['paso después', { hasta: mas(40), dia: mas(41) }, 0], ['paso el mismo día', { hasta: mas(40), dia: mas(40) }, 2], ['plan viejo no cuenta', { hasta: mas(5), dia: mas(-1) }, 0],
  ['14 quieto', { hasta: mas(40), dia: mas(1), movido: mas(-14) }, 2], ['15 quieto', { hasta: mas(40), dia: mas(1), movido: mas(-15) }, 1], ['hoy', { hasta: H, dia: H }, 2], ['sin pasos', { hasta: mas(3), hayPaso: false }, 0]]) ver(n, j(x).nivel === niv, j(x));
const T = (id, x = {}) => ({ id, titulo: id, estado: 'activa', padreId: null, creada: ms(-3), ...x });
const ts = [T('amb', { objetivo: true, ambito: true }), T('sis', { objetivo: true, sistema: true }),
  T('A', { objetivo: true, hasta: mas(60), atraso: 0, padreId: 'amb' }), T('a1', { padreId: 'A', compromiso: mas(5) }), T('a2', { padreId: 'A', compromiso: mas(2) }), T('a3', { padreId: 'A', compromiso: mas(-2) }),
  T('B', { objetivo: true, hasta: mas(20), atraso: 1 }), T('C', { objetivo: true, hasta: mas(10), atraso: 1 }), T('D', { objetivo: true, hasta: mas(25), atraso: 2 }), T('d1', { padreId: 'D' }),
  T('rut', { objetivo: true }), T('r', { padreId: 'rut', estado: 'rutina' }), T('rutres', { objetivo: true, resultado: 'x' }), T('r2', { padreId: 'rutres', estado: 'rutina' }),
  T('carp', { objetivo: true }), T('sub', { objetivo: true, padreId: 'carp' }), T('hecho', { objetivo: true, hasta: mas(1), estado: 'completada' })];
const idx = L.indexar(ts), es = (t) => t.objetivo || (idx.hijas.get(t.id) || []).length > 0;
const r = F.repartir(ts, idx, H, { esObj: es, esEvento: () => false, orden: (l) => l });
ver('orden', r.foco.map((x) => x.o.id).join() === 'D,C,B,A', r.foco.map((x) => [x.o.id, x.nivel]));
const A = r.foco.find((x) => x.o.id === 'A'); ver('próximo paso: el primero planificado', A.paso.id === 'a2' && A.dia === mas(2) && A.nivel === 2, A);
ver('sin fecha', r.sinFecha.map((x) => x.o.id).join() === 'rutres', r.sinFecha.map((x) => x.o.id)); ver('mantenimiento', r.mantenimiento.map((x) => x.o.id).join() === 'rut');
process.exit(mal ? 1 : 0);

const jj = (x) => F.juicio({ hasta: '2026-01-08', dia: '2026-01-02', ...x }, '2026-01-01');
ver('7 días, una sin día', jj({ sinDia: 1 }).nivel === 1 && jj({ sinDia: 1 }).porque === 'Queda 1 tarea sin día' && jj({ sinDia: 1 }).ponerDia);
ver('8 días, no', jj({ sinDia: 1, hasta: '2026-01-09' }).nivel === 2); ver('grave: 14 sí, 15 no', jj({ sinDia: 2, atraso: 2, hasta: '2026-01-15' }).porque === 'Quedan 2 tareas sin día' && jj({ sinDia: 2, atraso: 2, hasta: '2026-01-16' }).nivel === 2);
ver('todas con día', jj({}).nivel === 2); ver('atrasadas', jj({ atrasadas: 1 }).porque === 'Queda 1 tarea atrasada' && jj({ sinDia: 1, atrasadas: 1 }).porque === 'Quedan 1 tarea sin día y 1 atrasada', jj({ sinDia: 1, atrasadas: 1 }).porque);
