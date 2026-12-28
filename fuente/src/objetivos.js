// La pestaña Objetivos (compu): una sola lista, por ámbito o por urgencia, y los cuadros para crear y editar un objetivo o un ámbito.
// Tocar un nombre abre su pantalla completa (mundo.js). No guarda por su cuenta: todo pasa por "api" (ver crearObjetivos en main.js).
import * as L from './logic.js';
import * as A from './agenda.js';
import * as E from './eventos.js';
import * as Dia from './dias.js';
import * as F from './foco.js';
import * as I from './iconos.js';
import * as S from './estructura.js';
import { limpiar as limpiarCarpeta } from './carpeta.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cuantas = (n, una, varias = `${una}s`) => `${n} ${n === 1 ? una : varias}`;

// Cumplidas y las que tocaban en los últimos 7 días, sumando las rutinas; los pasos ya cuentan en su grupo.
export function cumplimiento(rutinas, grupoDe) {
  const aca = new Set(rutinas.map((x) => x.r.id)), xs = rutinas.filter((x) => !aca.has(grupoDe.get(x.r.id)?.id));
  return { hechas: xs.reduce((s, x) => s + x.sem.hechas, 0), tocaban: xs.reduce((s, x) => s + x.sem.tocaban, 0) };
}

// Cada objetivo con su estado: Map id → { clase: 'foco' | 'sinFecha' | 'mantenimiento' | 'sinDefinir', ... }.
export const estados = (reparto) => new Map(Object.entries(reparto).flatMap(([clase, xs]) => xs.map((x) => [x.o.id, { clase, ...x }])));

export function crearObjetivos(api) {
  const { porId, estado, esObj, ICONO, ordenManual, SUELTAS } = api;
  const tareas = () => api.datos().tareas;
  const ambitos = () => ordenManual(tareas().filter((t) => t.estado === 'activa' && t.ambito), api.clavePanel);

  // ---------- La lista ----------
  const cuanto = (n) => (n < 0 ? `venció hace ${cuantas(-n, 'día')}` : n === 0 ? 'es hoy' : n === 1 ? 'mañana' : `${n} días`);
  function fila(o, x, idx, { conLugar = false, busca = null } = {}) {
    const cu = api.contarTareas(o, idx), total = cu.hechas + cu.pendientes, mant = x.clase === 'mantenimiento';
    const rut = mant ? api.rutinasDe(o.id) : [], sem = cumplimiento(rut, A.grupoDe(tareas()));
    const icono = mant ? I.SOSTENER : x.clase === 'sinDefinir' ? I.SIN_DEFINIR : ICONO.objetivo;
    const que = { foco: F.NIVEL[x.nivel], sinFecha: 'Se logra, sin fecha', mantenimiento: 'Se sostiene', sinDefinir: 'Sin definir' }[x.clase];
    const porque = x.clase === 'foco' && x.nivel < 2 ? x.porque : x.clase === 'sinDefinir' ? 'Falta decir si se logra o se sostiene' : mant && !rut.length ? 'Todavía no tiene rutinas que lo sostengan' : '';
    const padre = porId(o.padreId), lugar = conLugar ? S.ambitoDe(o, idx)?.titulo || 'Sin ámbito' : padre && !padre.ambito && !padre.sistema ? `en ${padre.titulo}` : '';
    const der = x.clase === 'foco' ? `<b title="${esc(Dia.fechaDia(o.hasta))}">${cuanto(x.faltan)}</b>` : x.clase === 'sinFecha' ? 'sin fecha'
      : mant ? (sem.tocaban ? `${sem.hechas} de ${sem.tocaban} en 7 días` : '') : `<button type="button" class="fo-b" data-a="editarT" data-id="${o.id}">Definir</button>`;
    const avance = mant ? (cu.pendientes ? cuantas(cu.pendientes, 'tarea') : '') : total ? `${cu.hechas} de ${total}<i style="--p:${Math.round((cu.hechas / total) * 100)}%"></i>` : 'vacío';
    const abierto = estado.pasoEn === o.id;
    return `<article class="objetivo ob ${x.clase === 'foco' ? `n${x.nivel}` : mant ? 'mant' : ''}" data-id="${o.id}">
        <div class="ob-cab">${conLugar ? '' : ASA}<span class="ob-ico" title="${que}" role="img" aria-label="${que}">${icono}</span>
          <button type="button" class="ob-nombre" data-a="abrirMundo" data-id="${o.id}">${esc(o.titulo)}</button>
          <span class="ob-der"><button type="button" class="ob-mas" data-a="pasoFoco" data-id="${o.id}" aria-expanded="${abierto}" aria-label="${abierto ? 'Listo' : `Agregar una tarea a ${esc(o.titulo)}`}">${abierto ? 'Listo' : '+ tarea'}</button>${der}</span>
          <span class="ob-avance">${avance}</span>
          ${porque || lugar ? `<p>${esc(porque)}${porque && lugar ? ' <i>·</i> ' : ''}${lugar ? `<i>${esc(lugar)}</i>` : ''}</p>` : ''}${soltarAca(o)}</div>
        ${api.campoPaso(o)}${busca ? hallado(o, idx, busca) : ''}</article>`;
  }
  const ASA = '<span class="asa asa-obj" title="Arrastrá para mover" aria-hidden="true">⋮⋮</span>';
  // Cubre el renglón solo mientras se arrastra: soltar encima es soltar en ese objetivo o ámbito.
  const soltarAca = (o) => `<div class="lista-arrastre ob-soltar" data-lista="objetivo" data-id="${o.id}"></div>`;
  // Al buscar: lo que coincide adentro (de un ámbito, solo lo suelto).
  function hallado(o, idx, coincide) {
    const dentro = o.ambito || o.sistema ? (idx.hijas.get(o.id) || []).filter((t) => !esObj(t, idx)) : (idx.hijas.get(o.id) || []);
    const xs = dentro.filter((t) => ['activa', 'posible', 'rutina'].includes(t.estado) && !esObj(t, idx) && !(E.esEvento(t) && t.fecha < L.hoyISO()) && coincide(t));
    return xs.length ? `<div class="items ob-hallado">${xs.map((t) => (t.estado === 'activa' && !E.esEvento(t) ? api.item(t) : `<p class="ob-otro"><span data-ficha="${t.id}">${esc(t.titulo)}</span> <small>${E.esEvento(t) ? Dia.fechaDia(t.fecha) : t.estado}</small></p>`)).join('')}</div>` : '';
  }

  function porAmbito(idx, est, busca) {
    const de = (id) => ordenManual(tareas().filter((t) => est.has(t.id) && (t.padreId || null) === id)).flatMap((o) => [o, ...de(o.id)]);
    const entra = (o) => !busca || busca(o) || (idx.hijas.get(o.id) || []).some((t) => !est.has(t.id) && t.estado !== 'completada' && busca(t));
    const grupo = (a, nombre) => {
      const hijas = idx.hijas.get(a.id) || [], objs = (a.sistema ? [...de(null), ...de(a.id)] : de(a.id));
      const cuenta = (estados_) => hijas.filter((t) => t.estado === estados_ && !E.esEvento(t) && !esObj(t, idx)).length;
      const sueltas = cuenta('activa'), rutinas = cuenta('rutina'), posibles = cuenta('posible'), vistos = objs.filter(entra);
      const vacio = !objs.length && !sueltas && !rutinas && !posibles;
      if (busca ? !vistos.length && !entra(a) : vacio && a.sistema) return { html: '' };
      if (vacio && !busca) return { vacio: `<article class="objetivo ambito ob-vacio" data-id="${a.id}" style="--c-amb: ${api.colorAmbito(a)}"><button type="button" class="ob-chip" data-a="abrirMundo" data-id="${a.id}">${esc(nombre)}</button>${soltarAca(a)}</article>` };
      return { html: `<article class="objetivo ob-grupo ${a.sistema ? 'sistema' : 'ambito'}" data-id="${a.id}" ${a.sistema ? '' : `style="--c-amb: ${api.colorAmbito(a)}"`}>
          <header class="ob-cab">${a.sistema ? '' : ASA}<button type="button" class="ob-nombre" data-a="abrirMundo" data-id="${a.id}">${a.sistema ? '' : ICONO.ambito}<span>${esc(nombre)}</span></button>
            <small>${[sueltas && cuantas(sueltas, 'tarea suelta', 'tareas sueltas'), rutinas && cuantas(rutinas, 'rutina')].filter(Boolean).join(' · ')}</small>
            ${a.sistema ? '' : `<button type="button" class="ob-mas" data-a="objetivoNuevo" data-id="${a.id}" aria-label="Objetivo nuevo en ${esc(nombre)}">+ objetivo</button>`}${soltarAca(a)}</header>
          ${busca ? hallado(a, idx, busca) : ''}
          <div class="items lista-arrastre ob-objs" data-lista="objetivo" data-id="${a.id}">${vistos.map((o) => fila(o, est.get(o.id), idx, { busca })).join('')}</div></article>` };
    };
    const gs = ambitos().map((a) => grupo(a, a.titulo)), sueltas = porId(SUELTAS), sin = sueltas ? grupo(sueltas, 'Sin ámbito').html : '';
    const vacios = gs.filter((g) => g.vacio), hay = gs.some((g) => g.html) || sin;
    return `<div class="lista-objetivos lista-arrastre" data-lista="panel">${gs.map((g) => g.html || '').join('')}</div>${sin ? `<div class="lista-objetivos">${sin}</div>` : ''}
      ${vacios.length ? `<div class="lista-objetivos ob-vacios"><small>Ámbitos sin nada por ahora</small><div>${vacios.map((g) => g.vacio).join('')}</div></div>` : ''}
      ${hay || vacios.length ? '' : `<p class="ob-nada">${busca ? 'Nada coincide.' : 'Todavía no hay objetivos. Empezá por un ámbito: Hogar, Salud, Trabajo…'}</p>`}`;
  }
  function porUrgencia(idx, r) {
    const en = (clase, xs) => { const o = new Map(xs.map((x) => [x.o.id, x])); return ordenManual(xs.map((x) => x.o)).map((t) => ({ clase, ...o.get(t.id) })); };
    const foco = r.foco.map((x) => ({ clase: 'foco', ...x }));
    const grupos = [['Necesitan algo ahora', foco.filter((x) => x.nivel < 2)], ['En camino', foco.filter((x) => x.nivel === 2)], ['Sin fecha', en('sinFecha', r.sinFecha)], ['Se sostienen', en('mantenimiento', r.mantenimiento)], ['Sin definir', en('sinDefinir', r.sinDefinir)]].filter(([, xs]) => xs.length);
    return `<div class="lista-objetivos">${grupos.map(([n, xs]) => `<section class="ob-urg"><h3>${n} <small>${xs.length}</small></h3>${xs.map((x) => fila(x.o, x, idx, { conLugar: true })).join('')}</section>`).join('') || '<p class="ob-nada">Todavía no hay objetivos.</p>'}</div>`;
  }
  // coincide: la búsqueda, o null si no se está buscando. Al buscar se ve siempre por ámbito.
  function lista(idx, coincide) {
    const r = api.foco(idx), urgencia = estado.ordenObj === 'urgencia' && !coincide;
    const modo = (v, t) => `<button type="button" data-a="ordenObj" data-v="${v}" aria-pressed="${(v === 'urgencia') === urgencia}">${t}</button>`;
    return `<div class="ob-barra"><div class="ob-modo" role="group" aria-label="Ordenar">${modo('ambito', 'Por ámbito')}${modo('urgencia', 'Por urgencia')}</div>
        <span><button type="button" class="fo-b" data-a="ambitoNuevo">+ Ámbito</button><button type="button" class="fo-b fuerte" data-a="objetivoNuevo">+ Objetivo</button></span></div>
      ${coincide ? '' : api.avisoSubobjetivos(idx)}${urgencia ? porUrgencia(idx, r) : porAmbito(idx, estados(r), coincide)}`;
  }

  // ---------- Los cuadros ----------
  function cuadro(etiqueta, html) {
    document.getElementById('confirmar')?.remove();
    api.cerrarCuadro();
    const el = document.createElement('div');
    el.id = 'confirmar';
    el.className = 'corte-fondo';
    el.innerHTML = `<form class="corte ob-cuadro" role="dialog" aria-modal="true" aria-label="${etiqueta}" novalidate><h3>${etiqueta}</h3>${html}</form>`;
    const f = el.firstChild, foto = () => JSON.stringify([...new FormData(f)]);
    let antes = null, abajo = null;
    el.addEventListener('pointerdown', (e) => { abajo = e.target; });
    // Un clic afuera cierra solo si no hay nada escrito para perder.
    el.addEventListener('click', (e) => { if (e.target.closest('[data-no]') || (e.target === el && abajo === el && foto() === antes)) el.remove(); });
    el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') el.remove(); });
    document.body.appendChild(el);
    return { el, f, listo: () => { antes = foto(); f.elements.titulo.focus(); f.elements.titulo.select(); } };
  }
  const falta = (f, texto, campo) => { const p = f.querySelector('.oc-falta'); p.textContent = texto; p.hidden = false; f.querySelector(campo)?.focus(); };
  const radios = (campo, xs, valor) => xs.map(([v, t]) => `<label class="oc-op"><input type="radio" name="${campo}" value="${v}" ${String(valor ?? '') === String(v) ? 'checked' : ''} /><span>${t}</span></label>`).join('');
  const parrafos = (x) => (x || '').replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).join('\n').trim() || null;
  const pie = (id, tipo, boton) => `<p class="oc-falta" role="alert" hidden></p>
      ${id ? `<button type="button" class="oc-convertir" data-convertir>Convertir en ${tipo === 'objetivo' ? 'ámbito' : 'objetivo'}</button>` : ''}
      <div class="corte-pie">${id ? '<button type="button" class="oc-borrar" data-borrar>Eliminar</button>' : ''}<button type="button" data-no>Cancelar</button><button type="submit" class="primario">${boton}</button></div>`;

  // Un objetivo, nuevo o existente. borrador: lo ya escrito, cuando se vuelve de crear un ámbito.
  function abrirObjetivo({ id = null, ambito = null, borrador = null } = {}) {
    const o = id ? porId(id) : null, idx = L.indexar(tareas());
    if (id && !o) return;
    const suAmbito = o ? S.ambitoDe(o, idx)?.id || null : null;
    const v = borrador || { titulo: o?.titulo || '', ambito: o ? suAmbito : ambito, tipo: o ? F.tipoDe(o, idx) : null, resultado: o?.resultado || '', hasta: o?.hasta || '', atraso: o?.atraso ?? 0, carpeta: o?.carpeta || '' };
    const { el, f, listo } = cuadro(o ? 'Editar objetivo' : 'Objetivo nuevo', `
      <label class="oc-campo"><span>Nombre</span><input name="titulo" value="${esc(v.titulo)}" placeholder="Por ej.: Renovar la cocina" autocomplete="off" /></label>
      <fieldset class="oc-campo"><legend>Ámbito</legend><div class="oc-fila">${radios('ambito', ambitos().map((a) => [a.id, esc(a.titulo)]), v.ambito)}<button type="button" class="oc-nuevo" data-ambito>+ Ámbito</button></div></fieldset>
      <fieldset class="oc-campo"><legend>¿Cómo es?</legend><div class="oc-dos">${radios('tipo', [['resultado', `<b>${ICONO.objetivo}Se logra</b><small>Tiene un final. Puede tener fecha.</small>`], ['mantenimiento', `<b>${I.SOSTENER}Se sostiene</b><small>No termina. Lo cuidan rutinas.</small>`]], v.tipo)}</div></fieldset>
      <div class="oc-logra"><label class="oc-campo"><span>¿Cómo vas a saber que lo lograste?</span><textarea name="resultado" rows="3" placeholder="Por ej.: El mueble está construido y en uso.">${esc(v.resultado)}</textarea></label>
        <div class="oc-campo"><span id="oc-hasta">Fecha límite</span><div class="oc-fila"><input type="date" name="hasta" value="${v.hasta}" aria-labelledby="oc-hasta" /><button type="button" class="oc-nuevo" data-sin>Sin fecha</button></div></div>
        <fieldset class="oc-campo oc-atraso"><legend>Si se atrasa</legend><div class="oc-fila">${radios('atraso', F.ATRASO.map((t, i) => [i, t.charAt(0).toUpperCase() + t.slice(1)]), v.atraso ?? 0)}</div></fieldset></div>
      ${o ? `<label class="oc-campo"><span>Carpeta de Drive</span><input type="url" name="carpeta" value="${esc(v.carpeta)}" placeholder="Enlace de la carpeta" autocomplete="off" /></label>` : ''}
      ${pie(o, 'objetivo', o ? 'Guardar' : 'Crear y abrir')}`);
    const pintar = () => {
      f.querySelector('.oc-logra').hidden = f.elements.tipo.value !== 'resultado';
      f.querySelector('.oc-atraso').hidden = !f.elements.hasta.value;
      f.querySelector('[data-sin]').hidden = !f.elements.hasta.value;
    };
    const leer = () => { const d = new FormData(f); return { titulo: d.get('titulo').trim(), ambito: d.get('ambito'), tipo: d.get('tipo'), resultado: parrafos(d.get('resultado')), hasta: d.get('hasta') || null, atraso: Number(d.get('atraso') || 0), carpeta: d.get('carpeta')?.trim() || '' }; };
    f.addEventListener('input', () => { f.querySelector('.oc-falta').hidden = true; pintar(); });
    f.addEventListener('click', (e) => {
      if (e.target.closest('[data-sin]')) { f.elements.hasta.value = ''; pintar(); f.elements.hasta.focus(); }
      if (e.target.closest('[data-borrar]')) { el.remove(); api.eliminar(id); }
      if (e.target.closest('[data-convertir]')) { el.remove(); convertir(o, leer()); }
      // El ámbito nuevo se crea en su cuadro y se vuelve a este, con lo escrito.
      if (e.target.closest('[data-ambito]')) { const b = leer(); abrirAmbito({ alCrear: (a) => abrirObjetivo({ id, borrador: { ...b, ambito: a } }) }); }
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const n = leer(), logra = n.tipo === 'resultado', carpeta = n.carpeta ? limpiarCarpeta(n.carpeta) : null;
      if (!n.titulo) return falta(f, 'Escribí un nombre.', '[name="titulo"]');
      if (!n.ambito) return falta(f, 'Elegí un ámbito.', '[name="ambito"], [data-ambito]');
      if (logra && f.elements.hasta.validity.badInput) return falta(f, 'La fecha está incompleta.', '[name="hasta"]');
      if (n.carpeta && !carpeta) return falta(f, 'Pegá el enlace de una carpeta de Drive.', '[name="carpeta"]');
      // Lo escrito en "cómo vas a saber" se conserva aunque pase a sostenerse.
      const datos = { titulo: n.titulo, tipoObj: n.tipo || null, resultado: n.resultado, hasta: logra ? n.hasta : null, atraso: logra && n.hasta ? n.atraso : null };
      el.remove();
      const am = porId(n.ambito).titulo;
      if (!o) return api.crear(n.titulo, { ...datos, padreId: n.ambito }, `Objetivo creado en ${am}`, true);
      Object.assign(datos, { carpeta }, n.ambito === suAmbito ? {} : { padreId: n.ambito, orden: null });
      if (!o.tipoObj && n.tipo === F.tipoDe(o, idx)) delete datos.tipoObj; // no se tocó: se sigue deduciendo
      const cambios = Object.fromEntries(Object.entries(datos).filter(([k, x]) => (o[k] ?? null) !== x));
      if (Object.keys(cambios).length) await api.guardar(`editar "${o.titulo}"`, [{ id, ...cambios }], cambios.padreId ? `"${n.titulo}" ahora está en ${am}` : 'Cambios guardados');
    });
    pintar(); listo();
  }

  function abrirAmbito({ id = null, alCrear = null } = {}) {
    const a = id ? porId(id) : null;
    if (id && !a) return;
    const usados = new Set(ambitos().map(api.colorAmbito)), color = a ? api.colorAmbito(a) : api.COLORES.find((c) => !usados.has(c)) || api.COLORES[0];
    const { el, f, listo } = cuadro(a ? 'Editar ámbito' : 'Ámbito nuevo', `
      <label class="oc-campo"><span>Nombre</span><input name="titulo" value="${esc(a?.titulo)}" placeholder="Por ej.: Salud" autocomplete="off" /></label>
      <label class="oc-campo"><span>Qué abarca, para saber qué va acá y qué no</span><textarea name="resultado" rows="5">${esc(a?.resultado)}</textarea></label>
      <fieldset class="oc-campo"><legend>Color</legend><div class="colores">${api.COLORES.map((c) => `<label class="color" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === color ? 'checked' : ''} aria-label="Color ${c}" /></label>`).join('')}</div></fieldset>
      ${pie(a, 'ambito', a ? 'Guardar' : 'Crear')}`);
    const leer = () => { const d = new FormData(f); return { titulo: d.get('titulo').trim(), resultado: parrafos(d.get('resultado')), color: d.get('color') || color }; };
    f.addEventListener('input', () => { f.querySelector('.oc-falta').hidden = true; });
    f.addEventListener('click', (e) => {
      if (e.target.closest('[data-borrar]')) { el.remove(); api.eliminar(id); }
      if (e.target.closest('[data-convertir]')) {
        if (tareas().some((x) => x.padreId === id && x.estado === 'activa' && x.objetivo)) return falta(f, 'Tiene objetivos adentro: movelos a otro ámbito antes de convertirlo.');
        el.remove(); convertir(a, leer());
      }
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const n = leer();
      if (!n.titulo) return falta(f, 'Escribí un nombre.', '[name="titulo"]');
      el.remove();
      if (!a) { const nuevo = await api.crear(n.titulo, { ...n, ambito: true }, `Ámbito creado: ${n.titulo}`, false); return alCrear?.(nuevo.id); }
      if (n.color === api.colorAmbito(a)) delete n.color;
      const cambios = Object.fromEntries(Object.entries(n).filter(([k, x]) => (a[k] ?? null) !== x));
      if (Object.keys(cambios).length) await api.guardar(`editar "${a.titulo}"`, [{ id, ...cambios }], 'Cambios guardados');
    });
    listo();
  }
  // Un objetivo pasa a ámbito, o al revés. Después queda abierto el cuadro nuevo: ahí se eligen el color o el ámbito.
  async function convertir(o, { titulo, resultado }) {
    const c = { titulo: titulo || o.titulo, resultado, ...(o.ambito ? { ambito: false } : { ambito: true, padreId: null, fijado: false, hasta: null, atraso: null, tipoObj: null, color: o.color || api.colorAmbito(o) }) };
    await api.guardar(`convertir "${o.titulo}"`, [{ id: o.id, ...c }], c.ambito ? 'Ahora es un ámbito' : 'Ahora es un objetivo: elegí su ámbito');
    if (c.ambito) abrirAmbito({ id: o.id }); else abrirObjetivo({ id: o.id });
  }

  const acciones = {
    ordenObj: ({ v }) => { estado.ordenObj = v; try { localStorage.setItem('ordenObj', v); } catch { /* */ } api.render(); },
    objetivoNuevo: ({ id }) => abrirObjetivo({ ambito: id || null }),
    ambitoNuevo: () => abrirAmbito(),
  };
  const editar = (t) => (t.ambito ? abrirAmbito({ id: t.id }) : abrirObjetivo({ id: t.id }));
  return { lista, acciones, editar };
}
