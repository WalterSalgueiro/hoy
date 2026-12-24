// Módulo Listas (Súper, Farmacia, Valija…), compartido por la compu y el celular.
//
// Una lista es un registro de "tareas" con estado 'lista', así se sincroniza, se deshace y va a la Papelera como el resto:
//   { titulo, items: [{ id, txt, falta, faltaA }] }. "falta" es lo que hay que conseguir; "faltaA", cuándo se marcó.
// Una tarea o rutina no copia la lista: queda conectada a ella con "listas":
//   [{ id, modo: 'falta' | 'todo', ok: [{ id, txt, era }], dia }]. "ok" es lo tildado en esa tarea ("era": estaba en falta).
//   En las rutinas, "dia" es el día de los tildes: al día siguiente arrancan de nuevo.
// Las funciones que cambian algo devuelven [{ id, ...campos }], para guardar todo junto en un solo paso de Deshacer.
import Sortable from 'sortablejs';
import * as N from './lista.js';
import './listas.css';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const normal = (x) => (x || '').trim().toLowerCase();
const sinTildes = (x) => normal(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const renglones = (txt) => txt.split('\n').map((x) => x.replace(/^\s*(?:[-•*]|\d+[.)])\s*(?:\[[ xX]?\]\s*)?/, '')).filter((x) => x.trim());

// ---------- Listas ----------
export const esLista = (t) => t?.estado === 'lista';
export const todas = (tareas) => tareas.filter(esLista).sort((a, b) => (a.creada || 0) - (b.creada || 0));
export const faltan = (l) => (l.items || []).filter((i) => i.falta).length;
export const nueva = (titulo) => { const ahora = Date.now(); return { id: nuevoId(), titulo: titulo.trim(), estado: 'lista', padreId: null, items: [], notas: '', creada: ahora, actualizada: ahora, completada: null }; };

const conItems = (l, items) => [{ id: l.id, items }];
const marcar = (i, falta) => (falta ? { ...i, falta: true, faltaA: Date.now() } : { id: i.id, txt: i.txt });
export const tocarFalta = (l, iid) => conItems(l, l.items.map((i) => (i.id === iid ? marcar(i, !i.falta) : i)));
export const desmarcarTodo = (l) => conItems(l, l.items.map((i) => (i.falta ? marcar(i, false) : i)));
export const quitarItem = (l, iid) => conItems(l, l.items.filter((i) => i.id !== iid));
export const renombrarItem = (l, iid, txt) => conItems(l, l.items.map((i) => (i.id === iid ? { ...i, txt } : i)));
export const ordenar = (l, ids) => { const por = new Map(l.items.map((i) => [i.id, i])); const van = ids.map((x) => por.get(x)).filter(Boolean); return conItems(l, [...van, ...l.items.filter((i) => !ids.includes(i.id))]); };
// Lo que se agrega entra marcado como "falta". Si ya estaba, no se duplica: se marca.
export function agregar(l, textos) {
  let items = [...(l.items || [])];
  for (const txt of textos.map((x) => x.trim()).filter(Boolean)) {
    const ya = items.find((i) => normal(i.txt) === normal(txt));
    items = ya ? items.map((i) => (i === ya && !i.falta ? marcar(i, true) : i)) : [...items, marcar({ id: nuevoId(), txt }, true)];
  }
  return conItems(l, items);
}

// ---------- Listas dentro de una tarea o rutina ----------
const okDe = (t, c, hoy) => (t.estado === 'rutina' && c.dia !== hoy ? [] : c.ok || []);
// Lo que muestra la tarea: [{ id, nombre, modo, viva, items: [{ id, txt, ok }] }].
export function grupos(t, tareas, hoy) {
  return (t.listas || []).map((c) => {
    const l = tareas.find((x) => x.id === c.id);
    const viva = esLista(l);
    const ok = okDe(t, c, hoy);
    const cerrada = t.estado === 'completada'; // ya terminada: lo tildado queda fijo y no entra lo que se marcó después
    const items = [];
    for (const i of viva ? l.items || [] : []) {
      const tildado = ok.some((x) => x.id === i.id) && (cerrada || !i.falta); // volver a marcarlo como "falta" lo destilda
      const entra = c.modo === 'todo' ? !cerrada || (i.faltaA || 0) <= t.completada : i.falta && (!cerrada || (i.faltaA || 0) <= t.completada);
      if (tildado || entra) items.push({ id: i.id, txt: i.txt, ok: tildado });
    }
    // Lo tildado que después se borró de la lista queda como registro.
    for (const x of ok) if (!viva || !(l.items || []).some((i) => i.id === x.id)) items.push({ id: x.id, txt: x.txt, ok: true, borrado: true });
    return { id: c.id, nombre: l?.titulo || 'Lista eliminada', modo: c.modo, viva, items: [...items.filter((i) => !i.ok), ...items.filter((i) => i.ok)] };
  }).filter((g) => g.viva || g.items.length);
}
export function avance(t, tareas, hoy) {
  const items = grupos(t, tareas, hoy).flatMap((g) => g.items);
  return items.length ? { hechos: items.filter((i) => i.ok).length, total: items.length } : null;
}
// ¿Queda algo sin tildar en las listas? ¿Y en las notas o en las listas?
export const quedaEnListas = (t, tareas, hoy) => { const a = avance(t, tareas, hoy); return !!a && a.hechos < a.total; };
export const quedaAlgo = (t, tareas, hoy) => { const a = N.avance(t.notas); return (!!a && a.hechos < a.total) || quedaEnListas(t, tareas, hoy); };
export const tiene = (t) => !!t.listas?.length;
// Pastilla de la tarjeta: suma los ítems de las notas y los de las listas.
export function etiqueta(t, tareas, hoy) {
  if (!tiene(t)) return N.etiqueta(t.notas);
  const as = [N.avance(t.notas), avance(t, tareas, hoy)].filter(Boolean);
  return as.length ? `☑ ${as.reduce((n, a) => n + a.hechos, 0)}/${as.reduce((n, a) => n + a.total, 0)}` : '☑ Lista';
}
export function resumen(t, tareas, hoy) {
  if (!tiene(t)) return N.resumen(t.notas);
  const partes = grupos(t, tareas, hoy).map((g) => { const f = g.items.filter((i) => !i.ok).map((i) => i.txt); return `${g.nombre}: ${f.length ? f.join(', ') : 'no falta nada'}`; });
  return [t.notas?.trim() ? N.resumen(t.notas) : '', ...partes].filter(Boolean).join('\n').slice(0, 300);
}

const conConexion = (t, lid, f) => ({ id: t.id, listas: t.listas.map((c) => (c.id === lid ? f(c) : c)) });
export function tildar(t, lid, iid, tareas, hoy) {
  const g = grupos(t, tareas, hoy).find((x) => x.id === lid), it = g?.items.find((i) => i.id === iid);
  if (!it) return [];
  const l = tareas.find((x) => x.id === lid), c = t.listas.find((x) => x.id === lid);
  const enLista = g.viva && l.items.find((i) => i.id === iid);
  const previo = okDe(t, c, hoy), otros = previo.filter((x) => x.id !== iid);
  const ok = it.ok ? otros : [...otros, { id: iid, txt: it.txt, era: !!enLista?.falta }];
  const cambios = [conConexion(t, lid, (x) => ({ ...x, ok, dia: hoy }))];
  const falta = it.ok ? !!previo.find((x) => x.id === iid)?.era : false; // al destildar vuelve a "falta" solo si estaba así
  if (enLista && !!enLista.falta !== falta) cambios.push(...conItems(l, l.items.map((i) => (i.id === iid ? marcar(i, falta) : i))));
  return cambios;
}
export function destildarTodo(t, lid, tareas, hoy) {
  const l = tareas.find((x) => x.id === lid), c = t.listas.find((x) => x.id === lid);
  const eran = new Set(okDe(t, c, hoy).filter((x) => x.era).map((x) => x.id));
  const cambios = [conConexion(t, lid, (x) => ({ ...x, ok: [], dia: hoy }))];
  if (esLista(l) && l.items.some((i) => eran.has(i.id) && !i.falta)) cambios.push(...conItems(l, l.items.map((i) => (eran.has(i.id) && !i.falta ? marcar(i, true) : i))));
  return cambios;
}
export const conectar = (t, ids, modo) => [{ id: t.id, listas: [...(t.listas || []), ...ids.map((id) => ({ id, modo, ok: [] }))] }];
export const desconectar = (t, lid) => [{ id: t.id, listas: t.listas.filter((c) => c.id !== lid) }];

// ---------- Pantallas ----------
// api: { tareas(): todas, hoy(): 'AAAA-MM-DD', guardar(cambios, { que, aviso }), crear(registro, { que }), borrar(lista) }.
// Los cambios se piden en fila y cada uno parte de lo último guardado: dos toques seguidos no se pisan.
let cola = Promise.resolve();
const enFila = (f) => { cola = cola.then(f).catch((e) => console.error(e)); return cola; };

// Sección Listas. El elemento es siempre el mismo: la página lo vuelve a colocar en cada redibujo, sin perder lo que se escribe.
export function crearSeccion(api) {
  const el = document.createElement('div');
  el.className = 'ls';
  el.innerHTML = `<div class="ls-chips" role="tablist" aria-label="Listas"></div>
    <form class="ls-nueva" hidden><input maxlength="60" placeholder="Nombre de la lista (Súper, Valija…)" aria-label="Nombre de la lista nueva" autocomplete="off" enterkeyhint="done" /><button type="submit">Crear</button></form>
    <div class="ls-cab"></div>
    <ul class="ls-items"></ul>
    <form class="ls-agregar"><input placeholder="Agregar algo que no está…" aria-label="Agregar a la lista" autocomplete="off" enterkeyhint="next" /><button type="submit">Agregar</button></form>`;
  const $ = (s) => el.querySelector(s);
  const chips = $('.ls-chips'), cab = $('.ls-cab'), ul = $('.ls-items'), fNueva = $('.ls-nueva'), fAgregar = $('.ls-agregar');
  let ver = null, editando = false, creando = false, arrastrando = false, firma = '';
  try { ver = localStorage.getItem('listaVista'); } catch { /* sin almacenamiento */ }
  const lista = () => { const ls = todas(api.tareas()); return ls.find((l) => l.id === ver) || ls[0] || null; };
  const elegir = (id) => { ver = id; editando = false; try { localStorage.setItem('listaVista', id); } catch { /* sin almacenamiento */ } };

  function pintar() {
    if (arrastrando) return;
    const ls = todas(api.tareas()), l = lista();
    const f = JSON.stringify([ls.map((x) => [x.id, x.titulo, x.items]), l?.id, editando, creando]);
    if (f === firma) return;
    firma = f;
    const foco = tomarFoco();
    chips.innerHTML = ls.map((x) => `<button type="button" role="tab" class="ls-chip ${x === l ? 'on' : ''}" aria-selected="${x === l}" data-ls="ver" data-id="${x.id}">${esc(x.titulo)}${faltan(x) ? `<span class="ls-num" title="Lo que falta">${faltan(x)}</span>` : ''}</button>`).join('')
      + `<button type="button" class="ls-chip ls-mas" data-ls="nueva" aria-expanded="${creando}">＋ Nueva lista</button>`;
    fNueva.hidden = !creando;
    fAgregar.hidden = !l;
    if (!l) {
      cab.innerHTML = `<p class="ls-nota">Armá tus listas una sola vez y marcá lo que falta. Después las agregás a la tarea o rutina que quieras desde su ficha.</p>
        <div class="ls-chips">${['Súper', 'Verdulería', 'Farmacia', 'Valija'].map((x) => `<button type="button" class="ls-chip" data-ls="sugerida" data-t="${x}">＋ ${x}</button>`).join('')}</div>`;
      ul.innerHTML = '';
      return;
    }
    const n = faltan(l), total = l.items.length;
    cab.innerHTML = editando
      ? `<input class="ls-titulo" value="${esc(l.titulo)}" maxlength="60" aria-label="Nombre de la lista" /><div class="ls-acc"><button type="button" class="peligro" data-ls="borrar">Borrar lista</button><button type="button" class="primario" data-ls="editar">Listo</button></div>`
      : `<p class="ls-nota">${!total ? 'Todavía está vacía: agregá lo que suele llevar.' : `${n ? `${n === 1 ? 'Falta' : 'Faltan'} ${n} de ${total}` : 'No falta nada'}. Tocá un ítem para marcarlo o desmarcarlo.`}</p>
        <div class="ls-acc">${n ? '<button type="button" data-ls="desmarcar">Desmarcar todo</button>' : ''}<button type="button" data-ls="editar">Editar</button></div>`;
    const asa = '<span class="ls-asa" title="Arrastrar para ordenar (Alt+↑↓)" aria-hidden="true">⋮⋮</span>';
    ul.innerHTML = l.items.map((i) => (editando
      ? `<li class="ls-item" data-id="${i.id}"><input class="ls-txt" value="${esc(i.txt)}" aria-label="Ítem" /><button type="button" class="ls-x" data-ls="quitar" aria-label="Borrar ${esc(i.txt)}" title="Borrar">×</button>${asa}</li>`
      : `<li class="ls-item ${i.falta ? 'falta' : ''}" data-id="${i.id}"><button type="button" class="ls-txt" data-ls="falta" aria-pressed="${!!i.falta}"><span>${esc(i.txt)}</span>${i.falta ? '<i class="ls-pf">falta</i>' : ''}</button>${asa}</li>`)).join('');
    ponerFoco(foco);
  }

  // Al redibujar se conserva dónde se estaba escribiendo y con qué texto.
  function tomarFoco() {
    const a = document.activeElement;
    if (!a || !el.contains(a)) return null;
    const li = a.closest('.ls-item');
    return { a, id: li?.dataset.id, clase: a.classList[0], ls: a.dataset.ls, dato: a.dataset.id, valor: a.value, ini: a.selectionStart, fin: a.selectionEnd };
  }
  function ponerFoco(f) {
    if (!f) return;
    const base = f.id ? ul.querySelector(`[data-id="${CSS.escape(f.id)}"]`) : el;
    const a = f.a.isConnected && el.contains(f.a) ? f.a : f.clase ? [...(base?.querySelectorAll(`.${CSS.escape(f.clase)}`) || [])].find((x) => x.dataset.ls === f.ls && (f.id || x.dataset.id === f.dato)) : null;
    if (!a) return;
    if (a !== f.a && a.matches('input')) a.value = f.valor;
    a.focus({ preventScroll: true });
    if (a.matches('input') && f.ini != null) a.setSelectionRange(f.ini, f.fin);
  }

  const cambiar = (f, op) => enFila(() => { const l = lista(); const c = l && f(l); return c && api.guardar(c, op); }).then(pintar);
  const crear = (titulo) => {
    const t = titulo.trim();
    if (!t) return;
    const ya = todas(api.tareas()).find((l) => normal(l.titulo) === normal(t));
    creando = false;
    if (ya) { elegir(ya.id); return pintar(); }
    const l = nueva(t);
    elegir(l.id);
    enFila(() => api.crear(l, { que: `crear la lista "${t}"` })).then(() => { pintar(); fAgregar.querySelector('input').focus(); });
  };
  const mover = (li, dir) => {
    const ids = [...ul.children].map((x) => x.dataset.id), de = ids.indexOf(li.dataset.id), a = de + dir;
    if (a < 0 || a >= ids.length) return;
    [ids[de], ids[a]] = [ids[a], ids[de]];
    cambiar((l) => ordenar(l, ids), { que: 'ordenar la lista' });
  };

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ls]');
    if (!b) return;
    e.stopPropagation();
    const iid = b.closest('.ls-item')?.dataset.id;
    const que = b.dataset.ls;
    if (que === 'ver') { elegir(b.dataset.id); pintar(); }
    else if (que === 'nueva') { creando = !creando; pintar(); if (creando) fNueva.querySelector('input').focus(); }
    else if (que === 'sugerida') crear(b.dataset.t);
    else if (que === 'editar') { editando = !editando; pintar(); }
    else if (que === 'falta') cambiar((l) => tocarFalta(l, iid), { que: 'marcar en la lista' });
    else if (que === 'desmarcar') cambiar(desmarcarTodo, { que: 'desmarcar toda la lista', aviso: 'Lista desmarcada' });
    else if (que === 'quitar') { const txt = lista()?.items.find((i) => i.id === iid)?.txt; cambiar((l) => quitarItem(l, iid), { que: `borrar "${txt}"`, aviso: `Borrado: ${txt}` }); }
    else if (que === 'borrar') { const l = lista(); editando = false; enFila(() => api.borrar(l)).then(pintar); }
  });
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const c = e.target.querySelector('input'), v = c.value;
    c.value = '';
    if (e.target === fNueva) return crear(v);
    if (v.trim()) cambiar((l) => agregar(l, [v]), { que: `agregar "${v.trim()}"` });
    c.focus();
  });
  // Varias líneas pegadas entran como varios ítems.
  fAgregar.addEventListener('paste', (e) => {
    const ls = renglones(e.clipboardData?.getData('text/plain') || '');
    if (ls.length < 2) return;
    e.preventDefault();
    cambiar((l) => agregar(l, ls), { que: 'agregar a la lista', aviso: `Agregué ${ls.length} ítems` });
  });
  el.addEventListener('change', (e) => {
    const c = e.target;
    if (!c.matches('input')) return; // SortableJS también avisa con un evento "change" al arrastrar
    const v = c.value.trim();
    if (c.matches('.ls-titulo')) { if (v) cambiar((l) => [{ id: l.id, titulo: v }], { que: 'renombrar la lista' }); else c.value = lista()?.titulo || ''; }
    else if (c.matches('input.ls-txt')) {
      const id = c.closest('.ls-item').dataset.id;
      if (v) cambiar((l) => renombrarItem(l, id, v), { que: 'cambiar un ítem' });
      else c.value = lista()?.items.find((i) => i.id === id)?.txt || '';
    }
  });
  el.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const li = e.target.closest('.ls-item');
    if (li && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); e.stopPropagation(); mover(li, e.key === 'ArrowDown' ? 1 : -1); }
    else if (e.key === 'Enter' && e.target.matches('.ls-titulo, input.ls-txt')) { e.preventDefault(); e.stopPropagation(); e.target.blur(); }
    else if (e.key === 'Escape' && e.target.closest('.ls-nueva')) { e.stopPropagation(); creando = false; pintar(); }
  });
  Sortable.create(ul, {
    handle: '.ls-asa', draggable: '.ls-item', animation: 160, forceFallback: true, fallbackTolerance: 3, ghostClass: 'ls-hueco', scroll: true, bubbleScroll: true,
    onStart: () => { arrastrando = true; navigator.vibrate?.(10); },
    onEnd: () => { arrastrando = false; const ids = [...ul.children].map((x) => x.dataset.id); firma = ''; cambiar((l) => ordenar(l, ids), { que: 'ordenar la lista' }); },
  });

  return {
    foco: () => (el.isConnected ? tomarFoco() : null),
    // Coloca la sección en la página recién dibujada.
    poner(hueco, foco) { if (!hueco) return; hueco.replaceWith(el); pintar(); ponerFoco(foco); },
    arrastrando: () => arrastrando,
  };
}

// Las listas de una tarea o rutina, en su ficha. soloTildar: sin conectar ni quitar listas (sí se agregan ítems).
// Al tildar lo último, si puedeCompletar(), se ofrece alCompletar().
export function montarEnTarea(caja, id, api, { soloTildar = false, puedeCompletar = () => false, alCompletar = () => {} } = {}) {
  let abierto = false, elegidas = [], modo = 'falta', ofrecer = false, firma = null;
  const t = () => api.tareas().find((x) => x.id === id);
  caja.classList.add('le');

  function pintar() {
    const x = t();
    if (!x) return;
    const gs = grupos(x, api.tareas(), api.hoy());
    const libres = todas(api.tareas()).filter((l) => !gs.some((g) => g.id === l.id));
    if (gs.some((g) => g.items.some((i) => !i.ok))) ofrecer = false;
    const html = `${gs.map((g) => `<section class="le-lista" data-lista="${g.id}">
        <div class="le-cab"><b>${esc(g.nombre)}</b><small>${!g.viva ? 'lista borrada' : g.modo === 'todo' ? 'lista completa' : 'lo que falta'}</small>
          ${g.items.some((i) => i.ok) && x.estado !== 'completada' ? '<button type="button" data-le="destildar">Destildar todo</button>' : ''}${soloTildar ? '' : '<button type="button" data-le="quitar" title="La lista no se borra: solo deja de estar en esta tarea">Quitar</button>'}</div>
        ${g.items.map((i) => `<button type="button" class="le-item ${i.ok ? 'ok' : ''}" role="checkbox" aria-checked="${i.ok}" data-le="tildar" data-id="${i.id}"><i aria-hidden="true">${i.ok ? '✓' : ''}</i><span>${esc(i.txt)}</span></button>`).join('')
        || `<p class="ls-nota">${g.modo === 'todo' ? 'La lista está vacía.' : 'No falta nada de esta lista.'}</p>`}
        ${g.viva && x.estado !== 'completada' ? `<div class="le-nuevo"><input placeholder="＋ Agregar a ${esc(g.nombre)}…" aria-label="Agregar a ${esc(g.nombre)}" autocomplete="off" enterkeyhint="next" data-le="nuevo" /><button type="button" data-le="sumar">Agregar</button></div><div class="le-sug"></div>` : ''}
      </section>`).join('')}
      ${ofrecer ? '<div class="nl-completa" role="status"><span>Lista completa. ¿Completar la tarea?</span><button type="button" data-le="no">Ahora no</button><button type="button" class="primario" data-le="si">Completar</button></div>' : ''}
      ${soloTildar ? '' : abierto ? `<div class="le-panel">
        ${libres.length ? `<p class="ls-nota"><b>¿Qué listas?</b> Podés elegir varias.</p>
        <div class="ls-chips">${libres.map((l) => `<button type="button" class="ls-chip ${elegidas.includes(l.id) ? 'on' : ''}" aria-pressed="${elegidas.includes(l.id)}" data-le="elegir" data-id="${l.id}">${esc(l.titulo)}${faltan(l) ? `<span class="ls-num">${faltan(l)}</span>` : ''}</button>`).join('')}</div>
        <div class="le-modos"><button type="button" class="${modo === 'falta' ? 'on' : ''}" aria-pressed="${modo === 'falta'}" data-le="modo" data-v="falta">Solo lo que falta</button><button type="button" class="${modo === 'todo' ? 'on' : ''}" aria-pressed="${modo === 'todo'}" data-le="modo" data-v="todo">La lista completa</button></div>`
        : `<p class="ls-nota">${gs.length ? 'Ya agregaste todas tus listas.' : 'Todavía no tenés listas. Creá la primera en la sección Listas.'}</p>`}
        <div class="le-pie"><button type="button" data-le="cancelar">${libres.length ? 'Cancelar' : 'Cerrar'}</button>${libres.length ? `<button type="button" class="primario" data-le="agregar" ${elegidas.length ? '' : 'disabled'}>Agregar</button>` : ''}</div>
      </div>` : '<button type="button" class="le-mas" data-le="abrir">＋ Agregar lista</button>'}`;
    if (html === firma) return;
    firma = html;
    const a = caja.contains(document.activeElement) ? document.activeElement : null;
    const clave = a && [a.dataset.le, a.dataset.id, a.closest('.le-lista')?.dataset.lista];
    // Lo que se está escribiendo sigue ahí después de redibujar.
    const escrito = new Map([...caja.querySelectorAll('.le-nuevo input')].map((c) => [c.closest('.le-lista').dataset.lista, c.value]));
    caja.innerHTML = html;
    caja.querySelectorAll('.le-nuevo input').forEach((c) => { c.value = escrito.get(c.closest('.le-lista').dataset.lista) || ''; sugerir(c); });
    if (clave) [...caja.querySelectorAll('[data-le]')].find((b) => b.dataset.le === clave[0] && b.dataset.id === clave[1] && b.closest('.le-lista')?.dataset.lista === clave[2])?.focus({ preventScroll: true });
  }
  // Mientras se escribe: lo que esa lista ya tiene y no está pendiente en la tarea.
  function sugerir(campo) {
    const sec = campo.closest('.le-lista'), q = sinTildes(campo.value);
    const l = api.tareas().find((x) => x.id === sec.dataset.lista);
    const g = grupos(t(), api.tareas(), api.hoy()).find((x) => x.id === l?.id);
    const hay = q && g ? l.items.filter((i) => sinTildes(i.txt).includes(q) && !g.items.some((y) => y.id === i.id && !y.ok)) : [];
    hay.sort((a, b) => sinTildes(b.txt).startsWith(q) - sinTildes(a.txt).startsWith(q));
    sec.querySelector('.le-sug').innerHTML = hay.slice(0, 4).map((i) => `<button type="button" class="ls-chip" data-le="sugerido">${esc(i.txt)}</button>`).join('');
  }
  // Se guarda en la lista, no solo en la tarea; si ya estaba, se marca como que falta.
  function sumar(campo, textos) {
    const lid = campo.closest('.le-lista').dataset.lista, vs = textos.map((x) => x.trim()).filter(Boolean);
    campo.value = '';
    sugerir(campo);
    campo.focus();
    if (!vs.length) return;
    const l = api.tareas().find((x) => x.id === lid);
    cambiar(() => { const ahora = api.tareas().find((x) => x.id === lid); return esLista(ahora) ? agregar(ahora, vs) : []; }, { que: `agregar a la lista "${l?.titulo}"`, aviso: vs.length === 1 ? `Agregado a ${l?.titulo}: ${vs[0]}` : `Agregué ${vs.length} ítems a ${l?.titulo}` });
  }
  const cambiar = (f, op) => enFila(() => { const x = t(); const c = x && f(x); return c?.length && api.guardar(c, op); }).then(() => { if (caja.isConnected) pintar(); });

  const esNuevo = (e) => e.target.matches?.('.le-nuevo input');
  caja.addEventListener('input', (e) => { if (esNuevo(e)) { e.stopPropagation(); sugerir(e.target); } });
  caja.addEventListener('change', (e) => { if (esNuevo(e)) e.stopPropagation(); });
  caja.addEventListener('keydown', (e) => {
    if (!esNuevo(e) || e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    sumar(e.target, [e.target.value]);
  });
  caja.addEventListener('paste', (e) => {
    if (!esNuevo(e)) return;
    const ls = renglones(e.clipboardData?.getData('text/plain') || '');
    e.stopPropagation();
    if (ls.length > 1) { e.preventDefault(); sumar(e.target, ls); }
  });
  // Tocar "Agregar" o una sugerencia no le saca el foco al campo: el teclado queda abierto.
  caja.addEventListener('pointerdown', (e) => { if (e.target.closest('.le-nuevo button, .le-sug button')) e.preventDefault(); });
  caja.addEventListener('mousedown', (e) => { if (e.target.closest('.le-nuevo button, .le-sug button')) e.preventDefault(); });
  caja.addEventListener('click', (e) => {
    const b = e.target.closest('[data-le]');
    if (!b) return;
    e.stopPropagation();
    const campo = b.closest('.le-lista')?.querySelector('.le-nuevo input');
    if (b === campo) return;
    if (b.dataset.le === 'sumar') return sumar(campo, [campo.value]);
    if (b.dataset.le === 'sugerido') return sumar(campo, [b.textContent]);
    const lid = b.closest('.le-lista')?.dataset.lista, que = b.dataset.le;
    if (que === 'tildar') {
      return cambiar((x) => tildar(x, lid, b.dataset.id, api.tareas(), api.hoy()), { que: 'tildar en la lista' }).then(() => {
        const x = t(), av = x && avance(x, api.tareas(), api.hoy());
        ofrecer = !!av && !quedaAlgo(x, api.tareas(), api.hoy()) && puedeCompletar();
        if (caja.isConnected) pintar();
      });
    }
    if (que === 'destildar') return cambiar((x) => destildarTodo(x, lid, api.tareas(), api.hoy()), { que: 'destildar la lista', aviso: 'Lista destildada' });
    if (que === 'quitar') return cambiar((x) => desconectar(x, lid), { que: 'quitar la lista de la tarea', aviso: 'Lista quitada de la tarea' });
    if (que === 'si') { ofrecer = false; return enFila(alCompletar); }
    if (que === 'no') ofrecer = false;
    else if (que === 'abrir') { abierto = true; elegidas = []; modo = 'falta'; }
    else if (que === 'cancelar') abierto = false;
    else if (que === 'elegir') elegidas = elegidas.includes(b.dataset.id) ? elegidas.filter((x) => x !== b.dataset.id) : [...elegidas, b.dataset.id];
    else if (que === 'modo') modo = b.dataset.v;
    else if (que === 'agregar') { const ids = elegidas; abierto = false; return cambiar((x) => conectar(x, ids, modo), { que: 'agregar listas a la tarea' }); }
    pintar();
  });
  pintar();
  return { refrescar: pintar };
}
