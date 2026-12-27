// Tareas que van después de otras. Cada tarea guarda a cuáles espera ("esperaA": [ids]); sin eso, se puede hacer en cualquier momento.
// Una que se completó, se borró o dejó de ser tarea ya no hace esperar a nadie. Solo reglas, sin pantalla.

export const espera = (t, porId) => (t.esperaA || []).map(porId).filter((x) => x && x.id !== t.id && x.estado === 'activa');
// Todas las que faltan antes de esta, en cadena.
export function previas(t, porId, vistas = new Set()) {
  for (const x of espera(t, porId)) if (!vistas.has(x.id)) { vistas.add(x.id); previas(x, porId, vistas); }
  return vistas;
}
// Las que esperan directamente a esta.
export const esperanA = (id, tareas) => tareas.filter((t) => t.estado === 'activa' && (t.esperaA || []).includes(id));
export const enLista = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);
const nota = (xs) => (xs.length ? `espera a: ${xs.map((x) => x.titulo).join(', ')}` : '');

// Arma el árbol de un grupo de tareas (ya ordenadas). Nodo: { t, hijos, nota }. Marco: { en: [nodos], hijos, clave }.
// Cada tarea se dibuja una sola vez: lo que no entra en el dibujo va como nota.
export function arbol(ts, porId) {
  const top = [], nodo = new Map(), aca = new Set(ts.map((t) => t.id)), listas = new Set();
  const esp = (t) => espera(t, porId);
  const ids = (n) => [...(n.t ? [n.t.id] : n.en.flatMap(ids)), ...n.hijos.flatMap(ids)];
  const raiz = (id) => top.find((n) => ids(n).includes(id));
  const enMarco = (id, n) => (n.en || []).some((x) => ids(x).includes(id)) || n.hijos.some((h) => enMarco(id, h));
  let faltan = [...ts];
  while (faltan.length) {
    const t = faltan.find((x) => esp(x).every((y) => !aca.has(y.id) || listas.has(y.id))) || faltan[0];
    faltan = faltan.filter((x) => x !== t);
    listas.add(t.id);
    const ps = esp(t), dentro = ps.filter((x) => nodo.has(x.id)), n = { t, hijos: [], nota: nota(ps.filter((x) => !dentro.includes(x))) };
    nodo.set(t.id, n);
    if (!dentro.length) { top.push(n); continue; }
    if (dentro.length === 1) {
      const p = dentro[0];
      if (enMarco(p.id, raiz(p.id))) { n.nota = nota(ps); top.push(n); } else nodo.get(p.id).hijos.push(n);
      continue;
    }
    const raices = [...new Set(dentro.map((x) => raiz(x.id)))], clave = dentro.map((x) => x.id).sort().join();
    if (raices.length === 1 && raices[0].clave === clave) { raices[0].hijos.push(n); continue; }
    // El marco junta las cadenas que terminan en las que espera; lo demás que colgaba de ellas queda aparte, con su nota.
    const antes = previas(t, porId), sueltos = [];
    const podar = (x) => {
      x.hijos = x.hijos.filter((h) => {
        if (ids(h).some((i) => antes.has(i))) { podar(h); return true; }
        h.nota = nota(esp(h.t)); sueltos.push(h);
        return false;
      });
      x.en?.forEach(podar);
    };
    raices.forEach(podar);
    top.splice(top.indexOf(raices[0]), 1, { en: raices, hijos: [n], clave });
    raices.slice(1).forEach((x) => top.splice(top.indexOf(x), 1));
    top.push(...sueltos);
  }
  const lugar = new Map(ts.map((t, i) => [t.id, i])), primero = (n) => Math.min(...ids(n).map((i) => lugar.get(i)));
  return top.sort((a, b) => primero(a) - primero(b));
}
