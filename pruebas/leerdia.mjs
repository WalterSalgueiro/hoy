import * as Dia from '../fuente/src/dias.js';
import * as C from '../fuente/src/carpeta.js';
let mal = 0; const ver = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) mal++; console.log(ok ? 'ok  ' : 'MAL ', n, ok ? '' : JSON.stringify(a)); };
const real = Date; const fijo = new real(2026, 11, 28, 10).getTime(); // lunes 28 dic
globalThis.Date = class extends real { constructor(...a) { super(...(a.length ? a : [fijo])); } static now() { return fijo; } };
for (const [t, r] of [['Pedir presupuesto mañana', ['Pedir presupuesto', '2026-12-29']], ['Pedir presupuesto pasado mañana', ['Pedir presupuesto', '2026-12-30']], ['Llamar hoy', ['Llamar', '2026-12-28']], ['Llamar lunes', ['Llamar', '2027-01-04']], ['Llamar para el Miércoles', ['Llamar', '2026-12-30']], ['Ir el sabado', ['Ir', '2027-01-02']], ['Llamar domingo', ['Llamar', '2027-01-03']],
  ['Correr por la mañana', null], ['Preparar la reunión de mañana', null], ['Pagar antes del viernes', null], ['Gimnasio los lunes', null], ['mañana', null], ['Comprar pan', null], ['Leer hasta el viernes', null]]) { const x = Dia.leerDia(t); ver(t, x && [x.titulo, x.dia], r); }
const u = 'https://drive.google.com/drive/folders/1AbC?usp=sharing';
ver('carpeta', C.limpiar(` ${u} `), u); ver('sin https', C.limpiar('drive.google.com/drive/u/1/folders/xx'), 'https://drive.google.com/drive/u/1/folders/xx');
for (const x of ['javascript:alert(1)', 'https://drive.google.com.malo.com/folders/1', 'https://docs.google.com/document/d/1', 'hola', '', null, 'http://drive.google.com/drive/folders/1']) ver(`no: ${x}`, C.limpiar(x), null);
const m = { a: { id: 'a', carpeta: u }, b: { id: 'b', padreId: 'a' }, c: { id: 'c', padreId: 'b' }, z: { id: 'z', padreId: 'y' }, y: { id: 'y', padreId: 'z' } };
ver('hereda', C.carpetaDe(m.c, (i) => m[i])?.de.id, 'a'); ver('ciclo', C.carpetaDe(m.z, (i) => m[i]), null);
process.exit(mal ? 1 : 0);
