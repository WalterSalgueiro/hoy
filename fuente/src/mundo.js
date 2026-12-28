// El mundo de un ámbito o de un objetivo: a pantalla completa y solo en la compu. A la izquierda, sus tareas; a la derecha, la semana.
// No guarda nada por su cuenta: todo pasa por "api" (ver crearMundo en main.js).
import * as L from './logic.js';
import * as A from './agenda.js';
import * as E from './eventos.js';
import * as Dia from './dias.js';
import * as F from './foco.js';
import * as I from './iconos.js';
import * as S from './estructura.js';
import * as D from './depende.js';
import { cumplimiento, estados } from './objetivos.js';

export const MIN_TAREA = 30; // lo que se calcula para una tarea hasta que se le cambian los minutos
export const LLENO = 420; // desde cuántos minutos ocupados un día está "casi lleno"
const LARGO = 600; // la barra entera

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const horas = (m) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`);
const entre = (a, b) => { const m = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)); return Math.max(0, m(b) - m(a)); };
export const minutosTarea = (t) => (t.hora && t.horaFin ? entre(t.hora, t.horaFin) : t.minutos || MIN_TAREA);
const minutosEvento = (t) => (t.inicio && t.fin ? entre(t.inicio, t.fin) : t.tipo === 'cita' ? 60 : 0);
const minutosRutina = (o, r) => (o.grupo ? o.durTotal : o.hora && o.horaFin ? entre(o.hora, o.horaFin) : r?.duracion || 15);
const diaCorto = (iso) => Dia.enFrase(iso).replace(/^el /, '');

// "La cocina lista\n- Medidas tomadas\n- Pintada" → "la cocina lista: medidas tomadas y pintada."
export function fraseLogro(texto) {
  const baja = (x) => (/^\p{Lu}\p{Ll}/u.test(x) || /^\p{Lu}\s/u.test(x) ? x[0].toLowerCase() + x.slice(1) : x);
  const sinPunto = (x) => x.trim().replace(/[.;,:]+$/, '');
  const prosa = [], cond = [];
  for (const l of (texto || '').split('\n').filter((x) => x.trim())) {
    const m = l.match(/^\s*[-•]\s*(?:\[[ xX]?\]\s*)?(.*)$/);
    (m ? cond : prosa).push(baja(sinPunto(m ? m[1] : l)));
  }
  const p = prosa.filter(Boolean).join('; '), c = D.enLista(cond.filter(Boolean));
  return p || c ? `${[p, c].filter(Boolean).join(': ')}.` : '';
}

// api: datos, porId, estado (el de la pantalla), esObj, titulo, guardar, render, planificarEn, ... — lo que ya hace el tablero.
export function crearMundo(api) {
  const { porId, estado, esObj, ICONO } = api;
  const espera = (t) => D.espera(t, porId);
  const nombres = (xs) => D.enLista(xs.map((x) => `"${x.titulo}"`));
  const actual = () => { const o = estado.mundo && porId(estado.mundo); return o && o.estado === 'activa' ? o : null; };
  // "Sin ámbito" (el sistema) se ve como un ámbito más, sin color ni datos propios.
  const area = (o) => o.ambito || o.sistema;
  const nombreDe = (o) => (o.sistema ? 'Sin ámbito' : o.titulo);
  let ponerDia = false; // la fecha está cerca: las tareas sin día se señalan

  // ---------- Contenido ----------
  const esTarea = (t, idx) => t.estado === 'activa' && !E.esEvento(t) && !esObj(t, idx);
  // Los grupos de tareas de un objetivo: sin título, cada título y, mientras no se conviertan, cada subobjetivo.
  function grupos(o, idx) {
    const de = (x) => api.ordenManual((idx.hijas.get(x.id) || []).filter((t) => esTarea(t, idx)));
    const res = S.porTitulo(de(o), o).map((g) => ({ ...g, clase: g.id ? 'titulo' : 'suelto', padre: o.id }));
    const subs = (x) => (idx.hijas.get(x.id) || []).filter((h) => h.estado === 'activa' && !E.esEvento(h) && esObj(h, idx)).forEach((h) => { res.push({ id: h.id, nombre: h.titulo, clase: 'sub', padre: h.id, tareas: de(h) }); subs(h); });
    if (!area(o)) subs(o);
    return res;
  }

  function fila(t, { enDia = false, nota = '', lugar = '' } = {}) {
    const es = espera(t), n = nota || (enDia && es.length ? `espera a: ${es.map((x) => x.titulo).join(', ')}` : lugar), hoy = L.hoyISO();
    const caja = es.length
      ? `<button type="button" class="mu-espera" data-a="muEspera" data-id="${t.id}" title="Espera a ${esc(nombres(es))}" aria-label="${esc(t.titulo)}: espera a ${esc(nombres(es))}"></button>`
      : `<button type="button" class="caja" data-a="toggle" data-id="${t.id}" aria-label="Completar ${esc(t.titulo)}"></button>`;
    const difiere = !t.compromiso && t.desde > hoy;
    const dia = enDia ? '⋯' : t.compromiso ? `${diaCorto(t.compromiso)}${t.hora ? ` ${t.hora}` : ''}` : ponerDia ? 'ponerle día' : difiere ? `desde ${diaCorto(t.desde)}` : '+ día';
    const claseDia = enDia ? 'puntos' : !t.compromiso ? (ponerDia ? 'falta' : '') : t.compromiso < hoy ? 'atrasada' : 'con';
    const min = horas(minutosTarea(t)), conHora = t.hora && t.horaFin, comun = minutosTarea(t) === MIN_TAREA;
    return `<div class="mu-t ${es.length ? 'espera' : ''} ${estado.destello === t.id ? 'destello' : ''}" data-t="${t.id}">${caja}
        <span class="mu-txt"><span class="mu-nom" data-ficha="${t.id}" title="Abrir la ficha">${esc(t.titulo)}</span>${api.extras(t)}${n ? `<small>${esc(n)}</small>` : ''}</span>
        <button type="button" class="mu-min ${comun ? 'comun' : ''}" data-a="${conHora ? 'horario' : 'muMinutos'}" data-id="${t.id}" title="${conHora ? 'Cambiar el horario' : 'Cambiar los minutos'}" aria-label="${min}: cambiar">${enDia && t.hora ? `${t.hora} · ` : ''}${min}</button>
        <button type="button" class="mu-dia ${claseDia}" data-a="muDia" data-id="${t.id}" title="${t.compromiso && t.compromiso < hoy ? 'Quedó sin hacer ese día. ' : difiere ? `Desde ${diaCorto(t.desde)}. ` : ''}Día, dependencias y más" aria-label="Día y dependencias de ${esc(t.titulo)}" aria-haspopup="dialog">${dia}</button></div>`;
  }
  const ramas = (hs) => (hs.length ? `<ul class="mu-ram">${hs.map((h) => `<li>${dibujar(h)}</li>`).join('')}</ul>` : '');
  const dibujar = (n) => `<div>${n.en ? `<div class="mu-marco" data-marco="${n.clave}">${n.en.map(dibujar).join('')}</div>` : fila(n.t, { nota: n.nota })}${ramas(n.hijos)}</div>`;
  const lista = (g) => `<div class="mu-lista" data-grupo="${g.id || ''}" data-clase="${g.clase}" data-padre="${g.padre}">${D.arbol(g.tareas, porId).map(dibujar).join('')}</div>`;

  function campo(o) {
    const g = S.titulosDe(o).find((x) => x.id === estado.mundoTitulo);
    return `<form data-form="muNueva" data-id="${o.id}" class="mu-nuevo" novalidate>
        <input id="mu-nuevo" name="titulo" autocomplete="off" enterkeyhint="done" data-en="${esc(g?.nombre || nombreDe(o))}" placeholder="${area(o) ? 'Tarea nueva…' : 'Tarea nueva'}" aria-label="Tarea nueva en ${esc(g?.nombre || nombreDe(o))}" />
        <p id="mu-pista" aria-live="polite">${pista('', o)}</p></form>`;
  }
  // En un objetivo, el campo es el último renglón de la lista donde va a entrar la tarea.
  const renglon = (o, mant) => `<div class="mu-renglon"><span aria-hidden="true">+</span>${campo(o)}<button type="button" class="mu-mas" data-a="muOtra" aria-expanded="${!!estado.mundoOtra}">Agregar otra cosa${ICONO.chevron}</button></div>
        ${estado.mundoOtra ? `<div class="mu-otra"><button type="button" class="mu-mas" data-a="muTitulo">+ Título</button><button type="button" class="mu-mas" data-a="muPosible" title="Un plan B: quizás nunca haga falta">+ Posible</button>${mant ? '' : botonRutina}${botonFrecuentes(o)}</div>` : ''}`;
  function pista(texto, o) {
    const g = S.titulosDe(o).find((x) => x.id === estado.mundoTitulo), nuevo = !area(o) && S.leerTitulo(texto);
    if (nuevo) return `Enter crea el título "${esc(nuevo)}".`;
    if (!texto.trim()) return `Enter guarda en ${esc(g?.nombre || nombreDe(o))}. Podés terminar con el día: "mañana", "lunes".${area(o) ? '' : ' Con dos puntos al final, "Muebles:", es un título.'}`;
    const l = Dia.leerDia(texto);
    return `Enter guarda "${esc(l?.titulo || texto.trim())}" ${l ? `para ${Dia.enFrase(l.dia)}` : 'sin día'}.`;
  }

  // ---------- La semana ----------
  function semana(o, idx) {
    const { tareas } = api.datos(), hoy = L.hoyISO();
    const raices = o.sistema ? [o, ...tareas.filter((t) => !t.padreId && !t.ambito && t.estado === 'activa' && !E.esEvento(t))] : [o];
    const ids = new Set(raices.flatMap((x) => [x.id, ...L.descendientes(x, idx).map((y) => y.id)]));
    const mias = tareas.filter((t) => ids.has(t.id) && t.id !== o.id && esTarea(t, idx) && t.compromiso >= hoy);
    const orden = (a, b) => (a.hora || '99').localeCompare(b.hora || '99') || (a.orden ?? 0) - (b.orden ?? 0);
    const lugar = (t) => (area(o) && t.padreId !== o.id ? porId(t.padreId)?.titulo || '' : '');
    const dias = Array.from({ length: 7 }, (_, i) => {
      const f = A.isoMas(hoy, i), xs = mias.filter((t) => t.compromiso === f).sort(orden);
      const citas = tareas.filter((t) => t.estado === 'activa' && E.esEvento(t) && t.fecha === f && !(i === 0 && E.cuenta(t)?.estado === 'termino'));
      const suyas = citas.filter((t) => ids.has(t.id)).sort((a, b) => (a.inicio || '').localeCompare(b.inicio || ''));
      const mio = xs.reduce((s, t) => s + minutosTarea(t), 0) + suyas.reduce((s, t) => s + minutosEvento(t), 0);
      const resto = tareas.filter((t) => !ids.has(t.id) && t.compromiso === f && esTarea(t, idx)).reduce((s, t) => s + minutosTarea(t), 0)
        + citas.filter((t) => !ids.has(t.id)).reduce((s, t) => s + minutosEvento(t), 0)
        + A.ocurrencias(tareas, f).filter((x) => !x.hecha).reduce((s, x) => s + minutosRutina(x, porId(x.rutinaId)), 0);
      const lleno = mio + resto >= LLENO, corto = Dia.fechaDia(f);
      const ancho = (m) => Math.min(100, (m / LARGO) * 100);
      return `<div class="mu-d" data-dia="${f}"><div class="mu-dh"><b class="${i ? '' : 'hoy'}">${i < 2 ? `${Dia.nombreDia(f)} · ` : ''}${corto}</b><small class="${lleno ? 'lleno' : ''}">${resto ? `${horas(resto)} ${resto < 60 ? 'ocupados' : 'ocupadas'}` : 'libre'}${lleno ? ' · casi lleno' : ''}</small></div>
          <div class="mu-barra" aria-hidden="true"><i style="width:${ancho(resto)}%"></i><i style="width:${ancho(mio)}%"></i></div>
          ${suyas.map((t) => `<div class="mu-cita"><b>${t.inicio || 'Todo el día'}</b><span class="mu-nom" data-ficha="${t.id}">${esc(t.titulo)}</span></div>`).join('')}${xs.map((t) => fila(t, { enDia: true, lugar: lugar(t) })).join('')}</div>`;
    }).join('');
    const luego = mias.filter((t) => t.compromiso > A.isoMas(hoy, 6)).sort((a, b) => a.compromiso.localeCompare(b.compromiso) || orden(a, b));
    const citasLuego = tareas.filter((t) => t.estado === 'activa' && E.esEvento(t) && ids.has(t.id) && t.fecha > A.isoMas(hoy, 6)).sort((a, b) => a.fecha.localeCompare(b.fecha));
    return `<section class="mu-semana"><h2>Próximos 7 días</h2><p class="mu-ley"><span><i></i>el resto</span><span><i></i>${o.sistema ? 'sin ámbito' : o.ambito ? 'este ámbito' : 'este objetivo'}</span></p><div>${dias}</div>
        ${luego.length || citasLuego.length ? `<h2>Más adelante</h2><div>${citasLuego.map((t) => `<div class="mu-luego"><span>${Dia.fechaDia(t.fecha)}</span><div class="mu-cita">${t.inicio ? `<b>${t.inicio}</b>` : ''}<span class="mu-nom" data-ficha="${t.id}">${esc(t.titulo)}</span></div></div>`).join('')}${luego.map((t) => `<div class="mu-luego"><span>${Dia.fechaDia(t.compromiso)}</span>${fila(t, { enDia: true, lugar: lugar(t) })}</div>`).join('')}</div>` : ''}</section>`;
  }

  // ---------- Cabecera ----------
  const faltan = (n) => (n < 0 ? `venció hace ${-n} ${n === -1 ? 'día' : 'días'}` : n === 0 ? 'es hoy' : n === 1 ? 'falta 1 día' : `faltan ${n} días`);
  function cabecera(o, idx, est) {
    const camino = L.ancestros(o, idx).filter((a) => !a.sistema), amb = o.ambito ? o : camino.find((a) => a.ambito);
    const x = est.get(o.id), mant = x?.clase === 'mantenimiento', sinDefinir = x?.clase === 'sinDefinir', sem = mant && cumplimiento(api.rutinasDe(o.id), A.grupoDe(api.datos().tareas));
    const tipo = o.sistema ? 'Lo que todavía no va en ningún ámbito' : o.ambito ? `${ICONO.ambito}Ámbito · un área de tu vida, no termina` : mant ? `${I.SOSTENER}Objetivo · se sostiene, no termina` : sinDefinir ? `${I.SIN_DEFINIR}Objetivo sin definir` : `${ICONO.objetivo}Objetivo`;
    const estadoObj = x?.clase === 'foco' ? `<b class="n${x.nivel}">${F.NIVEL[x.nivel]}</b> · ${faltan(x.faltan)}${x.nivel < 2 && x.faltan >= 0 ? ` · ${esc(x.porque[0].toLowerCase() + x.porque.slice(1))}` : ''}` : sem?.tocaban ? ` · ${sem.hechas} de ${sem.tocaban} en los últimos 7 días` : '';
    const logra = !area(o) && !mant && !sinDefinir, logro = logra && fraseLogro(o.resultado);
    return `<header class="mu-cab ${o.ambito ? 'amb' : ''}" style="--c:${amb ? api.colorAmbito(amb) : 'var(--borde)'}"><div class="mu-quien">
        <nav class="mu-ruta" aria-label="Dónde estás"><button type="button" data-a="salirMundo">Tablero</button>${camino.map((a) => `<span aria-hidden="true">›</span><button type="button" class="${a.ambito ? 'de-amb' : ''}" data-a="abrirMundo" data-id="${a.id}">${a.ambito ? ICONO.ambito : ''}${esc(a.titulo)}</button>`).join('')}</nav>
        <div class="mu-h1" role="heading" aria-level="1">${o.sistema ? 'Sin ámbito' : `<span class="mu-titulo" data-editable="${o.id}">${esc(o.titulo)}</span>`}</div>
        <p class="mu-estado">${x?.clase === 'foco' ? '' : `<span class="mu-tipo">${tipo}</span>`}${estadoObj}${logra ? `<button type="button" class="mu-mas" data-a="muDetalles" aria-expanded="${!!estado.mundoDetalles}">Ver detalles${ICONO.chevron}</button>` : ''}</p>
        ${logra && estado.mundoDetalles ? `<p class="mu-limite">${o.hasta ? `<span>Fecha límite</span> ${Dia.fechaDia(o.hasta)}${o.atraso ? ` · si se atrasa, ${F.ATRASO[o.atraso]}` : ''}` : '<span>Sin fecha límite</span>'}</p>` : ''}
        ${!estado.mundoDetalles ? '' : logro ? `<p class="mu-logra"><span>Se logra cuando</span> ${esc(logro)}</p>` : logra ? `<button type="button" class="mu-enlace" data-a="editarT" data-id="${o.id}">Escribir cuándo se logra</button>` : ''}</div>
      <div class="mu-accs">${o.sistema ? '' : `${api.botonCarpeta(o, 'Carpeta de Drive')}<button type="button" class="fo-b" data-a="editarT" data-id="${o.id}">Editar</button>`}${logra ? `<button type="button" class="fo-b" data-a="completarObjetivo" data-id="${o.id}">Lo logré</button>` : ''}<button type="button" class="fo-b" data-a="salirMundo" title="Esc sube de a un nivel">Salir ×</button></div></header>`;
  }

  const rutina = (x) => `<div class="mu-ru" data-ru-fila="${x.r.id}">${api.nombreRu(x.r)}<small>${esc(x.regla)}</small>${x.sem.dias ? api.semana7(x.sem) : '<span></span>'}<small class="mu-cumple" title="Cumplidas de las que tocaban en los últimos 7 días">${x.sem.tocaban ? `${x.sem.hechas} de ${x.sem.tocaban}` : ''}</small><button type="button" class="mu-mas" data-a="menuRutina" data-id="${x.r.id}" title="Cada cuánto, hora y más" aria-label="Más acciones de ${esc(x.r.titulo)}" aria-haspopup="dialog">⋯</button></div>`;
  const EJEMPLO = 'Rutina, por ej.: Limpiar el horno, sábados';
  const nuevaRutina = (o) => `<form data-form="muRutina" data-id="${o.id}" class="mu-nuevo"><input id="mu-rutina" name="titulo" autocomplete="off" enterkeyhint="done" placeholder="+ ${EJEMPLO}" aria-label="Rutina nueva en ${esc(nombreDe(o))}" /></form>`;
  const botonRutina = '<button type="button" class="mu-mas" data-a="muRutina">+ Rutina</button>';
  const botonFrecuentes = (o) => `<button type="button" class="mu-mas" data-a="abrirBanco" data-obj="${o.id}" title="Tareas frecuentes de ${esc(nombreDe(o))}">★ Frecuentes</button>`;
  // Un bloque plegado: el título y, abierto, lo de adentro.
  const plegado = (accion, abierto, titulo, cuantos, html) => `<div class="mu-pliegue"><button type="button" class="fo-plegar" data-a="${accion}" aria-expanded="${!!abierto}">${ICONO.chevron}${titulo}${cuantos ? ` <small>${cuantos}</small>` : ''}</button>${abierto ? html() : ''}</div>`;

  // ---------- Un objetivo ----------
  function vistaObjetivo(o, idx, est) {
    const x = est.get(o.id), mant = x?.clase === 'mantenimiento', gs = grupos(o, idx), hay = gs.some((g) => g.tareas.length);
    const ds = L.descendientes(o, idx), hechas = ds.filter((t) => t.estado === 'completada' && !esObj(t, idx)).sort((a, b) => (b.completada || 0) - (a.completada || 0));
    const total = hechas.length + gs.reduce((s, g) => s + g.tareas.length, 0), rut = api.rutinasDe(o.id), subs = gs.some((g) => g.clase === 'sub');
    ponerDia = !!x?.ponerDia;
    const cab = (g) => (g.clase === 'titulo'
      ? `<h3 class="mu-parte" data-titulo="${g.id}"><span class="mu-asa" aria-hidden="true">⋮⋮</span><button type="button" class="mu-tn" data-a="muRenombrar" data-id="${g.id}" title="Tocá para cambiarlo, arrastralo para moverlo con sus tareas">${esc(g.nombre)}</button><button type="button" class="mu-mas ${estado.mundoTitulo === g.id ? 'on' : ''}" data-a="muEnTitulo" data-id="${g.id}" aria-pressed="${estado.mundoTitulo === g.id}">+ tarea</button><button type="button" class="mu-quitar" data-a="muQuitar" data-id="${g.id}" title="Quitar el título: sus tareas quedan en el objetivo" aria-label="Quitar el título ${esc(g.nombre)}">×</button></h3>`
      : g.clase === 'sub' ? `<h3 class="mu-parte">${esc(g.nombre)} <small>subobjetivo</small></h3>` : '');
    const aviso = x?.clase === 'sinDefinir' ? `<div class="mu-fin"><p>¿Tiene un final o es algo que cuidás siempre? Según eso cambia lo que ves acá.</p><button type="button" class="fo-b fuerte" data-a="editarT" data-id="${o.id}">Definir</button></div>` : '';
    // Bajo el título elegido; si no hay ninguno, después de las sueltas.
    const elegido = gs.some((g) => g.clase === 'titulo' && g.id === estado.mundoTitulo) ? estado.mundoTitulo : null;
    const conCampo = (g) => ((elegido ? g.id === elegido : g.clase === 'suelto') ? renglon(o, mant) : '');
    return `<div class="mu-cols o"><section>
        ${aviso}
        ${mant ? `<div class="mu-bloque"><h2>Rutinas que lo sostienen${rut.length ? ' <small>últimos 7 días</small>' : ''}</h2>${rut.length ? `<div>${rut.map(rutina).join('')}</div>` : ''}${nuevaRutina(o)}</div>` : ''}
        ${!hay && !mant && hechas.length ? `<div class="mu-fin"><p>No queda ninguna tarea. ¿Ya lo lograste, o falta algo?</p><button type="button" class="fo-b fuerte" data-a="completarObjetivo" data-id="${o.id}">Lo logré</button></div>` : ''}
        ${subs ? '<p class="mu-nota">Tiene subobjetivos de antes. <button type="button" class="mu-enlace" data-a="verConversion">Ver en qué se convierten</button></p>' : ''}
        ${mant ? '<h2>Tareas</h2>' : ''}
        ${gs.map((g) => (g.clase === 'suelto' ? `<div class="mu-sueltas">${g.tareas.length || gs.length > 1 ? lista(g) : ''}${conCampo(g)}</div>` : `<div class="mu-grupo" ${g.clase === 'titulo' ? `data-mueve="${g.id}"` : ''}>${cab(g)}${lista(g)}${conCampo(g)}</div>`)).join('')}
        ${api.posibles(o, idx)}
        ${!mant && rut.length ? `<div class="mu-bloque"><h2>${rut.length === 1 ? 'La rutina que lo empuja' : 'Las rutinas que lo empujan'} <small>últimos 7 días</small></h2><div>${rut.map(rutina).join('')}</div></div>` : ''}
        ${hechas.length ? plegado('muHechas', estado.mundoHechas, 'Hechas', `${hechas.length} de ${total}`, () => hechas.map((t) => `<div class="mu-t hecha"><button type="button" class="caja marcada" data-a="toggle" data-id="${t.id}" aria-label="Marcar ${esc(t.titulo)} como pendiente">${ICONO.check}</button><span class="mu-txt"><span class="mu-nom" data-ficha="${t.id}">${esc(t.titulo)}</span></span><small>${t.completada ? Dia.fechaDia(api.isoDe(new Date(t.completada))) : ''}</small></div>`).join('')) : ''}
      </section>${semana(o, idx)}</div>`;
  }

  // ---------- Un ámbito ----------
  function vistaAmbito(o, idx, est) {
    ponerDia = false;
    const suyo = (x) => (o.sistema ? !S.ambitoDe(x, idx) : L.ancestros(x, idx).some((a) => a.id === o.id));
    const orden = new Map(api.ordenManual(api.datos().tareas.filter((t) => est.has(t.id) && suyo(t))).map((t, i) => [t.id, i]));
    const suyos = (clase) => [...est.values()].filter((x) => x.clase === clase && suyo(x.o)).sort((a, b) => (clase === 'foco' ? 0 : orden.get(a.o.id) - orden.get(b.o.id)));
    const conFecha = suyos('foco'), sin = suyos('sinFecha'), sinDefinir = suyos('sinDefinir'), sostener = suyos('mantenimiento');
    const nombre = (x) => `<button type="button" class="mu-on" data-a="abrirMundo" data-id="${x.id}">${esc(x.titulo)}</button>`;
    const logro = (x) => (x.resultado ? `<p>${esc(fraseLogro(x.resultado).replace(/^./, (c) => c.toUpperCase()))}</p>` : '');
    const n = conFecha.length + sin.length + sinDefinir.length, rut = api.rutinasDe(o.id), suelto = grupos(o, idx)[0];
    const quedan = (x) => { const q = L.descendientes(x, idx).filter((t) => esTarea(t, idx)).length; return q ? `${q} ${q === 1 ? 'tarea' : 'tareas'}` : ''; };
    const logrados = api.datos().tareas.filter((t) => t.estado === 'completada' && t.objetivo && !t.ambito && suyo(t)).sort((a, b) => (b.completada || 0) - (a.completada || 0));
    const abarca = o.sistema ? '' : o.resultado ? plegado('muAbarca', estado.mundoAbarca, 'Qué abarca', '', () => `<p class="mu-abarca">${esc(o.resultado)}</p>`) : `<div><button type="button" class="mu-enlace" data-a="editarT" data-id="${o.id}">Escribir qué abarca</button></div>`;
    return `<div class="mu-cols a"><section>
        ${abarca}
        <div class="mu-tit"><h2>Para lograr <small>${n ? `${n} ${n === 1 ? 'objetivo' : 'objetivos'}` : 'ningún objetivo todavía'}</small></h2><button type="button" class="mu-mas" data-a="objetivoNuevo" data-id="${o.ambito ? o.id : ''}">+ Objetivo</button></div>
        ${conFecha.map((x) => `<div class="mu-obj n${x.nivel}"><div class="mu-o1"><div>${nombre(x.o)}<b>${F.NIVEL[x.nivel]}</b>${logro(x.o)}${x.nivel < 2 ? `<p class="mu-porque">${esc(x.porque)}</p>` : ''}</div><div class="mu-cu">${faltan(x.faltan)}<small>${Dia.fechaDia(x.o.hasta)}${x.o.atraso ? ` · ${F.ATRASO[x.o.atraso]}` : ''}</small></div></div>${x.paso ? fila(x.paso) : '<p class="mu-nota">Todavía no tiene tareas.</p>'}</div>`).join('')}
        ${sin.map(({ o: x }) => `<div class="mu-obj"><div class="mu-o1"><div>${nombre(x)}${logro(x)}</div><div class="mu-cu"><small>sin fecha</small><small>${quedan(x)}</small></div></div></div>`).join('')}
        ${sinDefinir.map(({ o: x }) => `<div class="mu-obj"><div class="mu-o1"><div>${nombre(x)}<p>Falta decir si se logra o se sostiene${quedan(x) ? ` · ${quedan(x)}` : ''}</p></div><button type="button" class="fo-b" data-a="editarT" data-id="${x.id}">Definir</button></div></div>`).join('')}
        ${logrados.length ? plegado('muLogrados', estado.mundoLogrados, 'Logrados', logrados.length, () => logrados.map((x) => `<div class="mu-logrado"><div><b>${esc(x.titulo)}</b>${logro(x)}</div><small>${x.completada ? Dia.fechaDia(api.isoDe(new Date(x.completada))) : ''}</small><button type="button" class="mu-mas" data-a="reabrirObjetivo" data-id="${x.id}">Reabrir</button></div>`).join('')) : ''}
      </section><section class="mu-sos">
        <div class="mu-bloque"><div class="mu-tit"><h2>Para sostener <small>se repite, no se termina</small></h2>${botonRutina}</div>${sostener.map(({ o: x }) => `<div class="mu-cuida">${nombre(x)}${api.rutinasDe(x.id).map(rutina).join('')}${quedan(x) ? `<small>${quedan(x)}</small>` : ''}</div>`).join('')}${rut.length ? `<div class="mu-cuida">${rut.map(rutina).join('')}</div>` : ''}</div>
        <div class="mu-bloque"><div class="mu-tit"><h2>Tareas sueltas <small>sin objetivo</small></h2>${botonFrecuentes(o)}</div>${campo(o)}${lista({ ...suelto, clase: 'ambito' })}${suelto.tareas.length ? '' : '<p class="mu-nota">Ninguna pendiente.</p>'}${api.posibles(o, idx)}</div>
      </section>${semana(o, idx)}</div>`;
  }

  function html(idx) {
    const o = actual();
    if (!o) return '';
    const est = estados(api.foco(idx));
    return `<div class="mundo">${cabecera(o, idx, est)}${area(o) ? vistaAmbito(o, idx, est) : vistaObjetivo(o, idx, est)}</div>`;
  }

  // ---------- Cambios ----------
  const hermanas = (padre) => api.ordenManual(api.datos().tareas.filter((t) => t.padreId === padre && t.estado === 'activa' && !E.esEvento(t)));
  const alFinal = (padre) => Math.max(-1, ...hermanas(padre).map((t) => t.orden ?? -1)) + 1;
  const circular = (id, ps) => ps.some((p) => p === id || D.previas(porId(p), porId).has(id));
  // id va después de todas las de ps. Si están todas bajo el mismo título, pasa ahí.
  async function despuesDe(id, ps) {
    const t = porId(id), antes = espera(t).map((x) => x.id);
    if (circular(id, ps)) return api.aviso('No se puede: quedarían esperándose entre ellas');
    if (ps.length === antes.length && ps.every((p) => antes.includes(p))) return;
    const de = ps.map(porId), junto = de.every((x) => x.padreId === de[0].padreId && (x.tituloId || null) === (de[0].tituloId || null));
    const lugar = junto ? { padreId: de[0].padreId, tituloId: de[0].tituloId || null } : {};
    const otras = antes.filter((x) => !ps.includes(x) && porId(x).padreId === (lugar.padreId || t.padreId));
    const todas = [...antes, ...ps];
    await api.guardar(`dependencia de "${t.titulo}"`, [{ id, esperaA: ps, ...lugar }], `Va después de ${nombres(de)}`,
      otras.length && !ps.every((p) => antes.includes(p)) && !circular(id, todas) ? [{ txt: 'Que espere a todas', alTocar: () => api.guardar(`dependencia de "${t.titulo}"`, [{ id, esperaA: todas }], `Espera a ${nombres(todas.map(porId))}`) }] : []);
  }
  // Suelta en una lista: cambia de lugar, de título y deja de esperar (o espera lo mismo que la que quedó debajo).
  async function ubicar(id, { padre, grupo, clase }, antes) {
    const t = porId(id), titulo = clase === 'titulo' ? grupo : null, c = {};
    if (t.padreId !== padre) c.padreId = padre;
    if ((t.tituloId || null) !== titulo) c.tituloId = titulo;
    const nuevas = antes ? espera(porId(antes)).map((x) => x.id).filter((x) => x !== id && !circular(id, [x])) : [], esp = espera(t).map((x) => x.id);
    if (nuevas.join() !== esp.join()) c.esperaA = nuevas;
    const orden = hermanas(padre).filter((x) => x.id !== id), i = antes ? orden.findIndex((x) => x.id === antes) : orden.length;
    const cambios = [];
    if (antes || Object.keys(c).length) { orden.splice(i, 0, t); orden.forEach((x, n) => { if (x.id === id) Object.assign(c, { orden: n }); else if (x.orden !== n) cambios.push({ id: x.id, orden: n }); }); }
    if (!Object.keys(c).length || (!cambios.length && Object.keys(c).length === 1 && c.orden === t.orden)) return;
    const nombre = titulo && S.titulosDe(porId(padre)).find((x) => x.id === titulo)?.nombre;
    await api.guardar(`mover "${t.titulo}"`, [...cambios, { id, ...c }], esp.length && c.esperaA && !nuevas.length ? 'Ya no espera a ninguna' : 'tituloId' in c || c.padreId ? `Pasó a ${nombre || porId(padre).titulo}` : 'Orden cambiado');
  }
  async function moverTitulo(id, junto, despues) {
    const o = actual(), ts = S.titulosDe(o), x = ts.find((y) => y.id === id), resto = ts.filter((y) => y.id !== id);
    resto.splice(resto.findIndex((y) => y.id === junto) + (despues ? 1 : 0), 0, x);
    if (resto.every((y, i) => y === ts[i])) return;
    await api.guardar(`mover el título "${x.nombre}"`, [{ id: o.id, titulos: resto }], `"${x.nombre}" cambió de lugar, con sus tareas`);
  }
  async function crearTitulo(o, nombre) {
    const id = api.nuevoId();
    if (estado.mundo === o.id) estado.mundoTitulo = id;
    await api.guardar(`título "${nombre}"`, [{ id: o.id, titulos: [...S.titulosDe(o), { id, nombre }] }], `Título creado: ${nombre}`);
    return id;
  }
  async function crear(o, texto) {
    const nuevo = !area(o) && S.leerTitulo(texto);
    if (nuevo) return crearTitulo(o, nuevo);
    const l = Dia.leerDia(texto), nombre = l?.titulo || texto.trim();
    if (!nombre) return;
    const g = S.titulosDe(o).find((x) => x.id === estado.mundoTitulo);
    await api.crearTarea(o.id, nombre, { minutos: MIN_TAREA, orden: alFinal(o.id), tituloId: g?.id || null, compromiso: l?.dia || null }, `Tarea agregada ${g ? `en ${g.nombre}, ` : ''}${l ? `para ${Dia.enFrase(l.dia)}` : 'sin día'}`);
  }

  // Un campo en el lugar del botón: Enter o salir guarda, Esc cancela.
  function enLugar(boton, { valor = '', texto = '', etiqueta, tipo = 'text' }, alGuardar) {
    const c = Object.assign(document.createElement('input'), { type: tipo, value: valor, placeholder: texto, className: `mu-campo ${tipo}` });
    if (tipo === 'number') Object.assign(c, { min: 1, max: 600 });
    c.setAttribute('aria-label', etiqueta);
    let listo = false;
    const cerrar = (si) => { if (listo || !c.isConnected) return; listo = true; const v = c.value.trim(); c.replaceWith(boton); if (si && v && v !== String(valor)) alGuardar(v); };
    c.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); cerrar(true); } if (e.key === 'Escape') { cerrar(false); boton.focus(); } });
    c.addEventListener('blur', () => cerrar(true));
    boton.replaceWith(c); c.focus(); c.select();
  }

  // El cuadro de una tarea: día, de cuáles va después y el resto de las acciones.
  function abrirDia(id, ancla) {
    const t = porId(id), el = document.createElement('div'), fija = api.anclaFija(ancla), o = actual();
    if (!t) return;
    Object.assign(el, { id: 'selector-desde', className: 'selector-desde mu-cuadro' });
    el.dataset.de = id;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', `Día y dependencias de ${t.titulo}`);
    const pintar = () => {
      const x = porId(id);
      if (!x || x.estado !== 'activa') return api.cerrarCuadro();
      const idx = L.indexar(api.datos().tareas), mias = (x.esperaA || []);
      const otras = area(o) ? [] : grupos(o, idx).flatMap((g) => g.tareas).filter((y) => y.id !== id && !D.previas(y, porId).has(id));
      el.innerHTML = `<p class="sd-titulo">${esc(x.titulo)}</p>
        <div class="hz-fila">${Dia.chipsDia('hz-chip', { elegido: x.compromiso >= L.hoyISO() ? x.compromiso : null, sinFecha: !!x.compromiso })}</div>
        ${otras.length ? `<fieldset><legend>Va después de</legend>${otras.map((y) => `<label><input type="checkbox" data-espera="${y.id}" ${mias.includes(y.id) ? 'checked' : ''} /><span>${esc(y.titulo)}</span></label>`).join('')}</fieldset>` : ''}
        <div class="sd-pie"><button type="button" class="sd-ir" data-mas>Más acciones…</button></div>`;
    };
    pintar();
    if (!el.innerHTML) return;
    el._refrescar = pintar;
    document.body.appendChild(el);
    const r = fija.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${r.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - el.offsetHeight - 6) : r.bottom + 6}px`;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if ('mas' in b.dataset) return api.masAcciones(id, fija);
      if ('dia' in b.dataset || 'sinfecha' in b.dataset) { api.cerrarCuadro(); api.planificarEn(id, b.dataset.dia || null); }
    });
    el.addEventListener('change', (e) => {
      if (e.target.type === 'date') { if (e.target.value >= '2000') { api.cerrarCuadro(); api.planificarEn(id, e.target.value); } return; }
      const ps = [...el.querySelectorAll('[data-espera]:checked')].map((x) => x.dataset.espera);
      if (ps.length) despuesDe(id, ps); else api.guardar(`dependencia de "${t.titulo}"`, [{ id, esperaA: [] }], 'Ya no espera a ninguna');
    });
    el.querySelector('button')?.focus();
  }

  const acciones = {
    muDia: ({ id }, el) => { const mismo = document.getElementById('selector-desde')?.dataset.de === id; api.cerrarCuadro(); if (!mismo) abrirDia(id, el); },
    muEspera: ({ id }) => api.aviso(`Espera a ${nombres(espera(porId(id)))}`),
    muMinutos: ({ id }, el) => {
      const t = porId(id);
      enLugar(el, { valor: minutosTarea(t), etiqueta: `Minutos de ${t.titulo}`, tipo: 'number' }, (v) => { const n = Math.min(600, Math.round(Number(v))); if (n > 0) api.guardar(`minutos de "${t.titulo}"`, [{ id, minutos: n }], `${t.titulo}: ${horas(n)}`); });
    },
    muHechas: () => { estado.mundoHechas = !estado.mundoHechas; api.render(); },
    muEnTitulo: async ({ id }) => { estado.mundoTitulo = estado.mundoTitulo === id ? null : id; await api.render(); document.getElementById('mu-nuevo')?.focus(); },
    muTitulo: (_, el) => enLugar(el, { texto: 'Título, por ej.: Muebles', etiqueta: 'Título nuevo' }, (v) => crearTitulo(actual(), S.leerTitulo(v) || v)),
    muDetalles: () => { estado.mundoDetalles = !estado.mundoDetalles; api.render(); },
    muOtra: () => { estado.mundoOtra = !estado.mundoOtra; api.render(); },
    muAbarca: () => { estado.mundoAbarca = !estado.mundoAbarca; api.render(); },
    muLogrados: () => { estado.mundoLogrados = !estado.mundoLogrados; api.render(); },
    muRutina: (_, el) => enLugar(el, { texto: EJEMPLO, etiqueta: 'Rutina nueva' }, (v) => api.crearRutina(estado.mundo, v)),
    muPosible: (_, el) => enLugar(el, { texto: 'Posible, por ej.: Alquilar un volquete', etiqueta: 'Tarea posible nueva' }, (v) => api.crearPosible(estado.mundo, v)),
    muRenombrar: ({ id }, el) => { const o = actual(), x = S.titulosDe(o).find((y) => y.id === id); enLugar(el, { valor: x.nombre, etiqueta: 'Nombre del título' }, (v) => api.guardar(`título "${x.nombre}"`, [{ id: o.id, titulos: S.titulosDe(o).map((y) => (y.id === id ? { ...y, nombre: v } : y)) }], `Título: ${v}`)); },
    muQuitar: ({ id }) => {
      const o = actual(), x = S.titulosDe(o).find((y) => y.id === id), n = hermanas(o.id).filter((t) => t.tituloId === id).length;
      api.guardar(`quitar el título "${x.nombre}"`, [{ id: o.id, titulos: S.titulosDe(o).filter((y) => y.id !== id) }], `Título quitado${n ? `: sus ${n === 1 ? 'tarea queda' : `${n} tareas quedan`} en el objetivo` : ''}`.replace('sus tarea', 'su tarea'));
    },
  };
  document.addEventListener('input', (e) => { if (e.target.id === 'mu-nuevo' && actual()) document.getElementById('mu-pista').innerHTML = pista(e.target.value, actual()); });

  // ---------- Arrastrar ----------
  // Una tarea: a un día se planifica; sobre otra (o sobre un marco) va después; en un lugar libre deja de esperar. Un título: se mueve con sus tareas.
  let arr = null, recien = 0;
  const limpiar = () => document.querySelectorAll('.mu-sobre, .mu-antes, .mu-despues, .mu-cuelga').forEach((x) => x.classList.remove('mu-sobre', 'mu-antes', 'mu-despues', 'mu-cuelga'));
  const terminar = () => { arr?.flota?.remove(); limpiar(); document.querySelectorAll('.mu-va').forEach((x) => x.classList.remove('mu-va')); document.body.classList.remove('mu-arrastra'); arr = null; };
  document.addEventListener('pointerdown', (e) => {
    if (e.button || e.pointerType === 'touch' || !estado.mundo) return;
    const parte = e.target.closest('.mu-parte[data-titulo]'), t = e.target.closest('.mu-t[data-t]');
    if (e.target.closest('input') || (parte && e.target.closest('.mu-mas, .mu-quitar')) || (t && e.target.closest('button'))) return;
    if (parte || t) arr = { id: t?.dataset.t, titulo: parte?.dataset.titulo, el: t || parte.closest('.mu-grupo'), x: e.clientX, y: e.clientY };
  });
  function alMover(e) {
    if (!arr) return;
    if (!arr.flota) {
      if (Math.hypot(e.clientX - arr.x, e.clientY - arr.y) < 6) return;
      api.cerrarCuadro();
      const f = arr.id ? arr.el.cloneNode(true) : Object.assign(document.createElement('div'), { className: 'mu-t', textContent: arr.el.querySelector('.mu-tn').textContent });
      f.classList.add('mu-flota');
      f.style.width = `${Math.min(340, arr.el.offsetWidth)}px`;
      f.insertAdjacentHTML('beforeend', '<span class="mu-gesto" hidden></span>');
      document.body.append(f);
      document.body.classList.add('mu-arrastra');
      arr.el.classList.add('mu-va');
      arr.flota = f;
    }
    arr.flota.style.left = `${e.clientX + 8}px`; arr.flota.style.top = `${e.clientY + 8}px`;
    if (e.clientY > innerHeight - 50) scrollBy(0, 12); else if (e.clientY < 50) scrollBy(0, -12);
    limpiar();
    arr.soltar = null;
    const el = document.elementFromPoint(e.clientX, e.clientY), gesto = arr.flota.querySelector('.mu-gesto');
    let txt = '';
    if (arr.titulo) {
      const g = el?.closest('.mu-grupo[data-mueve]');
      if (g && g !== arr.el) {
        const r = g.getBoundingClientRect(), despues = e.clientY > r.top + r.height / 2, id = arr.titulo;
        g.classList.add(despues ? 'mu-despues' : 'mu-antes');
        arr.soltar = () => moverTitulo(id, g.dataset.mueve, despues);
        txt = 'con sus tareas';
      }
    } else {
      const { id } = arr, dia = el?.closest('.mu-d'), lista = el?.closest('.mu-lista');
      if (dia) { dia.classList.add('mu-sobre'); txt = Dia.enFrase(dia.dataset.dia); arr.soltar = () => api.planificarEn(id, dia.dataset.dia); }
      else if (lista) {
        const q = el.closest('.mu-t'), m = el.closest('.mu-marco'), destino = { padre: lista.dataset.padre, grupo: lista.dataset.grupo, clase: lista.dataset.clase };
        const amb = destino.clase === 'ambito'; // entre las sueltas de un ámbito solo se cambia el orden
        if (amb && porId(id).padreId !== destino.padre) { /* la de un objetivo no se saca de ahí */ }
        else if (q && q.dataset.t !== id) {
          const c = q.getBoundingClientRect(), otra = q.dataset.t;
          if (amb || e.clientY < c.top + c.height * 0.3) { q.classList.add('mu-antes'); txt = amb ? 'antes' : espera(porId(otra)).length ? 'al lado de esta' : 'antes, sin depender'; arr.soltar = () => ubicar(id, destino, otra); }
          else { q.classList.add('mu-cuelga'); txt = 'va después de esta'; arr.soltar = () => despuesDe(id, [otra]); }
        } else if (!q && m && !m.contains(arr.el)) { m.classList.add('mu-cuelga'); txt = 'va después de todas'; arr.soltar = () => despuesDe(id, m.dataset.marco.split(',')); }
        else if (!q) { lista.classList.add('mu-sobre'); txt = amb ? 'al final' : 'sin depender de otra'; arr.soltar = () => ubicar(id, destino, null); }
      }
    }
    gesto.textContent = txt; gesto.hidden = !txt;
  }
  document.addEventListener('pointermove', alMover);
  document.addEventListener('pointerup', () => { if (!arr) return; const { flota, soltar } = arr; terminar(); if (flota) { recien = Date.now(); soltar?.(); } });
  document.addEventListener('pointercancel', terminar);
  // El clic que sigue a un arrastre no abre nada.
  document.addEventListener('click', (e) => { if (Date.now() - recien < 60 && e.target.closest?.('.mundo')) { e.preventDefault(); e.stopPropagation(); } }, true);

  return { html, actual, acciones, crear, crearTitulo, arrastrando: () => !!arr, soltar: terminar };
}
