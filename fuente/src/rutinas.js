// Pestaña Rutinas del celular (vista avanzada): todas las rutinas juntas, su cumplimiento y los cambios de todos los días.
// Las reglas (qué toca, pausas, cómo le fue a cada día) están en agenda.js; acá solo se dibuja y se guarda.
//
// app: lo que presta movil.js — datos(), tarea(id), cambiar(id, cambios), agregar(tarea), restaurar(copias, nuevas),
//      guardar(), render(), avisar(texto, deshacer), hoy(), pararSi(ids), saltear(id, dia), abrirFicha(id), nuevoId().
import * as A from './agenda.js';
import * as P from './papelera.js';
import { fechaDia as corta } from './dias.js';
import * as I from './iconos.js';
import './rutinas.css';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const SEMANA = [1, 2, 3, 4, 5, 6, 0];
const MOMENTOS = [['manana', 'Mañana'], ['tarde', 'Tarde'], ['noche', 'Noche'], ['sin', 'Sin hora'], ['pausa', 'En pausa']];
const FRECUENCIAS = [['diaria', 'Todos los días'], ['semanal', 'Algunos días'], ['cadaN', 'Cada tantos días'], ['mensual', 'Una vez por mes']];
const ESTADOS = { h: 'hecha', m: 'a medias', s: 'salteada', n: 'sin hacer', p: 'hoy, pendiente', x: 'no tocaba', f: 'todavía no llegó' };

const fecha = (iso, op) => new Date(`${iso}T12:00`).toLocaleDateString('es-AR', op).replace(/[.,]/g, '');
const larga = (iso) => { const s = fecha(iso, { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); };
const aMin = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const aHora = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const esTilde = (r) => r.esGrupo || r.regla?.clase !== 'bloque';

function reglaTexto(g) {
  const n = Number(g.cada) || 1;
  if (g.frecuencia === 'cadaN' && n > 1) return `Cada ${n} días`;
  if (g.frecuencia === 'mensual') return `El ${g.diaMes || 1} de cada mes`;
  const dias = SEMANA.filter((d) => (g.dias || []).includes(d));
  if (g.frecuencia !== 'semanal' || dias.length === 7) return 'Todos los días';
  if (String(dias) === '1,2,3,4,5') return 'Lunes a viernes';
  if (String(dias) === '6,0') return 'Sábados y domingos';
  return dias.length ? dias.map((d) => CORTOS[d]).join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Elegí los días';
}
const horario = (hora, fin) => (!hora ? 'sin hora fija' : fin ? `de ${hora} a ${fin}` : `a las ${hora}`);

export function crearRutinas(app) {
  let abierta = null; // la rutina que se está viendo, o null: la lista
  let bajado = 0; // dónde había quedado la lista
  let borradorPaso = '';
  let sumando = null; // el grupo al que se le cargan pasos desde la lista
  const desplegados = new Set();

  const pasosDe = (g) => A.pasosDe(g, app.datos().tareas);
  const durGrupo = (g) => pasosDe(g).reduce((a, p) => a + A.durPaso(p), 0);
  const finDe = (r, hora, fin) => (!hora ? null : !r.esGrupo ? fin : durGrupo(r) ? aHora(Math.min(1439, aMin(hora) + durGrupo(r))) : null);
  const estadoDe = (r, iso) => (r.esGrupo ? A.estadoGrupo(r, pasosDe(r), iso, app.hoy()) : A.estadoDia(r, iso, app.hoy()));
  const semanaDe = (r) => (r.esGrupo ? A.semanaGrupo(r, app.datos().tareas, app.hoy()) : A.semanaRutina(r, app.hoy()));
  const actual = () => { const r = abierta && app.tarea(abierta); return r?.estado === 'rutina' ? r : null; };

  // Guarda cambios de varias rutinas a la vez, con un solo Deshacer.
  function guardar(cambios, texto, nuevas = []) {
    const copias = cambios.map(([id]) => app.tarea(id));
    cambios.forEach(([id, c]) => app.cambiar(id, c));
    app.guardar();
    refrescarHoja();
    if (texto) app.avisar(texto, () => { app.restaurar(copias, nuevas); app.guardar(); refrescarHoja(); });
  }
  // Anota cómo fue un día: 'hecha', 'salteada' o nada.
  function anotar(r, iso, valor) {
    const registro = { ...(r.registro || {}) }, hechaA = { ...(r.hechaA || {}) };
    delete hechaA[iso];
    if (valor) registro[iso] = valor; else delete registro[iso];
    if (valor === 'hecha' && iso === app.hoy()) hechaA[iso] = Date.now();
    if (valor && iso === app.hoy()) app.pararSi([r.id]);
    return [r.id, { registro, hechaA }];
  }
  const movida = (r, iso) => typeof (r.registro || {})[iso] === 'object';
  function corregir(r, iso, grupo = null) {
    if (movida(r, iso)) return app.avisar(`Ese día se pasó al ${corta(r.registro[iso].movida)}`);
    const e = A.estadoDia(r, iso, app.hoy(), grupo);
    guardar([anotar(r, iso, e === 'h' ? 'salteada' : e === 's' ? null : 'hecha')]);
  }

  // ---------- Dibujo ----------
  const puntos = (sem) => `<span class="rut-7" aria-label="Últimos 7 días: ${sem.tocaban ? `${sem.hechas} de ${sem.tocaban}` : 'sin datos todavía'}">${sem.dias.map((e) => `<i class="${e}"></i>`).join('')}<span>${sem.tocaban ? `${sem.hechas} de ${sem.tocaban}` : '—'}</span></span>`;
  const min = (n) => A.duracionTexto(n);

  function filaLista(r) {
    const pausa = A.enPausa(r, app.hoy()), espera = !pausa && A.porEmpezar(r, app.hoy()), pasos = r.esGrupo ? pasosDe(r) : [], abierto = desplegados.has(r.id);
    const hd = A.horaRutina(r, app.hoy());
    const dura = r.esGrupo ? durGrupo(r) : hd.hora && hd.horaFin ? aMin(hd.horaFin) - aMin(hd.hora) : 0;
    const fija = !esTilde(r), vacio = r.esGrupo && !pasos.length, cargando = sumando === r.id && !pausa;
    const tipo = r.esGrupo ? `<span class="rut-tipo grupo">Grupo${vacio ? '' : ` · ${pasos.length} ${pasos.length === 1 ? 'paso' : 'pasos'}`}</span>` : fija ? '<span class="rut-tipo">Solo horario</span>' : '<span class="rut-tipo tilde">Se tilda</span>';
    const cuando = pausa ? (r.vuelve ? `Vuelve el ${corta(r.vuelve)}` : 'Hasta que la reanudes')
      : [espera ? `Empieza el ${corta(A.empiezaRutina(r))}` : '', reglaTexto(r.regla || {}), hd.cambiada ? 'solo hoy a esta hora' : ''].filter(Boolean).join(' · ');
    // Las que solo ocupan horario van en un renglón; las otras llevan los días aparte.
    const largo = dura > 0 && !pausa ? ` · ${min(dura).replace(/ /g, '\u00a0')}` : '';
    const detalle = fija || vacio ? `<small>${tipo} · ${esc(cuando)}${largo}</small>` : `<small>${tipo}${largo}</small><small>${esc(cuando)}</small>`;
    return `<div class="rut-caja ${pausa ? 'pausada' : ''} ${fija ? 'fija' : ''} ${r.esGrupo ? 'grupo' : ''}">
        <div class="rut-cab">
          <button type="button" class="rut-fila" data-a="rutAbrir" data-id="${r.id}"><span class="rut-hora">${hd.hora || '–'}</span><span class="rut-txt"><span class="rut-nom">${r.esGrupo ? I.GRUPO : fija ? I.HORARIO : ''}<b>${esc(r.titulo)}</b></span>${detalle}${esTilde(r) && !pausa && !espera && !(r.esGrupo && !pasos.length) ? puntos(semanaDe(r)) : ''}</span></button>
          ${pasos.length && !pausa ? `<button type="button" class="rut-flecha" data-a="rutDesplegar" data-id="${r.id}" aria-expanded="${abierto}" aria-label="Ver los pasos"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8l5 5 5-5"/></svg></button>` : ''}
        </div>
        ${abierto && pasos.length && !pausa ? `<ul class="rut-pasos">${pasos.map((p) => `<li><span>${esc(p.titulo)} <small>${min(A.durPaso(p))}</small></span>${puntos(A.semanaRutina(p, app.hoy(), r))}</li>`).join('')}</ul>` : ''}
        ${cargando ? `<form class="rut-form rut-carga" data-form="paso"><input class="hoja-input rut-paso-input" name="paso" placeholder="Nombre del paso" autocomplete="off" enterkeyhint="done" aria-label="Nombre del paso" /><button type="submit" class="rut-b fuerte">Agregar</button><button type="button" class="rut-b" data-a="rutListo">Listo</button></form>`
          : vacio && !pausa ? `<div class="rut-vacio"><button type="button" data-a="rutCargar" data-id="${r.id}">+ Agregar pasos</button><small>Sin pasos no aparece en Hoy</small></div>` : ''}
      </div>`;
  }
  function lista() {
    const { tareas } = app.datos(), hoy = app.hoy(), enGrupo = A.grupoDe(tareas);
    const todas = tareas.filter((t) => t.estado === 'rutina' && !enGrupo.has(t.id))
      .sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99') || a.titulo.localeCompare(b.titulo, 'es'));
    const activas = todas.filter((r) => !A.enPausa(r, hoy) && !A.porEmpezar(r, hoy));
    const fijos = A.ocurrencias(tareas, hoy).reduce((a, o) => a + (o.grupo ? (o.hora ? o.durTotal : 0) : o.hora && o.horaFin ? aMin(o.horaFin) - aMin(o.hora) : 0), 0);
    const sem = activas.filter(esTilde).map(semanaDe).reduce((a, x) => ({ h: a.h + x.hechas, t: a.t + x.tocaban }), { h: 0, t: 0 });
    return `<div class="rut">
        ${todas.length ? `<div class="rut-resumen"><span>${activas.length} ${activas.length === 1 ? 'activa' : 'activas'}${fijos ? ` · ${min(fijos)} fijos hoy` : ''}</span>${sem.t ? `<b>Últimos 7 días: ${sem.h} de ${sem.t} hechas</b>` : ''}</div>` : '<p class="vacio">Todavía no hay rutinas.</p>'}
        ${MOMENTOS.map(([k, nombre]) => { const xs = todas.filter((r) => A.momentoRutina(r, hoy) === k); return xs.length ? `<section class="rut-sec"><h2>${nombre}</h2>${xs.map(filaLista).join('')}</section>` : ''; }).join('')}
        <button type="button" class="rut-nueva" data-a="rutNueva">+ Nueva rutina o grupo</button>
      </div>`;
  }

  // Las últimas 4 semanas. "de" da el estado de cada día; tocar uno que tocaba lo corrige.
  function calendario(de, accion) {
    const hoy = app.hoy(), dias = A.cuatroSemanas(hoy), estados = dias.map(de), c = A.contarDias(estados);
    return `<div class="rut-cal-cab"><h2 class="rut-h">Últimas 4 semanas</h2><span>${c.tocaban ? `${c.hechas} de ${c.tocaban} hechas` : 'Sin datos todavía'}</span></div>
      <div class="rut-cal">${SEMANA.map((d) => `<span aria-hidden="true">${A.LETRAS[d]}</span>`).join('')}${dias.map((iso, i) => { const e = estados[i]; return `<button type="button" class="${e} ${iso === hoy ? 'hoy' : ''}" ${accion} data-dia="${iso}" ${e === 'x' || e === 'f' ? 'disabled' : ''} aria-label="${larga(iso)}: ${ESTADOS[e]}">${Number(iso.slice(8))}</button>`; }).join('')}</div>`;
  }
  const leyenda = (medias) => `<div class="rut-ley"><span><i class="h"></i>Hecha</span>${medias ? '<span><i class="m"></i>A medias</span>' : ''}<span><i class="s"></i><s>Salteada</s></span><span><i class="n"></i>Sin hacer</span></div>`;

  function detalle(r) {
    const hoy = app.hoy(), pausa = A.enPausa(r, hoy), pasos = r.esGrupo ? pasosDe(r) : [];
    const hd = A.horaRutina(r, hoy), eHoy = estadoDe(r, hoy), salteada = (r.registro || {})[hoy] === 'salteada';
    const tipo = r.esGrupo ? 'Es un grupo: se tilda paso por paso.' : esTilde(r) ? 'Se tilda cuando la hacés.' : 'Solo ocupa horario, no se tilda.';
    const enGrupo = A.grupoDe(app.datos().tareas);
    const sueltas = r.esGrupo ? app.datos().tareas.filter((x) => x.estado === 'rutina' && !x.esGrupo && !enGrupo.has(x.id) && esTilde(x) && !A.enPausa(x, hoy)) : [];
    return `<div class="rut">
        <div class="rut-sec">
          <h2 class="rut-nombre">${esc(r.titulo)}</h2>
          <p class="rut-frase">${reglaTexto(r.regla || {})}, ${horario(r.hora, finDe(r, r.hora, r.horaFin))}. ${tipo}</p>
          ${pausa ? `<p class="rut-nota pausa">${r.vuelve ? `En pausa, vuelve sola el ${corta(r.vuelve)}` : 'En pausa hasta que la reanudes'}</p>` : A.porEmpezar(r, hoy) ? `<p class="rut-nota">Empieza el ${corta(A.empiezaRutina(r))}: hasta ese día no aparece en Hoy ni avisa</p>` : hd.cambiada ? `<p class="rut-nota">Solo hoy: ${horario(hd.hora, finDe(r, hd.hora, hd.horaFin))}</p>` : ''}
        </div>
        <div class="rut-sec">
          <button type="button" class="rut-b fuerte" data-a="rutEditar" data-id="${r.id}">Cambiar horario o días</button>
          <div class="rut-acc">
            <button type="button" class="rut-b" data-a="rutPausar" data-id="${r.id}">${pausa ? 'Reanudar' : 'Pausar'}</button>
            ${!pausa && (salteada || eHoy === 'p') ? `<button type="button" class="rut-b" data-a="rutSaltear" data-id="${r.id}">${salteada ? 'Hoy sí' : 'Saltear hoy'}</button>` : ''}
          </div>
        </div>
        ${r.esGrupo ? `<section class="rut-sec"><h2>${pasos.length ? `Pasos · ${min(durGrupo(r))} en total` : 'Todavía no tiene pasos: hasta que agregues uno no aparece en Hoy'}</h2>
          ${pasos.map((p, i) => `<div class="rut-caja rut-paso"><button type="button" class="rut-fila" data-a="rutPaso" data-id="${p.id}"><span>${esc(p.titulo)} <small>· ${min(A.durPaso(p))}</small></span>${puntos(A.semanaRutina(p, hoy, r))}</button>${i ? `<button type="button" class="rut-subir" data-a="rutSubir" data-id="${p.id}" aria-label="Subir ${esc(p.titulo)}">↑</button>` : ''}</div>`).join('')}</section>` : ''}
        ${esTilde(r) && (!r.esGrupo || pasos.length) ? `<section class="rut-sec">${calendario((iso) => estadoDe(r, iso), 'data-a="rutDia"')}${leyenda(r.esGrupo)}<p class="rut-ayuda">${r.esGrupo ? 'Tocá un día para ver y corregir sus pasos.' : '¿Te olvidaste de tildar? Tocá el día para corregirlo.'}</p>${A.sePuedeReiniciar(r, hoy) ? `<button type="button" class="rut-b" data-a="rutReiniciar" data-id="${r.id}">Reiniciar desde hoy</button>` : ''}</section>` : ''}
        ${r.esGrupo ? `<section class="rut-sec"><h2>Agregar un paso</h2>
          <form class="rut-form" data-form="paso"><input class="hoja-input rut-paso-input" name="paso" placeholder="Nombre del paso" autocomplete="off" enterkeyhint="done" aria-label="Nombre del paso" /><button type="submit" class="rut-b">Agregar</button></form>
          ${sueltas.length ? `<p class="rut-ayuda">O sumá una rutina que ya tenés</p><div class="rut-sumar">${sueltas.map((x) => `<button type="button" data-a="rutSumar" data-id="${x.id}">+ ${esc(x.titulo)}</button>`).join('')}</div>` : ''}</section>` : ''}
        <div class="rut-sec">
          <button type="button" class="rut-b" data-a="rutFicha" data-id="${r.id}">Notas, listas y objetivo</button>
          <button type="button" class="rut-b quitar" data-a="rutEliminar" data-id="${r.id}">Eliminar ${r.esGrupo ? 'grupo' : 'rutina'}</button>
        </div>
      </div>`;
  }

  // ---------- Hojas ----------
  function hoja(etiqueta, dibujar, alTocar, viva = false) {
    document.getElementById('hoja-rutina')?.remove();
    const el = document.createElement('div');
    el.id = 'hoja-rutina';
    el.className = 'hoja-fondo';
    el.innerHTML = `<div class="hoja hoja-rut" role="dialog" aria-label="${etiqueta}"></div>`;
    const cuerpo = el.firstElementChild;
    const pintar = () => { const y = cuerpo.scrollTop; const html = dibujar(); if (html == null) return el.remove(); cuerpo.innerHTML = html; cuerpo.scrollTop = y; };
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.closest('[data-cerrar]')) { document.activeElement?.blur?.(); return el.remove(); }
      const b = e.target.closest('button');
      if (b) alTocar(b.dataset, el, pintar);
    });
    document.body.appendChild(el);
    pintar();
    if (viva) el._pintar = pintar;
    return el;
  }
  // Las que muestran datos guardados (vivas) se actualizan solas; las que tienen algo a medio escribir, no.
  function refrescarHoja() { document.getElementById('hoja-rutina')?._pintar?.(); }

  // Los pasos de un grupo en un día.
  function hojaDia(gid, iso) {
    const pasos = () => { const g = app.tarea(gid); return g?.estado === 'rutina' ? pasosDe(g).map((p) => ({ p, e: A.estadoDia(p, iso, app.hoy(), g) })).filter((x) => x.e !== 'x') : []; };
    hoja('Pasos del día', () => {
      const l = pasos(), van = l.filter((x) => x.e !== 's');
      if (!l.length) return null;
      const op = (x, v, t, si) => `<button type="button" class="${si ? 'on' : ''}" data-paso="${x.p.id}" data-v="${v}" aria-pressed="${si}">${t}</button>`;
      return `<div><p class="hoja-titulo">${iso === app.hoy() ? 'Hoy' : larga(iso)}</p><p class="rut-ayuda">${van.length ? `${van.filter((x) => x.e === 'h').length} de ${van.length} ${van.length === 1 ? 'paso hecho' : 'pasos hechos'}` : 'Salteado'}</p></div>
        ${l.map((x) => `<div class="rut-sec"><span>${esc(x.p.titulo)}</span><div class="rut-chips">${op(x, 'hecha', 'Hecho', x.e === 'h')}${op(x, 'salteada', 'Salteado', x.e === 's')}${op(x, '', 'Sin hacer', x.e === 'n' || x.e === 'p')}</div></div>`).join('')}
        ${van.some((x) => x.e !== 'h') ? '<button type="button" class="rut-b" data-todos>Marcar todos como hechos</button>' : ''}
        <button type="button" class="rut-b fuerte" data-cerrar>Listo</button>`;
    }, (d) => {
      if ('todos' in d) return guardar(pasos().filter((x) => !movida(x.p, iso)).map((x) => anotar(x.p, iso, 'hecha')));
      if (!d.paso) return;
      const p = app.tarea(d.paso);
      if (movida(p, iso)) return app.avisar(`Ese día se pasó al ${corta(p.registro[iso].movida)}`);
      guardar([anotar(p, iso, d.v || null)]);
    }, true);
  }
  // Un paso: su duración y su propio calendario.
  function hojaPaso(gid, pid) {
    hoja('Paso', () => {
      const g = app.tarea(gid), p = app.tarea(pid);
      if (p?.estado !== 'rutina' || !(g?.pasos || []).includes(pid)) return null;
      return `<div><p class="hoja-titulo">${esc(p.titulo)}</p><p class="rut-ayuda">Paso de ${esc(g.titulo)}</p></div>
      <div class="rut-dur"><span>Duración</span><span><button type="button" class="rut-b" data-dur="-5" aria-label="Menos minutos">−</button><b>${min(A.durPaso(p))}</b><button type="button" class="rut-b" data-dur="5" aria-label="Más minutos">+</button></span></div>
      <div class="rut-sec">${calendario((iso) => A.estadoDia(p, iso, app.hoy(), g), 'data-corregir')}${leyenda(false)}</div>
      <div class="rut-acc"><button type="button" class="rut-b quitar" data-sacar>Sacar del grupo</button><button type="button" class="rut-b fuerte" data-cerrar>Listo</button></div>`;
    }, (d, el) => {
      const x = app.tarea(pid);
      if (d.dur) return guardar([[pid, { duracion: Math.max(5, (d.dur > 0 ? Math.floor(A.durPaso(x) / 5) : Math.ceil(A.durPaso(x) / 5)) * 5 + Number(d.dur)) }]]);
      if (d.dia) return corregir(x, d.dia, app.tarea(gid));
      if ('sacar' in d) { el.remove(); guardar([[gid, { pasos: app.tarea(gid).pasos.filter((y) => y !== pid) }]], `${x.titulo} quedó como rutina suelta`); }
    }, true);
  }

  function hojaPausa(id) {
    const r = app.tarea(id), hoy = app.hoy(), semana = A.isoMas(hoy, 7);
    hoja('Pausar', () => `<div><p class="hoja-titulo">Pausar ${esc(r.titulo)}</p><p class="rut-ayuda">No aparece ni avisa mientras está en pausa, y esos días no cuentan como sin hacer.</p></div>
      <button type="button" class="rut-b" data-vuelve="${semana}">Una semana (vuelve el ${corta(semana)})</button>
      <button type="button" class="rut-b" data-vuelve="">Hasta que yo la reanude</button>
      <div class="rut-dos"><label class="rut-campo">Vuelve el día<input type="date" class="hoja-input" min="${A.isoMas(hoy, 1)}" /></label><button type="button" class="rut-b" data-fecha>Pausar</button></div>`, (d, el) => {
      const vuelve = 'fecha' in d ? el.querySelector('input').value : d.vuelve;
      if (vuelve == null) return;
      if ('fecha' in d && !(vuelve > hoy)) return app.avisar('Elegí una fecha desde mañana');
      el.remove();
      app.pararSi([id, ...(r.pasos || [])]);
      guardar([[id, A.alPausar(app.tarea(id), hoy, vuelve || null)]], `En pausa${vuelve ? ` hasta el ${corta(vuelve)}` : ''}: ${r.titulo}`);
    });
  }

  // Cambiar una rutina o crear una: la misma hoja.
  function hojaEditar(id = null) {
    const r = id ? app.tarea(id) : null, hoy = app.hoy(), g = r?.regla || {};
    const deHoy = r && A.horaRutina(r, hoy);
    const n = { grupo: !!r?.esGrupo, titulo: r?.titulo || '', alcance: 'siempre', frecuencia: g.frecuencia || 'diaria', dias: g.dias || [], cada: g.cada || 2, diaMes: g.diaMes || 1, clase: g.clase || 'tilde', empieza: null,
      horas: { siempre: [r?.hora || '', r?.horaFin || ''], hoy: [deHoy?.hora || '', deHoy?.horaFin || ''] } };
    const tocaHoy = r && A.tocaRutina(r, hoy);
    // Sin elegir otra fecha: la que tenía. "Cada tantos días" se cuenta desde el cambio, si ya había empezado.
    const empieza = () => {
      if (n.empieza) return n.empieza;
      const antes = (r && A.empiezaRutina(r)) || hoy;
      return r && n.frecuencia === 'cadaN' && (g.frecuencia !== 'cadaN' || Number(g.cada) !== regla().cada) && antes < hoy ? hoy : antes;
    };
    const regla = () => ({ frecuencia: n.frecuencia, dias: n.dias, cada: Math.min(60, Math.max(1, Math.round(Number(n.cada)) || 1)), diaMes: Math.min(31, Math.max(1, Math.round(Number(n.diaMes)) || 1)), clase: n.clase });
    const previa = () => {
      const [ini, fin] = n.horas[n.alcance], h = horario(ini, r ? finDe(r, ini, fin) : n.grupo ? null : fin);
      if (n.alcance === 'hoy') return `Hoy, ${h}. Los demás días siguen igual.`;
      return `${reglaTexto(regla())}, ${h}. ${empieza() > hoy ? `Empieza el ${corta(empieza())}. ` : ''}${n.grupo ? (r ? 'Se tilda paso por paso.' : 'Los pasos los cargás en la pantalla siguiente.') : n.clase === 'bloque' ? 'Solo ocupa horario, no se tilda.' : 'Se tilda cuando la hacés.'}`;
    };
    const chip = (campo, v, t, si) => `<button type="button" class="${si ? 'on' : ''}" data-campo="${campo}" data-v="${v}" aria-pressed="${si}">${t}</button>`;
    const nombre = () => `<label class="rut-campo">Nombre<input class="hoja-input" name="titulo" value="${esc(n.titulo)}" placeholder="Por ejemplo, Regar las plantas" autocomplete="off" enterkeyhint="done" /></label>`;
    const el = hoja(r ? 'Cambiar horario o días' : 'Nueva rutina', () => {
      const siempre = n.alcance === 'siempre', [ini, fin] = n.horas[n.alcance];
      return `<p class="hoja-titulo">${r ? esc(r.titulo) : n.grupo ? 'Nuevo grupo' : 'Nueva rutina'}</p>
        ${r ? '' : `<div class="rut-chips">${chip('grupo', '', 'Una rutina', !n.grupo)}${chip('grupo', '1', 'Un grupo de pasos', n.grupo)}</div>${nombre()}`}
        ${tocaHoy ? `<div class="rut-chips">${chip('alcance', 'siempre', 'De ahora en más', siempre)}${chip('alcance', 'hoy', 'Solo hoy', !siempre)}</div>` : ''}
        <div class="rut-dos"><label class="rut-campo">Desde (opcional)<input type="time" class="hoja-input" name="ini" value="${ini}" /></label>${n.grupo ? '' : `<label class="rut-campo">Hasta (opcional)<input type="time" class="hoja-input" name="fin" value="${fin}" /></label>`}</div>
        ${siempre ? `<div class="rut-campo">¿Cuándo se repite?<div class="rut-chips dos" style="color:var(--texto)">${FRECUENCIAS.map(([v, t]) => chip('frecuencia', v, t, n.frecuencia === v)).join('')}</div></div>
          ${n.frecuencia === 'semanal' ? `<div class="rut-chips dias">${SEMANA.map((d) => `<button type="button" class="${n.dias.includes(d) ? 'on' : ''}" data-dia-sem="${d}" aria-pressed="${n.dias.includes(d)}" aria-label="${CORTOS[d]}">${A.LETRAS[d]}</button>`).join('')}</div>` : ''}
          ${n.frecuencia === 'cadaN' ? `<label class="rut-campo">¿Cada cuántos días?<input type="number" class="hoja-input" name="cada" min="1" max="60" inputmode="numeric" value="${n.cada}" /></label>` : ''}
          ${n.frecuencia === 'mensual' ? `<label class="rut-campo">¿Qué día del mes?<input type="number" class="hoja-input" name="diaMes" min="1" max="31" inputmode="numeric" value="${n.diaMes}" /></label>` : ''}
          <label class="rut-campo">Empieza el<input type="date" class="hoja-input" name="empieza" value="${empieza()}" /></label>
          ${n.grupo ? '' : `<div class="rut-chips">${chip('clase', 'tilde', 'Se tilda', n.clase !== 'bloque')}${chip('clase', 'bloque', 'Solo ocupa horario', n.clase === 'bloque')}</div>`}
          ${r ? nombre() : ''}` : ''}
        <p class="rut-previa" aria-live="polite">${previa()}</p>
        <button type="button" class="rut-b fuerte" data-guardar>${r ? 'Guardar' : n.grupo ? 'Crear y cargar los pasos' : 'Crear rutina'}</button>`;
    }, (d, _, pintar) => {
      if (d.campo) { n[d.campo] = d.campo === 'grupo' ? !!d.v : d.v; return pintar(); }
      if (d.diaSem) { const x = Number(d.diaSem); n.dias = n.dias.includes(x) ? n.dias.filter((y) => y !== x) : [...n.dias, x]; return pintar(); }
      if ('guardar' in d) guardarHoja();
    });
    el.addEventListener('input', (e) => {
      const c = e.target;
      if (c.name === 'ini') n.horas[n.alcance][0] = c.value; else if (c.name === 'fin') n.horas[n.alcance][1] = c.value; else n[c.name] = c.value;
      if (c.name === 'cada') el.querySelector('[name="empieza"]').value = empieza();
      el.querySelector('.rut-previa').textContent = previa();
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); e.target.blur(); } });

    function guardarHoja() {
      const titulo = n.titulo.replace(/\s+/g, ' ').trim(), [ini, fin] = n.horas[n.alcance];
      const hora = ini || null, horaFin = (!n.grupo && fin) || null;
      if (!titulo) return app.avisar('Falta el nombre');
      if (horaFin && !hora) return app.avisar('Falta la hora de inicio');
      if (horaFin && horaFin <= hora) return app.avisar('La hora de fin es anterior al inicio');
      if (n.alcance === 'hoy') {
        el.remove();
        return guardar([[id, { horasDia: { ...(app.tarea(id).horasDia || {}), [hoy]: { hora, horaFin } } }]], `Cambiada solo por hoy: ${titulo}`);
      }
      if (n.frecuencia === 'semanal' && !n.dias.length) return app.avisar('Elegí al menos un día');
      el.remove();
      const nueva = { ...g, ...regla(), desde: empieza() };
      if (r) {
        const t = app.tarea(id), horasDia = { ...(t.horasDia || {}) };
        if (hora !== (t.hora || null) || horaFin !== (t.horaFin || null)) delete horasDia[hoy];
        return guardar([[id, { titulo, hora, ...(n.grupo ? {} : { horaFin }), horasDia, ...A.alCambiarRegla(t, nueva, hoy, n.empieza) }]], `Cambios guardados: ${titulo}`);
      }
      const x = crear(titulo, { regla: nueva, hora, horaFin, ...(n.grupo ? { esGrupo: true, pasos: [] } : {}) });
      if (n.grupo) abrir(x.id);
      guardar([], n.grupo ? `Grupo creado: ${titulo}` : `Rutina creada: ${titulo}`, [x]);
    }
  }
  function crear(titulo, campos) {
    const ahora = Date.now();
    const x = { id: app.nuevoId(), titulo, estado: 'rutina', padreId: 'sueltas', notas: '', creada: ahora, actualizada: ahora, completada: null, ...campos };
    app.agregar(x);
    return x;
  }

  // ---------- Acciones ----------
  function abrir(id) { bajado = scrollY; abierta = id; sumando = null; borradorPaso = ''; app.render(); scrollTo(0, 0); }
  function volver() { abierta = null; borradorPaso = ''; app.render(); scrollTo(0, bajado); }
  const acciones = {
    rutAbrir: ({ id }) => abrir(id),
    rutVolver: volver,
    rutDesplegar: ({ id }) => { desplegados.has(id) ? desplegados.delete(id) : desplegados.add(id); app.render(); },
    rutCargar: ({ id }) => { sumando = id; borradorPaso = ''; app.render(); document.querySelector('.rut-paso-input')?.focus({ preventScroll: true }); },
    // Si quedó un nombre escrito, también se agrega.
    rutListo: () => { document.activeElement?.blur?.(); agregarPaso(); sumando = null; borradorPaso = ''; app.render(); },
    rutNueva: () => hojaEditar(),
    rutEditar: ({ id }) => hojaEditar(id),
    rutPausar: ({ id }) => {
      const r = app.tarea(id);
      if (!A.enPausa(r, app.hoy())) return hojaPausa(id);
      guardar([[id, A.alReanudar(r, app.hoy())]], `Reanudada: ${r.titulo}`);
    },
    rutReiniciar: ({ id }) => {
      const r = app.tarea(id);
      guardar([[id, A.alReiniciar(r, app.hoy())]], `${r.titulo}: el cumplimiento cuenta desde hoy`);
    },
    rutSaltear: ({ id }) => {
      const r = app.tarea(id), hoy = app.hoy();
      if ((r.registro || {})[hoy] === 'salteada') return guardar([anotar(r, hoy, null)], `Vuelve a aparecer hoy: ${r.titulo}`);
      app.pararSi(r.pasos || []);
      app.saltear(id, hoy);
    },
    rutDia: ({ dia }) => { const r = actual(); if (r) r.esGrupo ? hojaDia(r.id, dia) : corregir(r, dia); },
    rutPaso: ({ id }) => hojaPaso(abierta, id),
    rutSubir: ({ id }) => {
      const pasos = [...actual().pasos], vivos = pasosDe(actual()).map((p) => p.id), arriba = vivos[vivos.indexOf(id) - 1];
      if (!arriba) return;
      const i = pasos.indexOf(id), j = pasos.indexOf(arriba);
      [pasos[i], pasos[j]] = [pasos[j], pasos[i]];
      guardar([[abierta, { pasos }]]);
    },
    rutSumar: ({ id }) => guardar([[abierta, { pasos: [...(actual().pasos || []), id] }]], `${app.tarea(id).titulo} ahora es un paso de ${actual().titulo}`),
    rutFicha: ({ id }) => app.abrirFicha(id),
    rutEliminar: ({ id }) => {
      const r = app.tarea(id), n = r.esGrupo ? pasosDe(r).length : 0;
      app.pararSi([id]);
      abierta = null;
      guardar([[id, P.alDescartar(r)]], `Eliminad${r.esGrupo ? 'o' : 'a'}: ${r.titulo}${n ? `. ${n === 1 ? 'Su paso queda como rutina suelta' : `Sus ${n} pasos quedan como rutinas sueltas`}` : ''}`);
      scrollTo(0, 0);
    },
  };
  function agregarPaso() {
    const g = actual() || (sumando && app.tarea(sumando)), titulo = borradorPaso.replace(/\s+/g, ' ').trim();
    if (!g || !titulo) return;
    borradorPaso = '';
    if (!actual()) desplegados.add(g.id);
    const x = crear(titulo, { regla: { frecuencia: 'diaria', clase: 'tilde', desde: app.hoy() }, duracion: 10 });
    guardar([[g.id, { pasos: [...(g.pasos || []), x.id] }]], `Paso agregado: ${titulo}`, [x]);
  }

  return {
    acciones,
    html: () => { const r = actual(); if (!r) abierta = null; return r ? detalle(r) : lista(); },
    viendo: () => !!actual(),
    volver,
    salir: () => { abierta = null; sumando = null; borradorPaso = ''; },
    escribir: (texto) => { borradorPaso = texto; },
    agregarPaso,
    borrador: () => borradorPaso,
    refrescar: refrescarHoja,
  };
}
