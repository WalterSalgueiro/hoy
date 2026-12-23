// Notas con casillas, compartido por la compu y el celular.
// En las notas, cada línea que empieza con "-" es un ítem; "- [x]" es un ítem tildado. El resto es texto y va arriba.
// El texto guardado conserva el orden de todos los ítems: un tildado se muestra al final, pero no pierde su lugar.
import Sortable from 'sortablejs';

const ITEM = /^\s*[-•](?!\s*-)\s*(?:\[([ xX]?)\]\s*)?(.*)$/;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const conLinks = (s) => esc(s).replace(/https?:\/\/[^\s)<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);

function itemDe(linea) {
  const m = linea.match(ITEM);
  return m && m[2].trim() ? { txt: m[2].trim(), hecho: /x/i.test(m[1] || '') } : null;
}
export function leer(notas) {
  const texto = [], items = [];
  for (const l of (notas || '').split('\n')) { const it = itemDe(l); if (it) items.push(it); else texto.push(l); }
  return { texto: items.length ? texto.join('\n').trimEnd() : texto.join('\n'), items };
}
export const armar = ({ texto, items }) => [...(texto || !items.length ? [texto] : []), ...items.map((i) => `- ${i.hecho ? '[x] ' : ''}${i.txt}`)].join('\n');

// Avance de la lista, o null si las notas no tienen ítems.
export function avance(notas) {
  const { items } = leer(notas);
  return items.length ? { hechos: items.filter((i) => i.hecho).length, total: items.length } : null;
}
export const etiqueta = (notas) => { const a = avance(notas); return a ? `☑ ${a.hechos}/${a.total}` : ''; };
// Primeras líneas para el texto emergente: de una lista, lo que falta.
export function resumen(notas) {
  const { texto, items } = leer(notas);
  const faltan = items.filter((i) => !i.hecho).map((i) => i.txt);
  const lineas = items.length ? (faltan.length ? ['Falta:', ...faltan] : ['Lista completa']) : texto.trim().split('\n').slice(0, 3);
  return lineas.join(items.length ? '\n' : ' · ').slice(0, 160);
}

// Reordena los pendientes sin mover a los tildados: cada tildado conserva su lugar en la lista.
export function ordenarPendientes(items, orden) {
  const cola = [...orden];
  return items.map((i) => (i.hecho ? i : cola.shift()));
}

// Dibuja las notas dentro de `caja`. `tocar`: modo de uso (tocar el ítem lo tilda, sin editar los textos).
// leerNotas(): lo último guardado · escribir(notas, { escribiendo }): guarda · al tildar el último, si puedeCompletar(), se ofrece alCompletar().
export function montarNotas(caja, { leerNotas, escribir, puedeCompletar = () => false, alCompletar = () => {}, tocar = false, placeholder = '' }) {
  let base = leerNotas() || '';
  let { texto, items } = leer(base);
  let demora = null, enCurso = 0, cola = Promise.resolve();
  let agregando = false, ofrecer = false, arrastrando = false;

  caja.classList.add('nl');
  caja.innerHTML = `${tocar ? '<div class="notas-texto"></div>' : `<textarea class="fi-notas" name="notas" rows="1" aria-label="Notas" placeholder="${esc(placeholder)}"></textarea>`}
    <div class="nl-lista" hidden>
      <ul class="nl-items nl-pend"></ul>
      <div class="nl-nuevo"><span aria-hidden="true">＋</span><input type="text" class="nl-campo" placeholder="Agregar ítem" aria-label="Agregar ítem" enterkeyhint="next" autocomplete="off" /></div>
      <div class="nl-completa" role="status" hidden><span>Lista completa. ¿Completar la tarea?</span><button type="button" data-nl="no">Ahora no</button><button type="button" class="primario" data-nl="si">Completar</button></div>
      <ul class="nl-items nl-hechos"></ul>
    </div>
    <div class="nl-pie">${tocar ? '' : '<button type="button" data-nl="lista" title="Agrega ítems con casilla. También podés empezar una línea con “-”.">☑ Casillas</button>'}<button type="button" data-nl="destildar" hidden>Destildar todo</button></div>`;
  const $ = (s) => caja.querySelector(s);
  const ta = $('.fi-notas'), campo = $('.nl-campo'), pend = $('.nl-pend'), hechos = $('.nl-hechos');

  // ---------- Guardar ----------
  const guardar = (escribiendo = false) => {
    clearTimeout(demora); demora = null;
    const notas = armar({ texto, items: items.filter((i) => i.txt.trim()) });
    if (notas === base) return;
    base = notas;
    enCurso++;
    cola = cola.then(() => escribir(notas, { escribiendo })).catch((e) => console.error(e)).then(() => { if (!--enCurso) refrescar(); });
  };
  const guardarLuego = () => { clearTimeout(demora); demora = setTimeout(() => guardar(true), 500); };
  // Lo que cambió afuera (el otro dispositivo, un Deshacer) se muestra sin perder el foco.
  function refrescar() {
    if (demora || enCurso || arrastrando || !caja.isConnected) return;
    const ahora = leerNotas() || '';
    if (ahora === base) return;
    const activo = document.activeElement, enItem = activo?.closest?.('.nl-item');
    const pos = enItem && pend.contains(enItem) ? [...pend.children].indexOf(enItem) : -1;
    const cursor = activo?.selectionStart;
    base = ahora;
    ({ texto, items } = leer(ahora));
    ofrecer = false;
    dibujar();
    if (pos >= 0) enfocar(Math.min(pos, pend.children.length - 1), cursor);
  }

  // ---------- Dibujar ----------
  const alto = (c) => { c.style.height = 'auto'; c.style.height = `${c.scrollHeight + (c === ta ? 2 : 0)}px`; };
  const fila = (it, i) => `<li class="nl-item ${it.hecho ? 'hecho' : ''}" data-i="${i}">
      <button type="button" class="nl-caja" data-nl="tildar" role="checkbox" aria-checked="${it.hecho}" aria-label="${esc(it.txt)}">${it.hecho ? '✓' : ''}</button>
      ${tocar || it.hecho ? `<span class="nl-txt">${conLinks(it.txt)}</span>` : `<textarea class="nl-txt" rows="1" enterkeyhint="next" aria-label="Ítem">${esc(it.txt)}</textarea>`}
      ${tocar ? '' : '<button type="button" class="nl-x" data-nl="quitar" title="Quitar" aria-label="Quitar ítem">×</button>'}
      ${it.hecho ? '' : `<span class="nl-asa" title="Arrastrar para ordenar${tocar ? '' : ' (Alt+↑↓)'}" aria-hidden="true">⋮⋮</span>`}</li>`;
  function dibujar() {
    const hay = items.length > 0;
    if (ta) {
      if (ta.value !== texto) ta.value = texto;
      ta.classList.toggle('con-lista', hay || agregando);
      alto(ta);
    } else { $('.notas-texto').innerHTML = conLinks(texto); $('.notas-texto').hidden = !texto.trim(); }
    $('.nl-lista').hidden = !(hay || agregando);
    const f = items.map((it, i) => [it, fila(it, i)]);
    pend.innerHTML = f.filter(([it]) => !it.hecho).map(([, h]) => h).join('');
    hechos.innerHTML = f.filter(([it]) => it.hecho).map(([, h]) => h).join('');
    pend.querySelectorAll('textarea').forEach(alto);
    if (items.some((i) => !i.hecho)) ofrecer = false;
    $('.nl-completa').hidden = !ofrecer;
    $('[data-nl="destildar"]').hidden = !items.some((i) => i.hecho);
    const boton = $('[data-nl="lista"]');
    if (boton) boton.hidden = hay || agregando;
  }
  function enfocar(pos, cursor) {
    const c = pend.children[pos]?.querySelector('textarea');
    if (!c) return tocar ? undefined : campo.focus({ preventScroll: true });
    c.focus();
    const n = cursor ?? c.value.length;
    c.setSelectionRange(n, n);
  }

  // ---------- Cambios ----------
  const cambio = () => { dibujar(); guardar(); };
  // Antes de un cambio de la lista, lo que se estaba escribiendo se guarda aparte: así Deshacer va de a un paso.
  const asentar = () => { if (demora) guardar(true); };
  const lineas = (s) => s.split('\n').filter((l) => l.trim()).map((l) => itemDe(l) || { txt: l.trim(), hecho: false });
  const agregar = (nuevos) => { if (!nuevos.length) return; asentar(); items = [...items, ...nuevos]; agregando = true; cambio(); };
  const tomarCampo = () => { const v = campo.value.trim(); campo.value = ''; if (v) agregar(lineas(v)); return !!v; };
  // Las líneas con "-" que se escribieron o pegaron en el texto pasan a la lista. `salvo`: la línea que se está escribiendo.
  const pasarALista = (salvo = -1) => {
    const ls = ta.value.split('\n');
    const nuevos = [], quedan = [];
    ls.forEach((l, i) => { const it = i === salvo ? null : itemDe(l); if (it) nuevos.push(it); else quedan.push(l); });
    if (!nuevos.length) return false;
    texto = quedan.join('\n').trimEnd();
    agregar(nuevos);
    return true;
  };
  const mover = (li, dir) => {
    const orden = items.filter((i) => !i.hecho);
    const de = [...pend.children].indexOf(li), a = de + dir;
    if (a < 0 || a >= orden.length) return;
    const cursor = li.querySelector('textarea')?.selectionStart;
    asentar();
    [orden[de], orden[a]] = [orden[a], orden[de]];
    items = ordenarPendientes(items, orden);
    cambio();
    enfocar(a, cursor);
  };

  caja.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    const b = e.target.closest('[data-nl]'), li = e.target.closest('.nl-item');
    const que = b?.dataset.nl || (tocar && li && !e.target.closest('.nl-asa') ? 'tildar' : '');
    if (!que) return;
    e.stopPropagation();
    if (que === 'lista') { pasarALista(); agregando = true; dibujar(); return campo.focus(); }
    if (que === 'no') { ofrecer = false; return dibujar(); }
    if (que === 'si') { ofrecer = false; dibujar(); return cola.then(alCompletar); }
    asentar();
    if (que === 'destildar') { items = items.map((i) => ({ ...i, hecho: false })); return cambio(); }
    const i = Number(li.dataset.i);
    if (que === 'quitar') { items = items.filter((_, j) => j !== i); return cambio(); }
    items = items.map((x, j) => (j === i ? { ...x, hecho: !x.hecho } : x));
    ofrecer = items[i].hecho && items.every((x) => x.hecho) && puedeCompletar();
    cambio();
  });
  caja.addEventListener('input', (e) => {
    const c = e.target;
    if (c === ta) {
      texto = ta.value;
      alto(ta);
      const antes = ta.value.slice(0, ta.selectionStart).split('\n');
      const n = antes.length - 1, ls = ta.value.split('\n');
      if (/^[-•] $/.test(ls[n])) { // "- " al empezar una línea: sigue escribiendo en la lista
        texto = ls.filter((_, i) => i !== n).join('\n').trimEnd();
        agregando = true;
        pasarALista();
        dibujar(); guardarLuego();
        return campo.focus();
      }
      const pegado = e.inputType === 'insertFromPaste';
      if (pasarALista(pegado ? -1 : n)) return !pegado && ls[n].trim() ? undefined : campo.focus();
      guardarLuego();
    } else if (c.matches('textarea.nl-txt')) {
      const it = items[Number(c.closest('.nl-item').dataset.i)];
      if (c.value.includes('\n')) { c.value = c.value.replace(/\s*\n\s*/g, ' ').trim(); campo.focus(); } // Enter de un teclado del celular
      it.txt = c.value.trim();
      alto(c);
      guardarLuego();
    }
  });
  caja.addEventListener('keydown', (e) => {
    const c = e.target, li = c.closest('.nl-item');
    if (e.isComposing) return;
    if (c === campo) {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (!tomarCampo()) campo.blur(); else { campo.focus(); campo.scrollIntoView({ block: 'nearest' }); } }
      else if (e.key === 'Backspace' && !campo.value && pend.children.length && !tocar) { e.preventDefault(); enfocar(pend.children.length - 1); }
      return;
    }
    if (!li || !c.matches('textarea')) return;
    if (e.key === 'Enter') { e.preventDefault(); campo.focus(); }
    else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); e.stopPropagation(); mover(li, e.key === 'ArrowDown' ? 1 : -1); }
    else if (e.key === 'Backspace' && !c.value) {
      e.preventDefault();
      const pos = [...pend.children].indexOf(li), i = Number(li.dataset.i);
      clearTimeout(demora); demora = null;
      items = items.filter((_, j) => j !== i);
      cambio();
      enfocar(Math.max(0, pos - 1));
    }
  });
  // Varias líneas pegadas en un ítem o en "Agregar ítem" entran como varios ítems.
  caja.addEventListener('paste', (e) => {
    if (e.target === ta) return;
    const pegado = e.clipboardData?.getData('text/plain') || '';
    if (!pegado.trim().includes('\n')) return;
    e.preventDefault();
    if (e.target === campo) tomarCampo();
    agregar(lineas(pegado));
    campo.focus();
  });
  caja.addEventListener('focusout', (e) => {
    if (arrastrando) return;
    if (e.target === campo) return void tomarCampo();
    if (e.target === ta && pasarALista()) return;
    if (demora) guardar(true);
    // Un ítem que quedó vacío se quita al salir.
    if (items.some((i) => !i.txt)) { items = items.filter((i) => i.txt); if (caja.isConnected) setTimeout(() => { if (!pend.contains(document.activeElement)) dibujar(); }, 0); }
  });

  const orden = Sortable.create(pend, {
    handle: '.nl-asa', draggable: '.nl-item', animation: 160, forceFallback: true, fallbackTolerance: 3,
    ghostClass: 'nl-hueco', dragClass: 'nl-arrastrado', scroll: true, bubbleScroll: true,
    onStart: () => { arrastrando = true; navigator.vibrate?.(10); },
    onEnd: () => {
      arrastrando = false;
      asentar();
      items = ordenarPendientes(items, [...pend.children].map((li) => items[Number(li.dataset.i)]));
      cambio();
      refrescar();
    },
  });

  dibujar();
  return {
    refrescar,
    enfocar: () => { const c = items.length ? campo : ta; if (!c) return; c.focus({ preventScroll: true }); c.setSelectionRange(c.value.length, c.value.length); },
    // Al cerrar: guarda lo que estaba a medio escribir.
    cerrar: () => { tomarCampo(); if (ta) pasarALista(); if (demora) guardar(true); orden.destroy(); },
  };
}
