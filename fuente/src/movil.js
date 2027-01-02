// Vista del celular: las tareas Planificadas HOY, para tildarlas y medir el tiempo con un timer.
// Lee y escribe los mismos datos en la nube (Supabase) que el tablero de la compu.
import { MODO_PRUEBA, franjaPrueba } from './prueba.js'; // primero: en modo prueba cambia el reloj
import './movil.css';
import { diagnostico } from './ancho.js'; // corrige la página si se arma más ancha que la pantalla
import * as sync from './sync.js';
import Sortable from 'sortablejs';
import * as N from './lista.js';
import * as Ls from './listas.js';
import * as V from './avisos.js';
import * as E from './eventos.js';
import * as A from './agenda.js';
import * as C from './crono.js';
import * as D from './destino.js';
import * as Dia from './dias.js';
import * as P from './papelera.js';
import * as I from './iconos.js';
import { carpetaDe } from './carpeta.js';
import { normHora } from './horas.js';
import { manejarAtras } from './atras.js';
import { crearRutinas } from './rutinas.js';
import * as SS from './siosi.js';
import './siosi.css';
import { TEMAS, temaElegido, elegirTema } from './tema.js';

const CLIENT_ID = true; // la configuración de Supabase está en sync.js
const app = document.getElementById('app');

// En modo prueba se usa una copia aparte de lo guardado en el teléfono, y no se sincroniza.
const SUF = MODO_PRUEBA ? '-prueba' : '';
if (MODO_PRUEBA && !localStorage.getItem('hoy-cache-prueba')) localStorage.setItem('hoy-cache-prueba', localStorage.getItem('hoy-cache') || '');
let datos = leerLocal('hoy-cache' + SUF, { tareas: [], sesiones: [] });
const gruposPlegados = new Set(); // grupos de rutinas plegados en Hoy (vista avanzada)
const gruposAbiertos = new Set(); // en la vista simple van plegados: acá, los que se abrieron
let timer = leerLocal('hoy-timer' + SUF, null); // cronómetro en marcha (ver crono.js) o null
let enPausa = leerLocal('hoy-pausa' + SUF, null); // { tareaId, desde }: lo último que se pausó, para seguir desde la ventanita
let cronoAct = Number(leerLocal('hoy-crono-act' + SUF, timer?.actualizada || 0)) || 0; // última versión conocida del cronómetro compartido
let estado = 'inicial'; // inicial | conectar | cargando | ok | error
let ultima = null;
let mensajeError = '';

function leerLocal(clave, porDefecto) {
  try { return JSON.parse(localStorage.getItem(clave)) ?? porDefecto; } catch { return porDefecto; }
}
const guardarLocal = () => {
  localStorage.setItem('hoy-cache' + SUF, JSON.stringify(datos));
  localStorage.setItem('hoy-timer' + SUF, JSON.stringify(timer));
  localStorage.setItem('hoy-pausa' + SUF, JSON.stringify(enPausa));
  localStorage.setItem('hoy-crono-act' + SUF, String(cronoAct));
};
// Sube el estado del cronómetro a la nube para que la compu lo vea (y lo pueda parar).
function publicarCrono() {
  const act = Math.max(Date.now(), cronoAct + 1);
  cronoAct = act;
  if (timer) timer.actualizada = act;
  guardarLocal();
  if (MODO_PRUEBA || !sync.conectado()) return;
  sync.escribirCrono(timer ? { ...timer, origen: 'movil' } : { tareaId: null, actualizada: act, origen: 'movil' }).catch(() => {});
}
// Toma el cronómetro de la nube si es más nuevo que el de acá.
function adoptarCrono(remoto) {
  if (!remoto || (remoto.actualizada || 0) <= cronoAct) return false;
  const mismo = timer && remoto.tareaId === timer.tareaId && remoto.inicio === timer.inicio;
  if (timer && !mismo && remoto.tareaId) {
    // El otro dispositivo arrancó otra tarea sin saber de esta: se guarda el tramo de acá hasta que arrancó aquella.
    const fin = Math.min(Date.now(), remoto.inicio);
    guardarTramo(timer, fin);
  }
  if (timer && !remoto.tareaId) enPausa = { tareaId: timer.tareaId, desde: Date.now(), sesion: C.idSesion(timer) }; // se paró desde la compu
  else if (remoto.tareaId) enPausa = null;
  timer = remoto.tareaId ? { ...remoto } : null;
  cronoAct = remoto.actualizada;
  if (!mismo) document.getElementById('hoja-corte')?.remove();
  guardarLocal();
  return true;
}

// Formato compacto del celular: minutos con ′ y horas como 1h39 (sin "min").
const compacto = (txt) => String(txt || '').replace(/(\d+) h (\d+) m(in)?\b/g, '$1h$2').replace(/(\d+) h\b/g, '$1h').replace(/(\d+) min\b/g, '$1′').replace(/(\d+) m\b/g, '$1′');
// Columna de la hora: inicio (negrita), fin y duración; sin fin, "momento".
const colHora = (ini, fin) => (fin
  ? `<b>${ini}</b><span class="hc-fin">${fin}</span><small>${compacto(A.duracion(ini, fin))}</small>`
  : `<b>${ini || '—'}</b><small>momento</small>`);
let avanzada = (() => { try { return localStorage.getItem('vistaMovil') === 'avanzada'; } catch { return false; } })();
let pestana = (() => { try { return localStorage.getItem('pestanaMovil') || 'hoy'; } catch { return 'hoy'; } })(); // vista avanzada: hoy | bandeja | rutinas | listas
let diaVisto = null; // vista avanzada: día elegido en la franja de Hoy (null = hoy). No se guarda: siempre se abre en hoy.
let listasSimple = false; // vista simple: Listas se abre desde el botón de abajo y se vuelve con ‹
let borradorIdea = '';
let verHuecos = (() => { try { return localStorage.getItem('verHuecos') !== '0'; } catch { return true; } })();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

function hoyISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
// El día que muestra la pantalla Hoy.
const diaActual = () => (avanzada && diaVisto && diaVisto > hoyISO() ? diaVisto : hoyISO());
const inicioDelDia = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

function fechaCorta() {
  return new Date().toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
}

function fechaLarga() {
  const s = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function duracion(ms) {
  const seg = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
  const dos = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${dos(m)}:${dos(s)}` : `${m}:${dos(s)}`;
}

// ---------- Datos de HOY ----------

// Superposiciones de hoy (se recalculan en cada dibujo).
let choques = new Map();
const marcaChoque = (id) => { const o = choques.get(id); return o ? `<span class="marca-choque" title="${esc(A.textoChoque(o))}">⚠</span>` : ''; };

const minAhora = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const aMinHH = (x) => { const [a, b] = x.split(':').map(Number); return a * 60 + b; };
function listas() {
  const hoy = diaActual(), esHoy = hoy === hoyISO();
  const tareas = datos.tareas.map((t) => C.extender(t, timer)); // la que corre pasada su hora de fin, con el fin corrido
  choques = A.superposiciones(A.franjasDelDia(tareas, hoy, E.esEvento));
  const porId = new Map(tareas.map((t) => [t.id, t]));
  const conHijas = new Set(tareas.filter((t) => t.padreId && (t.estado === 'activa' || t.estado === 'completada')).map((t) => t.padreId));
  const esObjetivo = (t) => t.objetivo || conHijas.has(t.id);
  const camino = (t) => {
    const partes = [];
    let p = t.padreId ? porId.get(t.padreId) : null;
    while (p) { if (!p.sistema) partes.unshift(p.titulo); p = p.padreId ? porId.get(p.padreId) : null; }
    return partes.length ? `◎ ${partes[0]}${partes.length > 1 ? ` › ${partes[partes.length - 1]}` : ''}` : ''; // las sueltas no llevan nada
  };
  const comprometidas = tareas.filter((t) => t.compromiso === hoy && !E.esEvento(t) && !esObjetivo(t) && (t.estado === 'activa' || t.estado === 'completada'));
  const eventos = tareas.filter((t) => t.estado === 'activa' && E.esEvento(t) && t.fecha === hoy);
  const rutinas = A.ocurrencias(tareas, hoy);
  const pendientes = A.ordenDelDia([...comprometidas.filter((t) => t.estado === 'activa'), ...eventos, ...rutinas.filter((o) => !o.hecha)], E.esEvento, hoy);
  const hechas = [...rutinas.filter((o) => o.hecha), ...comprometidas.filter((t) => t.estado === 'completada').sort((a, b) => (b.completada || 0) - (a.completada || 0))];
  // Línea de hora: arriba lo que ya pasó, justo debajo lo que está en curso, después lo pendiente.
  const lugar = (t) => A.lugarEnElDia(t, E.cuenta);
  const pasadas = pendientes.filter((t) => lugar(t) === 'pasado');
  const atrasadas = pendientes.filter((t) => lugar(t) === 'atrasada');
  const ordenados = [...pendientes.filter((t) => lugar(t) === 'curso'), ...pendientes.filter((t) => lugar(t) === 'pendiente')];
  // Diario del día: lo terminado y lo hecho, en orden de cuándo pasó.
  const aMin = (hhmm) => { if (!hhmm) return null; const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
  const minDe = (ms) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
  const cuandoPaso = (t) => {
    if (E.esEvento(t)) return aMin(t.fin) ?? aMin(t.inicio) ?? 0;
    if (t.grupo && t.hecha) { const ms = Math.max(0, ...t.pasos.map((x) => porId.get(x.id)?.hechaA?.[t.fecha] || 0)); if (ms) return minDe(ms); }
    if (t.virtual) { const r = porId.get(t.rutinaId); const ms = t.hecha && r?.hechaA?.[t.fecha]; return ms ? minDe(ms) : (t.hecha ? aMin(t.hora) : aMin(t.horaFin) ?? aMin(t.hora)) ?? 0; }
    return t.completada ? minDe(t.completada) : aMin(t.hora) ?? 0;
  };
  // Tramos trabajados hoy que no terminaron la tarea (avances ◐).
  const inicioHoy = new Date(); inicioHoy.setHours(0, 0, 0, 0);
  // Una sola tarjeta por tarea: la última sesión de hoy marca su lugar. Las tachadas hoy ya salen como ✓.
  const ultimaDe = new Map();
  for (const x of esHoy ? datos.sesiones : []) {
    if (x.borrada || x.fin < inicioHoy.getTime()) continue;
    const t = porId.get(x.tareaId);
    if (!t || E.esEvento(t) || (t.estado === 'completada' && t.completada >= inicioHoy.getTime()) || (t.estado === 'rutina' && (t.registro || {})[hoy] === 'hecha')) continue;
    if (!ultimaDe.has(t.id) || ultimaDe.get(t.id).fin < x.fin) ultimaDe.set(t.id, x);
  }
  const avances = [...ultimaDe.values()].map((x) => ({ t: porId.get(x.tareaId), avance: x, min: minDe(x.fin) }));
  const diario = [...pasadas.map((t) => ({ t, hecha: false })), ...hechas.map((t) => ({ t, hecha: true })), ...avances]
    .map((x) => (x.avance ? x : { ...x, min: cuandoPaso(x.t) }))
    .sort((a, b) => a.min - b.min);
  // Sin hacer de días anteriores, igual que en la compu.
  const viejas = !esHoy ? [] : tareas.filter((t) => t.estado === 'activa' && t.compromiso && t.compromiso < hoy && !E.esEvento(t) && !esObjetivo(t))
    .sort((a, b) => b.compromiso.localeCompare(a.compromiso));
  const siosi = esHoy ? SS.lugares(tareas, hoy) : { uno: null, dos: null, hechas: [] };
  return { pendientes: SS.enOrden(ordenados, siosi, (t) => t.hora || t.inicio), pasadas, atrasadas, hechas, diario, camino, viejas: SS.primeroLasMarcadas(viejas, hoyISO()), siosi };
}

function tiempoHoy(tareaId) {
  const desde = inicioDelDia();
  let total = 0;
  for (const s of datos.sesiones) if (s.tareaId === tareaId && !s.borrada && s.fin >= desde) total += C.durSesion(s, desde);
  if (timer && timer.tareaId === tareaId) total += C.corridoMs(timer, Date.now(), desde);
  return total;
}

// ---------- Pantalla ----------

// Mensaje cuando no hay nada pendiente, según el motivo.
function vacio(hayHechas) {
  if (!sync.conectado() || estado === 'cargando') return '';
  if (diaActual() !== hoyISO()) return '<li class="vacio">No hay nada para este día.<br>Tocá + para agregar.</li>';
  if (!datos.tareas.length) return '<li class="vacio">Todavía no hay tareas en la nube.<br>En la compu, abrí el tablero y tocá <b>Entrar con GitHub</b>.</li>';
  if (hayHechas) return '<li class="vacio">¡Todo lo de hoy está hecho!</li>';
  return '<li class="vacio">Nada planificado para hoy.<br>Marcá ☀ en una tarea desde la compu.</li>';
}

// ---------- Sin hacer de días anteriores ----------
// Lo planificado para un día que ya pasó no se arrastra solo: se avisa arriba de Hoy y se decide, igual que en la compu.
let verViejas = false;
const deCuando = (iso) => {
  const dias = Math.round((new Date(`${hoyISO()}T12:00`) - new Date(`${iso}T12:00`)) / 864e5);
  return dias === 1 ? 'de ayer' : `del ${Dia.fechaDia(iso)}`;
};
function bloqueViejas({ viejas, camino }) {
  if (!viejas.length) return '';
  const dias = new Set(viejas.map((t) => t.compromiso));
  return `<div class="viejas ${verViejas ? 'abierto' : ''}">
      <button type="button" class="vj-cab" data-a="verViejas" aria-expanded="${verViejas}"><i aria-hidden="true">›</i><span>${viejas.length} sin hacer ${dias.size === 1 ? deCuando(viejas[0].compromiso) : 'de días anteriores'}</span><small>${verViejas ? 'ocultar' : 'decidir'}</small></button>
      ${verViejas ? `<ul>${viejas.map((t) => `<li>
            <button type="button" class="caja" data-a="viejaHecha" data-id="${t.id}" aria-label="Completada ${Dia.diaPasado(t.compromiso)}: ${esc(t.titulo)}"></button>
            <div class="vj-t">${camino(t) ? `<small>${esc(camino(t))}</small>` : ''}<span>${SS.quedo(t, hoyISO()) ? SS.punto('uno') : ''}${esc(t.titulo)}</span></div><small class="vj-d">${deCuando(t.compromiso)}</small>
            <div class="vj-acc">
              ${Dia.atajosDia().map(([nombre, iso]) => `<button type="button" data-a="viejaA" data-id="${t.id}" data-v="${iso}">${nombre}</button>`).join('')}
            </div>
            <div class="vj-acc">
              <label class="vj-otro">Otro día…<input type="date" data-elige="vieja" data-id="${t.id}" min="${mananaISO()}" aria-label="Pasarla a otro día" /></label>
              <button type="button" data-a="viejaA" data-id="${t.id}" data-v="">Sin fecha</button>
              <button type="button" data-a="viejaHora" data-id="${t.id}">+ hora</button>
              <button type="button" class="vj-borrar" data-a="viejaEliminar" data-id="${t.id}" aria-label="Eliminar">${ICONO_TACHO}</button>
            </div>
          </li>`).join('')}</ul>${viejas.length > 1 ? `<div class="vj-acc vj-todas"><button type="button" data-a="viejasTodas" data-v="hoy">☀ Todas a hoy</button><button type="button" data-a="viejasTodas" data-v="">Todas sin fecha</button></div>` : ''}` : ''}
    </div>`;
}
// Aplica varios cambios juntos, con Deshacer.
function aplicarSiosi({ cambios, texto }) {
  const antes = new Map(datos.tareas.filter((t) => cambios.some((c) => c.id === t.id)).map((t) => [t.id, t]));
  cambios.forEach(({ id, ...c }) => cambiar(id, c));
  guardarYSubir();
  avisoMovil(texto, () => {
    datos.tareas = datos.tareas.map((t) => (antes.has(t.id) ? { ...antes.get(t.id), actualizada: Date.now() } : t));
    guardarYSubir();
  });
}
function elegirSiosi(id, lugar) {
  const t = tarea(id), hoy = hoyISO();
  aplicarSiosi(SS.lugarDe(id, SS.lugares(datos.tareas, hoy)) === lugar ? SS.alQuitar(t) : SS.alMarcar(datos.tareas, t, lugar, hoy));
}
function moverViejas(ids, dia) {
  if (Dia.yaPaso(dia)) { render(); return avisoMovil('Elegí un día desde hoy', () => {}, 'OK'); }
  const antes = new Map(datos.tareas.filter((t) => ids.includes(t.id)).map((t) => [t.id, t]));
  ids.forEach((id) => cambiar(id, { compromiso: dia || null }));
  guardarYSubir();
  const cuando = dia ? Dia.enFrase(dia) : '';
  const n = ids.length;
  avisoMovil(!dia ? (n === 1 ? 'Sin fecha: sigue en su objetivo' : `${n} tareas sin fecha`) : `${n === 1 ? 'Pasada' : `${n} tareas pasadas`} para ${cuando}`, () => {
    datos.tareas = datos.tareas.map((t) => (antes.has(t.id) ? { ...antes.get(t.id), actualizada: Date.now() } : t));
    guardarYSubir();
  });
}

// ---------- Semana (vista avanzada) ----------
// "Mañana" o "Sáb 26".
const diaCorto = (iso) => {
  if (iso === mananaISO()) return 'Mañana';
  const d = new Date(`${iso}T12:00`), s = d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
  return `${s.charAt(0).toUpperCase()}${s.slice(1)} ${d.getDate()}`;
};
// Franja de días, como en la compu: hoy y los siete siguientes, con un punto si tienen tareas o citas, y el calendario.
function franjaDias(dia) {
  const hoy = hoyISO();
  const dias = Array.from({ length: 8 }, (_, i) => { const d = new Date(`${hoy}T12:00`); d.setDate(d.getDate() + i); return d; });
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const con = new Set(datos.tareas.filter((t) => t.estado === 'activa' && !t.objetivo).map((t) => (E.esEvento(t) ? t.fecha : t.compromiso)));
  const fuera = !dias.some((d) => iso(d) === dia);
  return `<nav class="dias" aria-label="Días">${dias.map((d) => { const v = iso(d); return `<button type="button" class="dia ${v === dia ? 'on' : ''}" data-a="irDia" data-v="${v}" aria-current="${v === dia}" aria-label="${d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}${con.has(v) ? ', con cosas' : ''}"><small>${v === hoy ? 'Hoy' : d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '')}</small><b>${d.getDate()}</b><i class="${con.has(v) ? 'si' : ''}"></i></button>`; }).join('')}
      <label class="dia otra ${fuera ? 'on' : ''}">${ICONO_CALENDARIO}${fuera ? `<b>${Number(dia.slice(8))}</b>` : ''}<input type="date" data-elige="dia" min="${hoy}" value="${dia}" aria-label="Ir a otra fecha" /></label></nav>`;
}

let arrastrando = false;
let ordenable = null;

function render() {
  for (const h of ['hoja-ficha', 'hoja-notas']) { const el = document.getElementById(h); el?._notas?.refrescar(); el?._refrescar?.(); } // lo que llegó de la compu
  rutinas.refrescar();
  if (arrastrando || eligeFecha || seccionListas.arrastrando()) return; // se redibuja al soltar o al elegir la fecha
  if (dedo) { dedo.redibujar = true; return; } // con el dedo sobre una tarea, redibujar cortaría el gesto
  const l = listas();
  const dia = diaActual(), esHoy = dia === hoyISO();
  const { pendientes, hechas } = l;
  const camino = avanzada ? l.camino : () => ''; // en la vista simple el objetivo está en la ficha
  // Vista simple: arriba de la línea de hora queda solo lo que falta completar (lo vencido y los avances ◐).
  // No va lo hecho ni lo que ya pasó: citas, informaciones y rutinas que solo ocupan horario.
  const diario = avanzada ? l.diario : l.diario.filter((x) => x.avance);
  const { siosi } = l;
  // En la vista simple no se dibujan las rutinas que solo ocupan horario (su horario sigue ocupado).
  const soloHorario = (t) => !avanzada && t.virtual && t.clase === 'bloque';
  const seVe = (t) => !soloHorario(t);
  const atrasadas = l.atrasadas.filter(seVe);
  // Vista simple: "en 20′" va solo en lo próximo que empieza.
  const empieza = (t) => (E.esEvento(t) ? t.inicio : t.hora);
  const proximo = avanzada ? null : pendientes
    .filter((t) => !soloHorario(t) && empieza(t) && A.lugarEnElDia(t, E.cuenta) === 'pendiente')
    .reduce((a, t) => (!a || empieza(t) < empieza(a) ? t : a), null);
  const ahoraMin = (() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); })();
  const hz = verHuecos ? A.huecos(pendientes, E.esEvento, { desde: esHoy ? Math.max(360, ahoraMin) : 360 }) : null;
  const filaHueco = (h) => `<li class="hueco" data-hueco-ini="${h.ini}" style="height:${Math.round(24 + Math.min(36, Math.log2(1 + h.min / 15) * 12))}px"><span class="hl"></span><span class="ht"><b>libre</b> · ${compacto(A.duracionTexto(h.min))} · ${h.ini}–${h.fin}${h.finJornada ? ' · fin' : ''}</span><span class="hl"></span></li>`;
  const conectadoAhora = sync.conectado();
  const textoEstado = {
    inicial: 'Preparando…',
    conectar: 'Sin conectar',
    cargando: 'Sincronizando…',
    ok: ultima ? `Sincronizado ${new Date(ultima).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}` : 'Sincronizado',
    error: mensajeError || 'Error al sincronizar',
  }[estado];

  // En la vista simple se arrastra manteniendo apretada la tarjeta.
  // Lo que tiene hora se ordena solo: no lleva tirador.
  const asaDe = (t) => (avanzada && !t.hora && !t.inicio ? '<span class="asa" aria-label="Arrastrar para ordenar"><i></i><i></i><i></i><i></i><i></i><i></i></span>' : '');
  const filaEvento = (t) => {
    const c = E.cuenta(t);
    const pastilla = c && !esHoy ? '' : c && !avanzada && t.tipo !== 'cita' && ['pronto', 'futuro'].includes(c.estado) && t !== proximo ? '' : c
      ? `<span class="cuenta ${c.estado}" data-cuenta="${t.id}">${compacto(c.corto)}</span>`
      : (t.tipo === 'info' ? '<span class="cuenta todo">todo el día</span>' : '');
    const termino = c?.estado === 'termino';
    const curso = c?.estado === 'ahora' ? ` en-curso" style="--avance:${Math.round(A.progresoEvento(t, E.finDe) * 100)}%` : '';
    if (t.tipo === 'cita') {
      const pronto = c?.estado === 'pronto' || c?.estado === 'ahora';
      return `<li class="tarea evento cita ${termino ? 'terminada' : ''} ${pronto ? 'cita-pronto' : ''}${curso}" data-id="${t.id}">
          <div class="hora-cita" data-a="horario" data-id="${t.id}">${colHora(t.inicio, t.fin)}</div>
          <span class="ico-personas" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14.2c2.9.3 5 2.6 5 5.8"/></svg></span>
          <div class="texto"><span class="titulo">${esc(t.titulo)}</span>${camino(t) ? `<span class="camino">${esc(camino(t))}</span>` : ''}</div>
          ${marcaChoque(t.id)}${pastilla}
          ${asaDe(t)}
        </li>`;
    }
    return `<li class="tarea evento info ${termino ? 'terminada' : ''} ${t.inicio ? 'con-hora-col' : ''}${curso}" data-id="${t.id}">
        ${t.inicio ? `<div class="hora-cita hora-info-col" data-a="horario" data-id="${t.id}">${colHora(t.inicio, t.fin)}</div>` : '<svg class="ico-info" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>'}
        <span class="titulo">${esc(t.titulo)}</span>
        ${marcaChoque(t.id)}${pastilla}${masHora(t, t.id)}
        ${asaDe(t)}
      </li>`;
  };

  const bloqueHora = (t) => {
    if (!t.hora) return '';
    const e = A.estadoHora(t);
    return `<div class="hora-cita hora-tarea ${e ? e.estado : ''}" data-a="horario" data-id="${t.id}">${colHora(t.hora, t.horaFin)}</div>`;
  };
  const pastillaHora = (t) => {
    if (!esHoy) return '';
    const e = t.hora && A.estadoHora(t);
    if (e && e.texto && e.estado === 'curso' && !t.virtual) return `<button type="button" class="cuenta ahora toca" data-a="enCurso" data-id="${t.id}" data-cuenta-hora="${t.id}" aria-label="Extender o seguir más tarde"><span class="punto" aria-label="en curso"></span>${compacto(e.texto.replace(/^quedan /, 'termina en '))}</button>`;
    if (!avanzada && e?.estado !== 'curso' && t !== proximo) return '';
    return e && e.texto ? `<span class="cuenta ${e.estado === 'curso' ? 'ahora' : e.estado}" data-cuenta-hora="${t.id}">${e.estado === 'curso' ? `<span class="punto" aria-label="en curso"></span>${compacto(e.texto.replace(/^quedan /, 'termina en '))}` : compacto(e.texto.replace('atrasada ', '+').replace(/^en /, ''))}</span>` : '';
  };
  const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  const colHecha = (x) => `<div class="hora-cita hora-hecha"><b>✓ ${hhmm(x.min)}</b></div>`;
  // Segunda línea de la tarjeta: ⏱ real (sesiones) · plan · diferencia o cómo sigue.
  const lineaTiempo = (t, { terminada = false, extra = '' } = {}) => {
    const r = t.virtual ? null : A.resumenTiempo(t, datos.sesiones, { timer, terminada, desde: inicioDelDia() });
    if (!r) return extra ? `<span class="camino tiempo-linea">${extra}</span>` : '';
    const dif = r.dif ? ` <b class="dif ${r.dif > 0 ? 'mas' : 'menos'}">${r.dif > 0 ? '+' : '−'}${A.minCorto(Math.abs(r.dif))}</b>` : '';
    return `<span class="camino tiempo-linea">${r.texto}${dif}${extra ? ` · ${extra}` : ''}</span>`;
  };
  const masHora = (t, id) => (avanzada && !t.hora && !t.inicio ? `<button type="button" class="mas-hora" data-a="horario" data-id="${id}" aria-label="Ponerle horario">+ hora</button>` : '');
  // Avance: un tramo trabajado de una tarea que sigue abierta (o que se terminó más tarde).
  const filaAvance = (x) => {
    const { t, avance: v } = x;
    const hm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
    const mins = Math.max(1, Math.round(C.durSesion(v) / 60000));
    const sigue = t.estado === 'completada' ? 'después la terminaste'
      : t.estado !== 'activa' ? ''
      : !t.compromiso ? 'sigue sin fecha'
      : t.compromiso === hoyISO() ? (t.hora ? `sigue a las ${t.hora}` : 'sigue hoy')
      : `sigue ${Dia.enFrase(t.compromiso)}`;
    return `<li class="tarea avance con-hora" data-id="${t.id}" data-a="fichaAvance">
        <div class="hora-cita hora-avance"><b><i class="medio" aria-label="avance"></i>${hm(v.fin)}</b></div>
        <div class="texto"><span class="titulo">${esc(P.nombre(t))}</span>${lineaTiempo(t, { extra: sigue }) || `<span class="camino">${compacto(A.duracionTexto(mins))} trabajados${sigue ? ` · ${sigue}` : ''}</span>`}</div>
      </li>`;
  };
  const botonSaltear = (id, d, titulo) => `<button type="button" class="saltear" data-a="saltearRutina" data-id="${id}" data-dia="${d}" aria-label="Saltear ${d === hoyISO() ? 'hoy' : 'este día'}: ${esc(titulo)}">${ICONO_SALTEAR}</button>`;
  const saltearPaso = (p, o) => (p.hecha ? '' : botonSaltear(p.id, o.fecha, p.titulo));
  const filaRutina = (o, hecha) => {
    if (o.grupo) return filaGrupo(o, hecha);
    const e = o.hora ? A.estadoHora(o) : null;
    const curso = e?.estado === 'curso' ? ` en-curso" style="--avance:${Math.round(e.progreso * 100)}%` : '';
    if (o.clase === 'bloque') {
      // Solo reserva el horario: una línea fina, sin botones. Al tocarla se abre la ficha.
      const nombre = `<span class="ro-t">${esc(o.titulo)}${o.hora && o.horaFin ? ` · ${compacto(A.duracion(o.hora, o.horaFin))}` : ''}</span>`;
      return `<li class="tarea rutina-bloque ${e?.estado || 'sin-hora'} ${e?.estado === 'termino' ? 'terminada' : ''}${curso}" data-id="${o.id}">
          ${o.hora ? `<b>${o.hora}</b>` : ''}<span class="hl"></span>${nombre}${e?.estado === 'curso' ? pastillaHora(o) : ''}${marcaChoque(o.id)}${masHora(o, o.id)}<span class="hl"></span>${o.horaFin ? `<b>${o.horaFin}</b>` : ''}
          ${asaDe(o)}
        </li>`;
    }
    const conListas = tarea(o.rutinaId) && Ls.tiene(tarea(o.rutinaId));
    const chips = (avanzada || hecha ? '' : marcaChoque(o.id)) + (conListas ? `<button class="chip-nota" data-a="verNotas" data-id="${o.rutinaId}" aria-label="Ver listas">${etiquetaListas(tarea(o.rutinaId))}</button>` : '');
    return `<li class="tarea ${hecha ? 'hecha con-hora' : ''} ${o.hora && !hecha ? 'con-hora' : ''}${curso}" data-id="${o.id}">
        ${hecha ? colHecha(hecha) : bloqueHora(o)}
        <button class="caja ${hecha ? 'marcada' : avanzada ? '' : 'ru'}" data-a="tildarRutina" data-id="${o.rutinaId}" data-dia="${o.fecha}" aria-label="${hecha ? 'Marcar como no hecha' : 'Hecha'}">${hecha ? '✓' : avanzada ? '' : ICONO_REPITE}</button>
        <div class="texto"><span class="titulo">${esc(o.titulo)}${avanzada ? ' <span class="mini-rutina">🔁</span>' : ''}${avanzada && o.cambiada ? `<span class="ru-cambiada">${o.fecha === hoyISO() ? 'solo hoy' : 'solo ese día'}</span>` : ''}</span>${camino(o) ? `<span class="camino">${esc(camino(o))}</span>` : ''}${chips ? `<span class="datos-fila">${chips}</span>` : ''}</div>
        ${hecha ? '' : (avanzada ? marcaChoque(o.id) : '') + pastillaHora(o) + masHora(o, o.id) + botonSaltear(o.rutinaId, o.fecha, o.titulo)}
        ${hecha ? '' : asaDe(o)}
      </li>`;
  };

  // Grupo de rutinas: una tarjeta con barra de progreso y sus pasos (solo los que tocan hoy).
  const filaGrupo = (o, hecha) => {
    const tocan = o.pasos.filter((p) => p.toca);
    const barra = tocan.map((p) => `<i class="${p.hecha || p.salteada ? 'ok' : o.actual?.id === p.id ? 'ahora' : ''}"></i>`).join('');
    const enCrono = timer && tocan.find((p) => p.id === timer.tareaId);
    if (hecha) {
      const real = Math.round(tocan.reduce((a, p) => a + tiempoHoy(p.id), 0) / 60000);
      const dif = real ? real - o.durTotal : 0;
      return `<li class="tarea hecha con-hora grupo-ru" data-id="${o.id}">
          ${colHecha(hecha)}
          <div class="texto"><span class="titulo">${I.GRUPO}${esc(o.titulo)}</span><span class="camino tiempo-linea">${o.hechos} de ${o.total}${real ? ` · ⏱ ${A.minCorto(real)} · plan ${A.minCorto(o.durTotal)}${dif ? ` <b class="dif ${dif > 0 ? 'mas' : 'menos'}">${dif > 0 ? '+' : '−'}${A.minCorto(Math.abs(dif))}</b>` : ''}` : ''}</span><span class="gr-barra">${barra}</span></div>
        </li>`;
    }
    const crono = o.actual && esHoy ? `<button class="timer ${enCrono ? 'on' : ''}" data-a="timerGrupo" data-id="${o.rutinaId}" aria-label="${enCrono ? 'Pausar' : 'Cronometrar el paso actual'}"><span class="icono">${enCrono ? '❚❚' : '▶'}</span></button>` : '';
    const abierto = avanzada ? !gruposPlegados.has(o.id) : gruposAbiertos.has(o.id);
    // Vista simple: como una tarea más, con el paso que toca. El círculo tilda ese paso.
    if (!avanzada) {
      return `<li class="tarea grupo-ru simple ${o.hora ? 'con-hora' : ''}" data-id="${o.id}">
          <div class="gr-cab">
            ${bloqueHora(o)}
            ${o.actual ? `<button class="caja ru" data-a="tildarRutina" data-id="${o.actual.id}" data-dia="${o.fecha}" aria-label="Hecho: ${esc(o.actual.titulo)}">${ICONO_REPITE}</button>` : ''}
            <button type="button" class="gr-tit" data-a="plegarGrupo" data-id="${o.id}" aria-expanded="${abierto}">
              <span class="titulo">${I.GRUPO}${esc(o.titulo)}</span>
              <span class="camino">${o.hechos}/${o.total}${o.actual ? ` · ${esc(o.actual.titulo)}` : ''}</span>
            </button>
            ${marcaChoque(o.id)}${crono}
          </div>
          ${abierto ? `<ul class="gr-pasos">${tocan.map((p) => `<li class="gp ${p.hecha ? 'hecho' : ''} ${o.actual?.id === p.id ? 'ahora' : ''}">
              <button class="caja ${p.hecha ? 'marcada' : ''}" data-a="tildarRutina" data-id="${p.id}" data-dia="${o.fecha}" aria-label="${p.hecha ? 'Marcar como no hecho' : 'Hecho'}">${p.hecha ? '✓' : ''}</button>
              <span class="gp-tit">${esc(p.titulo)}</span>${saltearPaso(p, o)}
            </li>`).join('')}</ul>` : ''}
        </li>`;
    }
    const idxActual = tocan.findIndex((p) => p.id === o.actual?.id);
    return `<li class="tarea grupo-ru ${o.hora ? 'con-hora' : ''}" data-id="${o.id}">
        <div class="gr-cab">
          ${bloqueHora(o)}
          <button type="button" class="gr-tit" data-a="plegarGrupo" data-id="${o.id}" aria-expanded="${abierto}">
            <span class="titulo">${I.GRUPO}${esc(o.titulo)}</span>
            <span class="camino">${o.hechos} de ${o.total}${o.actual ? ` · paso ${idxActual + 1}: ${esc(o.actual.titulo)}` : ''}</span>
            <span class="gr-barra">${barra}</span>
          </button>
          ${crono}
          ${asaDe(o)}
        </div>
        ${abierto ? `<ul class="gr-pasos">${tocan.map((p, i) => `<li class="gp ${p.hecha ? 'hecho' : ''} ${o.actual?.id === p.id ? 'ahora' : ''}">
            <span class="gp-n">${i + 1}</span>
            <button class="caja ${p.hecha ? 'marcada' : ''}" data-a="tildarRutina" data-id="${p.id}" data-dia="${o.fecha}" aria-label="${p.hecha ? 'Marcar como no hecho' : 'Hecho'}">${p.hecha ? '✓' : ''}</button>
            <span class="gp-tit">${esc(p.titulo)}${camino(p) ? `<small>${esc(camino(p))}</small>` : ''}</span>
            <span class="gp-d">${p.hecha ? (tarea(p.id)?.hechaA?.[o.fecha] ? `✓ ${new Date(tarea(p.id).hechaA[o.fecha]).toTimeString().slice(0, 5)}` : '✓') : timer?.tareaId === p.id ? `<span data-tiempo="${p.id}">${textoTimer(p.id)}</span>` : A.minCorto(p.dur)}</span>${saltearPaso(p, o)}
          </li>`).join('')}</ul>` : ''}
      </li>`;
  };

  const fila = (t, hecha) => {
    if (t.virtual) return filaRutina(t, hecha);
    if (E.esEvento(t)) return filaEvento(t);
    const corriendo = timer && timer.tareaId === t.id;
    const tiempo = tiempoHoy(t.id);
    const eh = !hecha && t.hora ? A.estadoHora(t) : null;
    const curso = eh?.estado === 'curso' ? ` en-curso" style="--avance:${Math.round(eh.progreso * 100)}%` : '';
    // Las pastillas van debajo del nombre, para no quitarle lugar. En la simple queda solo el avance de las listas: el resto está en la ficha. Con el cronómetro en marcha, el tiempo está en la ventanita.
    const datosFila = [
      hecha ? '' : marcaChoque(t.id),
      etiquetaListas(t) || (avanzada && t.notas?.trim()) ? `<button class="chip-nota" data-a="verNotas" data-id="${t.id}" aria-label="Ver notas y listas">${etiquetaListas(t) || '📝'}</button>` : '',
      avanzada && fotos(t.id).length ? `<button class="chip-img" data-a="verImagenes" data-id="${t.id}" aria-label="Ver imágenes">${ICONO_IMG}${fotos(t.id).length}</button>` : '',
      hecha ? '' : masHora(t, t.id),
      avanzada && !hecha && t.limite ? `<button type="button" class="chip-limite" data-a="limite" data-id="${t.id}" aria-label="Límite por día: ${A.minCorto(t.limite)}">⏳ ${A.minCorto(t.limite)}</button>` : '',
      avanzada && !hecha && !corriendo && tiempo ? `<span class="chip-hoy" aria-label="Trabajado hoy">⏱ ${duracion(tiempo)}</span>` : '',
    ].join('');
    return `<li class="tarea ${hecha ? 'hecha con-hora' : ''} ${corriendo ? 'corriendo' : ''} ${t.hora && !hecha ? 'con-hora' : ''}${hecha ? '' : SS.clase(SS.lugarDe(t.id, siosi))}${curso}" data-id="${t.id}">
        ${hecha ? colHecha(hecha) : bloqueHora(t)}
        <button class="caja ${hecha ? 'marcada' : ''}" data-a="tildar" data-id="${t.id}" aria-label="${hecha ? 'Marcar como pendiente' : 'Completar'}">${hecha ? '✓' : ''}</button>
        <div class="texto">
          ${hecha ? '' : SS.punto(SS.lugarDe(t.id, siosi))}<span class="titulo">${esc(t.titulo)}</span>
          ${(hecha && lineaTiempo(t, { terminada: true })) || (camino(t) ? `<span class="camino">${esc(camino(t))}</span>` : '')}
          ${datosFila ? `<span class="datos-fila">${datosFila}</span>` : ''}
        </div>
        ${hecha ? '' : (corriendo ? '' : A.estadoHora(t)?.estado === 'atrasada' ? `<button class="ahora-rapido" data-a="moverAhora" data-id="${t.id}" aria-label="Mover a la hora actual">⟳ Ahora</button>` : pastillaHora(t))}
        ${hecha || !esHoy ? '' : `<button class="timer ${corriendo ? 'on' : ''}" data-a="timer" data-id="${t.id}" aria-label="${corriendo ? 'Pausar' : 'Iniciar'} timer"><span class="icono">${corriendo ? '❚❚' : '▶'}</span></button>`}
        ${hecha ? '' : asaDe(t)}
      </li>`;
  };

  let cuerpo;
  if (!conectadoAhora && estado !== 'cargando') {
    cuerpo = `<div class="aviso-grande">
        <p>Entrá con tu cuenta de GitHub para ver tus tareas de hoy.</p>
        <button class="primario grande" data-a="conectar">Entrar con GitHub</button>
        ${datos.tareas.length ? '<p class="sub">Abajo se ve la última copia guardada en este teléfono.</p>' : ''}
      </div>`;
  } else {
    cuerpo = '';
  }

  // Una sola línea de hora: cruza el primer bloque en curso, o va entre lo pasado y lo pendiente.
  const enCursoDe = (t) => A.lugarEnElDia(t, E.cuenta) === 'curso';
  const primera = pendientes.findIndex(seVe);
  const hayCurso = esHoy && primera >= 0 && enCursoDe(pendientes[primera]);
  const lineaHtml = `<span class="lh-hora" data-hora-actual>${A.horaActual()}</span><span class="lh-raya"></span>`;
  const conLinea = (html) => html.replace(/<\/li>\s*$/, `<span class="linea-en-bloque" aria-label="Hora actual"><span class="lh-raya"></span></span></li>`).replace('class="tarea', 'class="con-linea tarea');
  document.body.classList.toggle('avanzada', avanzada);
  const hora = ultima ? new Date(ultima).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  const estadoCorto = { inicial: '', conectar: 'Conectar', cargando: '', ok: hora, error: 'Sin conexión' }[estado];
  const enBandeja = avanzada && pestana === 'bandeja';
  const enListas = avanzada ? pestana === 'listas' : listasSimple;
  const enRutinas = avanzada && pestana === 'rutinas';
  const enHoy = !enBandeja && !enListas && !enRutinas;
  const focoListas = seccionListas.foco();
  const ideas = datos.tareas.filter((t) => t.estado === 'sin_clasificar').sort((a, b) => (a.creada || 0) - (b.creada || 0));
  const focoIdea = document.activeElement?.classList.contains('idea-input'), focoPaso = document.activeElement?.classList.contains('rut-paso-input');
  const cabHoy = `
      ${conectadoAhora ? '<button class="agregar" data-a="agregar" aria-label="Agregar" title="Agregar">+</button>' : ''}
      ${conectadoAhora && pendientes.length > 1 ? `<button class="ver-huecos ${verHuecos ? 'on' : ''}" data-a="verHuecos" aria-label="${verHuecos ? 'Ocultar' : 'Mostrar'} huecos libres" aria-pressed="${verHuecos}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="3" width="16" height="5" rx="1.5"/><path d="M4 12h2M9 12h2M14 12h2M19 12h1"/><rect x="4" y="16" width="16" height="5" rx="1.5"/></svg></button>` : ''}`;
  const cuerpoHoy = `
    ${avanzada && datos.tareas.length ? franjaDias(dia) : ''}
    ${esHoy ? SS.pregunta(SS.quedaron(l.viejas, dia), { esc }) : ''}
    ${esHoy && conectadoAhora && sinPermiso() ? '<div class="av-falta" role="status"><span>Los avisos dejaron de funcionar: falta el permiso de notificaciones en este celular.</span><button type="button" data-a="permitirAvisos">Permitir avisos</button></div>' : ''}
    ${bloqueViejas(l)}
    ${diario.length ? `<ul class="lista pasadas diario">${diario.map((x) => (x.avance ? filaAvance(x) : fila(x.t, x.hecha ? x : false))).join('')}</ul>` : ''}
    ${atrasadas.length ? `<ul class="lista atrasadas">${atrasadas.map((t) => fila(t, false)).join('')}</ul>` : ''}
    ${esHoy && datos.tareas.length ? (hayCurso ? `<div class="hora-sobre-bloque"><span class="lh-hora" data-hora-actual>${A.horaActual()}</span></div>` : `<div class="linea-hora" aria-label="Hora actual">${lineaHtml}</div>`) : ''}
    <ul class="lista pendientes">${(hz?.arriba ? filaHueco(hz.arriba) : '') + pendientes.map((t, i) => (!seVe(t) ? '' : i === primera && hayCurso ? conLinea(fila(t, false)) : fila(t, false)) + (hz?.despues.has(i) ? filaHueco(hz.despues.get(i)) : '')).join('') + (primera >= 0 ? '' : vacio(hechas.length))}</ul>
`;
  const cuerpoBandeja = `
    <form class="nueva-idea" data-form="idea"><input class="idea-input hoja-input" name="idea" placeholder="Anotá una idea…" autocomplete="off" enterkeyhint="done" aria-label="Nueva idea" /><button type="submit" class="primario" aria-label="Agregar idea">+</button></form>
    ${ideas.length ? '<p class="pista-gestos">→ deslizá a la derecha para hoy · ← a la izquierda para descartar · tocá para clasificar</p>' : ''}
    <ul class="lista bandeja">${ideas.map((t) => { const an = D.antiguedad(t.creada); const sug = D.sugerirDestino(t.titulo, datos.tareas); return `<li class="tarea idea" data-id="${t.id}">
        <div class="texto"><span class="titulo">${esc(t.titulo)}</span><span class="camino"><span class="idea-edad ${an.vieja ? 'vieja' : ''}">${an.texto}</span>${t.notas?.trim() || Ls.tiene(t) ? ` · ${etiquetaListas(t) || '📝 con notas'}` : ''}</span>${sug ? `<button type="button" class="chip-sugerido" data-a="aceptarSugerido" data-id="${t.id}" data-dest="${sug.id}">¿${esc(sug.camino.split(' › ').slice(-2).join(' › '))}?</button>` : ''}</div>
        <span class="idea-flecha" aria-hidden="true">›</span>
      </li>`; }).join('') || '<li class="vacio">No hay ideas por clasificar.<br>Anotá una arriba.</li>'}</ul>
    ${listasBandeja()}`;
  const barra = avanzada ? `<nav class="pestanas" aria-label="Secciones">
      <button type="button" class="${enHoy ? 'on' : ''}" data-a="pestana" data-p="hoy" aria-current="${enHoy}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><span>Hoy</span></button>
      <button type="button" class="${enBandeja ? 'on' : ''}" data-a="pestana" data-p="bandeja" aria-current="${enBandeja}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/></svg><span>A clasificar</span>${ideas.length ? `<b class="pest-num ${ideas.some((t) => D.antiguedad(t.creada).vieja) ? 'viejo' : ''}">${ideas.length}</b>` : ''}</button>
      <button type="button" class="${enRutinas ? 'on' : ''}" data-a="pestana" data-p="rutinas" aria-current="${enRutinas}">${ICONO_REPITE.replace(/"13"/g, '"20"')}<span>Rutinas</span></button>
      <button type="button" class="${enListas ? 'on' : ''}" data-a="pestana" data-p="listas" aria-current="${enListas}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17M11 6h10M11 12h10M11 18h10"/></svg><span>Listas</span></button>
    </nav>` : '';
  document.body.classList.toggle('con-pestanas', avanzada);
  app.innerHTML = `
    ${franjaPrueba()}
    <header class="cab">
      ${enListas && !avanzada ? '<button type="button" class="cab-volver" data-a="listas" aria-label="Volver a Hoy">‹</button>' : ''}
      ${enRutinas && rutinas.viendo() ? '<button type="button" class="cab-volver" data-a="rutVolver" aria-label="Volver a las rutinas">‹</button>' : ''}
      <h1>${enBandeja ? 'A clasificar' : enRutinas ? 'Rutinas' : enListas ? 'Listas' : esHoy ? 'Hoy' : diaCorto(dia)}</h1>
      ${enHoy ? `<span class="fecha">${esHoy ? fechaCorta() : new Date(`${dia}T12:00`).toLocaleDateString('es-AR', dia === mananaISO() ? { weekday: 'short', day: 'numeric', month: 'short' } : { month: 'short' }).replace(/\./g, '')}</span>` : ''}
      ${enHoy ? cabHoy : '<span class="cab-espacio"></span>'}
      <button class="modo-vista ${avanzada ? 'on' : ''}" data-a="cambiarVista" aria-pressed="${avanzada}" aria-label="${avanzada ? 'Vista avanzada (tocá para la simple)' : 'Vista simple (tocá para la avanzada)'}" title="${avanzada ? 'Vista avanzada' : 'Vista simple'}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg></button>
      <button class="estado ${estado}" data-a="${conectadoAhora ? 'refrescar' : 'conectar'}" title="${esc(textoEstado)}" aria-label="${esc(textoEstado)}">
        <span class="punto"></span>${esc(estadoCorto)}
      </button>
    </header>
    ${cuerpo}
    ${enBandeja ? cuerpoBandeja : enRutinas ? rutinas.html() : enListas ? '<div class="ls-cel"><div id="hueco-listas"></div></div>' : cuerpoHoy}
    ${enHoy && !avanzada ? '<button type="button" class="fila-avisos" data-a="listas">☑ Listas</button>' : ''}
    ${!enHoy ? '' : `<button type="button" class="fila-avisos ${avisos.activo ? 'on' : ''}" data-a="avisos">🔔 ${sinPermiso() ? 'Avisos: falta el permiso' : esc(V.resumen(avisos))}</button>
    <button type="button" class="fila-avisos" data-a="tema">${temaActual()[1]} Modo ${temaActual()[2].toLowerCase()}</button>`}
    <p class="version" data-a="diagnostico">v${__VERSION__}</p>
    ${barra}
  `;
  seccionListas.poner(document.getElementById('hueco-listas'), focoListas);
  pintarBarra();
  const campoIdea = app.querySelector('.idea-input');
  if (campoIdea) { campoIdea.value = borradorIdea; if (focoIdea) campoIdea.focus(); }
  const campoPaso = app.querySelector('.rut-paso-input');
  if (campoPaso) { campoPaso.value = rutinas.borrador(); if (focoPaso) campoPaso.focus({ preventScroll: true }); }
  activarArrastre();
  if (ubicarEnLinea && enHoy && datos.tareas.length) {
    const linea = app.querySelector('.linea-hora, .hora-sobre-bloque');
    if (linea) {
      ubicarEnLinea = false;
      const alto = app.querySelector('.cab')?.offsetHeight || 0;
      requestAnimationFrame(() => scrollTo({ top: Math.max(0, linea.getBoundingClientRect().top + scrollY - alto - 8), behavior: 'instant' }));
    }
  }
}
// ---------- Ventanita del cronómetro: fija abajo mientras corre o está en pausa ----------
const barraCrono = document.createElement('section');
barraCrono.id = 'barra-crono';
barraCrono.className = 'barra-crono';
barraCrono.setAttribute('aria-label', 'Cronómetro');
barraCrono.hidden = true;
document.body.appendChild(barraCrono);
barraCrono.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) acciones[b.dataset.a]?.(b.dataset); });
// La tarea de la ventanita: la que corre o, si no, la que se pausó hoy y sigue sin terminar.
function enBarra() {
  if (timer) return tarea(timer.tareaId) || null;
  if (!enPausa || enPausa.desde < inicioDelDia()) return null;
  const t = tarea(enPausa.tareaId);
  if (!t || t.estado === 'completada' || P.fuera(t) || (t.registro || {})[hoyISO()] === 'hecha') return null;
  return t;
}
function pintarBarra() {
  const t = enBarra() && C.extender(enBarra(), timer);
  document.body.classList.toggle('con-crono', !!t);
  barraCrono.hidden = !t;
  if (!t) { barraCrono.innerHTML = ''; return; }
  const corre = !!timer;
  const rutina = t.estado === 'rutina';
  const grupo = rutina && A.ocurrencias(datos.tareas, hoyISO()).find((o) => o.grupo && o.pasos.some((p) => p.id === t.id));
  const tocan = grupo ? grupo.pasos.filter((p) => p.toca) : [];
  const donde = grupo ? `${grupo.titulo} · paso ${tocan.findIndex((p) => p.id === t.id) + 1} de ${tocan.length}` : caminoDe(t);
  const deHoy = !rutina && t.hora && t.compromiso === hoyISO();
  const chips = [
    deHoy ? `<button type="button" data-a="enCurso" data-id="${t.id}">🕑 ${t.hora}${t.horaFin ? `–${t.horaFin}` : ''} ▾</button>` : '',
    rutina ? '' : `<button type="button" data-a="limite" data-id="${t.id}">⏳ ${t.limite ? `${A.minCorto(t.limite)} por día` : 'Límite'}</button>`,
    t.notas?.trim() || Ls.tiene(t) ? `<button type="button" data-a="verNotas" data-id="${t.id}">${etiquetaListas(t) || '📝 Notas'}</button>` : '',
    '<button type="button" class="bc-descartar" data-a="descartarCrono" aria-label="Descartar este tramo (iniciado por error)">✕ Descartar</button>',
  ].join('');
  barraCrono.classList.toggle('pausada', !corre);
  barraCrono.innerHTML = `
    <div class="bc-cab">
      <button type="button" class="bc-txt" data-a="fichaAvance" data-id="${t.id}" aria-label="Abrir la ficha"><b>${esc(t.titulo)}</b>${donde ? `<small>${esc(donde)}</small>` : ''}</button>
      ${corre ? '' : '<button type="button" class="bc-x" data-a="cerrarBarra" aria-label="Cerrar">×</button>'}
    </div>
    <div class="bc-fila">
      <span class="bc-tiempo"><b></b><small></small></span>
      <button type="button" class="bc-bot principal" data-a="barraPlay" data-id="${t.id}">${corre ? '❚❚ Pausar' : '▶ Seguir'}</button>
      <button type="button" class="bc-bot" data-a="barraHecha" data-id="${t.id}">✓ Hecha</button>
    </div>
    ${chips ? `<div class="bc-chips">${chips}</div>` : ''}`;
  tiempoBarra();
  document.documentElement.style.setProperty('--alto-crono', `${barraCrono.offsetHeight}px`);
}
function tiempoBarra() {
  const t = enBarra(), caja = barraCrono.querySelector('.bc-tiempo');
  if (!t || !caja) return;
  const te = timer ? C.textoEtapa(timer) : null;
  caja.querySelector('b').textContent = duracion(tiempoHoy(t.id));
  caja.querySelector('small').textContent = !timer ? 'en pausa · hoy' : te ? (te.pasado ? `${te.texto} de más` : `quedan ${te.texto}`) : C.sigue(timer) ? 'hoy · siguiendo' : 'trabajado hoy';
  caja.classList.toggle('pasado', !!te?.pasado);
}

// ---------- Avisos antes de lo que tiene horario ----------
let avisos = { ...V.POR_DEFECTO, ...leerLocal('hoy-avisos', {}) };
const puedeAvisar = () => 'Notification' in window && Notification.permission === 'granted';
const sinPermiso = () => avisos.activo && !puedeAvisar(); // prendidos, pero el celular no deja mostrarlos
const bloqueados = () => !('Notification' in window) || Notification.permission === 'denied'; // ya no se puede pedir desde la app
const COMO_PERMITIR = 'Mantené apretado el ícono de HOY, entrá en la información de la app, después en Notificaciones, y activalas. Fijate que también estén activadas las de Chrome. Después volvé a esta pantalla.';
async function permitirAvisos() {
  if (!bloqueados()) await Notification.requestPermission();
  if (!puedeAvisar()) { render(); return abrirAvisos(); } // ahí explica cómo activarlos
  await anotarAvisos();
  render();
  document.getElementById('hoja-avisos')?._refrescar();
  avisoMovil(servidorAvisa ? 'Listo: los avisos vuelven a llegar' : 'Permiso dado', () => {}, 'OK');
}
// Al volver a la app puede que el permiso se haya dado o quitado en los ajustes del celular.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !avisos.activo) return;
  if (puedeAvisar() && !servidorAvisa && sync.conectado() && !MODO_PRUEBA) await anotarAvisos();
  render();
  document.getElementById('hoja-avisos')?._refrescar();
});
async function probarAviso() {
  if (sinPermiso()) return permitirAvisos();
  try { await notificar('Aviso de prueba', 'Así te va a avisar HOY.', 'prueba'); } catch (e) {
    avisoMovil(puedeAvisar() ? `El celular no lo mostró. Cerrá la app, abrila y probá de nuevo. (${e.message})` : 'Falta el permiso de notificaciones', () => {}, 'OK');
  }
}
async function notificar(titulo, cuerpo, tag) {
  const op = { body: cuerpo, tag, icon: './icon.svg', vibrate: [200, 100, 200], data: { url: './movil.html' } };
  const reg = (await navigator.serviceWorker?.getRegistration()) && (await navigator.serviceWorker.ready); // recién instalada, espera a que esté lista
  if (reg) await reg.showNotification(titulo, op);
  else new Notification(titulo, op);
}
// Con el celular anotado, los avisos los manda el servidor (también con la app cerrada). Si no se pudo anotar,
// avisa la app mientras está abierta.
let servidorAvisa = false;
let errorServidor = '';
async function anotarAvisos() {
  try {
    const reg = (await navigator.serviceWorker?.getRegistration()) && (await navigator.serviceWorker.ready); // anotarse pide que ya esté activo
    if (!reg?.pushManager) throw new Error('Este navegador no recibe avisos con la app cerrada');
    if (avisos.activo && puedeAvisar()) await sync.anotarCelular(reg, avisos);
    else await sync.borrarCelular(reg);
    servidorAvisa = avisos.activo && puedeAvisar();
    errorServidor = '';
  } catch (e) { servidorAvisa = false; errorServidor = e.message === 'sesion' ? 'Conectá la app para recibirlos con la app cerrada' : e.message; }
}
function revisarHorarios() {
  if (!avisos.activo || !puedeAvisar() || servidorAvisa) return;
  const hoy = hoyISO();
  const avisados = leerLocal('hoy-avisados', []).filter((k) => k.split('|')[1] >= hoy);
  const toca = V.pendientes(datos.tareas, avisos, avisados, Date.now(), timer?.tareaId);
  if (!toca.length) return;
  localStorage.setItem('hoy-avisados', JSON.stringify([...avisados, ...toca.map((x) => x.clave)]));
  // Lo que pisa el cronómetro ya sale como advertencia en pantalla: un solo aviso.
  const enPantalla = document.hidden ? [] : pisadosAhora().map((x) => x.clave);
  toca.filter((x) => !enPantalla.includes(x.clave)).forEach((x) => { const { titulo, cuerpo } = V.texto(x); notificar(titulo, cuerpo, x.clave).catch(() => {}); });
}
setInterval(revisarHorarios, 15_000);
const temaActual = () => TEMAS.find(([v]) => v === temaElegido());
function abrirTema() {
  const el = document.createElement('div');
  el.id = 'hoja-tema';
  el.className = 'hoja-fondo';
  const dibujar = () => {
    el.innerHTML = `<div class="hoja" role="dialog" aria-label="Modo claro u oscuro">
      <p class="hoja-titulo">Colores en este celular</p>
      ${TEMAS.map(([v, icono, nombre, ayuda]) => `<button type="button" class="tema-op ${v === temaElegido() ? 'on' : ''}" data-tema="${v}" aria-pressed="${v === temaElegido()}"><i aria-hidden="true">${icono}</i><span>${nombre}${ayuda ? `<small>${ayuda}</small>` : ''}</span></button>`).join('')}
      <div class="hoja-pie"><button type="button" class="primario" data-cerrar>Listo</button></div>
    </div>`;
  };
  dibujar();
  document.body.appendChild(el);
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) return el.remove();
    const b = e.target.closest('[data-tema]');
    if (b) { elegirTema(b.dataset.tema); dibujar(); render(); }
  });
}
function abrirAvisos() {
  document.getElementById('hoja-avisos')?.remove();
  const el = document.createElement('div');
  el.id = 'hoja-avisos';
  el.className = 'hoja-fondo';
  document.body.appendChild(el);
  const guardar = (cambios) => { avisos = { ...avisos, ...cambios }; localStorage.setItem('hoy-avisos', JSON.stringify(avisos)); render(); return anotarAvisos().then(() => { revisarHorarios(); if (el.isConnected) dibujar(); }); };
  const dibujar = () => {
    el.innerHTML = `<div class="hoja" role="dialog" aria-label="Avisos">
      <p class="hoja-titulo">🔔 Avisos antes de empezar</p>
      <label class="av-fila"><span>Avisarme en este celular</span><input type="checkbox" name="activo" ${avisos.activo ? 'checked' : ''} /></label>
      ${V.TIPOS.map(([t, txt]) => `<label class="av-fila ${avisos.activo ? '' : 'apagada'}"><span>${txt}</span><select name="${t}" ${avisos.activo ? '' : 'disabled'}>${V.ANTELACIONES.map(([m, x]) => `<option value="${m}" ${avisos[t] === m ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`).join('')}
      ${sinPermiso() || (!avisos.activo && 'Notification' in window && bloqueados()) ? `<p class="hoja-ayuda av-mal"><b>Falta el permiso de notificaciones en este celular${sinPermiso() ? ', así que los avisos no llegan' : ''}.</b>${bloqueados() ? ` ${COMO_PERMITIR}` : ''}</p>` : ''}
      ${sinPermiso() && !bloqueados() ? '<button type="button" class="primario av-permitir" data-permitir>Permitir avisos</button>' : ''}
      <p class="hoja-ayuda" ${sinPermiso() ? 'hidden' : ''}>${!avisos.activo ? 'Llegan aunque la app esté cerrada.' : servidorAvisa ? 'Listo: van a llegar aunque la app esté cerrada.' : errorServidor ? `Por ahora llegan solo con la app abierta. ${esc(errorServidor)}.` : 'Anotando este celular…'}</p>
      <div class="hoja-pie">${avisos.activo && !(sinPermiso() && bloqueados()) ? '<button type="button" data-probar>Probar</button>' : ''}<button type="button" class="primario" data-cerrar>Listo</button></div>
    </div>`;
  };
  el._refrescar = dibujar;
  dibujar();
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) return el.remove();
    if (e.target.closest('[data-probar]')) probarAviso();
    if (e.target.closest('[data-permitir]')) permitirAvisos();
  });
  el.addEventListener('change', async (e) => {
    const c = e.target;
    if (c.name !== 'activo') return guardar({ [c.name]: Number(c.value) });
    if (c.checked && !('Notification' in window)) { dibujar(); return avisoMovil('Este navegador no permite avisos', () => {}, 'OK'); }
    if (c.checked && !puedeAvisar()) await Notification.requestPermission();
    guardar({ activo: c.checked && puedeAvisar() });
    dibujar();
  });
}

// Al abrir la app y al volver a ella, la pantalla se ubica en la línea de hora (lo hecho queda arriba, para subir a verlo).
let ubicarEnLinea = true;

let apretada = false;
let soltadoReciente = 0; // al soltar una tarjeta que se mantuvo apretada, ese toque no abre nada
app.addEventListener('click', (e) => { if (Date.now() - soltadoReciente < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
// Orden manual con el tirador, con animación. Se guarda en "ordenHoy", el mismo orden que usa la compu.
function activarArrastre() {
  ordenable?.destroy();
  ordenable = null; // destruirlo dos veces falla
  const lista = app.querySelector('.lista.pendientes');
  if (!lista || lista.children.length < 2) return;
  ordenable = Sortable.create(lista, {
    // Vista simple: sin tirador, se mantiene apretada la tarjeta (menos el ▶, que apretado abre "Empecé hace…").
    // Lo que tiene hora se ordena solo y no se arrastra.
    preventOnFilter: false,
    filter: (e, li) => !!e.target.closest?.('.timer, .caja') || !!horarioDe(li?.dataset?.id)?.ini || (!avanzada && !!li?.classList?.contains('ss-fila')), // las destacadas tienen su lugar
    ...(avanzada ? { handle: '.asa' } : {
      delay: 350, touchStartThreshold: 8,
      onChoose: () => { apretada = true; deslizando = null; navigator.vibrate?.(15); },
      onUnchoose: () => { if (apretada) soltadoReciente = Date.now(); apretada = false; }, // también llega con un toque común
    }),
    draggable: '.tarea',
    animation: 200,
    easing: 'cubic-bezier(0.2, 0, 0, 1)',
    ghostClass: 'fantasma',
    chosenClass: 'elegida',
    dragClass: 'arrastrada',
    forceFallback: true,
    fallbackOnBody: true, // la copia que sigue al dedo vive fuera de la lista: sin transiciones que la retrasen
    fallbackTolerance: 3,
    scroll: true,
    scrollSensitivity: 80,
    bubbleScroll: true,
    onStart: () => { arrastrando = true; navigator.vibrate?.(10); },
    onEnd: (evt) => {
      arrastrando = false;
      if (evt.oldIndex === evt.newIndex) return render();
      const antes = evt.item.previousElementSibling;
      const huecoIni = antes?.classList.contains('hueco') ? antes.dataset.huecoIni : null;
      const id = evt.item.dataset.id, h = horarioDe(id);
      // Vista avanzada: sobre una franja libre, una tarea toma esa hora. En la simple solo cambia de lugar.
      if (avanzada && huecoIni && h?.tipo === 'tarea') return guardarHorario(h, { fecha: h.fecha || hoyISO(), ini: huecoIni, fin: null });
      const visibles = [...lista.children].map((li) => li.dataset.id).filter(Boolean);
      A.intercalar(listas().pendientes, visibles, id, E.esEvento, diaActual()).forEach(({ id: x, ...c }) => cambiar(x, c));
      guardarLocal();
      render();
      sincronizar();
    },
  });
}

// ---------- Horario (tocar la hora) y reprogramar al arrastrar ----------
const sumarMin = (hhmm, min) => { const [h, m] = hhmm.split(':').map(Number); const x = h * 60 + m + min; return x >= 1440 || x < 0 ? null : `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const minEntre = (a, b) => { const [h1, m1] = a.split(':').map(Number), [h2, m2] = b.split(':').map(Number); return h2 * 60 + m2 - (h1 * 60 + m1); };
function horarioDe(id) {
  if (id?.startsWith('r:')) {
    const [, rid, iso] = id.split(':');
    const r = datos.tareas.find((x) => x.id === rid);
    if (!r) return null;
    const hd = A.horaRutina(r, iso);
    return { tipo: 'rutina', id: rid, titulo: r.titulo, fecha: iso, ini: hd.hora, fin: hd.horaFin, cambiada: hd.cambiada, alcance: 'dia' };
  }
  const guardada = datos.tareas.find((x) => x.id === id);
  if (!guardada) return null;
  const t = C.extender(guardada, timer);
  if (E.esEvento(t)) return { tipo: t.tipo, id, titulo: t.titulo, fecha: t.fecha, ini: t.inicio || null, fin: t.fin || null };
  return { tipo: 'tarea', id, titulo: t.titulo, fecha: t.compromiso || null, ini: t.hora || null, fin: t.horaFin || null };
}
const antesEsIdea = (id) => datos.tareas.find((x) => x.id === id)?.estado === 'sin_clasificar';
function guardarHorario(h, { fecha, ini, fin, sinFecha = false }) {
  if (ini && fin && fin <= ini) { alert('La hora de fin es anterior al inicio'); return false; }
  if (h.tipo !== 'rutina' && Dia.yaPaso(fecha, h.fecha)) { avisoMovil('Elegí un día desde hoy', () => {}, 'OK'); return false; }
  if (!ini) fin = null;
  if (h.tipo === 'cita' && !ini) { alert('Una cita necesita hora de inicio'); return false; }
  const antes = datos.tareas.find((x) => x.id === h.id);
  const horasDia = h.tipo === 'rutina' ? { ...(antes.horasDia || {}) } : null;
  if (horasDia) { if (h.alcance === 'dia') horasDia[h.fecha] = { hora: ini, horaFin: fin }; else delete horasDia[h.fecha]; }
  if (h.alcance === 'volver') { ini = antes.hora || null; fin = antes.horaFin || null; }
  const cambios = h.tipo === 'rutina' ? (h.alcance === 'todos' ? { hora: ini, horaFin: fin, horasDia } : { horasDia })
    : h.tipo === 'tarea' ? (sinFecha ? { hora: null, horaFin: null, compromiso: null } : { hora: ini, horaFin: fin, compromiso: fecha || h.fecha || hoyISO(), ...(antesEsIdea(h.id) ? { estado: 'activa', padreId: 'sueltas' } : {}) })
    : { fecha: fecha || h.fecha, inicio: ini, fin };
  const reemplazar = (obj) => { datos.tareas = datos.tareas.map((x) => (x.id === h.id ? { ...obj, actualizada: Date.now() } : x)); guardarLocal(); render(); sincronizar(); };
  reemplazar({ ...antes, ...(h.tipo === 'rutina' ? (h.ini && !ini ? { ...cambios, ...A.alFinalDeLasHoras() } : cambios) : A.conLugar(antes, cambios)) });
  if (h.tipo === 'tarea') reajustarEtapa(h.id);
  const dia = h.tipo === 'rutina' ? h.fecha : (cambios.compromiso || cambios.fecha);
  const clave = h.tipo === 'rutina' ? `r:${h.id}:${h.fecha}` : h.id;
  const choque = ini && dia ? A.superposiciones(A.franjasDelDia(datos.tareas, dia, E.esEvento)).get(clave) : null;
  const otroDia = dia && dia !== hoyISO() ? ` · ${Dia.enFrase(dia)}` : '';
  const alcanceTxt = h.tipo !== 'rutina' ? '' : h.alcance === 'todos' ? ' · todos los días' : h.alcance === 'volver' ? ' · la de siempre' : ' · solo este día';
  avisoMovil(sinFecha ? 'Sin fecha: sigue en su objetivo' : (ini ? `Horario: ${ini}${fin ? `–${fin}` : ''}` : 'Sin hora') + alcanceTxt + otroDia + (choque ? ` · ⚠ choca con ${choque.map((o) => o.titulo).join(', ')}` : ''), () => reemplazar(antes));
  return true;
}
const mananaISO = () => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// Primer espacio libre del día (desde ahora si es hoy) donde entra la duración, sin pisar bloques ni momentos.
function proximoHueco(h, dia, dur, desde = null) {
  const aM = (x) => { const [a, b] = x.split(':').map(Number); return a * 60 + b; };
  const clave = h.tipo === 'rutina' ? `r:${h.id}:${h.fecha}` : h.id;
  const ocupados = A.franjasDelDia(datos.tareas, dia, E.esEvento).filter((f) => f.id !== clave && (f.horaFin || dur > 0)).map((f) => [aM(f.hora), f.horaFin ? aM(f.horaFin) : aM(f.hora) + 1]).sort((a, b) => a[0] - b[0]);
  const d = new Date();
  let ini = Math.max(360, dia === hoyISO() ? d.getHours() * 60 + d.getMinutes() + 1 : 360, desde ?? 0);
  for (const [a, b] of ocupados) { if (ini + Math.max(dur, 1) <= a) break; if (b > ini) ini = b; }
  return ini + dur > 1439 ? null : sumarMin('00:00', ini);
}
// Hoja "Horario": Empieza (un toque guarda y cierra) · Dura (marca la duración) · Otro día u hora… · Quitar hora.
function abrirHorario(id, { expandido = false, durInicial = null, nota = '', aHoy = false } = {}) {
  const h = horarioDe(id);
  if (!h) return;
  if (aHoy) h.fecha = null; // quedó de un día anterior: el horario que se elija es para hoy
  document.getElementById('hoja-horario')?.remove();
  const DURS = [15, 30, 45, 60];
  const durActual = h.ini && h.fin ? minEntre(h.ini, h.fin) : null;
  let dur = durInicial || durActual || 30;
  let durTocada = false;
  let camposTocados = false;
  const hoy = hoyISO();
  // Lo que está planificado para otro día busca el hueco en ese día; "Ahora" y "en 5′" son solo de hoy.
  const diaH = h.fecha && h.fecha > hoy ? h.fecha : hoy;
  if (diaH !== hoy) expandido = true;
  const conDias = h.tipo !== 'rutina';
  const diaTxt = (iso) => (iso ? Dia.enFrase(iso) : '');
  const actual = h.ini ? `ahora: <b>${h.tipo === 'rutina' ? (h.cambiada ? `${diaTxt(h.fecha)} (cambiada)` : 'todos los días') : diaTxt(h.fecha)} ${h.ini}${h.fin ? `–${h.fin}` : ''}</b>` : 'sin hora';
  const rBase = h.tipo === 'rutina' ? datos.tareas.find((x) => x.id === h.id) : null;
  const alcanceHtml = h.tipo === 'rutina' ? `<div class="hh-fila hh-alcance">
      <button type="button" class="hh-chip ${h.alcance === 'dia' ? 'on' : ''}" data-alcance="dia">Solo ${h.fecha === hoy ? 'hoy' : 'este día'}</button>
      <button type="button" class="hh-chip ${h.alcance === 'todos' ? 'on' : ''}" data-alcance="todos">Todos los días</button>
    </div>${h.cambiada ? `<button type="button" class="hh-quitar hh-volver" data-volver>↺ Volver a la de siempre${rBase?.hora ? ` (${rBase.hora}${rBase.horaFin ? `–${rBase.horaFin}` : ''})` : ''}</button>` : ''}` : '';
  const campo = (n, v, etq) => `<input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" autocomplete="off" class="campo-hora" name="${n}" value="${v || ''}" aria-label="${etq}" />`;
  const el = document.createElement('div');
  el.id = 'hoja-horario';
  el.className = 'hoja-fondo';
  el.innerHTML = `<form class="hoja hoja-horario" novalidate>
      <div class="hh-cab"><p class="hoja-titulo">Horario</p><span class="hh-actual">${actual}</span></div>
      <p class="hoja-de"></p>
      ${alcanceHtml}
      <p class="hh-etq">Empieza</p>
      <div class="hh-fila una">${(diaH === hoy ? [0, 5, 10, 15] : []).map((m) => `<button type="button" class="hh-chip go" data-en="${m}">${m ? `en ${m}′` : 'Ahora'}</button>`).join('')}<button type="button" class="hh-chip hueco" data-hueco>⤓ Hueco <small></small></button></div>
      <p class="hh-etq">Dura</p>
      <div class="hh-fila">${DURS.map((m) => `<button type="button" class="hh-chip" data-dur="${m}">${m < 60 ? `${m}′` : '1 h'}</button>`).join('')}</div>
      <div class="hh-mas" ${expandido ? '' : 'hidden'}>
        ${conDias ? `<div class="hh-fila">${Dia.chipsDia('hh-chip', { elegido: h.fecha || hoy, sinFecha: h.tipo === 'tarea' && !!h.fecha })}</div>` : ''}
        <div class="hoja-fila">Hora ${campo('ini', h.ini, 'Hora de inicio')} a ${campo('fin', h.fin, 'Hora de fin (opcional)')}<button type="submit" class="primario">Guardar</button></div>
      </div>
      <div class="hh-pie">
        <button type="button" class="hh-chip sec" data-mas ${expandido ? 'hidden' : ''}>📅 Otro día u hora…</button>
        ${h.tipo !== 'cita' && h.ini ? '<button type="button" class="hh-quitar" data-sinhora>Quitar hora</button>' : ''}
      </div>
    </form>`;
  el.querySelector('.hoja-de').textContent = h.titulo + (nota ? ` · ${nota}` : '');
  document.body.appendChild(el);
  const form = el.querySelector('form');
  const diaElegido = () => form.fecha?.value || h.fecha || hoy;
  const ahoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const pintarHueco = () => {
    const ini = proximoHueco(h, diaH, dur);
    const b = el.querySelector('[data-hueco]');
    b.querySelector('small').textContent = ini || '—';
    b.disabled = !ini;
  };
  const marcar = () => { el.querySelectorAll('[data-dur]').forEach((b) => b.classList.toggle('on', Number(b.dataset.dur) === dur)); pintarHueco(); };
  marcar();
  const guardar = (o) => { if (guardarHorario(h, o)) el.remove(); };
  const cerrar = () => {
    // Si solo se cambió la duración de un bloque que ya tenía hora, se guarda al cerrar.
    if (durTocada && h.ini && !camposTocados) { const fin = sumarMin(h.ini, dur); if (fin && fin !== h.fin) return guardar({ fecha: h.fecha, ini: h.ini, fin }); }
    el.remove();
  };
  const aplicar = () => { const ini = normHora(form.ini.value); if (ini) { const f = sumarMin(ini, dur); if (f) { form.fin.value = f; form.fin.classList.add('auto'); } } };
  form.ini.addEventListener('input', () => { camposTocados = true; if (/^\d{2}:\d{2}$/.test(form.ini.value)) aplicar(); });
  form.fin.addEventListener('input', () => { camposTocados = true; form.fin.classList.remove('auto'); });
  form.fecha?.addEventListener('change', () => {
    if (!form.fecha.value) return;
    Dia.marcarDia(el, form.fecha.value);
    if (!camposTocados && form.fecha.value) guardar({ fecha: form.fecha.value, ini: h.ini, fin: h.fin });
  });
  el.addEventListener('click', (e) => {
    if (e.target === el) return cerrar();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.alcance) { h.alcance = b.dataset.alcance; el.querySelectorAll('[data-alcance]').forEach((x) => x.classList.toggle('on', x === b)); return; }
    if ('volver' in b.dataset) { el.remove(); h.alcance = 'volver'; guardarHorario(h, { fecha: h.fecha, ini: null, fin: null }); return; }
    const diaR = h.tipo === 'rutina' ? h.fecha : diaH;
    if (b.dataset.en !== undefined) {
      const ini = Math.min(1439, ahoraMin() + Number(b.dataset.en));
      const iniTxt = sumarMin('00:00', ini);
      return guardar({ fecha: diaR, ini: iniTxt, fin: sumarMin(iniTxt, dur) });
    }
    if ('hueco' in b.dataset) {
      const ini = proximoHueco(h, diaH, dur);
      if (ini) guardar({ fecha: diaR, ini, fin: sumarMin(ini, dur) });
      return;
    }
    if (b.dataset.dur) { dur = Number(b.dataset.dur); durTocada = true; marcar(); if (normHora(form.ini.value) && camposTocados) aplicar(); return; }
    if ('mas' in b.dataset) { el.querySelector('.hh-mas').hidden = false; b.hidden = true; return; }
    if (b.dataset.dia) {
      if (form.fecha) form.fecha.value = b.dataset.dia;
      Dia.marcarDia(el, b.dataset.dia);
      // Sin horas escritas, el día guarda con un toque (a la misma hora); si se escribió una hora, se espera Guardar.
      if (!camposTocados) guardar({ fecha: b.dataset.dia, ini: h.ini, fin: h.fin });
      return;
    }
    if ('sinhora' in b.dataset) { el.remove(); guardarHorario(h, { fecha: h.fecha, ini: null, fin: null }); return; }
    if ('sinfecha' in b.dataset) { el.remove(); guardarHorario(h, { sinFecha: true }); }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const ini = normHora(form.ini.value) || null, fin = normHora(form.fin.value) || null;
    if (ini === h.ini && fin === h.fin && diaElegido() === h.fecha) return el.remove();
    guardar({ fecha: conDias ? diaElegido() : null, ini, fin });
  });
  if (expandido && !(h.ini && diaH !== hoy)) form.ini.focus();
}

// La cuenta regresiva de citas e informaciones se actualiza cada 30 segundos.
// Si algo pasó arriba de la línea de hora o entró en curso, se redibuja.
let firmaLinea = '';
const calcularFirma = () => { const l = listas(); return `${l.pasadas.map((t) => t.id).join(',')}|${l.atrasadas.map((t) => t.id).join(',')}|${l.pendientes.map((t) => `${t.id}:${t.hora ? A.estadoHora(t)?.estado : E.cuenta(t)?.estado || ''}`).join(',')}`; };
setInterval(() => {
  document.querySelectorAll('[data-hora-actual]').forEach((el) => { el.textContent = A.horaActual(); });
  const f = calcularFirma();
  const moverLinea = !!document.querySelector('.con-linea'); // la línea avanza dentro del bloque
  if ((f !== firmaLinea || moverLinea) && !arrastrando && !app.querySelector('.tarea.deslizada') && !document.getElementById('visor')) { firmaLinea = f; render(); }
}, 30_000);
setInterval(() => {
  document.querySelectorAll('[data-cuenta]').forEach((el) => {
    const t = datos.tareas.find((x) => x.id === el.dataset.cuenta);
    const c = t && E.cuenta(t);
    if (!c) return;
    el.className = `cuenta ${c.estado}`;
    el.textContent = compacto(c.corto);
    el.closest('.evento')?.classList.toggle('terminada', c.estado === 'termino');
    if (t.tipo === 'cita') el.closest('.evento')?.classList.toggle('cita-pronto', c.estado === 'pronto' || c.estado === 'ahora');
  });
}, 30_000);

// El timer en marcha se actualiza cada segundo sin redibujar todo.
const textoTimer = (id) => {
  const te = timer?.tareaId === id ? C.textoEtapa(timer) : null;
  return te ? te.texto : duracion(tiempoHoy(id));
};
setInterval(() => {
  if (!timer) return;
  document.querySelectorAll(`#app [data-tiempo="${timer.tareaId}"]`).forEach((el) => { el.textContent = textoTimer(timer.tareaId); });
  tiempoBarra();
  revisarAvisos();
}, 1000);
// El cronómetro compartido se consulta cada 20 segundos con la app a la vista.
setInterval(async () => {
  if (document.hidden || MODO_PRUEBA || !sync.conectado()) return;
  try { if (adoptarCrono(await sync.leerCrono())) render(); } catch { /* sin conexión */ }
}, 20_000);

// ---------- Sincronización ----------

let ocupado = false;
let otraVez = false;

// Trae lo que cambió en la nube, lo junta con lo de este teléfono y sube lo nuevo de acá.
async function sincronizar() {
  if (MODO_PRUEBA) { estado = 'ok'; return render(); }
  if (!CLIENT_ID || !sync.conectado()) { estado = 'conectar'; return render(); }
  if (ocupado) { otraVez = true; return; }
  ocupado = true;
  estado = 'cargando';
  render();
  try {
    const remoto = await sync.leer(); // solo lo que cambió desde la última vez
    adoptarCrono(remoto.crono);
    const tareas = sync.fusionar(remoto.tareas, datos.tareas);
    const sesiones = sync.fusionar(remoto.sesiones, datos.sesiones);
    const imagenes = sync.fusionar(datos.imagenes || [], remoto.imagenes).filter((m) => sync.idValido(m.driveId));
    datos = { tareas, sesiones, imagenes };
    guardarLocal();
    sync.confirmar(); // lo traído ya quedó guardado en el teléfono
    await sync.escribir({ tareas, sesiones, imagenes }); // sube solo lo que cambió acá (incluye imágenes agregadas o quitadas acá)
    estado = 'ok';
    ultima = Date.now();
  } catch (e) {
    if (e.message === 'sesion') estado = 'conectar';
    else { estado = 'error'; mensajeError = 'Sin conexión: se guardó en el teléfono'; }
  } finally {
    ocupado = false;
    render();
    if (otraVez) { otraVez = false; sincronizar(); }
  }
}

function tarea(id) {
  return datos.tareas.find((t) => t.id === id);
}

function cambiar(id, cambios) {
  datos.tareas = datos.tareas.map((t) => (t.id === id ? { ...t, ...A.conLugar(t, cambios), actualizada: Date.now() } : t));
}

// Guarda el tramo trabajado y, si se siguió después de la hora de fin, la deja fija en ese momento.
function guardarTramo(c, fin) {
  if (fin - c.inicio >= 5000) datos.sesiones = sync.fusionar(datos.sesiones, [C.sesionDe(c, fin, 'movil')]);
  const horaFin = C.finAlParar(c, tarea(c.tareaId), fin);
  if (horaFin) cambiar(c.tareaId, { horaFin });
}
// Arranca el cronómetro (o lo arranca "hacia atrás": empecé hace N minutos). Si había otro corriendo, se guarda su tramo.
// minutos: lo elegido en "¿Cuánto esta vez?" (con límite). La etapa termina ahí, en el fin del bloque o en el límite del día.
function iniciarTimer(id, inicio = Date.now(), { minutos = null } = {}) {
  const anterior = timer && timer.tareaId !== id ? tarea(timer.tareaId) : null;
  detenerTimer({ publicar: false });
  enPausa = null;
  const t = tarea(id); // después de detener: puede haber quedado con otra hora de fin
  // Retomar dentro de los 10′: sigue el mismo tramo y la pausa queda registrada (no cuenta como trabajado).
  const previo = inicio >= Date.now() - 1000 ? C.tramoParaSeguir(id, datos.sesiones) : null;
  if (previo) {
    datos.sesiones = sync.fusionar(datos.sesiones, [{ ...previo, borrada: true, actualizada: Date.now() }]);
    timer = { tareaId: id, inicio: previo.inicio, pausas: [...(previo.pausas || []), { inicio: previo.fin, fin: Date.now() }] };
  } else timer = { tareaId: id, inicio };
  Object.assign(timer, C.alEmpezar(t, datos.sesiones, { minutos, c: timer, previo }));
  publicarCrono(); render(); sincronizar();
  if (anterior) avisoMovil(`Pausé "${anterior.titulo}" y arranqué esta`, () => {}, 'OK');
}
// ▶: con límite (y sin bloque que marque la etapa) primero pregunta "¿Cuánto esta vez?".
function tocarPlay(id) {
  const t = tarea(id);
  if (t?.limite && !C.finBloque(t)) return abrirCuantoEstaVez(id);
  iniciarTimer(id);
}
// Pausar guarda el tramo y deja la tarea en la ventanita, para seguir desde ahí.
function pausarTimer() {
  if (!timer) return;
  enPausa = { tareaId: timer.tareaId, desde: Date.now(), sesion: C.idSesion(timer), horaFin: tarea(timer.tareaId)?.horaFin };
  detenerTimer();
  guardarLocal(); render(); sincronizar();
}
// Iniciado por error: se descarta lo que corre o lo recién pausado. Lo trabajado antes de retomar se conserva.
function descartarCrono() {
  const ahora = Date.now();
  const corria = timer, pausa = enPausa;
  const id = corria?.tareaId || pausa?.tareaId;
  if (!id) return;
  const sid = corria ? C.idSesion(corria) : pausa.sesion;
  const guardado = corria ? null : datos.sesiones.find((x) => x.id === sid && !x.borrada);
  const anterior = corria || guardado ? C.antesDeRetomar(corria || guardado, 'movil') : null;
  const poner = (s) => { datos.sesiones = sync.fusionar(datos.sesiones, [{ ...s, actualizada: Math.max(Date.now(), (datos.sesiones.find((x) => x.id === s.id)?.actualizada || 0) + 1) }]); };
  if (anterior) poner(anterior);
  else if (guardado) poner({ ...guardado, borrada: true });
  // Al pausar pudo quedar corrida la hora de fin: vuelve a la de antes.
  const corrida = !corria && pausa.horaFin && tarea(id)?.horaFin !== pausa.horaFin ? tarea(id).horaFin : null;
  if (corrida) cambiar(id, { horaFin: pausa.horaFin });
  timer = null; enPausa = null;
  document.getElementById('hoja-corte')?.remove();
  if (corria) publicarCrono();
  guardarYSubir();
  avisoMovil(anterior ? 'Descartado: queda lo de antes de retomarla' : 'Tiempo descartado', () => {
    if (corrida) cambiar(id, { horaFin: corrida });
    if (guardado) poner(guardado);
    else if (corria && timer) guardarTramo(corria, ahora); // ya corre otra cosa: vuelve como tramo guardado
    else if (corria) {
      if (anterior) poner({ ...anterior, borrada: true });
      timer = { ...corria };
      publicarCrono();
    }
    if (!timer) enPausa = pausa;
    guardarYSubir();
  });
}
function limiteTimer(tm) { return C.limiteOlvido(tm); }
function revisarTimer() {
  if (!timer || Date.now() <= limiteTimer(timer)) return;
  const fin = limiteTimer(timer);
  const id = timer.tareaId;
  guardarTramo(timer, fin);
  timer = null;
  publicarCrono(); render(); sincronizar();
  const hh = new Date(fin);
  avisoMovil(`El cronómetro de "${tarea(id)?.titulo || 'una tarea'}" se paró solo a las ${String(hh.getHours()).padStart(2, '0')}:${String(hh.getMinutes()).padStart(2, '0')}`, () => abrirFicha(id), 'Ajustar');
}
function detenerTimer({ publicar = true } = {}) {
  if (!timer) return;
  const fin = Date.now();
  guardarTramo(timer, fin);
  timer = null;
  document.getElementById('hoja-corte')?.remove();
  if (publicar) publicarCrono();
}
// Si cambia el horario de la tarea que se está cronometrando, la etapa se acomoda al nuevo fin del bloque (sin pasar el límite).
function reajustarEtapa(id) {
  if (!timer || timer.tareaId !== id) return;
  const cambios = C.reajustar(timer, tarea(id), datos.sesiones);
  if (cambios) { Object.assign(timer, cambios); publicarCrono(); }
}

// ---------- Límites: "¿Cuánto esta vez?" y aviso de corte ----------
function abrirCuantoEstaVez(id) {
  const t = tarea(id);
  if (!t) return;
  document.getElementById('hoja-cuanto')?.remove();
  const queda = C.quedaHoy(t, datos.sesiones);
  const hecho = Math.round(C.trabajadoHoy(id, datos.sesiones, null));
  const { chips } = C.opcionesEtapa(queda);
  const el = document.createElement('div');
  el.id = 'hoja-cuanto';
  el.className = 'hoja-fondo';
  el.innerHTML = `<div class="hoja hoja-cuanto" role="dialog" aria-label="¿Cuánto esta vez?">
      <p class="hoja-titulo">¿Cuánto esta vez?</p>
      <p class="hoja-de"></p>
      <p class="hh-etq">Hoy: ${A.minCorto(hecho)} de ${A.minCorto(t.limite)} · ${queda ? `quedan ${A.minCorto(queda)}` : 'ya usaste el límite'}</p>
      ${queda ? `<div class="hh-fila">${chips.map((m) => `<button type="button" class="hh-chip go" data-min="${m}">${A.minCorto(m)}</button>`).join('')}<button type="button" class="hh-chip go on" data-min="${queda}">Todo lo que queda · ${A.minCorto(queda)}</button></div>`
        : `<p class="hoja-ayuda">Ya trabajaste ${A.minCorto(hecho)} hoy en esta tarea.</p><div class="hh-fila"><button type="button" class="hh-chip go" data-min="10" data-igual>Empezar igual · 10′</button></div>`}
      <div class="hoja-pie"><button type="button" data-cerrar>Cancelar</button>${queda ? `<button type="button" class="primario" data-min="${queda}">Empezar</button>` : ''}</div>
    </div>`;
  el.querySelector('.hoja-de').textContent = t.titulo;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) return el.remove();
    const b = e.target.closest('[data-min]');
    if (!b) return;
    el.remove();
    if ('igual' in b.dataset) { iniciarTimer(id); timer.etapaFin = Date.now() + 10 * 60000; publicarCrono(); render(); return; }
    iniciarTimer(id, Date.now(), { minutos: Number(b.dataset.min) });
  });
}
function revisarAvisos() {
  const a = C.avisoPendiente(timer);
  if (!a) return revisarPisados();
  const t = tarea(timer.tareaId);
  if (a === 'hora') {
    Object.assign(timer, C.llegoHora(timer, t, datos.sesiones)); publicarCrono();
    navigator.vibrate?.([300, 150, 300, 150, 300]);
    render();
    return abrirPararOSeguir();
  }
  if (a === 'aviso5') {
    timer.aviso5 = true; publicarCrono();
    navigator.vibrate?.(200);
    avisoMovil(`Quedan 5′ de "${t?.titulo || 'la tarea'}"`, () => {}, 'OK');
    return;
  }
  timer.avisoFin = true; timer.aviso5 = true; publicarCrono();
  navigator.vibrate?.([300, 150, 300, 150, 300]);
  abrirCorte();
}
// Lo que está por pisar el cronómetro. Cada advertencia sale una vez por arranque en este celular.
const pisadosAhora = () => (timer ? V.pisados(datos.tareas, avisos, { id: timer.tareaId, inicio: timer.inicio, fin: timer.finHora, sigue: C.sigue(timer) }) : []);
const clavePisado = (x) => `${timer.inicio}|${x.clave}|${x.etapa}`;
const vistos = () => leerLocal('hoy-pisados', []);
function revisarPisados() {
  if (document.hidden || document.getElementById('hoja-corte')?.dataset.tipo === 'limite') return;
  const ya = vistos();
  if (!pisadosAhora().some((x) => !ya.includes(clavePisado(x)))) return;
  navigator.vibrate?.([200, 100, 200]);
  abrirPararOSeguir();
}
// Llegó la hora de fin, o empieza otra cosa: Parar o Seguir. Si no se elige, se sigue.
function abrirPararOSeguir() {
  if (!timer) return;
  const id = timer.tareaId, t = tarea(id), xs = pisadosAhora();
  const ya = vistos();
  const porHora = C.sigue(timer) && !timer.siguio;
  if (!porHora && !xs.length) return;
  localStorage.setItem('hoy-pisados', JSON.stringify([...ya, ...xs.map(clavePisado)].slice(-60)));
  document.getElementById('hoja-corte')?.remove();
  const linea = (x) => `${V.textoPisado(x)} (${x.hora})`;
  const el = document.createElement('div');
  el.id = 'hoja-corte';
  el.className = 'hoja-fondo';
  el.dataset.tipo = 'hora';
  el.innerHTML = `<div class="hoja hoja-corte" role="alertdialog" aria-label="Parar o seguir">
      <p class="hoja-titulo">${porHora ? '⏰ Llegó la hora de fin' : `⚠ ${esc(linea(xs[0]))}`}</p>
      <p class="hoja-de"></p>
      <p class="hh-etq">Hoy: ${A.minCorto(Math.round(C.trabajadoHoy(id, datos.sesiones, timer)))}</p>
      ${xs.slice(porHora ? 0 : 1).map((x) => `<p class="corte-pisa">⚠ ${esc(linea(x))}</p>`).join('')}
      <div class="corte-dos"><button type="button" data-parar>■ Parar</button><button type="button" class="primario" data-seguir>▶ Seguir</button></div>
      <p class="hoja-ayuda">${t?.horaFin && t.compromiso === hoyISO() ? 'Si seguís, la hora de fin se corre sola.' : 'Si seguís, el cronómetro no se detiene.'}</p>
    </div>`;
  el.querySelector('.hoja-de').textContent = porHora ? t?.titulo || '' : `Estás con ${t?.titulo || 'una tarea'}`;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => {
    const parar = e.target.closest('[data-parar]');
    if (!parar && e.target !== el && !e.target.closest('[data-seguir]')) return;
    el.remove();
    if (!timer || timer.tareaId !== id) return;
    if (parar) { detenerTimer(); guardarLocal(); render(); sincronizar(); return avisoMovil('Tiempo registrado', () => {}, 'OK'); }
    if (C.sigue(timer) && !timer.siguio) { timer.siguio = true; publicarCrono(); }
  });
}
// Un aviso del servidor sobre el cronómetro: al tocarlo se abre la pregunta. Con la app a la vista no hace falta la notificación.
async function traerCrono() { try { if (adoptarCrono(await sync.leerCrono())) render(); } catch { /* sin conexión */ } }
navigator.serviceWorker?.addEventListener('message', async ({ data: m }) => {
  if (!m?.corte) return;
  await traerCrono();
  if (m.tocado) return abrirPararOSeguir();
  revisarAvisos();
  if (!timer || (m.clave && !vistos().some((k) => k.includes(`|${m.clave}|`)))) notificar(m.titulo, m.cuerpo, m.tag).catch(() => {});
});
function abrirCorte() {
  if (!timer) return;
  const id = timer.tareaId;
  const t = tarea(id);
  document.getElementById('hoja-corte')?.remove();
  const hecho = Math.round(C.trabajadoHoy(id, datos.sesiones, timer));
  const sigue = C.queSigue(listas().pendientes, id);
  const prorroga = C.puedeProrroga(t);
  const el = document.createElement('div');
  el.id = 'hoja-corte';
  el.className = 'hoja-fondo';
  el.dataset.tipo = 'limite';
  el.innerHTML = `<div class="hoja hoja-corte" role="alertdialog" aria-label="Se terminó el tiempo">
      <p class="hoja-titulo">⏰ Se terminó el tiempo</p>
      <p class="hoja-de"></p>
      <p class="hh-etq">Hoy: ${A.minCorto(hecho)}${t?.limite ? ` de ${A.minCorto(t.limite)}` : ''}</p>
      <button type="button" class="primario grande" data-parar>■ Parar</button>
      ${prorroga ? '<button type="button" class="hh-hueco" data-prorroga><span>+10′ y cierro</span><small>una sola vez por día</small></button>' : ''}
      ${sigue ? `<button type="button" class="hh-hueco" data-sigue="${sigue.id}"><span>▶ Seguir con ${esc(sigue.titulo)}</span><small>${sigue.hora ? `tenía hora ${sigue.hora}` : 'lo próximo de hoy'}</small></button>` : ''}
      <button type="button" class="hh-quitar" data-seguir>Seguir igual</button>
    </div>`;
  el.querySelector('.hoja-de').textContent = t?.titulo || '';
  document.body.appendChild(el);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('parar' in b.dataset) { detenerTimer(); guardarLocal(); render(); sincronizar(); return abrirCuandoSigues(id); }
    if ('prorroga' in b.dataset) {
      el.remove();
      Object.assign(timer, { etapaFin: Math.max(Date.now(), timer.etapaFin) + 10 * 60000, avisoFin: false, aviso5: true });
      cambiar(id, { prorroga: C.hoy() });
      publicarCrono(); render(); sincronizar();
      return avisoMovil('10′ más y cerrás', () => {}, 'OK');
    }
    if (b.dataset.sigue) { detenerTimer(); guardarLocal(); sincronizar(); return tocarPlay(b.dataset.sigue); }
    if ('seguir' in b.dataset) { el.remove(); timer.seguir = true; publicarCrono(); render(); }
  });
}
function abrirCuandoSigues(id) {
  const t = tarea(id);
  if (!t || t.estado === 'completada') return;
  document.getElementById('hoja-corte')?.remove();
  const el = document.createElement('div');
  el.id = 'hoja-corte';
  el.className = 'hoja-fondo';
  el.innerHTML = `<div class="hoja hoja-corte" role="dialog" aria-label="¿Cuándo seguís?">
      <p class="hoja-titulo">¿Cuándo seguís?</p>
      <p class="hoja-de"></p>
      <div class="hh-fila"><button type="button" class="hh-chip go" data-luego>Más tarde hoy</button><button type="button" class="hh-chip go" data-manana>Mañana</button><button type="button" class="hh-chip" data-cerrar>Así está</button></div>
    </div>`;
  el.querySelector('.hoja-de').textContent = t.titulo;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) return el.remove();
    if (e.target.closest('[data-luego]')) { el.remove(); return abrirHorario(id); }
    if (e.target.closest('[data-manana]')) { el.remove(); cambiar(id, { compromiso: mananaISO(), hora: null, horaFin: null }); guardarLocal(); render(); sincronizar(); avisoMovil('Sigue mañana', () => {}, 'OK'); }
  });
}

// ---------- Notas y listas ----------
const apiListas = {
  tareas: () => datos.tareas,
  hoy: hoyISO,
  guardar: (cambios, { aviso }) => {
    const previos = new Map(cambios.map((c) => [c.id, tarea(c.id)]));
    cambios.forEach(({ id, ...c }) => cambiar(id, c));
    guardarYSubir();
    if (aviso) avisoMovil(aviso, () => { datos.tareas = datos.tareas.map((t) => (previos.has(t.id) ? { ...previos.get(t.id), actualizada: Date.now() } : t)); guardarYSubir(); });
  },
  crear: (registro) => { datos.tareas = [...datos.tareas, registro]; guardarYSubir(); },
  borrar: (l) => {
    cambiar(l.id, P.alDescartar(l));
    guardarYSubir();
    avisoMovil(`Lista borrada: ${l.titulo}`, () => { cambiar(l.id, { estado: 'lista', estadoPrevio: undefined, descartadaA: undefined }); guardarYSubir(); });
  },
};
const seccionListas = Ls.crearSeccion(apiListas);
const etiquetaListas = (t) => Ls.etiqueta(t, datos.tareas, hoyISO());
// Las notas de una tarea, con su lista. Al tildar el último ítem se ofrece completar la tarea (o la rutina de hoy).
// Se ofrece completar cuando no queda nada sin tildar, ni en las notas ni en las listas: cada una revisa lo suyo y acá se mira lo de las listas.
function notasDe(caja, id, { alTerminar, cajaListas = null, soloTildar = false, ...opciones }) {
  const hoyDe = () => (tarea(id)?.estado === 'rutina' ? A.ocurrencias(datos.tareas, hoyISO()).find((o) => o.id === `r:${id}:${hoyISO()}` && !o.hecha && !o.grupo) : null);
  const puedeCompletar = () => { const t = tarea(id); return !!t && !Ls.quedaEnListas(t, datos.tareas, hoyISO()) && (!!hoyDe() || (t.estado === 'activa' && !E.esEvento(t) && !t.objetivo)); };
  const alCompletar = () => { const o = hoyDe(); alTerminar(); if (o) acciones.tildarRutina({ id, dia: hoyISO() }); else acciones.tildar({ id }); };
  const notas = caja && N.montarNotas(caja, {
    leerNotas: () => tarea(id)?.notas || '',
    escribir: (texto) => { cambiar(id, { notas: texto }); guardarYSubir(); },
    puedeCompletar,
    alCompletar,
    ...opciones,
  });
  const listas = cajaListas && Ls.montarEnTarea(cajaListas, id, apiListas, { soloTildar, puedeCompletar, alCompletar });
  return { refrescar: () => { notas?.refrescar(); listas?.refrescar(); }, cerrar: () => notas?.cerrar() };
}
// Desde la pastilla de la fila: tocar un ítem lo tilda. Para cambiar los textos, "Editar" abre la ficha.
function verNotas(id) {
  const t = tarea(id);
  if (!t) return;
  document.getElementById('hoja-notas')?.remove();
  const n = fotos(id).length;
  const el = document.createElement('div');
  el.id = 'hoja-notas';
  el.className = 'hoja-fondo';
  el.innerHTML = `<div class="hoja">
      <p class="hoja-titulo"></p>
      ${t.notas?.trim() || !Ls.tiene(t) ? '<div class="hoja-lista"></div>' : ''}
      ${Ls.tiene(t) ? '<div class="ls-cel"><div class="fi-listas"></div></div>' : ''}
      <div class="hoja-pie">${n ? `<button type="button" data-ver>Ver ${n} imagen${n === 1 ? '' : 'es'}</button>` : ''}<button type="button" data-editar>Editar</button><button type="button" class="primario" data-cerrar>Cerrar</button></div>
    </div>`;
  el.querySelector('.hoja-titulo').textContent = t.titulo;
  document.body.appendChild(el);
  const cerrar = () => { el._notas.cerrar(); el.remove(); };
  el._notas = notasDe(el.querySelector('.hoja-lista'), id, { tocar: true, alTerminar: cerrar, cajaListas: el.querySelector('.fi-listas'), soloTildar: true });
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) cerrar();
    if (e.target.closest('[data-editar]')) { cerrar(); abrirFicha(id); }
    if (e.target.closest('[data-ver]')) { cerrar(); abrirVisor(id); }
  });
}

// ---------- Agregar (botón +) ----------
// Tarea para hoy (en Tareas sueltas), cita o información de hoy. Con sugerencia de frecuentes.
const normal = (x) => (x || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
function agregarMovil(nuevos, cambios = []) {
  const antes = datos.tareas;
  const ahora = Date.now();
  const porCambio = new Map(cambios.map((c) => [c.id, c]));
  datos.tareas = [...datos.tareas.map((t) => (porCambio.has(t.id) ? { ...t, ...porCambio.get(t.id), actualizada: ahora } : t)), ...nuevos.map((n) => ({ creada: ahora, actualizada: ahora, completada: null, notas: '', ...n }))];
  guardarLocal(); render(); sincronizar();
  avisoMovil('Agregada', () => {
    const ids = new Set(nuevos.map((n) => n.id));
    // Deshacer: la nueva queda descartada (así también se borra en la compu al sincronizar) y los cambios vuelven atrás.
    const previo = new Map(antes.map((t) => [t.id, t]));
    datos.tareas = datos.tareas.map((t) => (ids.has(t.id) ? { ...t, ...P.alDescartar(t, Date.now(), { anulada: true }), actualizada: Date.now() } : porCambio.has(t.id) ? { ...previo.get(t.id), actualizada: Date.now() } : t));
    guardarLocal(); render(); sincronizar();
  });
}
function abrirAgregar(inicial = 'tarea') {
  document.getElementById('hoja-agregar')?.remove();
  let tipo = 'tarea';
  const hoy = diaActual(); // el día que se está mirando
  const el = document.createElement('div');
  el.id = 'hoja-agregar';
  el.className = 'hoja-fondo';
  el.innerHTML = `<form class="hoja">
      <p class="hoja-titulo">Agregar para ${Dia.enFrase(hoy)}</p>
      <div class="chips-agregar">${[['tarea', 'Tarea'], ['cita', 'Cita'], ['info', 'Información']].map(([v, t]) => `<button type="button" class="chip-ag ${v === 'tarea' ? 'on' : ''}" data-tipo="${v}">${t}</button>`).join('')}</div>
      <input name="titulo" class="hoja-input" placeholder="¿Qué hay que hacer?" autocomplete="off" enterkeyhint="done" />
      <p class="pista-sios" hidden></p>
      <div class="sug-frec-movil"></div>
      <div class="hoja-fila horas-ag" hidden>Hora <input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" autocomplete="off" class="campo-hora" name="ini" aria-label="Hora de inicio" /> a <input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" autocomplete="off" class="campo-hora" name="fin" aria-label="Hora de fin (opcional)" /></div>
      <div class="hoja-pie"><button type="button" data-cerrar>Cancelar</button><button type="submit" class="primario">Agregar</button></div>
    </form>`;
  document.body.appendChild(el);
  const form = el.querySelector('form');
  const sug = el.querySelector('.sug-frec-movil');
  const cerrar = () => el.remove();
  // Tocar afuera o hacer "atrás" con algo escrito pregunta antes de perderlo.
  const salir = () => (form.titulo.value.trim() ? confirmarMovil({ titulo: '¿Descartar lo que escribiste?', texto: form.titulo.value.trim(), boton: 'Descartar' }, cerrar) : cerrar());
  const frecuentes = () => datos.tareas.filter((t) => t.estado === 'frecuente').sort((a, b) => (b.usos || 0) - (a.usos || 0));
  const nombreObj = (id) => { const o = datos.tareas.find((x) => x.id === id); return !o || o.sistema ? 'Sin ámbito' : o.titulo; };
  // "SIOS" al principio o al final: la tarea entra destacada (solo en tareas de hoy).
  const pista = () => {
    const el2 = el.querySelector('.pista-sios');
    el2.textContent = tipo === 'tarea' && hoy === hoyISO() ? SS.pista(form.titulo.value, datos.tareas, hoy) : '';
    el2.hidden = !el2.textContent;
  };
  const elegirTipo = (v) => {
    tipo = v;
    el.querySelectorAll('.chip-ag').forEach((c) => c.classList.toggle('on', c.dataset.tipo === v));
    el.querySelector('.horas-ag').hidden = tipo === 'tarea';
    form.titulo.placeholder = tipo === 'tarea' ? '¿Qué hay que hacer?' : tipo === 'cita' ? 'Nueva cita (por ejemplo, Dentista)' : 'Nueva información (por ejemplo, Boca – River)';
    sug.innerHTML = '';
    pista();
    form.titulo.focus();
  };
  form.titulo.addEventListener('input', () => {
    pista();
    const q = normal(form.titulo.value);
    sug.innerHTML = '';
    if (tipo !== 'tarea' || q.length < 2) return;
    const fs = frecuentes().filter((f) => normal(f.titulo).includes(q)).sort((a, b) => normal(b.titulo).startsWith(q) - normal(a.titulo).startsWith(q)).slice(0, 3);
    sug.innerHTML = fs.map((f) => `<button type="button" class="sf-movil" data-frec="${f.id}"><span>★</span><b>${esc(f.titulo)}</b><small>${esc(nombreObj(f.padreId))}</small></button>`).join('');
  });
  el.addEventListener('click', (e) => {
    if (e.target === el) return salir();
    if (e.target.closest('[data-cerrar]')) return cerrar();
    const ch = e.target.closest('[data-tipo]');
    if (ch) return elegirTipo(ch.dataset.tipo);
    const fb = e.target.closest('[data-frec]');
    if (fb) {
      const f = datos.tareas.find((x) => x.id === fb.dataset.frec);
      const destino = datos.tareas.find((x) => x.id === f.padreId && x.estado === 'activa') ? f.padreId : 'sueltas';
      cerrar();
      agregarMovil([{ id: nuevoId(), titulo: f.titulo, estado: 'activa', padreId: destino, origen: f.id, compromiso: hoy }], [{ id: f.id, usos: (f.usos || 0) + 1 }]);
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const titulo = form.titulo.value.trim();
    if (!titulo) return form.titulo.focus();
    if (tipo === 'tarea') {
      const s = hoy === hoyISO() ? SS.conSios(titulo) : { titulo }, id = nuevoId();
      cerrar();
      agregarMovil([{ id, titulo: s.titulo, estado: 'activa', padreId: 'sueltas', compromiso: hoy }]);
      if (s.marca) aplicarSiosi(SS.alMarcar(datos.tareas, tarea(id), SS.lugarLibre(datos.tareas, hoy), hoy)); // Deshacer saca la marca, no la tarea
      return;
    }
    const ini = normHora(form.ini.value) || null, fin = normHora(form.fin.value) || null;
    if (tipo === 'cita' && !ini) { form.ini.focus(); form.ini.classList.add('invalida'); return; }
    if (ini && fin && fin <= ini) { form.fin.focus(); form.fin.classList.add('invalida'); return; }
    cerrar();
    agregarMovil([{ id: nuevoId(), titulo, tipo, estado: 'activa', padreId: null, fecha: hoy, inicio: ini, fin: ini ? fin : null }]);
  });
  // Enter en el título de una cita o información pasa a la hora en vez de guardar sin hora.
  form.titulo.addEventListener('keydown', (e) => { if (e.key === 'Enter' && tipo !== 'tarea' && !form.ini.value) { e.preventDefault(); form.ini.focus(); } });
  elegirTipo(inicial);
}

// ---------- Deslizar y mantener apretada una fila ----------
// A la izquierda (tareas, citas e informaciones; no rutinas): botón "Eliminar" detrás de la fila; con Deshacer.
// A la derecha (tareas sin hacer, mirando hoy): pasa a mañana con la misma hora; con Deshacer.
// Apretada y soltada sin moverla (tareas): cuadro de horario.
let deslizando = null;
let dedo = null; // el dedo está sobre una fila: { redibujar } si mientras tanto hubo que redibujar
let manten = null; // { id, x, y, lista }: "lista" cuando ya se mantuvo lo suficiente
const QUIETO = 12; // hasta acá el dedo no se movió
const filaTarea = (li) => { const t = li && datos.tareas.find((x) => x.id === li.dataset.id); return t && t.estado === 'activa' && !E.esEvento(t) && !li.closest('.pasadas') ? t : null; };
function pasarAManana(id) {
  const antes = tarea(id);
  if (!antes) return;
  if (timer?.tareaId === id) detenerTimer();
  cambiar(id, { compromiso: mananaISO(), siosi: null });
  guardarYSubir();
  avisoMovil(`Pasada para mañana${antes.hora ? `, ${antes.hora}` : ''}`, () => {
    datos.tareas = datos.tareas.map((t) => (t.id === id ? { ...antes, actualizada: Date.now() } : t));
    guardarYSubir();
  });
}
function cerrarDeslizado() {
  app.querySelectorAll('.tarea.deslizada').forEach((li) => { li.classList.remove('deslizada'); li.style.transform = ''; });
  document.getElementById('fondo-borrar')?.remove();
}
function eliminarMovil(id) {
  const antes = datos.tareas.find((x) => x.id === id);
  if (!antes) return;
  const reemplazar = (obj) => { datos.tareas = datos.tareas.map((x) => (x.id === id ? { ...obj, actualizada: Date.now() } : x)); guardarLocal(); render(); sincronizar(); };
  cerrarDeslizado();
  if (timer?.tareaId === id) detenerTimer();
  reemplazar({ ...antes, ...P.alDescartar(antes) });
  avisoMovil(`Eliminada: ${antes.titulo}`, () => reemplazar(antes));
}
app.addEventListener('pointerdown', (e) => {
  const li = e.target.closest('.lista.pendientes > .tarea, .lista.atrasadas > .tarea, .lista.pasadas > .tarea:not(.avance)');
  if (!document.getElementById('fondo-borrar')?.contains(e.target)) { if (!li?.classList.contains('deslizada')) cerrarDeslizado(); }
  if (!li || arrastrando || e.target.closest('.asa, button, input') || (li.dataset.id || '').startsWith('r:')) return;
  dedo = {};
  const t = filaTarea(li);
  deslizando = { li, x: e.clientX, y: e.clientY, dx: 0, activo: false, abierta: li.classList.contains('deslizada'), manana: !!t && diaActual() === hoyISO() };
  clearTimeout(manten?.espera);
  manten = t && !deslizando.abierta ? { id: t.id, x: e.clientX, y: e.clientY } : null;
  if (manten) manten.espera = setTimeout(() => { if (manten) { manten.lista = true; navigator.vibrate?.(15); } }, 350);
});
const soltarMantenida = (e) => {
  const m = manten;
  manten = null;
  clearTimeout(m?.espera);
  if (!m?.lista || e.type !== 'pointerup' || Math.hypot(e.clientX - m.x, e.clientY - m.y) > QUIETO) return;
  soltadoReciente = Date.now();
  setTimeout(() => abrirHorario(m.id), 60); // después de que la lista termine de soltarla
};
document.addEventListener('pointerup', soltarMantenida);
document.addEventListener('pointercancel', soltarMantenida);
const levantarDedo = () => {
  const d = dedo;
  dedo = null;
  if (d?.redibujar) setTimeout(render, 120); // después del toque, para no sacarle la fila de abajo
};
document.addEventListener('pointermove', (e) => {
  if (manten && !manten.lista && Math.hypot(e.clientX - manten.x, e.clientY - manten.y) > QUIETO) { clearTimeout(manten.espera); manten = null; }
  if (!deslizando) return;
  const dx = e.clientX - deslizando.x, dy = e.clientY - deslizando.y;
  if (!deslizando.activo) {
    if (Math.abs(dy) > 10) { deslizando = null; return; }
    if (deslizando.abierta && dx > 12) { deslizando = null; return cerrarDeslizado(); } // con "Eliminar" a la vista, volver solo la cierra
    if (dx > -12 && !(dx > 12 && deslizando.manana)) return;
    deslizando.activo = true;
    deslizando.derecha = dx > 0;
    deslizando.ancho = deslizando.li.getBoundingClientRect().width;
    clearTimeout(manten?.espera);
    manten = null;
  }
  const { derecha, ancho } = deslizando;
  deslizando.dx = derecha ? Math.max(0, Math.min(ancho * 0.6, dx)) : Math.max(-110, Math.min(0, dx));
  deslizando.li.style.transition = 'none';
  deslizando.li.style.transform = `translateX(${deslizando.dx}px)`;
  if (!document.getElementById('fondo-borrar')) {
    const li = deslizando.li;
    const f = document.createElement('div');
    f.id = 'fondo-borrar';
    f.className = derecha ? 'fondo-borrar fondo-manana' : 'fondo-borrar';
    f.style.top = `${li.offsetTop}px`; f.style.height = `${li.offsetHeight}px`;
    f.innerHTML = derecha ? '<span>Mañana</span>' : '<button type="button" data-borrar>Eliminar</button>';
    if (!derecha) f.querySelector('button').onclick = () => eliminarMovil(li.dataset.id);
    li.parentElement.appendChild(f);
  }
  if (derecha) {
    const f = document.getElementById('fondo-borrar'), llega = deslizando.dx > ancho / 3;
    if (llega && !f.classList.contains('llega')) navigator.vibrate?.(10);
    f.classList.toggle('llega', llega);
  }
});
const soltarDeslizado = (e) => {
  levantarDedo();
  if (!deslizando) return;
  const { li, dx, activo, derecha, ancho } = deslizando;
  deslizando = null;
  if (!activo) return;
  li.style.transition = '';
  if (derecha && dx > ancho / 3 && e.type === 'pointerup') { cerrarDeslizado(); li.style.transform = ''; pasarAManana(li.dataset.id); }
  else if (dx < -60) { li.classList.add('deslizada'); li.style.transform = 'translateX(-96px)'; }
  else { li.classList.add('volviendo'); li.style.transform = ''; cerrarDeslizado(); setTimeout(() => li.classList.remove('volviendo'), 250); }
};
document.addEventListener('pointerup', soltarDeslizado);
document.addEventListener('pointercancel', soltarDeslizado);

// Aviso breve con un botón (por ejemplo, Deshacer). Vive fuera de la app para que no lo borre el redibujado.
function avisoMovil(texto, accion, etiqueta = 'Deshacer') {
  let el = document.getElementById('aviso-movil');
  if (!el) { el = document.createElement('div'); el.id = 'aviso-movil'; el.className = 'aviso-movil'; document.body.appendChild(el); }
  el.innerHTML = '<span></span><button type="button"></button>';
  el.querySelector('span').textContent = texto;
  el.querySelector('button').textContent = etiqueta;
  el.querySelector('button').onclick = () => { el.classList.remove('visible'); accion(); };
  el.classList.add('visible');
  clearTimeout(avisoMovil.t);
  avisoMovil.t = setTimeout(() => el.classList.remove('visible'), 6000);
}

// ---------- Calendario del teléfono ----------
// Campos de fecha puestos sobre un botón: "Otro día" y la franja de días. Mientras el calendario está abierto no se redibuja,
// porque se cerraría sin tomar la fecha. Además del aviso del navegador se mira el valor, por si ese aviso no llega.
let eligeFecha = null; // { el, antes, desde, reloj }
const alElegirFecha = {
  vieja: (el) => moverViejas([el.dataset.id], el.value),
  dia: (el) => acciones.irDia({ v: el.value }),
};
function soltarFecha(redibujar = true) {
  if (!eligeFecha) return;
  clearInterval(eligeFecha.reloj);
  eligeFecha = null;
  if (redibujar) render();
}
function revisarFecha() {
  if (!eligeFecha) return;
  const { el, antes, desde } = eligeFecha;
  if (el.value && el.value !== antes) { soltarFecha(false); alElegirFecha[el.dataset.elige](el); } else if (Date.now() - desde > 120_000) soltarFecha();
}
function empezarFecha(el) {
  if (eligeFecha?.el === el) return;
  soltarFecha(false);
  eligeFecha = { el, antes: el.defaultValue, desde: Date.now(), reloj: setInterval(revisarFecha, 400) };
}
app.addEventListener('click', (e) => { if (e.target.matches('[data-elige]')) empezarFecha(e.target); });
for (const ev of ['input', 'change']) app.addEventListener(ev, (e) => { if (e.target.matches('[data-elige]')) { empezarFecha(e.target); revisarFecha(); } });
document.addEventListener('pointerdown', (e) => { if (eligeFecha && e.target !== eligeFecha.el) { soltarFecha(false); setTimeout(render, 300); } }, true);

const acciones = {
  conectar: async () => {
    try {
      await sync.conectar(); // va a GitHub; al volver, la sesión queda abierta
    } catch {
      estado = 'conectar';
      render();
    }
  },
  refrescar: () => sincronizar(),
  listas: () => { listasSimple = !listasSimple; render(); scrollTo(0, 0); },
  pestana: ({ p }) => {
    pestana = p;
    rutinas.salir(); // tocar Rutinas lleva siempre a la lista
    diaVisto = null; // tocar Hoy, o volver desde otra pestaña, lleva siempre a hoy
    try { localStorage.setItem('pestanaMovil', p); } catch {}
    cerrarDeslizado();
    render();
    scrollTo(0, 0);
  },
  diagnostico: () => { const d = diagnostico(); avisoMovil(`Cuenta: ${sync.usuario() || 'sin sesión'} · ${datos.tareas.length} registros · ancho ${d.ancho}${d.zoom !== '1' ? ` · zoom ${d.zoom}` : ''}${d.instalada ? ' · app' : ''}`, () => {}, 'OK'); },
  cambiarVista: () => {
    avanzada = !avanzada;
    diaVisto = null;
    try { localStorage.setItem('vistaMovil', avanzada ? 'avanzada' : 'simple'); } catch {}
    render();
    avisoMovil(avanzada ? 'Vista avanzada · tocá una tarea' : 'Vista simple', () => acciones.cambiarVista(), 'Volver');
  },
  agregar: () => abrirAgregar(),
  verHuecos: () => { verHuecos = !verHuecos; try { localStorage.setItem('verHuecos', verHuecos ? '1' : '0'); } catch {} render(); },
  // Orden rápido: lo que tiene hora arriba por hora de inicio; el resto queda como estaba. Con "Deshacer".
  siosiOtra: ({ id, v }) => {
    const t = tarea(id), hoy = hoyISO();
    if (!t) return;
    aplicarSiosi(v === 'si' ? SS.alMarcar(datos.tareas, t, SS.lugares(datos.tareas, hoy).uno ? 'dos' : 'uno', hoy) : { ...SS.alQuitar(t), texto: 'Queda en "Sin hacer"' });
  },
  verViejas: () => { verViejas = !verViejas; render(); },
  viejaHora: ({ id }) => abrirHorario(id, { aHoy: true }),
  viejaA: ({ id, v }) => moverViejas([id], v || null),
  irDia: ({ v }) => {
    diaVisto = v && v !== hoyISO() ? v : null;
    if (!diaVisto) ubicarEnLinea = true; // de vuelta en hoy, con la línea de la hora a la vista
    cerrarDeslizado();
    render();
    if (diaVisto) scrollTo(0, 0);
  },
  saltearRutina: ({ id, dia }) => {
    const r = tarea(id);
    if (!r) return;
    const previo = (r.registro || {})[dia];
    const poner = (v) => { const registro = { ...(tarea(id).registro || {}) }; if (v == null) delete registro[dia]; else registro[dia] = v; cambiar(id, { registro }); };
    poner('salteada');
    // Paso de un grupo con el cronómetro corriendo: sigue con el próximo, como al tildarlo.
    if (timer?.tareaId === id && dia === hoyISO()) {
      const o = A.ocurrencias(datos.tareas, dia).find((x) => x.grupo && x.pasos.some((p) => p.id === id));
      if (o?.actual) iniciarTimer(o.actual.id); else detenerTimer();
    }
    guardarYSubir();
    avisoMovil(`Salteada ${Dia.enFrase(dia)}: ${r.titulo}`, () => { poner(previo); guardarYSubir(); });
  },
  viejaEliminar: ({ id }) => eliminarMovil(id),
  // Se hizo ese día y no se marcó: queda como hecha en su día, no hoy.
  viejaHecha: ({ id }) => {
    const t = tarea(id);
    if (!t) return;
    if (timer?.tareaId === id) detenerTimer();
    aplicarSiosi({ cambios: [{ id, estado: 'completada', completada: Dia.cuandoEra(t) }], texto: `Completada ${Dia.diaPasado(t.compromiso)}: ${t.titulo}` });
  },
  tema: () => abrirTema(),
  viejasTodas: ({ v }) => moverViejas(listas().viejas.map((t) => t.id), v ? hoyISO() : null),
  verImagenes: ({ id }) => abrirVisor(id),
  verNotas: ({ id }) => verNotas(id),
  horario: ({ id }) => abrirHorario(id),
  enCurso: ({ id }) => abrirEnCurso(id),
  moverAhora: ({ id }) => {
    const h = horarioDe(id);
    if (!h) return;
    const d = new Date(); const m = Math.min(1435, Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5);
    const ini = sumarMin('00:00', m);
    const fin = h.ini && h.fin ? sumarMin(ini, minEntre(h.ini, h.fin)) : null;
    guardarHorario(h, { fecha: hoyISO(), ini, fin: h.fin && !fin ? null : fin });
  },
  tildar: ({ id }) => {
    const t = tarea(id);
    if (!t) return;
    const completar = t.estado !== 'completada';
    if (completar && timer?.tareaId === id) detenerTimer();
    cambiar(id, completar ? { estado: 'completada', completada: Date.now() } : { estado: 'activa', completada: null });
    guardarLocal();
    render();
    sincronizar();
    // En la vista simple lo hecho deja de verse: se puede volver atrás desde el aviso.
    if (completar && !avanzada) avisoMovil(`Hecha: ${t.titulo}`, () => acciones.tildar({ id }));
  },
  tildarRutina: ({ id, dia }) => {
    const r = tarea(id);
    if (!r) return;
    const registro = { ...(r.registro || {}) };
    const hechaA = { ...(r.hechaA || {}) }; // hora en que se tildó cada día (para el diario)
    const desmarcar = registro[dia] === 'hecha';
    if (desmarcar) { delete registro[dia]; delete hechaA[dia]; }
    else { registro[dia] = 'hecha'; hechaA[dia] = Date.now(); }
    cambiar(id, { registro, hechaA });
    // En la vista simple la rutina hecha deja de verse: se puede volver atrás desde el aviso.
    if (!desmarcar && !avanzada && timer?.tareaId !== id) avisoMovil(`Hecha: ${r.titulo}`, () => acciones.tildarRutina({ id, dia }));
    // Paso de un grupo con el cronómetro corriendo: sigue con el próximo paso.
    if (!desmarcar && timer?.tareaId === id && dia === hoyISO()) {
      const o = A.ocurrencias(datos.tareas, dia).find((x) => x.grupo && x.pasos.some((p) => p.id === id));
      if (o?.actual) { iniciarTimer(o.actual.id); avisoMovil(`Sigue: ${o.actual.titulo}`, () => {}, 'OK'); return; }
      if (o) { detenerTimer(); avisoMovil(`${o.titulo}: listo`, () => {}, 'OK'); }
    }
    guardarLocal();
    render();
    sincronizar();
  },
  aceptarSugerido: ({ id, dest }) => clasificarMovil(id, { estado: 'activa', padreId: dest }, `Guardada en ${D.caminoDe(dest, new Map(datos.tareas.map((x) => [x.id, x])))}`),
  clasificarIdea: ({ id }) => abrirClasificar(id),
  volverABandeja: ({ id }) => clasificarMovil(id, { estado: 'sin_clasificar', padreId: null, compromiso: null }, 'Volvió a A clasificar'),
  verListaBandeja: ({ v }) => { verListaBandeja = verListaBandeja === v ? null : v; verPapeleraVieja = false; render(); },
  verPapeleraVieja: () => { verPapeleraVieja = true; render(); },
  recuperar: ({ id }) => {
    const f = P.fila(datos.tareas, id);
    if (!f) return;
    const antes = new Map([f.t, ...f.adentro].map((t) => [t.id, t]));
    const { cambios, texto } = P.alRecuperar(f, datos.tareas);
    cambios.forEach(({ id: x, ...c }) => cambiar(x, c));
    guardarYSubir();
    avisoMovil(texto, () => { datos.tareas = datos.tareas.map((x) => (antes.has(x.id) ? { ...antes.get(x.id), actualizada: Date.now() } : x)); guardarYSubir(); });
  },
  eliminarDefinitivo: ({ id }) => {
    const f = P.fila(datos.tareas, id);
    if (f) confirmarMovil(P.preguntaEliminar(f), () => { eliminarDefinitivo([f]); avisoMovil('Eliminada para siempre', () => {}, 'OK'); });
  },
  vaciarPapelera: () => {
    const fs = P.filas(datos.tareas);
    if (fs.length) confirmarMovil(P.preguntaVaciar(fs), () => { eliminarDefinitivo(fs); avisoMovil('Papelera vacía', () => {}, 'OK'); });
  },
  plegarGrupo: ({ id }) => { const g = avanzada ? gruposPlegados : gruposAbiertos; g.has(id) ? g.delete(id) : g.add(id); render(); },
  timerGrupo: ({ id }) => {
    const o = A.ocurrencias(datos.tareas, hoyISO()).find((x) => x.rutinaId === id);
    if (!o) return;
    if (timer && o.pasos.some((p) => p.id === timer.tareaId)) return pausarTimer();
    if (o.actual) tocarPlay(o.actual.id);
  },
  timer: ({ id }) => {
    if (Date.now() - toqueLargo < 800) return; // fue un toque largo: ya se abrió "empecé hace…"
    if (timer?.tareaId === id) return pausarTimer();
    tocarPlay(id);
  },
  fichaAvance: ({ id }) => abrirFicha(id),
  avisos: () => abrirAvisos(),
  permitirAvisos: () => permitirAvisos(),
  barraPlay: ({ id }) => (timer ? pausarTimer() : tocarPlay(id)),
  barraHecha: ({ id }) => {
    const titulo = tarea(id)?.titulo;
    const rutina = tarea(id)?.estado === 'rutina', dia = hoyISO();
    enPausa = null;
    if (rutina) return acciones.tildarRutina({ id, dia });
    acciones.tildar({ id });
    avisoMovil(`Hecha: ${titulo}`, () => acciones.tildar({ id }));
  },
  descartarCrono: () => descartarCrono(),
  cerrarBarra: () => { enPausa = null; guardarLocal(); render(); },
  limite: ({ id }) => abrirEmpeceHace(id, { soloLimite: true }),
};

// ---------- Pestaña Rutinas ----------
const rutinas = crearRutinas({
  datos: () => datos, tarea, cambiar, nuevoId, render, abrirFicha,
  hoy: hoyISO,
  guardar: () => guardarYSubir(),
  agregar: (t) => { datos.tareas = [...datos.tareas, t]; },
  // Deshacer: lo que cambió vuelve a como estaba y lo recién creado se anula.
  restaurar: (copias, nuevas) => {
    const antes = new Map(copias.map((t) => [t.id, t])), quitar = new Set(nuevas.map((t) => t.id));
    datos.tareas = datos.tareas.map((t) => (antes.has(t.id) ? { ...antes.get(t.id), actualizada: Date.now() } : quitar.has(t.id) ? { ...t, ...P.alDescartar(t, Date.now(), { anulada: true }), actualizada: Date.now() } : t));
  },
  avisar: (texto, deshacer) => (deshacer ? avisoMovil(texto, deshacer) : avisoMovil(texto, () => {}, 'OK')),
  pararSi: (ids) => { if (timer && ids.includes(timer.tareaId)) detenerTimer(); },
  saltear: (id, dia) => acciones.saltearRutina({ id, dia }),
});
Object.assign(acciones, rutinas.acciones);

// La ficha se abre tocando el nombre (vista simple) o cualquier parte libre de la fila (avanzada).
app.addEventListener('click', (e) => {
  if (Date.now() - gestoReciente < 400 || e.target.closest('[data-a], button, input, .asa, form')) return;
  const li = e.target.closest('.lista > .tarea');
  if (!li?.dataset.id || li.classList.contains('deslizada') || (!avanzada && !e.target.closest('.texto, .titulo, .rutina-bloque'))) return;
  if (li.classList.contains('idea')) abrirClasificar(li.dataset.id); else abrirFicha(li.dataset.id);
});
app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el) acciones[el.dataset.a]?.(el.dataset);
});

document.addEventListener('visibilitychange', () => { if (!document.hidden) { ubicarEnLinea = true; revisarTimer(); sincronizar(); } });
setInterval(revisarTimer, 30_000);
setTimeout(revisarTimer, 1500); // al abrir: si quedó corriendo de más, se para en su límite

// Toque largo en ▶: "empecé hace 5′ · 10′ · 15′ · 30′".
let toqueLargo = 0;
let esperaLargo = null;
app.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.timer[data-a="timer"]');
  if (!b) return;
  clearTimeout(esperaLargo);
  esperaLargo = setTimeout(() => { toqueLargo = Date.now(); abrirEmpeceHace(b.dataset.id); }, 500);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => app.addEventListener(ev, () => clearTimeout(esperaLargo)));
app.addEventListener('contextmenu', (e) => { if (e.target.closest('.lista.pendientes > .tarea, .lista.atrasadas > .tarea, .timer')) e.preventDefault(); });
const OPS_LIMITE = [0, 30, 45, 60, 90, 120];
// Hoja del ▶ (mantener apretado) y de la pastilla ⏳: límite por día y, si no corre, "Empecé hace…".
function abrirEmpeceHace(id, { soloLimite = false } = {}) {
  const t = tarea(id);
  if (!t) return;
  navigator.vibrate?.(15);
  document.getElementById('hoja-empece')?.remove();
  const conEmpece = !soloLimite && timer?.tareaId !== id;
  const el = document.createElement('div');
  el.id = 'hoja-empece';
  el.className = 'hoja-fondo';
  el.innerHTML = `<div class="hoja" role="dialog" aria-label="Cronómetro y límite">
      <p class="hoja-de"></p>
      ${conEmpece ? `<p class="hh-etq">Empecé hace…</p><div class="hh-rapido">${[5, 10, 15, 30].map((m) => `<button type="button" class="hh-chip go" data-hace="${m}">${m}′</button>`).join('')}</div>` : ''}
      <p class="hh-etq">Límite por día${Math.round(C.trabajadoHoy(id, datos.sesiones, timer)) ? ` · hoy llevás ${A.minCorto(Math.round(C.trabajadoHoy(id, datos.sesiones, timer)))}` : ''}</p>
      <div class="hh-fila lim-fila">${OPS_LIMITE.map((m) => `<button type="button" class="hh-chip ${Number(t.limite || 0) === m ? 'on' : ''}" data-limite="${m}">${m ? A.minCorto(m) : 'Sin'}</button>`).join('')}</div>
      <div class="hoja-pie"><button type="button" data-cerrar>Cerrar</button></div>
    </div>`;
  el.querySelector('.hoja-de').textContent = t.titulo;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) return el.remove();
    const l = e.target.closest('[data-limite]');
    if (l) {
      el.remove();
      const antes = t.limite || null;
      const n = Number(l.dataset.limite) || null;
      if (n === antes) return;
      cambiar(id, { limite: n }); reajustarEtapa(id); guardarLocal(); render(); sincronizar();
      return avisoMovil(n ? `Límite: ${A.minCorto(n)} por día` : 'Sin límite', () => { cambiar(id, { limite: antes }); reajustarEtapa(id); guardarLocal(); render(); sincronizar(); });
    }
    const b = e.target.closest('[data-hace]');
    if (!b) return;
    el.remove();
    iniciarTimer(id, Date.now() - Number(b.dataset.hace) * 60000);
  });
}
setInterval(() => { if (!document.hidden && sync.conectado()) sincronizar(); }, 60_000);

// ---------- Imágenes (en la vista avanzada también se agregan y se quitan) ----------

const ICONO_REPITE = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>';
const ICONO_SALTEAR = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4l10 8-10 8z"/><path d="M19 5v14"/></svg>';
const ICONO_CALENDARIO = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
const ICONO_TACHO = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
const ICONO_IMG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/></svg>';
const fotos = (tareaId) => (datos.imagenes || []).filter((m) => m.tareaId === tareaId && !m.borrada).sort((a, b) => a.creada - b.creada);

// Las imágenes ya vistas quedan guardadas en el teléfono para no volver a bajarlas.
async function imagenEnCache(driveId) {
  const clave = new Request(`/__imagenes/${driveId}`, { method: 'GET' });
  const cache = 'caches' in window ? await caches.open('hoy-imagenes') : null;
  const guardada = await cache?.match(clave);
  if (guardada) return guardada.blob();
  if (!sync.conectado()) return null;
  const blob = await sync.bajarImagen(driveId);
  await cache?.put(clave, new Response(blob));
  return blob;
}

let urlsVisor = [];
function cerrarVisor() {
  document.getElementById('visor')?.remove();
  urlsVisor.forEach((u) => URL.revokeObjectURL(u));
  urlsVisor = [];
}

function abrirVisor(tareaId, desdeId = null) {
  const t = tarea(tareaId);
  const lista = fotos(tareaId);
  if (!t || !lista.length) return;
  cerrarVisor();
  const el = document.createElement('div');
  el.id = 'visor';
  el.className = 'visor';
  el.innerHTML = `
    <div class="visor-cab">
      <span class="visor-titulo">${esc(t.titulo)}<small>${lista.length} imagen${lista.length === 1 ? '' : 'es'}</small></span>
      <button class="visor-cerrar" aria-label="Cerrar">×</button>
    </div>
    <div class="visor-tira">${lista.map((m) => `<figure class="visor-foto" data-foto="${m.driveId}"><span class="visor-espera">Cargando…</span></figure>`).join('')}</div>
    ${lista.length > 1 ? '<p class="visor-pista">Deslizá para ver las demás</p>' : ''}`;
  document.body.appendChild(el);
  el.querySelector('.visor-cerrar').onclick = cerrarVisor;
  const tira = el.querySelector('.visor-tira');
  tira.scrollLeft = Math.max(0, lista.findIndex((m) => m.id === desdeId)) * tira.clientWidth;
  lista.forEach(async (m, i) => {
    const fig = el.querySelector(`[data-foto="${m.driveId}"]`);
    try {
      const blob = await imagenEnCache(m.driveId);
      if (!fig.isConnected) return;
      if (!blob) { fig.querySelector('.visor-espera').textContent = 'Conectate para verla'; return; }
      const url = URL.createObjectURL(blob);
      urlsVisor.push(url);
      fig.innerHTML = `<img src="${url}" alt="Imagen ${i + 1} de ${lista.length}" />`;
    } catch {
      if (fig.isConnected) fig.querySelector('.visor-espera').textContent = 'No se pudo bajar la imagen';
    }
  });
}
// ---------- Vista avanzada: ficha completa de una tarea, rutina, cita o información ----------
// Se abre al tocar una fila (solo en la vista avanzada). Cada cambio se guarda en el momento y se sincroniza.

const FRECUENCIAS = [['diaria', 'Todos los días'], ['semanal', 'Algunos días'], ['cadaN', 'Cada N días'], ['mensual', 'Una vez por mes']];

function caminoDe(t) {
  const partes = [];
  let p = t?.padreId ? tarea(t.padreId) : null;
  while (p) { if (!p.sistema) partes.unshift(p.titulo); p = p.padreId ? tarea(p.padreId) : null; }
  return partes.join(' › ');
}
// Achica la foto antes de subirla (lado mayor 1600 px, JPEG).
async function achicarFoto(archivo) {
  try {
    const bmp = await createImageBitmap(archivo);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob((b) => r(b || archivo), 'image/jpeg', 0.85));
  } catch { return archivo; }
}

const guardarYSubir = () => { guardarLocal(); render(); sincronizar(); };

function abrirFicha(idFila) {
  const esOcurrencia = idFila.startsWith('r:');
  const id = esOcurrencia ? idFila.split(':')[1] : idFila;
  const t0 = tarea(id);
  if (!t0 || P.fuera(t0)) return;
  document.getElementById('hoja-ficha')?.remove();
  const el = document.createElement('div');
  el.id = 'hoja-ficha';
  el.className = 'hoja-fondo';
  document.body.appendChild(el);
  let verRegla = t0.estado === 'rutina';
  let eligiendoObjetivo = false;
  let verMas = false;

  const cerrar = () => {
    document.activeElement?.blur?.();
    el._notas?.cerrar();
    el.remove();
  };
  const dibujar = () => {
    if (!tarea(id)) return cerrar();
    el._notas?.cerrar();
    const t = tarea(id);
    const evento = E.esEvento(t);
    const rutina = t.estado === 'rutina';
    const tipo = rutina ? 'Rutina' : t.tipo === 'cita' ? 'Cita' : t.tipo === 'info' ? 'Información' : t.estado === 'posible' ? 'Posible' : t.estado === 'sin_clasificar' ? 'Idea · a clasificar' : 'Tarea';
    const ini = evento ? t.inicio : t.hora, fin = evento ? t.fin : C.extender(t, timer).horaFin;
    const dia = evento ? t.fecha : rutina ? null : t.compromiso;
    const cuando = rutina
      ? (ini ? `${ini}${fin ? `–${fin}` : ''} · todos los días que toca` : 'Sin hora')
      : [dia ? Dia.nombreDia(dia) : '', ini ? `${ini}${fin ? `–${fin}` : ''}` : ''].filter(Boolean).join(' · ') || 'Sin fecha';
    const g = t.regla || { frecuencia: 'diaria', clase: 'tilde' };
    const fs = fotos(id);
    const carpeta = carpetaDe(t, tarea);
    const bajado = el.querySelector('.fi-cuerpo')?.scrollTop || 0;
    el.innerHTML = `<div class="hoja hoja-ficha" role="dialog" aria-label="Ficha">
        <div class="fi-cab"><div class="fi-cab-txt"><span class="fi-tipo">${rutina ? '🔁 ' : ''}${tipo}</span>
          <textarea class="fi-titulo" name="titulo" rows="1" enterkeyhint="done" aria-label="Título"></textarea></div><button type="button" class="fi-cerrar" data-cerrar aria-label="Cerrar">×</button></div>
        ${evento || rutina || eligiendoObjetivo ? '' : `<div class="fi-hacer">${botonesFicha(t)}</div>`}
        <div class="fi-cuerpo">
        ${eligiendoObjetivo ? selectorObjetivo(t) : `
        <div class="fi-filas">
          ${evento ? '' : `<button type="button" class="fi-fila" data-objetivo><span class="fi-etq">Objetivo</span><span class="fi-val">${t.estado === 'sin_clasificar' ? '<i class="fi-falta">Sin clasificar: elegí un objetivo</i>' : esc(caminoDe(t) || 'Sin ámbito')}</span><span class="fi-flecha">›</span></button>`}
          ${carpeta ? `<a class="fi-fila" href="${esc(carpeta.url)}" target="_blank" rel="noopener noreferrer"><span class="fi-etq">Carpeta</span><span class="fi-val">${I.CARPETA}Abrir en Drive${carpeta.de.id === id ? '' : ` · ${esc(carpeta.de.titulo)}`}</span><span class="fi-flecha">↗</span></a>` : ''}
          <button type="button" class="fi-fila" data-horario><span class="fi-etq">${rutina ? 'Horario' : 'Fecha y hora'}</span><span class="fi-val">${esc(cuando)}</span><span class="fi-flecha">›</span></button>
          ${evento || rutina ? '' : `
          <label class="fi-fila"><span class="fi-etq">Vence</span><input type="date" name="hasta" value="${t.hasta || ''}" />${t.hasta ? '<button type="button" class="fi-x" data-quitar="hasta" aria-label="Quitar vencimiento">×</button>' : ''}</label>
          <label class="fi-fila"><span class="fi-etq">Desde</span><input type="date" name="desde" value="${t.desde || ''}" />${t.desde ? '<button type="button" class="fi-x" data-quitar="desde" aria-label="Quitar desde">×</button>' : ''}</label>`}
          ${evento ? '' : `<label class="fi-fila"><span class="fi-etq">Límite</span>${selectLimite(t.limite)}</label>`}
        </div>
        ${verRegla ? `<div class="fi-regla">
            <p class="fi-sub">${rutina ? 'Se repite' : 'Convertir en rutina: ¿cada cuánto?'}</p>
            <div class="fi-chips">${FRECUENCIAS.map(([v, txt]) => `<button type="button" class="hh-chip ${(g.frecuencia || 'diaria') === v ? 'on' : ''}" data-frec="${v}">${txt}</button>`).join('')}</div>
            <div class="fi-dias" ${g.frecuencia === 'semanal' ? '' : 'hidden'}>${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="fi-dia ${(g.dias || []).includes(d) ? 'on' : ''}" data-dia="${d}">${A.LETRAS[d]}</button>`).join('')}</div>
            <label class="fi-num" ${g.frecuencia === 'cadaN' ? '' : 'hidden'}>Cada <input type="number" name="cada" min="1" max="60" value="${g.cada || 2}" inputmode="numeric" /> días</label>
            <label class="fi-num" ${g.frecuencia === 'mensual' ? '' : 'hidden'}>El día <input type="number" name="diaMes" min="1" max="31" value="${g.diaMes || 1}" inputmode="numeric" /> de cada mes</label>
            <label class="fi-num fi-empieza">Empieza el <input type="date" name="empieza" value="${(rutina ? A.empiezaRutina(t) : g.desde) || hoyISO()}" /></label>
            <div class="fi-chips"><button type="button" class="hh-chip ${(g.clase || 'tilde') === 'tilde' ? 'on' : ''}" data-clase="tilde">Con tilde</button><button type="button" class="hh-chip ${g.clase === 'bloque' ? 'on' : ''}" data-clase="bloque">Solo bloque</button></div>
            ${rutina ? '' : '<div class="hoja-pie"><button type="button" data-cancelar-regla>Cancelar</button><button type="button" class="primario" data-hacer-rutina>Convertir en rutina</button></div>'}
          </div>` : ''}
        ${evento || rutina ? '' : `<div class="fi-tiempo">${tiempoFicha(id)}</div>`}
        <p class="fi-sub">Notas</p>
        <div class="fi-caja-notas"></div>
        ${evento ? '' : '<p class="fi-sub">Listas</p><div class="ls-cel"><div class="fi-listas"></div></div>'}
        ${evento ? '' : `<p class="fi-sub">Imágenes${fs.length ? ` · ${fs.length}` : ''}</p>
        <div class="fi-fotos">${fs.map((m) => `<figure class="fi-foto" data-foto="${m.id}"><button type="button" class="fi-ver" data-ver-foto="${m.id}" aria-label="Ver la imagen en grande"></button><span class="fi-espera"></span><button type="button" class="fi-quitar" data-quitar-foto="${m.id}" aria-label="Quitar imagen">×</button></figure>`).join('')}
          <label class="fi-sumar" title="Agregar desde la cámara o la galería">＋<small>Foto</small><input type="file" accept="image/*" multiple hidden data-sumar-foto /></label>
        </div>`}
        ${evento || rutina || verRegla ? '' : `<div class="fi-acciones">
          ${t.estado === 'sin_clasificar' ? '<button type="button" data-para-hoy>☀ Planificar para hoy</button>' : ''}
          ${t.estado === 'posible' ? '<button type="button" data-activar>Volver a activa</button>' : ''}
          <button type="button" data-mas aria-expanded="${verMas}">Más ${verMas ? '▴' : '▾'}</button>
          ${verMas ? `<div class="fi-mas">
            ${t.estado === 'activa' || t.estado === 'sin_clasificar' ? '<button type="button" data-posible>Pasar a posible</button>' : ''}
            <button type="button" data-frecuente>★ Guardar como frecuente</button>
            <button type="button" data-ver-regla>🔁 Convertir en rutina</button>
          </div>` : ''}
        </div>`}`}
        </div>
        <div class="fi-pie"><span>Los cambios se guardan solos</span><button type="button" class="primario" data-cerrar>Listo</button></div>
      </div>`;
    const tit = el.querySelector('[name="titulo"]');
    if (tit) { tit.value = t.titulo; ajustarAlto(tit); }
    const cajaNotas = el.querySelector('.fi-caja-notas'); // no está mientras se elige el objetivo
    el._notas = cajaNotas && notasDe(cajaNotas, id, { alTerminar: cerrar, cajaListas: el.querySelector('.fi-listas'), placeholder: 'Anotá lo que haga falta (links, detalles, próximos pasos)…' });
    fs.forEach(async (m) => {
      const fig = el.querySelector(`[data-foto="${m.id}"]`);
      try {
        const blob = await imagenEnCache(m.driveId);
        if (!blob || !fig?.isConnected) return;
        const url = URL.createObjectURL(blob);
        fig.style.backgroundImage = `url("${url}")`;
        fig.querySelector('.fi-espera')?.remove();
      } catch { /* sin conexión: queda el recuadro */ }
    });
    el.querySelector('.fi-cuerpo').scrollTop = eligiendoObjetivo ? 0 : bajado;
    el.querySelector('.fi-buscar')?.focus();
  };

  // Lo que cambia con el cronómetro abierto o desde la compu: los botones y el tiempo, sin tocar lo que se está escribiendo.
  el._refrescar = () => {
    const t = tarea(id);
    if (!t || P.fuera(t)) return cerrar();
    const hacer = el.querySelector('.fi-hacer'), tiempo = el.querySelector('.fi-tiempo');
    if (hacer) hacer.innerHTML = botonesFicha(t);
    if (!tiempo || tiempo.contains(document.activeElement?.closest('input'))) return;
    const abiertos = [...tiempo.querySelectorAll('details[open]')].map((d) => d.dataset.dia);
    tiempo.innerHTML = tiempoFicha(id);
    tiempo.querySelectorAll('details').forEach((d) => { d.open = abiertos.includes(d.dataset.dia); });
  };

  const guardar = (cambios, aviso) => {
    const antes = { ...tarea(id) };
    cambiar(id, cambios);
    guardarYSubir();
    dibujar();
    if (aviso) avisoMovil(aviso, () => { datos.tareas = datos.tareas.map((x) => (x.id === id ? { ...antes, actualizada: Date.now() } : x)); guardarYSubir(); if (el.isConnected) dibujar(); });
  };
  // Números escritos en la regla (cada N días, día del mes).
  const numerosRegla = () => {
    const v = (n) => el.querySelector(`[name="${n}"]`)?.value;
    const out = {};
    if (el.querySelector('[name="cada"]')) out.cada = Math.max(1, Number(v('cada')) || 2);
    if (el.querySelector('[name="diaMes"]')) out.diaMes = Math.min(31, Math.max(1, Number(v('diaMes')) || 1));
    return out;
  };
  const reglaActual = () => ({ ...(tarea(id).regla || { frecuencia: 'diaria', clase: 'tilde' }), ...numerosRegla() });
  // En una rutina, cada toque en la regla se guarda; antes de convertir, solo se muestra.
  let borradorRegla = null;
  const cambiarRegla = (cambios, empieza = null) => {
    const t = tarea(id);
    const g = { ...(borradorRegla || reglaActual()), ...numerosRegla(), ...cambios };
    if (t.estado === 'rutina') { borradorRegla = null; guardar(A.alCambiarRegla(t, g, hoyISO(), empieza), empieza && `Empieza ${Dia.enFrase(empieza)}`); }
    else { borradorRegla = empieza ? { ...g, desde: empieza } : g; const tmp = t.regla; t.regla = g; dibujar(); t.regla = tmp; }
  };

  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) return cerrar();
    const b = e.target.closest('button');
    if (!b) return;
    const t = tarea(id);
    if ('timerFicha' in b.dataset) return timer?.tareaId === id ? pausarTimer() : tocarPlay(id);
    if ('completar' in b.dataset) {
      const reabre = t.estado === 'completada';
      if (!reabre) cerrar();
      acciones.tildar({ id });
      return reabre ? undefined : avisoMovil(`Hecha: ${t.titulo}`, () => acciones.tildar({ id }));
    }
    if (b.dataset.siosiV) { elegirSiosi(id, b.dataset.siosiV); return dibujar(); }
    if ('eliminar' in b.dataset) { cerrar(); return eliminarMovil(id); }
    if ('mas' in b.dataset) { verMas = !verMas; dibujar(); return el.querySelector('.fi-mas')?.scrollIntoView({ block: 'nearest' }); }
    if (b.dataset.verFoto) return abrirVisor(id, b.dataset.verFoto);
    if ('objetivo' in b.dataset) { eligiendoObjetivo = true; return dibujar(); }
    if ('volverFicha' in b.dataset) { eligiendoObjetivo = false; return dibujar(); }
    if (b.dataset.elegirObjetivo !== undefined) {
      eligiendoObjetivo = false;
      const destino = b.dataset.elegirObjetivo;
      if (destino === t.padreId) return dibujar();
      const deBandeja = t.estado === 'sin_clasificar';
      return guardar({ padreId: destino, ...(deBandeja ? { estado: 'activa' } : {}) }, `${deBandeja ? 'Clasificada en' : 'Objetivo:'} ${destino === 'sueltas' ? 'Sin ámbito' : tarea(destino)?.titulo}`);
    }
    if ('horario' in b.dataset) { cerrar(); return abrirHorario(esOcurrencia ? idFila : (t.estado === 'rutina' ? `r:${id}:${hoyISO()}` : id)); }
    if (b.dataset.quitar) return guardar({ [b.dataset.quitar]: null });
    if ('posible' in b.dataset) return guardar({ estado: 'posible', padreId: t.padreId || 'sueltas', compromiso: null, hora: null, horaFin: null }, t.estado === 'sin_clasificar' ? 'Pasó a posibles' : 'Pasó a posibles (sale de hoy)');
    if ('paraHoy' in b.dataset) return guardar({ estado: 'activa', padreId: t.padreId || 'sueltas', compromiso: hoyISO() }, 'Planificada para hoy');
    if ('activar' in b.dataset) return guardar({ estado: 'activa' }, 'Volvió a activa');
    if ('frecuente' in b.dataset) {
      if (datos.tareas.some((x) => x.estado === 'frecuente' && normal(x.titulo) === normal(t.titulo))) return avisoMovil('Ya está en el banco de frecuentes', () => {}, 'OK');
      const ahora = Date.now();
      const f = { id: nuevoId(), titulo: t.titulo, estado: 'frecuente', padreId: t.padreId || 'sueltas', usos: 0, ultimoUso: null, creada: ahora, actualizada: ahora };
      datos.tareas = [...datos.tareas, f];
      guardarYSubir();
      return avisoMovil('Guardada en el banco de frecuentes ★', () => { datos.tareas = datos.tareas.map((x) => (x.id === f.id ? { ...x, ...P.alDescartar(x, Date.now(), { anulada: true }), actualizada: Date.now() } : x)); guardarYSubir(); });
    }
    if ('verRegla' in b.dataset) { verRegla = true; borradorRegla = { frecuencia: 'diaria', clase: 'tilde' }; const tmp = t.regla; t.regla = borradorRegla; dibujar(); t.regla = tmp; return; }
    if ('cancelarRegla' in b.dataset) { verRegla = false; borradorRegla = null; return dibujar(); }
    if (b.dataset.frec) return cambiarRegla({ frecuencia: b.dataset.frec, ...(b.dataset.frec === 'semanal' && !(borradorRegla || t.regla)?.dias?.length ? { dias: [new Date().getDay()] } : {}) });
    if (b.dataset.dia) {
      const g = borradorRegla || reglaActual();
      const d = Number(b.dataset.dia);
      const dias = (g.dias || []).includes(d) ? g.dias.filter((x) => x !== d) : [...(g.dias || []), d];
      if (!dias.length) return avisoMovil('Elegí al menos un día', () => {}, 'OK');
      return cambiarRegla({ dias });
    }
    if (b.dataset.clase) return cambiarRegla({ clase: b.dataset.clase });
    if ('hacerRutina' in b.dataset) {
      const g = { ...(borradorRegla || { frecuencia: 'diaria', clase: 'tilde' }), ...numerosRegla() };
      g.desde ||= hoyISO();
      borradorRegla = null; verRegla = true;
      return guardar({ estado: 'rutina', regla: g, compromiso: null, padreId: t.padreId || 'sueltas' }, 'Ahora es una rutina 🔁');
    }
    if (b.dataset.sumarTiempo) {
      const fin = Date.now();
      datos.sesiones = [...datos.sesiones, { id: nuevoId(), tareaId: id, inicio: fin - Number(b.dataset.sumarTiempo) * 60000, fin, hecho: '', proximo: '', origen: 'movil', actualizada: fin }];
      return guardarYSubir();
    }
    if (b.dataset.borrarSes) {
      const sid = b.dataset.borrarSes;
      const marcar = (borrada) => { datos.sesiones = datos.sesiones.map((x) => (x.id === sid ? { ...x, borrada, actualizada: Date.now() } : x)); guardarYSubir(); };
      marcar(true);
      return avisoMovil('Tramo borrado', () => marcar(false));
    }
    if (b.dataset.quitarFoto) {
      const fid = b.dataset.quitarFoto;
      const marcar = (borrada) => { datos.imagenes = (datos.imagenes || []).map((m) => (m.id === fid ? { ...m, borrada, actualizada: Date.now() } : m)); guardarYSubir(); if (el.isConnected) dibujar(); };
      marcar(true);
      return avisoMovil('Imagen quitada', () => marcar(false));
    }
  });
  el.addEventListener('input', (e) => {
    const c = e.target;
    if (c.name === 'titulo') ajustarAlto(c);
    else if (c.classList.contains('fi-buscar')) {
      const q = normal(c.value);
      el.querySelectorAll('[data-elegir-objetivo]').forEach((b) => { b.hidden = q && !normal(b.textContent).includes(q); });
    }
  });
  el.addEventListener('keydown', (e) => { if (e.target.name === 'titulo' && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  el.addEventListener('change', async (e) => {
    const c = e.target;
    const t = tarea(id);
    if (c.name === 'titulo') {
      const v = c.value.replace(/\s+/g, ' ').trim();
      if (!v) { c.value = t.titulo; return; }
      if (v !== t.titulo) guardar({ titulo: v }, 'Título cambiado');
    } else if (c.name === 'hasta' || c.name === 'desde') guardar({ [c.name]: c.value || null });
    else if (c.name === 'limite') {
      let v = c.value;
      if (v === 'otro') { const r = prompt('Límite por día, en minutos', String(t.limite || 90)); v = r && Number(r) > 0 ? String(Math.round(Number(r))) : String(t.limite || 0); }
      const n = Number(v) || null;
      guardar({ limite: n }, n ? `Límite: ${A.minCorto(n)} por día` : 'Sin límite');
      reajustarEtapa(id);
    }
    else if (c.name === 'cada' || c.name === 'diaMes') cambiarRegla({});
    else if (c.name === 'empieza') { if (c.value) cambiarRegla({}, c.value); else dibujar(); }
    else if (c.dataset.ses) {
      const x = datos.sesiones.find((y) => y.id === c.dataset.ses);
      if (!x) return el._refrescar();
      if (!c.value) { c.blur(); return el._refrescar(); }
      const [hh, mm] = c.value.split(':').map(Number);
      const base = new Date(x.inicio); base.setHours(hh, mm, 0, 0);
      const nuevo = c.dataset.campo === 'inicio' ? { inicio: base.getTime() } : { fin: base.getTime() };
      if ((nuevo.fin ?? x.fin) <= (nuevo.inicio ?? x.inicio)) { avisoMovil('El fin tiene que ser después del inicio', () => {}, 'OK'); c.blur(); return el._refrescar(); }
      datos.sesiones = datos.sesiones.map((y) => (y.id === x.id ? { ...y, ...nuevo, actualizada: Date.now() } : y));
      c.blur(); guardarYSubir();
    }
    else if ('sumarFoto' in c.dataset && c.files?.length) {
      if (!sync.conectado()) return avisoMovil('Entrá con GitHub para agregar imágenes', () => {}, 'OK');
      const archivos = [...c.files];
      avisoMovil(`Subiendo ${archivos.length} imagen${archivos.length === 1 ? '' : 'es'}…`, () => {}, 'OK');
      try {
        const ahora = Date.now();
        for (const [i, f] of archivos.entries()) {
          const fid = nuevoId();
          const blob = await achicarFoto(f);
          const ref = await sync.subirImagen(blob, f.name, fid);
          if ('caches' in window) await caches.open('hoy-imagenes').then((ca) => ca.put(new Request(`/__imagenes/${ref}`), new Response(blob))).catch(() => {});
          datos.imagenes = [...(datos.imagenes || []), { id: fid, tareaId: id, nombre: f.name, creada: ahora + i, actualizada: ahora, driveId: ref }];
        }
        guardarYSubir();
        if (el.isConnected) dibujar();
        avisoMovil(`${archivos.length === 1 ? 'Imagen agregada' : `${archivos.length} imágenes agregadas`}`, () => {}, 'OK');
      } catch {
        avisoMovil('No se pudo subir la imagen', () => {}, 'OK');
      }
    }
  });
  dibujar();
}

// Ficha de una tarea: iniciar o pausar, completar y eliminar.
const hacerSiosi = (t) => {
  const xs = datos.tareas.some((x) => x.padreId === t.id && (x.estado === 'activa' || x.estado === 'completada')) || t.objetivo ? [] : SS.opciones(datos.tareas, t, hoyISO());
  return xs.length ? `<span class="ss-elegir">${xs.map(([v, txt, on]) => `<button type="button" class="${on ? 'on' : ''}" data-siosi-v="${v}" aria-pressed="${on}">${on ? '★' : '☆'} ${txt}</button>`).join('')}</span>` : '';
};
function botonesFicha(t) {
  const corre = timer?.tareaId === t.id, hecha = t.estado === 'completada';
  return `${t.estado === 'activa' ? `<button type="button" class="${corre ? 'on' : ''}" data-timer-ficha>${corre ? '❚❚ Pausar' : '▶ Iniciar'}</button>` : ''}
    ${t.estado === 'activa' || hecha ? `<button type="button" data-completar>${hecha ? '↺ Reabrir' : '✓ Completar'}</button>` : ''}
    <button type="button" class="fi-eliminar" data-eliminar>Eliminar</button>
    ${hacerSiosi(t)}`;
}
// Ficha: tramos trabajados, los de hoy a la vista y los de antes plegados por día (ajustar o borrar), y sumar tiempo a mano.
function tiempoFicha(id) {
  const hm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const texto = (xs) => compacto(A.duracionTexto(Math.max(1, Math.round(xs.reduce((a, x) => a + C.durSesion(x), 0) / 60000))));
  const fila = (x) => { const n = C.pausasDentro(x); return `<div class="fi-tramo"><input type="time" data-ses="${x.id}" data-campo="inicio" value="${hm(x.inicio)}" aria-label="Inicio" /><span>–</span><input type="time" data-ses="${x.id}" data-campo="fin" value="${hm(x.fin)}" aria-label="Fin" /><span class="fi-dur">${texto([x])}</span><button type="button" class="fi-x" data-borrar-ses="${x.id}" aria-label="Borrar este tramo">×</button>${n ? `<small class="fi-pausas">${n} ${n === 1 ? 'pausa' : 'pausas'} · ${A.minCorto(Math.max(1, Math.round(C.pausasMs(x) / 60000)))}</small>` : ''}</div>`; };
  const propias = datos.sesiones.filter((x) => x.tareaId === id && !x.borrada).sort((a, b) => a.inicio - b.inicio);
  const desde = inicioDelDia();
  const tramos = propias.filter((x) => x.fin >= desde), viejos = propias.filter((x) => x.fin < desde);
  const porDia = new Map();
  for (const x of viejos) { const k = new Date(x.inicio).toLocaleDateString('en-CA'); porDia.set(k, [...(porDia.get(k) || []), x]); }
  const nombreDia = (k) => new Date(`${k}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace(',', '');
  const corre = timer?.tareaId === id;
  return `<p class="fi-sub">Tiempo trabajado hoy${tramos.length ? ` · ${texto(tramos)}` : ''}${corre ? ' · ▶ corriendo' : ''}</p>
    <div class="fi-tramos">
      ${tramos.map(fila).join('')}
      <div class="fi-chips">${[15, 30, 60].map((m) => `<button type="button" class="hh-chip" data-sumar-tiempo="${m}">+${m < 60 ? `${m}′` : '1 h'}</button>`).join('')}<span class="fi-chips-etq">trabajados</span></div>
      ${viejos.length ? `<details class="fi-antes" data-dia="antes"><summary><span>Días anteriores</span><span>${texto(viejos)}</span></summary>
        ${[...porDia].reverse().map(([k, xs]) => `<details class="fi-dia-antes" data-dia="${k}"><summary><span>${nombreDia(k)}</span><span>${texto(xs)}</span></summary>${xs.map(fila).join('')}</details>`).join('')}
      </details>` : ''}
    </div>`;
}

// Selector del límite diario (minutos).
function selectLimite(actual) {
  const ops = [0, 15, 30, 45, 60, 90, 120, 180];
  if (actual && !ops.includes(actual)) ops.push(actual);
  return `<select name="limite" class="fi-limite" aria-label="Límite por día">${ops.sort((a, b) => a - b).map((m) => `<option value="${m}" ${Number(actual || 0) === m ? 'selected' : ''}>${m ? `${A.minCorto(m)} por día` : 'Sin límite'}</option>`).join('')}<option value="otro">Otro…</option></select>`;
}
// ---------- Clasificar ideas ----------
let verListaBandeja = null; // 'algun' | 'desc' (Papelera)
let verPapeleraVieja = false; // también lo de hace más de 30 días

// Pregunta antes de algo que no se puede deshacer.
function confirmarMovil({ titulo, texto, boton }, siAcepta) {
  document.getElementById('aviso-movil')?.classList.remove('visible');
  document.getElementById('hoja-confirmar')?.remove();
  const el = document.createElement('div');
  el.id = 'hoja-confirmar';
  el.className = 'hoja-fondo';
  el.innerHTML = `<div class="hoja" role="alertdialog" aria-label="Confirmar"><p class="hoja-titulo">${esc(titulo)}</p><p class="hoja-explica">${esc(texto)}</p>
      <div class="hoja-pie"><button type="button" data-cerrar>Cancelar</button><button type="button" class="peligro" data-si>${esc(boton)}</button></div></div>`;
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) return el.remove();
    if (e.target.closest('[data-si]')) { el.remove(); siAcepta(); }
  });
  document.body.appendChild(el);
}
// Deja lápidas en lugar de las tareas, borra sus imágenes y conserva los tramos de tiempo.
function eliminarDefinitivo(filas) {
  const ahora = Date.now();
  const { lapidas, mudadas } = P.alEliminar(filas, datos.tareas, ahora);
  const nuevas = new Map(lapidas.map((t) => [t.id, t]));
  if (timer && nuevas.has(timer.tareaId)) detenerTimer();
  mudadas.forEach(({ id, ...c }) => cambiar(id, c));
  datos.tareas = datos.tareas.map((t) => nuevas.get(t.id) || t);
  datos.sesiones = datos.sesiones.map((x) => (nuevas.has(x.tareaId) && (x.hecho || x.proximo) ? { ...x, hecho: '', proximo: '', actualizada: ahora } : x));
  // El archivo de cada imagen en la nube lo borra la compu en su próxima sincronización (o acá, si hay conexión).
  for (const m of (datos.imagenes || []).filter((x) => nuevas.has(x.tareaId))) {
    if (sync.conectado() && !MODO_PRUEBA) sync.borrarArchivo(m.driveId).catch(() => {});
    if ('caches' in window) caches.open('hoy-imagenes').then((c) => c.delete(new Request(`/__imagenes/${m.driveId}`))).catch(() => {});
  }
  datos.imagenes = (datos.imagenes || []).map((m) => (nuevas.has(m.tareaId) ? { ...m, nombre: '', borrada: true, actualizada: ahora } : m));
  guardarYSubir();
}
function listasBandeja() {
  const ad = datos.tareas.filter((t) => t.estado === 'algun_dia').sort((a, b) => (b.actualizada || 0) - (a.actualizada || 0));
  const pap = P.filas(datos.tareas);
  const de = pap.filter((f) => f.reciente || verPapeleraVieja);
  const viejas = P.cantidad(pap) - P.cantidad(de);
  const filaPap = (f) => `<li class="lb-fila"><span class="lb-tit">${esc(f.t.titulo)}<small>${esc(P.textoFila(f))}</small></span>
        <button type="button" class="lb-acc" data-a="recuperar" data-id="${f.t.id}">Recuperar</button>
        <button type="button" class="lb-acc lb-borrar" data-a="eliminarDefinitivo" data-id="${f.t.id}" aria-label="Eliminar definitivamente ${esc(f.t.titulo)}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></li>`;
  const papelera = () => `<ul class="lb-lista">${de.map(filaPap).join('') || `<li class="vacio">${viejas ? 'Nada en los últimos 30 días.' : 'La Papelera está vacía.'}</li>`}</ul>
    ${pap.length ? `<div class="lb-pie">${viejas ? `<button type="button" class="lb-acc" data-a="verPapeleraVieja">Ver ${viejas} de hace más de 30 días</button>` : ''}<button type="button" class="lb-acc lb-borrar" data-a="vaciarPapelera">Vaciar papelera</button></div>` : ''}`;
  return `<div class="listas-bandeja">
      <button type="button" class="lb-tab ${verListaBandeja === 'algun' ? 'on' : ''}" data-a="verListaBandeja" data-v="algun">☁ Algún día${ad.length ? ` · ${ad.length}` : ''}</button>
      <button type="button" class="lb-tab ${verListaBandeja === 'desc' ? 'on' : ''}" data-a="verListaBandeja" data-v="desc">Papelera${pap.some((f) => f.reciente) ? ` · ${pap.filter((f) => f.reciente).length}` : ''}</button>
    </div>
    ${verListaBandeja === 'desc' ? papelera() : verListaBandeja === 'algun' ? `<ul class="lb-lista">${ad.map((t) => `<li class="lb-fila"><span class="lb-tit">${esc(t.titulo)}</span>
        <button type="button" class="lb-acc" data-a="clasificarIdea" data-id="${t.id}">Clasificar</button>
        <button type="button" class="lb-acc" data-a="volverABandeja" data-id="${t.id}">A clasificar</button></li>`).join('') || '<li class="vacio">Nada guardado para algún día.</li>'}</ul>` : ''}`;
}
function clasificarMovil(id, cambios, texto) {
  const antes = { ...tarea(id) };
  const base = antes.estado === 'sin_clasificar' || antes.estado === 'algun_dia' ? {} : {};
  cambiar(id, { ...base, ...cambios });
  guardarLocal(); render(); sincronizar();
  avisoMovil(texto, () => { datos.tareas = datos.tareas.map((x) => (x.id === id ? { ...antes, actualizada: Date.now() } : x)); guardarLocal(); render(); sincronizar(); });
}
function abrirClasificar(id) {
  const t = tarea(id);
  if (!t) return;
  document.getElementById('hoja-clasificar')?.remove();
  const sug = D.sugerirDestino(t.titulo, datos.tareas);
  const hoy = hoyISO();
  let eligiendo = null; // 'guardar' | 'posible'
  const el = document.createElement('div');
  el.id = 'hoja-clasificar';
  el.className = 'hoja-fondo';
  const dibujar = () => {
    el.innerHTML = `<div class="hoja hoja-clasificar" role="dialog" aria-label="Clasificar">
      ${eligiendo ? `<p class="hoja-titulo">${eligiendo === 'posible' ? '¿De qué objetivo es plan B?' : '¿Dónde la guardo?'}</p>${selectorObjetivo({ ...t, padreId: sug?.id || null })}` : `
      <p class="hoja-titulo">Clasificar</p>
      <p class="hoja-de"></p>
      ${sug ? `<button type="button" class="hh-hueco" data-m="sug"><span>✓ Guardar en ${esc(sug.camino)}</span><small>sugerido</small></button>` : ''}
      <p class="hh-etq">Cuándo</p>
      <div class="hh-fila">${Dia.chipsDia('hh-chip go', { sinFecha: true })}</div>
      <p class="hh-etq">Qué es</p>
      <div class="hh-fila"><button type="button" class="hh-chip" data-m="guardar">◎ Guardar en…</button><button type="button" class="hh-chip" data-m="rutina">⟲ Rutina</button><button type="button" class="hh-chip" data-m="frecuente">★ Frecuente</button><button type="button" class="hh-chip" data-m="posible">◌ Posible</button><button type="button" class="hh-chip" data-m="cita">📅 Cita</button></div>
      <div class="cl-cita" hidden><input type="date" class="hoja-input" name="cfecha" min="${hoy}" value="${hoy}" /><input type="time" class="hoja-input" name="cini" /><button type="button" class="primario" data-m="citaOk">Crear cita</button></div>
      <div class="hoja-pie"><button type="button" data-m="algun">☁ Algún día</button><button type="button" class="cl-desc" data-m="descartar">Descartar</button><button type="button" data-m="ficha">Ficha</button></div>`}
    </div>`;
    const de = el.querySelector('.hoja-de');
    if (de) de.textContent = t.titulo;
    el.querySelector('.fi-buscar')?.focus();
  };
  dibujar();
  document.body.appendChild(el);
  const base = (d) => ({ estado: 'activa', padreId: d || 'sueltas' });
  const cerrarCon = (cambios, texto) => { el.remove(); clasificarMovil(id, cambios, texto); };
  const enSug = sug ? ` · en ${sug.camino}` : '';
  const planificar = (dia) => (Dia.yaPaso(dia) ? avisoMovil('Elegí un día desde hoy', () => {}, 'OK') : cerrarCon({ ...base(sug?.id), compromiso: dia }, `Planificada para ${Dia.enFrase(dia)}${enSug}`));
  el.addEventListener('input', (e) => {
    if (!e.target.classList.contains('fi-buscar')) return;
    const q = normal(e.target.value);
    el.querySelectorAll('[data-elegir-objetivo]').forEach((b) => { b.hidden = q && !normal(b.textContent).includes(q); });
  });
  el.addEventListener('change', (e) => {
    if (e.target.name === 'fecha' && e.target.value) planificar(e.target.value);
  });
  el.addEventListener('click', (e) => {
    if (e.target === el) return el.remove();
    if (e.target.closest('[data-volver-ficha]')) { eligiendo = null; return dibujar(); }
    const op = e.target.closest('[data-elegir-objetivo]');
    if (op) {
      const d = op.dataset.elegirObjetivo;
      const nombre = d === 'sueltas' ? 'Sin ámbito' : D.caminoDe(d, new Map(datos.tareas.map((x) => [x.id, x])));
      return eligiendo === 'posible' ? cerrarCon({ estado: 'posible', padreId: d }, `Posible en ${nombre}`) : cerrarCon(base(d), `Guardada en ${nombre}`);
    }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.dia) return planificar(b.dataset.dia);
    if ('sinfecha' in b.dataset) return cerrarCon(base(sug?.id), `Sin fecha${sug ? enSug : ' · en Sin ámbito'}`);
    const m = b.dataset.m;
    if (m === 'sug') return cerrarCon(base(sug.id), `Guardada en ${sug.camino}`);
    if (m === 'guardar' || m === 'posible') { eligiendo = m; return dibujar(); }
    if (m === 'rutina') return cerrarCon({ estado: 'rutina', padreId: sug?.id || 'sueltas', regla: { frecuencia: 'diaria', clase: 'tilde', desde: hoy } }, 'Ahora es una rutina diaria');
    if (m === 'frecuente') {
      el.remove();
      const ahora = Date.now();
      if (!datos.tareas.some((x) => x.estado === 'frecuente' && normal(x.titulo) === normal(t.titulo))) datos.tareas = [...datos.tareas, { id: nuevoId(), titulo: t.titulo, estado: 'frecuente', padreId: sug?.id || 'sueltas', usos: 0, ultimoUso: null, creada: ahora, actualizada: ahora }];
      return clasificarMovil(id, P.alDescartar(t, Date.now(), { convertida: true }), 'Guardada en el banco de frecuentes ★');
    }
    if (m === 'cita') { el.querySelector('.cl-cita').hidden = false; el.querySelector('[name=cini]').focus(); return; }
    if (m === 'citaOk') {
      const f = el.querySelector('[name=cfecha]').value, i = el.querySelector('[name=cini]').value;
      if (!f || !i) return avisoMovil('Poné la fecha y la hora de la cita', () => {}, 'OK');
      if (Dia.yaPaso(f)) return avisoMovil('Elegí un día desde hoy', () => {}, 'OK');
      return cerrarCon({ tipo: 'cita', estado: 'activa', padreId: null, fecha: f, inicio: i, fin: null }, `Cita ${i}`);
    }
    if (m === 'algun') return cerrarCon({ estado: 'algun_dia' }, 'Guardada para algún día ☁');
    if (m === 'descartar') return cerrarCon(P.alDescartar(t), `Descartada: ${t.titulo}`);
    if (m === 'ficha') { el.remove(); return abrirFicha(id); }
  });
}

function ajustarAlto(ta) { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight}px`; }

// Lista de objetivos para elegir, con búsqueda. Se ve el camino completo de cada uno.
function selectorObjetivo(t) {
  const conHijas = new Set(datos.tareas.filter((x) => x.padreId && !P.fuera(x)).map((x) => x.padreId));
  const objetivos = datos.tareas
    .filter((x) => x.estado === 'activa' && !x.sistema && (x.objetivo || conHijas.has(x.id)) && !E.esEvento(x) && x.id !== t.id)
    .map((x) => ({ id: x.id, camino: [caminoDe(x), x.titulo].filter(Boolean).join(' › '), ambito: !!x.ambito }))
    .sort((a, b) => a.camino.localeCompare(b.camino, 'es'));
  return `<div class="fi-selector">
      <div class="fi-sel-cab"><button type="button" class="fi-volver" data-volver-ficha aria-label="Volver">‹</button><input class="fi-buscar hoja-input" placeholder="Buscar objetivo…" autocomplete="off" /></div>
      <div class="fi-sel-lista">
        <button type="button" class="fi-op ${t.padreId === 'sueltas' || !t.padreId ? 'on' : ''}" data-elegir-objetivo="sueltas">Sin ámbito</button>
        ${objetivos.map((o) => `<button type="button" class="fi-op ${o.id === t.padreId ? 'on' : ''}" data-elegir-objetivo="${o.id}">${o.ambito ? '◇ ' : '◎ '}${esc(o.camino)}</button>`).join('')}
      </div>
    </div>`;
}

// ---------- Tarea en curso: extender el bloque o seguir más tarde ----------
function abrirEnCurso(id) {
  const h = horarioDe(id);
  if (!h || !h.ini) return;
  document.getElementById('hoja-en-curso')?.remove();
  const aM = (x) => { const [a, b] = x.split(':').map(Number); return a * 60 + b; };
  const d = new Date();
  const ahora = d.getHours() * 60 + d.getMinutes();
  const finMin = h.fin ? aM(h.fin) : Math.max(aM(h.ini), ahora);
  const falta = finMin > ahora ? Math.max(15, finMin - ahora) : 30; // lo que queda del bloque (mínimo 15′; si ya terminó, 30′)
  const corre = timer?.tareaId === id;
  // Sin cronómetro, se ofrece registrar como trabajado el bloque desde su inicio hasta ahora.
  const registrable = !corre && h.tipo === 'tarea' && aM(h.ini) < ahora;
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const txt = (m) => (m < 60 ? `${m}′` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`);
  const el = document.createElement('div');
  el.id = 'hoja-en-curso';
  el.className = 'hoja-fondo';
  el.innerHTML = `<div class="hoja hoja-en-curso" role="dialog" aria-label="Tarea en curso">
      <p class="hoja-titulo">En curso</p>
      <p class="hoja-de">${esc(h.titulo)} · ${h.ini}${h.fin ? `–${h.fin}` : ''}</p>
      <p class="ec-sub">Sigo ahora: extender el bloque</p>
      <div class="hh-rapido">${[15, 30, 60].map((m) => `<button type="button" class="hh-chip" data-extender="${m}">+${m < 60 ? `${m}′` : '1 h'}</button>`).join('')}</div>
      <p class="ec-sub">Lo retomo más tarde · ${txt(falta)} que faltan</p>
      ${registrable ? `<label class="ec-registrar"><input type="checkbox" name="registrar" checked /> Registrar ${h.ini}–${hhmm(ahora)} como trabajado</label>` : ''}
      <button type="button" class="hh-hueco" data-despues><span>⤓ Próximo hueco</span><small>al siguiente espacio libre del día</small></button>
      <button type="button" class="hh-hueco" data-elegir><span>🕑 Elegir hora</span><small>hoy u otro día</small></button>
      <div class="hoja-pie">${corre ? '<button type="button" data-parar>■ Parar cronómetro</button>' : ''}<button type="button" data-cerrar>Cancelar</button></div>
    </div>`;
  document.body.appendChild(el);
  const cerrar = () => el.remove();
  // Al dejarla para más tarde: se cierra el tramo del cronómetro, o se registra el bloque trabajado.
  const cerrarTramo = () => {
    if (corre) { detenerTimer(); return; }
    if (registrable && el.querySelector('[name="registrar"]')?.checked) {
      const base = new Date(); base.setHours(Math.floor(aM(h.ini) / 60), aM(h.ini) % 60, 0, 0);
      const fin = Date.now();
      if (fin - base.getTime() >= 60000) datos.sesiones = [...datos.sesiones, { id: nuevoId(), tareaId: id, inicio: base.getTime(), fin, hecho: '', proximo: '', origen: 'movil', actualizada: fin }];
    }
  };
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) return cerrar();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.extender) {
      const nuevoFin = Math.min(1439, finMin + Number(b.dataset.extender));
      cerrar();
      return guardarHorario(h, { fecha: h.fecha, ini: h.ini, fin: sumarMin('00:00', nuevoFin) });
    }
    if ('parar' in b.dataset) { cerrar(); detenerTimer(); guardarLocal(); render(); sincronizar(); return; }
    if ('despues' in b.dataset) {
      // Se busca desde dentro de 15′ como mínimo, para que "más tarde" no la deje donde está.
      const ini = proximoHueco(h, hoyISO(), falta, Math.max(ahora + 15, finMin));
      cerrarTramo();
      cerrar();
      if (!ini) { guardarLocal(); render(); sincronizar(); return avisoMovil('No queda un hueco libre hoy: elegí la hora', () => abrirHorario(id), 'Elegir'); }
      return guardarHorario(h, { fecha: hoyISO(), ini, fin: sumarMin(ini, falta) });
    }
    if ('elegir' in b.dataset) {
      cerrarTramo(); guardarLocal(); render(); sincronizar();
      cerrar();
      abrirHorario(id, { expandido: true, durInicial: falta, nota: `faltan ${txt(falta)}` });
      const hoja = document.querySelector('#hoja-horario');
      const [fi, ff] = [hoja?.querySelector('[name="ini"]'), hoja?.querySelector('[name="fin"]')];
      if (fi && ff) { fi.value = ''; ff.value = ''; fi.focus(); }
    }
  });
}

// ---------- A clasificar (vista avanzada) ----------
// Anotar una idea, y gestos: a la derecha = para hoy, a la izquierda = descartar (los dos con Deshacer).
app.addEventListener('input', (e) => { if (e.target.classList?.contains('idea-input')) borradorIdea = e.target.value; });
app.addEventListener('input', (e) => { if (e.target.classList?.contains('rut-paso-input')) rutinas.escribir(e.target.value); });
app.addEventListener('submit', (e) => {
  if (e.target.dataset.form === 'paso') { e.preventDefault(); return rutinas.agregarPaso(); }
  if (e.target.dataset.form !== 'idea') return;
  e.preventDefault();
  const titulo = borradorIdea.replace(/\s+/g, ' ').trim();
  if (!titulo) return;
  const ahora = Date.now();
  const idea = { id: nuevoId(), titulo, estado: 'sin_clasificar', padreId: null, notas: '', creada: ahora, actualizada: ahora, completada: null };
  datos.tareas = [...datos.tareas, idea];
  borradorIdea = '';
  guardarLocal(); render(); sincronizar();
  app.querySelector('.idea-input')?.focus();
});

let gestoIdea = null;
let gestoReciente = 0;
app.addEventListener('pointerdown', (e) => {
  const li = e.target.closest('.lista.bandeja > .idea');
  if (!li || e.target.closest('button, input')) return;
  gestoIdea = { li, x: e.clientX, y: e.clientY, dx: 0, activo: false };
});
document.addEventListener('pointermove', (e) => {
  if (!gestoIdea) return;
  const dx = e.clientX - gestoIdea.x, dy = e.clientY - gestoIdea.y;
  if (!gestoIdea.activo) {
    if (Math.abs(dy) > 10) { gestoIdea = null; return; }
    if (Math.abs(dx) > 12) gestoIdea.activo = true; else return;
  }
  gestoIdea.dx = dx;
  const { li } = gestoIdea;
  li.style.transition = 'none';
  li.style.transform = `translateX(${dx}px)`;
  li.classList.toggle('a-hoy', dx > 40);
  li.classList.toggle('a-descartar', dx < -40);
});
const soltarIdea = () => {
  if (!gestoIdea) return;
  const { li, dx, activo } = gestoIdea;
  gestoIdea = null;
  if (!activo) return;
  gestoReciente = Date.now();
  const id = li.dataset.id;
  const umbral = Math.min(110, li.offsetWidth * 0.3);
  li.style.transition = 'transform 0.2s ease, opacity 0.2s ease';
  if (Math.abs(dx) < umbral) { li.style.transform = ''; li.classList.remove('a-hoy', 'a-descartar'); return; }
  li.style.transform = `translateX(${dx > 0 ? '110%' : '-110%'})`;
  li.style.opacity = '0';
  setTimeout(() => {
    const antes = { ...tarea(id) };
    const deshacer = () => { datos.tareas = datos.tareas.map((x) => (x.id === id ? { ...antes, actualizada: Date.now() } : x)); guardarLocal(); render(); sincronizar(); };
    if (dx > 0) { cambiar(id, { estado: 'activa', padreId: 'sueltas', compromiso: hoyISO() }); avisoMovil(`Para hoy: ${antes.titulo}`, deshacer); }
    else { cambiar(id, P.alDescartar(antes)); avisoMovil(`Descartada: ${antes.titulo}`, deshacer); }
    guardarLocal(); render(); sincronizar();
  }, 180);
};
document.addEventListener('pointerup', soltarIdea);
document.addEventListener('pointercancel', soltarIdea);

// ---------- Pantalla visible ----------
// Con el teclado abierto, las hojas ocupan solo lo que se ve: así su encabezado no queda fuera de la pantalla.
const vista = window.visualViewport;
const medirVista = () => {
  const raiz = document.documentElement;
  const zoom = Number(raiz.style.zoom) || 1; // la página agrandada (ancho.js) multiplica las medidas que se le ponen
  const teclado = vista.scale < 1.05 && window.innerHeight - vista.height > 120;
  raiz.classList.toggle('teclado', teclado);
  if (!teclado) return;
  raiz.style.setProperty('--vista-arriba', `${Math.max(0, Math.round(vista.offsetTop / zoom))}px`);
  raiz.style.setProperty('--vista-alto', `${Math.round(vista.height / zoom)}px`);
};
if (vista) { medirVista(); vista.addEventListener('resize', medirVista); vista.addEventListener('scroll', medirVista); }

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});

// ---------- Gesto "atrás" ----------
const irAHoy = () => { if (avanzada) acciones.pestana({ p: 'hoy' }); else if (listasSimple) acciones.listas(); };
// Lo que está abierto, de abajo hacia arriba. Cerrar un cuadro con "atrás" es lo mismo que tocar afuera.
function capasAbiertas() {
  const capas = [];
  if (avanzada ? pestana !== 'hoy' : listasSimple) capas.push(irAHoy);
  else if (diaActual() !== hoyISO()) capas.push(() => acciones.irDia({ v: null }));
  else if (app.querySelector('.viejas.abierto')) capas.push(acciones.verViejas);
  if (avanzada && pestana === 'rutinas' && rutinas.viendo()) capas.push(rutinas.volver);
  if (app.querySelector('.tarea.deslizada')) capas.push(cerrarDeslizado);
  for (const el of document.querySelectorAll('body > .hoja-fondo, body > #visor')) {
    if (el.id === 'visor') { capas.push(cerrarVisor); continue; }
    capas.push(() => (el.dataset.tipo === 'limite' ? el.remove() : el.click())); // el del límite no se cierra tocando afuera
    const volver = el.querySelector('[data-volver-ficha]'); // eligiendo el objetivo: vuelve al cuadro
    if (volver) capas.push(() => volver.click());
  }
  return capas;
}
manejarAtras(capasAbiertas, () => {
  avisoMovil('Volvé a hacer atrás para salir', () => {}, 'Quedarme');
  clearTimeout(avisoMovil.t);
  avisoMovil.t = setTimeout(() => document.getElementById('aviso-movil')?.classList.remove('visible'), 2000);
});

// ---------- Inicio ----------
// Se abrió tocando el aviso de la hora de fin: cuando esté el cronómetro, se pregunta si parar o seguir.
let pideCorte = new URLSearchParams(location.search).has('corte');
if (pideCorte) history.replaceState(history.state, '', location.pathname);
// Se abrió desde un acceso directo del ícono (manifest-movil.webmanifest): el cuadro de agregar, listo en ese tipo.
let pideAgregar = new URLSearchParams(location.search).get('agregar');
if (pideAgregar) history.replaceState(history.state, '', location.pathname);
const abrirPedido = () => {
  if (!pideAgregar || !sync.conectado()) return;
  const tipo = ['tarea', 'cita', 'info'].includes(pideAgregar) ? pideAgregar : 'tarea';
  pideAgregar = null;
  abrirAgregar(tipo);
};

render();
abrirPedido();
if (CLIENT_ID && !MODO_PRUEBA) {
  sync
    .preparar()
    .then(abrirPedido)
    .then(() => { if (sync.conectado() && avisos.activo && !MODO_PRUEBA) anotarAvisos(); }) // el teléfono puede cambiar su dirección de avisos
    .then(() => (sync.conectado() ? sincronizar() : ((estado = 'conectar'), render())))
    .then(() => { if (pideCorte) { pideCorte = false; revisarAvisos(); if (!document.getElementById('hoja-corte')) abrirPararOSeguir(); } })
    .catch(() => { estado = 'error'; mensajeError = 'No se pudo conectar con la nube'; render(); });
}
