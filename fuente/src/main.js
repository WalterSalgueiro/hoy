import { MODO_PRUEBA, franjaPrueba } from './prueba.js'; // primero: en modo prueba cambia el reloj
import './style.css';
import './mundo.css';
import './sinmarco.css';
import * as db from './db.js';
import * as L from './logic.js';
import Sortable from 'sortablejs';
import * as N from './lista.js';
import * as Ls from './listas.js';
import * as sync from './sync.js';
import * as E from './eventos.js';
import * as A from './agenda.js';
import * as C from './crono.js';
import * as V from './avisos.js';
import * as D from './destino.js';
import * as Dia from './dias.js';
import * as P from './papelera.js';
import * as I from './iconos.js';
import * as F from './foco.js';
import * as S from './estructura.js';
import * as Dep from './depende.js';
import { crearMundo, fraseLogro } from './mundo.js';
import { carpetaDe, limpiar as limpiarCarpeta } from './carpeta.js';
import { normHora } from './horas.js';

const app = document.getElementById('app');

let firmaDiaVista = ''; // ver firmaDia()
const state = {
  vista: 'inicio', // inicio | ahora | bandeja | arbol | sesion | ajustes
  busqueda: '',
  abiertos: new Set(), // claves de los objetivos desplegados (solo el camino hasta el enfocado)
  foco: null, // clave del objetivo enfocado
  rutaFoco: [],
  vistaObj: (() => { try { return localStorage.getItem('vistaObj') || 'objetivos'; } catch { return 'objetivos'; } })(),
  diferidasAbiertas: (() => { try { return localStorage.getItem('diferidasAbiertas') === '1'; } catch { return false; } })(), // vista Tareas: el grupo de las diferidas, desplegado
  posiblesAbiertos: new Set(),
  tipoNuevo: 'objetivo', // qué crea el campo de la columna Objetivos: objetivo | ambito
  verLogros: false,
  verHuecos: (() => { try { return localStorage.getItem('verHuecos') !== '0'; } catch { return true; } })(),
  panorama: false, // vista ampliada de lo completado
  rutinasAmp: false, // vista Rutinas ampliada
  rutinasAgrupar: (() => { try { return localStorage.getItem('rutinasAgrupar') || 'momento'; } catch { return 'momento'; } })(),
  panFiltro: '',
  panBusca: '',
  panRango: 'semana',
  mundo: null, // el ámbito u objetivo que se ve a pantalla completa (mundo.js)
  mundoTitulo: null, // bajo qué título entran las tareas nuevas
  mundoHechas: false,
  arrastrandoAlgo: false,
  filtroTareas: null, // objetivo por el que se filtra la vista Tareas
  destello: null, // tarea a remarcar un momento al llegar desde la vista Tareas
  revelado: null, // { fijo, ancestro }: objetivo superior abierto en el lugar de un subobjetivo fijado
  tipoHoy: 'tarea', // qué crea el campo de Planificadas HOY: tarea | cita | info
  fechaHoy: null,
  verAtrasadas: false,
  verVencen: false, // desplegar las que vencen pronto sin planificar
  verPasadas: (() => { try { return localStorage.getItem('verPasadas') === '1'; } catch { return false; } })(), // citas y franjas que ya pasaron // desplegar las tareas que quedaron sin hacer en días anteriores
  diaVista: null, // día que muestra la columna del día (null = hoy) // Próximos días: desplegar lo que está a más de una semana
  renombrando: null, // id de la tarea u objetivo que se está renombrando
  tareaId: null, // tarea abierta en el árbol
  editando: false,
  verCompletadas: false,
  hueco: null, // minutos elegidos
  verMas: false,
  wizard: null, // { id, paso, datos, sugerida }
};

let datos = { tareas: [], sesiones: [], costos: [], sesionActiva: null, horaFija: '20:00', bannerDescartado: null };

// ---------- Utilidades ----------

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const porId = (id) => datos.tareas.find((t) => t.id === id);
const enBandeja = () => datos.tareas.filter((t) => t.estado === 'sin_clasificar').sort((a, b) => a.creada - b.creada);
const minutosBandeja = (n) => Math.max(1, Math.ceil(n * 0.75));
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function aviso(texto) {
  const el = document.getElementById('aviso');
  if (!el) return;
  el.textContent = texto;
  el.classList.add('visible');
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => el.classList.remove('visible'), 2600);
}

// Una sesión olvidada abierta se cierra sola a las 3 horas o a la medianoche del día en que empezó.
const TOPE_SESION = 3 * 60 * 60 * 1000;
function limiteSesion(sa) {
  const finDia = new Date(sa.inicio); finDia.setHours(23, 59, 59, 0);
  return Math.min(sa.inicio + TOPE_SESION, finDia.getTime());
}
async function revisarSesionOlvidada() {
  const sa = datos.sesionActiva;
  if (!sa || Date.now() <= limiteSesion(sa)) return;
  const fin = limiteSesion(sa);
  await db.guardarSesion({ tareaId: sa.tareaId, inicio: sa.inicio, fin, hecho: '', proximo: '' });
  await db.guardarAjuste('sesionActiva', null);
  datos.sesionActiva = null;
  datos.sesiones = (await db.todasLasSesiones()).filter((x) => !x.borrada);
  const t = datos.tareas.find((x) => x.id === sa.tareaId);
  setTimeout(() => aviso(`La sesión de "${t?.titulo || 'una tarea'}" quedó abierta y se cerró sola a las ${horaDe(fin)}. Podés ajustarla en su ficha (tocá el nombre).`), 600);
}
setInterval(async () => { if (datos.sesionActiva && Date.now() > limiteSesion(datos.sesionActiva)) { await revisarSesionOlvidada(); render(); } }, 60_000);

async function cargar() {
  await db.asegurarSueltas();
  const [tareas, sesiones, costos, sesionActiva, horaFija, bannerDescartado] = await Promise.all([
    db.todasLasTareas(),
    db.todasLasSesiones(),
    db.costosFijos(),
    db.leerAjuste('sesionActiva'),
    db.leerAjuste('horaFija', '20:00'),
    db.leerAjuste('bannerDescartado'),
  ]);
  datos = { tareas: tareas.map((t) => C.extender(t, crono)), sesiones: sesiones.filter((s) => !s.borrada), costos, sesionActiva, horaFija, bannerDescartado, imagenes: await db.conteoImagenes() };
  await revisarSesionOlvidada();
}

async function render() {
  await cargar();
  // Conservar lo que se estaba escribiendo en los campos de ingreso.
  const previos = ['captura', 'ingreso', 'ingreso-hoy', 'ingreso-objetivo', 'nueva-rutina', 'paso-foco', 'mu-nuevo'].map((id) => ({ id, valor: document.getElementById(id)?.value || '' }));
  const enfocado = document.activeElement?.id || null;
  const focoListas = seccionListas.foco();
  const scroll = window.scrollY;
  document.getElementById('sug-frec')?.remove();
  if (state.mundo && !mundo.actual()) state.mundo = null; // se logró, se borró o ya no está
  document.body.classList.toggle('en-mundo', !!state.mundo);
  app.innerHTML = layout();
  seccionListas.poner(document.getElementById('hueco-listas'), focoListas);
  marcarSeleccion();
  for (const p of previos) {
    const el = document.getElementById(p.id);
    if (el) el.value = p.valor;
  }
  const el = enfocado && document.getElementById(enfocado);
  if (el) {
    el.focus();
    if (el.setSelectionRange && typeof el.value === 'string') el.setSelectionRange(el.value.length, el.value.length);
  }
  // Volver arriba solo al cambiar de pantalla.
  window.scrollTo({ top: state.vista === render.vistaPrevia ? scroll : 0 });
  render.vistaPrevia = state.vista;
  if (state.foco && !state.mundo && !document.querySelector('.enfocado')) enfocar([]);
  document.body.classList.toggle('modo-foco', !!state.foco && !state.mundo);
  const campoEdicion = document.querySelector('.renombrar input');
  if (campoEdicion) { campoEdicion.focus(); campoEdicion.select(); }
  pintarPaso();
  activarArrastre();
  programarSubida();
  firmaDiaVista = firmaDia();
  document.getElementById('selector-desde')?._refrescar?.();
}

// ---------- Listas ----------
const apiListas = {
  tareas: () => datos.tareas,
  hoy: () => L.hoyISO(),
  guardar: async (cambios, { que, aviso: texto }) => {
    await registrar(que);
    await db.guardarVarias(cambios);
    await render();
    if (texto) avisoDeshacer(texto);
  },
  crear: async (registro, { que }) => { await registrar(que); await db.crearRegistro(registro); await render(); },
  borrar: async (l) => { await registrar(`borrar la lista "${l.titulo}"`); await db.descartarTarea(l.id); await render(); avisoDeshacer(`Lista borrada: ${l.titulo}. Está en la Papelera`); },
};
const seccionListas = Ls.crearSeccion(apiListas);
// Pastilla de notas y listas de una tarjeta.
const etiquetaListas = (t) => Ls.etiqueta(t, datos.tareas, L.hoyISO());
const resumenListas = (t) => Ls.resumen(t, datos.tareas, L.hoyISO());

// ---------- Estructura general ----------

function layout() {
  if (state.mundo) return `${franjaPrueba('')}<main>${mundo.html(L.indexar(datos.tareas))}</main><div id="aviso" class="aviso" role="status"></div>`;
  const n = enBandeja().length;
  const tab = (v, texto) => `<button class="tab ${state.vista === v ? 'on' : ''}" data-a="ir" data-v="${v}">${texto}</button>`;
  // En el inicio la captura está en la zona de ingreso; en las demás pantallas, arriba.
  const captura = state.vista === 'inicio' ? '' : `
      <form data-form="capturar" class="captura">
        <input id="captura" name="titulo" placeholder="Anotá algo para no olvidarlo…" autocomplete="off" enterkeyhint="done" />
        <button type="submit" class="primario">Anotar</button>
      </form>`;
  return `
    ${franjaPrueba('<button type="button" data-a="recopiarPrueba">Volver a copiar mis datos</button>')}
    <header class="top">
      <div class="barra-sup">
        <h1>Tareas y objetivos <span class="version" title="Versión (año_mes_día_hora_minuto)">v${__VERSION__}</span></h1>
        ${state.vista === 'inicio'
          ? `<div class="herramientas">
              <label class="buscador">${ICONO.buscar}<input id="busqueda" type="search" placeholder="Buscar" value="${esc(state.busqueda)}" aria-label="Buscar" /></label>
              ${botonDrive()}
              <span class="fecha-hoy">${ICONO.calendario}${hoyLargo()}</span>
            </div>`
          : ''}
      </div>
      ${captura}
    </header>
    <main class="${state.vista === 'inicio' ? 'ancho' : 'angosto'}">${vista()}</main>
    ${state.vista === 'inicio' ? vistaPanorama() + vistaRutinasAmpliada() : ''}
    <div id="aviso" class="aviso" role="status"></div>`;
}

function vista() {
  // Por ahora la app es una sola pantalla: el tablero.
  state.vista = 'inicio';
  switch (state.vista) {
    case 'inicio': return vistaInicio();
    case 'arbol': return state.tareaId ? (state.editando ? vistaEditar() : vistaDetalle()) : vistaArbol();
    case 'sesion': return vistaSesion();
    case 'ajustes': return vistaAjustes();
    default: return vistaAhora();
  }
}

function bannerHoraFija() {
  const n = enBandeja().length;
  if (!n || !datos.horaFija || state.vista === 'bandeja' || state.vista === 'inicio') return '';
  const [hh, mm] = datos.horaFija.split(':').map(Number);
  const ahora = new Date();
  if (ahora.getHours() * 60 + ahora.getMinutes() < hh * 60 + mm) return '';
  if (datos.bannerDescartado === L.hoyISO()) return '';
  return `<div class="banner">
      <span>Hora de procesar la bandeja: ${plural(n, 'tarea', 'tareas')}, unos ${minutosBandeja(n)} min.</span>
      <span class="acciones"><button class="primario" data-a="procesar">Procesar</button><button data-a="masTarde">Más tarde</button></span>
    </div>`;
}

function bannerSesion() {
  const sa = datos.sesionActiva;
  if (!sa || state.vista === 'sesion') return '';
  const t = porId(sa.tareaId);
  if (!t) return '';
  return `<div class="banner sesion-en-curso">
      <span>Sesión en curso: <strong>${esc(t.titulo)}</strong></span>
      <span class="acciones"><button class="primario" data-a="ir" data-v="sesion">Volver</button></span>
    </div>`;
}

function etiquetas(t, idx) {
  const out = [];
  if (t.proposito) out.push(L.ETIQUETAS.proposito[t.proposito]);
  if (t.importancia === 3) out.push('Importante');
  if (t.hasta) {
    const d = L.diasHasta(t.hasta);
    out.push(d < 0 ? 'Vencida' : d === 0 ? 'Vence hoy' : `Vence en ${d} d`);
  }
  if (t.desde && t.desde > L.hoyISO()) out.push(`Aparece el ${L.formatoFecha(Date.parse(t.desde + 'T12:00'))}`);
  if (t.disparador === 'tiempo') out.push(`Última vez ${L.haceCuanto(L.ultimaActividad(t, datos.sesiones))}`);
  if (t.impulso === 'con') out.push('Con impulso');
  if (t.objetivo) out.unshift('Objetivo');
  return out.map((e) => `<span class="etiqueta">${esc(e)}</span>`).join('');
}

const camino = (lista) =>
  lista.length ? `<div class="camino">${lista.map((a) => esc(a.titulo)).join(' › ')}</div>` : '';

// ---------- Sincronización con Supabase ----------
// Las tareas se guardan en el navegador (IndexedDB) y, con la sesión abierta, también en tu proyecto de
// Supabase (se entra con GitHub). El celular usa esos mismos datos.

const CLIENT_ID = true; // la configuración de Supabase está en sync.js
const estadoSync = { fase: 'apagado', ultima: null }; // apagado | conectando | sincronizando | ok | reconectar | error
let firmaSubida = '';
let sincronizando = false;
let sincronizarOtraVez = false;

async function iniciarSync() {
  if (!CLIENT_ID || MODO_PRUEBA) return; // en modo prueba no se sincroniza
  try {
    await sync.preparar();
    if (sync.conectado()) await sincronizar(true);
    else if (sync.conectadoAntes()) { estadoSync.fase = 'reconectar'; pintarSync(); }
  } catch {
    estadoSync.fase = 'error';
    pintarSync();
  }
}

function botonDrive() {
  if (MODO_PRUEBA) return '<span class="boton-drive apagado" title="En modo prueba no se sincroniza">Nube apagada (prueba)</span>';
  if (!CLIENT_ID) return '';
  const hora = estadoSync.ultima ? new Date(estadoSync.ultima).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '';
  const vistas = {
    apagado: ['', 'Entrar con GitHub', 'Sincronizar las tareas en la nube (para verlas en el celular)'],
    conectando: ['', 'Abriendo GitHub…', ''],
    sincronizando: ['on', 'Sincronizando…', ''],
    ok: ['on', `Nube ✓ ${hora}`, `Sincronizado a las ${hora}${sync.usuario() ? ` (${sync.usuario()})` : ''}. Clic para sincronizar ahora.`],
    reconectar: ['pendiente', 'Volver a entrar', 'Se cerró la sesión: clic para entrar con GitHub'],
    error: ['pendiente', 'Nube: error', 'No se pudo sincronizar. Clic para reintentar.'],
  };
  const [clase, texto, titulo] = vistas[estadoSync.fase];
  return `<button class="boton-drive ${clase}" data-a="conectarDrive" title="${titulo}">${ICONO.nube}${texto}</button>`;
}

// Actualiza solo el botón, sin redibujar el tablero.
function pintarSync() {
  const el = document.querySelector('.boton-drive');
  if (el) el.outerHTML = botonDrive();
}

// Trae lo que cambió en la nube, lo junta con lo local (gana lo modificado más recientemente) y sube lo cambiado acá.
async function sincronizar(forzar = false) {
  if (MODO_PRUEBA) return;
  if (!CLIENT_ID || !sync.conectado()) {
    if (sync.conectadoAntes() && estadoSync.fase !== 'reconectar') { estadoSync.fase = 'reconectar'; pintarSync(); }
    return;
  }
  if (sincronizando) { sincronizarOtraVez = true; return; }
  let tareas = await db.foto();
  let sesiones = await db.todasLasSesiones();
  const imagenes = await db.metaImagenes();
  if (!forzar && sync.firma(tareas, sesiones, imagenes) === firmaSubida) return;

  sincronizando = true;
  estadoSync.fase = 'sincronizando';
  pintarSync();
  let cambioLocal = false;
  let cronoRemoto = null;
  try {
    const remoto = (await sync.leer()) || { tareas: [], sesiones: [] };
    cronoRemoto = remoto.crono;
    const imgsLocales = await subirImagenesPendientes();
    // Se vuelve a leer lo de acá: mientras respondía la nube pudo cambiar algo (y no hay que pisarlo).
    tareas = await db.foto();
    sesiones = await db.todasLasSesiones();
    const tUnidas = sync.fusionar(remoto.tareas, tareas);
    const sUnidas = sync.fusionar(remoto.sesiones, sesiones);
    sumarAlHistorial(remoto.tareas, tareas);
    const iUnidas = sync.fusionar(remoto.imagenes || [], imgsLocales);
    const firmaUnida = sync.firma(tUnidas, sUnidas, iUnidas);
    cambioLocal = firmaUnida !== sync.firma(tareas, sesiones, imgsLocales);
    if (cambioLocal) {
      await db.reemplazar(tUnidas, sUnidas);
      await db.fusionarImagenes(iUnidas);
    }
    sync.confirmar(); // lo traído ya quedó guardado acá
    await sync.escribir({ tareas: tUnidas, sesiones: sUnidas, imagenes: iUnidas }); // sube solo lo que cambió
    firmaSubida = firmaUnida;
    if (await adoptarCrono(cronoRemoto)) { cambioLocal = true; programarSubida(); }
    estadoSync.fase = 'ok';
    estadoSync.ultima = Date.now();
  } catch (e) {
    estadoSync.fase = e.message === 'sesion' ? 'reconectar' : 'error';
  } finally {
    sincronizando = false;
    if (cambioLocal) await render(); // llegaron cambios del celular
    pintarSync();
    if (sincronizarOtraVez) { sincronizarOtraVez = false; sincronizar(); }
  }
}

// Sube a la nube las imágenes nuevas (y las que solo estaban en Drive) y borra las eliminadas.
// Devuelve la lista (sin archivos) actualizada.
async function subirImagenesPendientes() {
  for (const r of await db.todasLasImagenes()) {
    if (!r.borrada && r.blob && !sync.idValido(r.driveId)) {
      const driveId = await sync.subirImagen(r.blob, r.nombre, r.id);
      await db.cambiarImagen(r.id, { driveId, actualizada: Date.now() });
    } else if (r.borrada && r.driveId) {
      await sync.borrarArchivo(r.driveId);
      await db.cambiarImagen(r.id, { driveId: null, actualizada: Date.now() }); // el archivo local queda por si se deshace
    }
  }
  return db.metaImagenes();
}

// Después de cada cambio se sube a la nube (con una pequeña espera para agrupar cambios seguidos).
function programarSubida() {
  if (!CLIENT_ID || !sync.conectado()) return;
  clearTimeout(programarSubida.t);
  programarSubida.t = setTimeout(() => sincronizar(), 1500);
}

// Cada minuto, y al volver a la pestaña, se traen los cambios hechos en el celular.
setInterval(() => { if (!document.hidden && sync.conectado()) sincronizar(true); }, 60_000);

// ---------- Cronómetro (compartido con el celular) y límites ----------
// El cronómetro en marcha vive en la nube (tabla "crono"): si arranca en el celular, acá se ve corriendo, y al revés.
const leerLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let crono = leerLS('crono-tablero', null); // en marcha o null
let cronoAct = Number(leerLS('crono-tablero-act', 0)) || 0;
const guardarCronoLocal = () => { try { localStorage.setItem('crono-tablero', JSON.stringify(crono)); localStorage.setItem('crono-tablero-act', String(cronoAct)); } catch { /* sin lugar */ } };
function publicarCrono() {
  const act = Math.max(Date.now(), cronoAct + 1);
  cronoAct = act;
  if (crono) crono.actualizada = act;
  guardarCronoLocal();
  if (MODO_PRUEBA || !sync.conectado()) return;
  sync.escribirCrono(crono ? { ...crono, origen: 'tablero' } : { tareaId: null, actualizada: act, origen: 'tablero' }).catch(() => {});
}
async function guardarTramo(c, fin = Date.now()) {
  if (fin - c.inicio >= 5000) await db.ponerSesion(C.sesionDe(c, fin, 'tablero'));
  // Si se siguió después de la hora de fin, queda fija en ese momento.
  const horaFin = C.finAlParar(c, porId(c.tareaId), fin);
  if (horaFin) await db.guardarTarea(c.tareaId, { horaFin });
}
async function adoptarCrono(remoto) {
  if (!remoto || (remoto.actualizada || 0) <= cronoAct) return false;
  const mismo = crono && remoto.tareaId === crono.tareaId && remoto.inicio === crono.inicio;
  if (crono && !mismo && remoto.tareaId) await guardarTramo(crono, Math.min(Date.now(), remoto.inicio));
  crono = remoto.tareaId ? { ...remoto } : null;
  cronoAct = remoto.actualizada;
  if (!mismo) document.getElementById('corte')?.remove();
  guardarCronoLocal();
  return true;
}
async function iniciarCrono(id, { minutos = null, etapaFin } = {}) {
  const anterior = crono && crono.tareaId !== id ? porId(crono.tareaId) : null;
  if (crono) { await guardarTramo(crono); crono = null; await cargar(); }
  const t = porId(id);
  // Retomar dentro de los 10′: sigue el mismo tramo y la pausa queda registrada (no cuenta como trabajado).
  const previo = C.tramoParaSeguir(id, datos.sesiones);
  if (previo) {
    await db.ponerSesion({ ...previo, borrada: true, actualizada: Date.now() });
    datos.sesiones = datos.sesiones.filter((x) => x.id !== previo.id);
    crono = { tareaId: id, inicio: previo.inicio, pausas: [...(previo.pausas || []), { inicio: previo.fin, fin: Date.now() }] };
  } else crono = { tareaId: id, inicio: Date.now() };
  Object.assign(crono, C.alEmpezar(t, datos.sesiones, { minutos, c: crono, previo }), etapaFin !== undefined ? { etapaFin, porHora: false } : {});
  publicarCrono();
  pedirPermisoNotif();
  await render();
  if (anterior) aviso(`Pausé "${anterior.titulo}" y arranqué esta`);
}
// ❚❚: guarda el tramo y, por si se había iniciado por error, ofrece descartarlo.
async function pausarCrono() {
  const c = crono;
  if (!c) return;
  const antes = C.sinExtender(porId(c.tareaId))?.horaFin || null;
  await pararCrono();
  await render();
  const guardado = datos.sesiones.find((x) => x.id === C.idSesion(c));
  if (guardado) avisoDeshacer('Tiempo guardado', () => descartarTramo(guardado, antes), 'Descartar');
}
// Descarta el cronómetro en marcha. Lo trabajado antes de retomar se conserva.
async function descartarCrono() {
  const c = crono;
  if (!c) return;
  const ahora = Date.now();
  const anterior = C.antesDeRetomar(c, 'tablero');
  crono = null;
  document.getElementById('corte')?.remove();
  publicarCrono();
  if (anterior) await db.ponerSesion(anterior);
  await render(); programarSubida();
  avisoDeshacer(anterior ? 'Descartado: queda lo de antes de retomarla' : 'Tiempo descartado', async () => {
    if (crono) await guardarTramo(c, ahora); // ya corre otra cosa: vuelve como tramo guardado
    else {
      if (anterior) await db.cambiarSesion(anterior.id, { borrada: true });
      crono = { ...c };
      publicarCrono();
    }
    await render(); programarSubida();
  });
}
async function descartarTramo(s, finAntes = null) {
  // Al pausar pudo quedar corrida la hora de fin: vuelve a la de antes.
  const fin = porId(s.tareaId)?.horaFin;
  const corrida = finAntes && fin !== finAntes ? fin : null;
  if (corrida) await db.guardarTarea(s.tareaId, { horaFin: finAntes });
  const anterior = C.antesDeRetomar(s, 'tablero');
  if (anterior) await db.ponerSesion(anterior); else await db.cambiarSesion(s.id, { borrada: true });
  await render(); programarSubida();
  avisoDeshacer(anterior ? 'Descartado: queda lo de antes de retomarla' : 'Tiempo descartado', async () => { if (corrida) await db.guardarTarea(s.tareaId, { horaFin: corrida }); await db.ponerSesion({ ...s, borrada: false, actualizada: Date.now() }); await render(); programarSubida(); });
}
const botonDescartar = '<button type="button" class="crono-x" data-a="descartarCrono" title="Descartar este tramo (iniciado por error)" aria-label="Descartar este tramo">×</button>';
async function pararCrono() {
  if (!crono) return;
  await guardarTramo(crono);
  crono = null;
  document.getElementById('corte')?.remove();
  publicarCrono();
  programarSubida();
}
function tocarPlay(id) {
  const t = porId(id);
  if (t?.limite && !C.finBloque(t)) return abrirCuantoEstaVez(id);
  iniciarCrono(id);
}
async function reajustarEtapa(id) {
  if (!crono || crono.tareaId !== id) return;
  const cambios = C.reajustar(crono, porId(id), datos.sesiones);
  if (cambios) { Object.assign(crono, cambios); publicarCrono(); }
}
const textoCrono = (id) => {
  if (crono?.tareaId !== id) { const m = Math.round(C.trabajadoHoy(id, datos.sesiones, null)); return m ? A.minCorto(m) : ''; }
  const te = C.textoEtapa(crono);
  if (te) return te.texto;
  const s = Math.round(C.trabajadoHoy(id, datos.sesiones, crono) * 60);
  return `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(Math.floor(s / 3600) ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
};
function botonCrono(t) {
  const on = crono?.tareaId === t.id;
  const te = on ? C.textoEtapa(crono) : null;
  return `<button type="button" class="crono ${on ? 'on' : ''} ${te ? 'etapa' : ''} ${te?.pasado ? 'pasado' : ''}" data-a="crono" data-id="${t.id}" title="${on ? 'Pausar' : t.limite ? `Cronometrar (límite ${A.minCorto(t.limite)} por día)` : 'Cronometrar'}" aria-label="${on ? 'Pausar' : 'Cronometrar'}"><span class="ci">${on ? '❚❚' : '▶'}</span><span class="ct" data-crono-t="${t.id}">${textoCrono(t.id)}</span></button>${on ? botonDescartar : ''}`;
}
// Notificaciones del sistema: avisan aunque estés en otra ventana (con la pestaña abierta).
function pedirPermisoNotif() { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch { /* sin permiso */ } }
function notificar(titulo, cuerpo) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const n = new Notification(titulo, { body: cuerpo, tag: 'crono', requireInteraction: true });
    n.onclick = () => { window.focus(); n.close(); };
  } catch { /* sin notificaciones */ }
}
setInterval(() => {
  if (!crono) return;
  const el = document.querySelector(`[data-crono-t="${CSS.escape(crono.tareaId)}"]`);
  if (el) { el.textContent = textoCrono(crono.tareaId); const te = C.textoEtapa(crono); el.closest('.crono')?.classList.toggle('pasado', !!te?.pasado); }
  if (Date.now() > C.limiteOlvido(crono)) { const c = crono; guardarTramo(c, C.limiteOlvido(c)).then(() => { crono = null; publicarCrono(); render(); aviso(`El cronómetro de "${porId(c.tareaId)?.titulo || 'una tarea'}" se paró solo`); }); return; }
  const a = C.avisoPendiente(crono);
  if (!a) return revisarPisados();
  const t = porId(crono.tareaId);
  if (a === 'hora') {
    Object.assign(crono, C.llegoHora(crono, t, datos.sesiones)); publicarCrono();
    notificar(`Llegó la hora de fin de ${t?.titulo || 'la tarea'}`, 'Parar o seguir');
    render();
    return abrirPararOSeguir();
  }
  if (a === 'aviso5') { crono.aviso5 = true; publicarCrono(); aviso(`Quedan 5′ de "${t?.titulo || 'la tarea'}"`); notificar('Quedan 5 minutos', t?.titulo || ''); return; }
  crono.avisoFin = true; crono.aviso5 = true; publicarCrono();
  notificar('⏰ Se terminó el tiempo', `${t?.titulo || ''}: parar, +10′ o seguir`);
  abrirCorte();
}, 1000);
// El cronómetro compartido se consulta cada 20 segundos.
setInterval(async () => {
  if (MODO_PRUEBA || !sync.conectado()) return;
  try { if (await adoptarCrono(await sync.leerCrono())) render(); } catch { /* sin conexión */ }
}, 20_000);

function abrirCuantoEstaVez(id) {
  const t = porId(id);
  if (!t) return;
  document.getElementById('corte')?.remove();
  const queda = C.quedaHoy(t, datos.sesiones);
  const hecho = Math.round(C.trabajadoHoy(id, datos.sesiones, null));
  const { chips } = C.opcionesEtapa(queda);
  const el = document.createElement('div');
  el.id = 'corte';
  el.className = 'corte-fondo';
  el.innerHTML = `<div class="corte" role="dialog" aria-label="¿Cuánto esta vez?">
      <h3>¿Cuánto esta vez?</h3>
      <p class="corte-de"></p>
      <p class="corte-sub">Hoy: ${A.minCorto(hecho)} de ${A.minCorto(t.limite)} · ${queda ? `quedan ${A.minCorto(queda)}` : 'ya usaste el límite'}</p>
      <div class="corte-chips">${queda ? `${chips.map((m) => `<button type="button" data-min="${m}">${A.minCorto(m)}</button>`).join('')}<button type="button" class="on" data-min="${queda}">Todo lo que queda · ${A.minCorto(queda)}</button>` : '<button type="button" data-igual>Empezar igual · 10′</button>'}</div>
      <div class="corte-pie"><button type="button" data-cerrar>Cancelar</button>${queda ? `<button type="button" class="primario" data-min="${queda}">Empezar</button>` : ''}</div>
    </div>`;
  el.querySelector('.corte-de').textContent = t.titulo;
  document.body.appendChild(el);
  el.querySelector('.primario, [data-igual]')?.focus();
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) return el.remove();
    const b = e.target.closest('[data-min], [data-igual]');
    if (!b) return;
    el.remove();
    if ('igual' in b.dataset) return iniciarCrono(id, { etapaFin: Date.now() + 10 * 60000 });
    iniciarCrono(id, { minutos: Number(b.dataset.min) });
  });
}
// La antelación de los avisos se elige en el celular; acá se consulta para advertir a la misma hora.
let antelacion = { activo: false };
async function traerAntelacion() {
  if (MODO_PRUEBA || !sync.conectado()) return;
  try { antelacion = { ...V.POR_DEFECTO, ...(await sync.leerAntelacion()) }; } catch { /* sin conexión: se advierte al empezar */ }
}
setTimeout(traerAntelacion, 4000);
setInterval(traerAntelacion, 10 * 60_000);
// Lo que está por pisar el cronómetro. Cada advertencia sale una vez por arranque.
const pisadosAhora = () => (crono ? V.pisados(datos.tareas, antelacion, { id: crono.tareaId, inicio: crono.inicio, fin: crono.finHora, sigue: C.sigue(crono) }) : []);
const clavePisado = (x) => `${crono.inicio}|${x.clave}|${x.etapa}`;
function revisarPisados() {
  if (document.getElementById('corte')?.dataset.tipo === 'limite') return;
  const ya = leerLS('hoy-pisados-tablero', []);
  const nuevos = pisadosAhora().filter((x) => !ya.includes(clavePisado(x)));
  if (!nuevos.length) return;
  notificar(V.textoPisado(nuevos[0]), `Estás con ${porId(crono.tareaId)?.titulo || 'una tarea'}: parar o seguir`);
  abrirPararOSeguir();
}
// Llegó la hora de fin, o empieza otra cosa: Parar o Seguir. Si no se elige, se sigue.
function abrirPararOSeguir() {
  if (!crono) return;
  const id = crono.tareaId, t = porId(id), xs = pisadosAhora();
  const porHora = C.sigue(crono) && !crono.siguio;
  if (!porHora && !xs.length) return;
  localStorage.setItem('hoy-pisados-tablero', JSON.stringify([...leerLS('hoy-pisados-tablero', []), ...xs.map(clavePisado)].slice(-60)));
  document.getElementById('corte')?.remove();
  const linea = (x) => `${V.textoPisado(x)} (${x.hora})`;
  const el = document.createElement('div');
  el.id = 'corte';
  el.className = 'corte-fondo';
  el.dataset.tipo = 'hora';
  el.innerHTML = `<div class="corte" role="alertdialog" aria-label="Parar o seguir">
      <h3>${porHora ? '⏰ Llegó la hora de fin' : `⚠ ${esc(linea(xs[0]))}`}</h3>
      <p class="corte-de"></p>
      <p class="corte-sub">Hoy: ${A.minCorto(Math.round(C.trabajadoHoy(id, datos.sesiones, crono)))}</p>
      ${xs.slice(porHora ? 0 : 1).map((x) => `<p class="corte-pisa">⚠ ${esc(linea(x))}</p>`).join('')}
      <div class="corte-dos"><button type="button" data-parar>■ Parar</button><button type="button" class="primario" data-seguir>▶ Seguir</button></div>
      <p class="corte-sub">${t?.horaFin && t.compromiso === L.hoyISO() ? 'Si seguís, la hora de fin se corre sola.' : 'Si seguís, el cronómetro no se detiene.'}</p>
    </div>`;
  el.querySelector('.corte-de').textContent = porHora ? t?.titulo || '' : `Estás con ${t?.titulo || 'una tarea'}`;
  document.body.appendChild(el);
  el.addEventListener('click', async (e) => {
    const parar = e.target.closest('[data-parar]');
    if (!parar && e.target !== el && !e.target.closest('[data-seguir]')) return;
    el.remove();
    if (!crono || crono.tareaId !== id) return;
    if (parar) { await pararCrono(); await render(); return aviso('Tiempo registrado'); }
    if (C.sigue(crono) && !crono.siguio) { crono.siguio = true; publicarCrono(); }
  });
}
function abrirCorte() {
  if (!crono) return;
  const id = crono.tareaId;
  const t = porId(id);
  document.getElementById('corte')?.remove();
  const hecho = Math.round(C.trabajadoHoy(id, datos.sesiones, crono));
  const pend = datos.tareas.filter((x) => x.estado === 'activa' && x.compromiso === L.hoyISO() && !E.esEvento(x));
  const sigue = C.queSigue(pend, id);
  const el = document.createElement('div');
  el.id = 'corte';
  el.className = 'corte-fondo';
  el.dataset.tipo = 'limite';
  el.innerHTML = `<div class="corte" role="alertdialog" aria-label="Se terminó el tiempo">
      <h3>⏰ Se terminó el tiempo</h3>
      <p class="corte-de"></p>
      <p class="corte-sub">Hoy: ${A.minCorto(hecho)}${t?.limite ? ` de ${A.minCorto(t.limite)}` : ''}</p>
      <button type="button" class="primario grande" data-parar>■ Parar</button>
      ${C.puedeProrroga(t) ? '<button type="button" class="corte-op" data-prorroga><b>+10′ y cierro</b><small>una sola vez por día</small></button>' : ''}
      ${sigue ? `<button type="button" class="corte-op" data-sigue="${sigue.id}"><b>▶ Seguir con ${esc(sigue.titulo)}</b><small>${sigue.hora ? `tenía hora ${sigue.hora}` : 'lo próximo de hoy'}</small></button>` : ''}
      <button type="button" class="corte-link" data-seguir>Seguir igual</button>
    </div>`;
  el.querySelector('.corte-de').textContent = t?.titulo || '';
  document.body.appendChild(el);
  el.querySelector('[data-parar]').focus();
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('parar' in b.dataset) { await pararCrono(); await render(); return abrirCuandoSigues(id); }
    if ('prorroga' in b.dataset) {
      el.remove();
      Object.assign(crono, { etapaFin: Math.max(Date.now(), crono.etapaFin) + 10 * 60000, avisoFin: false, aviso5: true });
      publicarCrono();
      await db.guardarTarea(id, { prorroga: C.hoy() });
      await render(); programarSubida();
      return aviso('10′ más y cerrás');
    }
    if (b.dataset.sigue) { await pararCrono(); return tocarPlay(b.dataset.sigue); }
    if ('seguir' in b.dataset) { el.remove(); crono.seguir = true; publicarCrono(); render(); }
  });
}
function abrirCuandoSigues(id) {
  const t = porId(id);
  if (!t || t.estado === 'completada') return;
  const el = document.createElement('div');
  el.id = 'corte';
  el.className = 'corte-fondo';
  el.innerHTML = `<div class="corte" role="dialog" aria-label="¿Cuándo seguís?">
      <h3>¿Cuándo seguís?</h3><p class="corte-de"></p>
      <div class="corte-chips"><button type="button" data-luego>Más tarde hoy</button><button type="button" data-manana>Mañana</button><button type="button" data-cerrar>Así está</button></div>
    </div>`;
  el.querySelector('.corte-de').textContent = t.titulo;
  document.body.appendChild(el);
  el.addEventListener('click', async (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) return el.remove();
    if (e.target.closest('[data-luego]')) {
      el.remove();
      const fila = document.querySelector(`[data-drag-id="${CSS.escape(id)}"]`);
      return fila ? abrirHorario(id, fila) : null;
    }
    if (e.target.closest('[data-manana]')) {
      el.remove();
      const m = new Date(); m.setDate(m.getDate() + 1);
      await registrar(`pasar "${t.titulo}" a mañana`);
      await db.guardarTarea(id, { compromiso: isoDe(m), hora: null, horaFin: null });
      await render(); programarSubida();
      avisoDeshacer('Sigue mañana');
    }
  });
}
// Menú del límite por día: clic derecho en el ▶ o clic en la pastilla ⏳.
function abrirMenuLimite(id, ancla) {
  cerrarSelectorDesde();
  const t = porId(id);
  if (!t) return;
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde menu-limite';
  const llevas = Math.round(C.trabajadoHoy(id, datos.sesiones, crono));
  el.innerHTML = `<p class="sd-titulo">⏳ Límite por día</p><p class="sd-ayuda hz-de"></p>
    <div class="hz-fila">${[0, 30, 45, 60, 90, 120].map((m) => `<button type="button" class="hz-chip ${Number(t.limite || 0) === m ? 'on' : ''}" data-lim="${m}">${m ? A.minCorto(m) : 'Sin'}</button>`).join('')}</div>
    ${llevas ? `<p class="sd-ayuda chica">Hoy llevás ${A.minCorto(llevas)}.</p>` : ''}`;
  el.querySelector('.hz-de').textContent = t.titulo;
  document.body.appendChild(el);
  const r = ancla.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${r.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - el.offsetHeight - 6) : r.bottom + 6}px`;
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-lim]');
    if (!b) return;
    cerrarSelectorDesde();
    const n = Number(b.dataset.lim) || null;
    if (n === (t.limite || null)) return;
    await registrar(`límite de "${t.titulo}"`);
    await db.guardarTarea(id, { limite: n });
    await render(); await reajustarEtapa(id); programarSubida();
    avisoDeshacer(n ? `Límite: ${A.minCorto(n)} por día` : 'Sin límite');
  });
}
document.addEventListener('contextmenu', (e) => {
  const b = e.target.closest?.('.crono[data-a="crono"]');
  if (!b) return;
  e.preventDefault();
  abrirMenuLimite(b.dataset.id, b);
});
function selectLimite(actual) {
  const ops = [0, 15, 30, 45, 60, 90, 120, 180];
  if (actual && !ops.includes(actual)) ops.push(actual);
  return `<select name="limite" aria-label="Límite por día">${ops.sort((a, b) => a - b).map((m) => `<option value="${m}" ${Number(actual || 0) === m ? 'selected' : ''}>${m ? A.minCorto(m) : 'Sin límite'}</option>`).join('')}<option value="otro">Otro…</option></select>`;
}

// ---------- Inicio: tablero ----------

const ICONO_HUECOS = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="3" width="16" height="5" rx="1.5"/><path d="M4 12h2M9 12h2M14 12h2M19 12h1"/><rect x="4" y="16" width="16" height="5" rx="1.5"/></svg>';
const ICONO = {
  nota: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
  personas: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14.2c2.9.3 5 2.6 5 5.8"/></svg>',
  bandeja: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/></svg>',
  lista: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  objetivo: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>',
  buscar: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  ambito: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l9 9-9 9-9-9z"/></svg>',
  logro: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.5"/></svg>',
  rutina: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
  saltear: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4l10 8-10 8z"/><path d="M19 5v14"/></svg>',
  bandera: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
  historial: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>',
  reloj_arena: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"/></svg>',
  calendario: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/></svg>',
  lapiz: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  tacho: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  sol: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  nube: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 9.5 4.25 4.25 0 0 0 7 18z"/></svg>',
  reloj: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M10 2h4"/></svg>',
  info: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  imagen: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/></svg>',
  mas: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg>',
  menos: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  mover: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h6l2 2h8v11H4z"/><path d="M10 13.5h5M13 11l2.5 2.5L13 16"/></svg>',
  posible: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8" stroke-dasharray="3 4"/></svg>',
  estrella: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.3L12 17.4l-5.6 3 1.1-6.3L3 9.7l6.2-.9z"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
};

const asa = '<span class="asa" aria-hidden="true">⋮⋮</span>';

function hoyLargo() {
  const s = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Un objetivo es una tarea marcada como tal, o cualquier tarea que ya tiene tareas adentro.
function esObjetivo(t, idx) {
  return t.objetivo || (idx.hijas.get(t.id) || []).some((h) => h.estado === 'activa' || h.estado === 'completada');
}

// Cuándo se logra: se ve al pasar el mouse por el nombre de un objetivo.
// El resultado puede tener varias líneas; las que empiezan con "-" son condiciones (no se tildan: lo único que se tilda son las tareas).
function partesResultado(o) {
  return (o?.resultado || '').split('\n').map((l) => l.trimEnd()).filter((l) => l.trim()).map((l) => {
    const m = l.match(/^\s*[-•]\s*(?:\[[ xX]?\]\s*)?(.*)$/);
    return m ? { tipo: 'crit', txt: m[1].trim() } : { tipo: 'texto', txt: l.trim() };
  });
}
// Atributo para el globo: muestra el resultado (con sus criterios); si no tiene, el texto emergente común (o nada).
const conLogro = (o) => !!o?.resultado && !o.ambito; // el de un ámbito quedó guardado, pero no se muestra
const globo = (o, sinResultado = '') => (conLogro(o) ? `data-globo-id="${o.id}"` : sinResultado ? `title="${esc(sinResultado)}"` : '');
const htmlResultado = (o) => partesResultado(o).map((p) => (p.tipo === 'texto' ? `<p class="res-texto">${esc(p.txt)}</p>` : `<span class="res-crit"><span aria-hidden="true">•</span><span>${esc(p.txt)}</span></span>`)).join('');

// Globo tipo viñeta que reemplaza al texto emergente del navegador en los objetivos.
let globoEl = null;
function mostrarGlobo(el) {
  ocultarGlobo();
  globoEl = document.createElement('div');
  globoEl.className = 'globo';
  globoEl.setAttribute('role', 'tooltip');
  const o = porId(el.dataset.globoId);
  if (!conLogro(o)) return ocultarGlobo();
  globoEl.innerHTML = `${el.dataset.nombre ? `<p class="globo-nombre">${esc(el.dataset.nombre)}</p>` : ''}${htmlResultado(o)}`;
  document.body.appendChild(globoEl);
  const r = el.getBoundingClientRect();
  const w = globoEl.offsetWidth, h = globoEl.offsetHeight;
  const izq = Math.max(8, Math.min(r.left + 8, innerWidth - w - 8));
  const abajo = r.bottom + h + 14 < innerHeight;
  globoEl.style.left = `${izq}px`;
  globoEl.style.top = `${abajo ? r.bottom + 10 : r.top - h - 10}px`;
  globoEl.classList.add(abajo ? 'abajo' : 'arriba');
  globoEl.style.setProperty('--punta', `${Math.max(14, Math.min(r.left + Math.min(r.width / 2, 40) - izq, w - 14))}px`);
}
function ocultarGlobo() { globoEl?.remove(); globoEl = null; }
document.addEventListener('mouseover', (e) => {
  const el = e.target.closest?.('[data-globo-id]');
  if (el) mostrarGlobo(el);
});
document.addEventListener('mouseout', (e) => {
  const el = e.target.closest?.('[data-globo-id]');
  if (el && !el.contains(e.relatedTarget)) ocultarGlobo();
});
document.addEventListener('pointerdown', ocultarGlobo, true);
window.addEventListener('scroll', ocultarGlobo, true);

function titulo(t, clase) {
  if (state.renombrando === t.id) {
    const idxR = L.indexar(datos.tareas);
    const extra = t.estado === 'posible'
      ? `<input name="condicion" value="${esc(t.condicion || '')}" placeholder="si… (cuándo haría falta, opcional)" aria-label="Condición" autocomplete="off" class="renombrar-extra" />`
      : !E.esEvento(t) && esObjetivo(t, idxR) && !t.sistema
        ? `${t.ambito ? '' : `<textarea name="resultado" rows="${Math.max(2, (t.resultado || '').split('\n').length)}" placeholder="Se logra cuando… (opcional) · Shift+Enter: otra línea" aria-label="Se logra cuando" class="renombrar-extra renombrar-resultado">${esc(t.resultado || '')}</textarea>`}
          <span class="renombrar-tipo">
            <label class="chk-ambito"><input type="checkbox" name="ambito" ${t.ambito ? 'checked' : ''} /> Es un ámbito (nunca termina)</label>
            ${t.ambito ? `<span class="colores">${COLORES_AMBITO.map((c) => `<label class="color" style="--c:${c}"><input type="radio" name="color" value="${c}" ${colorAmbito(t) === c ? 'checked' : ''} aria-label="Color ${c}" /></label>`).join('')}</span>` : ''}
          </span>`
        : '';
    const horas = ''; // la fecha y las horas se cambian tocando la hora (cuadro "Horario")
    return `<form data-form="renombrar" data-id="${t.id}" class="renombrar ${clase} ${horas ? 'con-horas' : ''}">
        <input name="titulo" value="${esc(t.titulo)}" aria-label="Editar título" autocomplete="off" />
        ${horas}${extra}
        <button type="submit" class="oculto" tabindex="-1">Guardar</button>
      </form>`;
  }
  if (conLogro(t)) return `<span class="${clase} con-resultado" data-editable="${t.id}" ${globo(t)}>${esc(t.titulo)}</span>`;
  return `<span class="${clase}" data-editable="${t.id}" title="${esc(t.titulo)}">${esc(t.titulo)}</span>`;
}

// ---------- Disponible desde ----------
// "desde" no es una fecha para hacerla: antes de ese día la tarea queda diferida y no compite con las de hoy.
const diferida = (t) => !!t.desde && t.desde > L.hoyISO();
const nuevaHoy = (t) => t.desde === L.hoyISO() && t.estado === 'activa';

function marcasDisponibilidad(t, corto = false) {
  if (t.estado !== 'activa') return '';
  if (diferida(t)) return `<button class="chip-desde" data-a="diferir" data-id="${t.id}" title="Diferida: disponible desde el ${Dia.fechaDia(t.desde)}. Tocá para cambiarla.">${ICONO.reloj_arena}${corto ? '' : 'Disponible desde: '}${Dia.nombreDia(t.desde)}</button>`;
  if (nuevaHoy(t)) return '<span class="chip-nueva" title="Se activó hoy">nueva hoy</span>';
  return '';
}
// ---------- Vencimiento ----------
// Solo para plazos reales. Gris; ámbar cuando faltan 3 días o menos; rojo el día que vence y después.
function chipVence(t) {
  if (!t.hasta || t.estado !== 'activa') return '';
  const n = L.diasHasta(t.hasta);
  const clase = n <= 0 ? 'vencida' : n <= 3 ? 'pronto' : '';
  const txt = n < 0 ? `venció hace ${-n} día${n === -1 ? '' : 's'}` : n === 0 ? 'vence hoy' : `vence en ${n} día${n === 1 ? '' : 's'}`;
  const cuando = n < 0 ? txt : n === 0 ? txt : n === 1 ? 'vence mañana' : `<span class="cv-palabra">vence </span>${Dia.nombreDia(t.hasta)}`;
  return `<button class="chip-vence ${clase}" data-a="vence" data-id="${t.id}" title="${txt} (${Dia.fechaDia(t.hasta)}). Tocá para cambiarlo.">${ICONO.bandera}${cuando}</button>`;
}
function botonesEdicion(t, envolver = true) {
  const frec = t.estado === 'activa' && !t.objetivo && !t.sistema && !E.esEvento(t) && !t.origen
    ? `<button class="ico ico-frec" data-a="guardarFrecuente" data-id="${t.id}" title="Guardar como frecuente (banco de tareas que se repiten sin fecha fija)" aria-label="Guardar como frecuente">★</button>`
    : '';
  const nota = !t.objetivo && !t.sistema ? `<button class="ico ico-nota" data-a="ficha" data-id="${t.id}" title="Notas e imágenes" aria-label="Notas e imágenes">${ICONO.nota}</button>` : '';
  const botones = `${frec}${nota}<button class="ico" data-a="editarT" data-id="${t.id}" title="Editar" aria-label="Editar">${ICONO.lapiz}</button>
      <button class="ico peligro" data-a="eliminar" data-id="${t.id}" title="Eliminar" aria-label="Eliminar">${ICONO.tacho}</button>`;
  return envolver ? `<span class="acciones-item">${botones}</span>` : botones;
}

// Chip del objetivo raíz (las sueltas no llevan nada). Al tocarlo se abre en la vista Objetivos.
function chipObjetivo(t, idx = L.indexar(datos.tareas)) {
  const anc = L.ancestros(t, idx).filter((a) => !a.sistema);
  if (!anc.length) return '';
  const con = [anc[anc.length - 1], anc[0]].find(conLogro);
  const completo = `${anc.map((a) => a.titulo).join(' › ')} · ver solo ese objetivo`;
  const amb = anc[0].ambito;
  return `<button type="button" class="chip-raiz chip-dia-obj ${amb ? 'de-ambito' : ''}" ${amb ? `style="--c-amb: ${colorAmbito(anc[0])}"` : ''} data-a="irAObjetivo" data-id="${anc[anc.length - 1].id}" data-tarea="${t.id}" ${globo(con, completo)} data-nombre="${esc(anc.map((a) => a.titulo).join(' › '))}">${amb ? ICONO.ambito : ICONO.objetivo}<span class="chip-txt">${esc(anc[0].titulo)}${anc.length > 1 ? `<span class="chip-sub"> › ${esc(anc[anc.length - 1].titulo)}</span>` : ''}</span></button>`;
}

// ---------- Fila de tarea de dos líneas ----------
// Línea 1: nombre. Línea 2: objetivo (o "suelta") y, como pastillas, los datos que tenga: ⚑ vence, 📅 día, ⏳ desde, límite, nota, imágenes.
// A la derecha, en lugares fijos: 📅 Reprogramar y ⋯ (al pasar el mouse) · la cuenta de la hora · ▶ (o ☀ fuera de la columna del día).
function fechasFila(t, { conDia = false, conDesde = true } = {}) {
  const desde = conDesde && diferida(t) ? `<button class="chip-desde" data-a="diferir" data-id="${t.id}" title="Diferida: disponible desde el ${Dia.fechaDia(t.desde)}. Tocá para cambiarla.">${ICONO.reloj_arena}${Dia.nombreDia(t.desde)}</button>` : '';
  const esHoyMismo = t.compromiso === L.hoyISO();
  const dia = !conDia || (esHoyMismo && !t.hora) ? '' // el ☀ ya dice que es de hoy
    : esHoyMismo ? `<button class="chip-plan" data-a="horario" data-id="${t.id}" title="Hoy a las ${t.hora}">${ICONO.reloj}${t.hora}</button>`
    : t.compromiso && t.compromiso > L.hoyISO() ? `<button class="chip-plan" data-a="plan" data-id="${t.id}" title="Planificada para ${esc(paraDia(t.compromiso))}${t.hora ? ` a las ${t.hora}` : ''}">${ICONO.calendario}${Dia.nombreDia(t.compromiso)}${t.hora ? ` ${t.hora}` : ''}</button>` : '';
  return `${chipVence(t)}${dia}${desde}`;
}

// Bloque de hora a la izquierda de una tarea con hora (o una rutina), con su cuenta y su avance.
// vacia: sin hora se reserva igual la columna con "+ hora" (columna del día), para que los títulos queden alineados.
function bloqueHora(t, { vacia = false, aviso = false } = {}) {
  if (!t.hora) return vacia ? `<span class="f2-hora sin-hora ${aviso ? 'falta' : ''}" data-a="horario" data-id="${t.id}" title="${aviso ? 'Un bloque necesita horario: tocá para ponérselo' : 'Ponerle horario'}" role="button"><b>+ hora</b></span>` : '';
  const e = A.estadoHora(t);
  return `<span class="f2-hora ${e ? e.estado : ''}" data-hora-de="${t.id}" data-a="horario" data-id="${t.id}" title="Cambiar el horario" role="button"><b>${t.hora}</b>${t.horaFin ? `<small>${A.duracion(t.hora, t.horaFin)}</small>` : ''}</span>`;
}
// Superposiciones del día que se está mirando (se calculan al dibujar la columna del día).
let choquesDia = new Map();
const marcaChoque = (id) => { const o = choquesDia.get(id); return o ? `<button type="button" class="marca-choque" data-a="resolverChoque" data-id="${id}" title="${esc(A.textoChoque(o))} · tocá para resolverlo" aria-label="${esc(A.textoChoque(o))}">⚠</button>` : ''; };
// Texto para el aviso al reservar: vacío si no choca con nada.
const choqueDe = (id, dia) => { if (!dia) return ''; const o = A.superposiciones(A.franjasDelDia(datos.tareas, dia, E.esEvento)).get(id); return o ? ` · ⚠ ${A.textoChoque(o)}` : ''; };

function pastillaHora(t) {
  const e = t.hora && A.estadoHora(t);
  if (!e || !e.texto) return '';
  return `<span class="cuenta-hora ${e.estado}" data-cuenta-hora="${t.id}">${textoCuentaHora(t.id, e)}</span>`;
}
// Sin el cronómetro, "termina en…", para no confundirlo con el tiempo trabajado.
const textoCuentaHora = (id, e) => (crono?.tareaId !== id ? e.texto.replace(/^quedan /, 'termina en ') : C.sigue(crono) ? 'siguiendo' : e.texto);

// diaFijo: el día, siempre a la vista a la derecha (pestaña Tareas).
function fila2({ t, clases = '', atributos = '', izquierda = '', fechas = '', conHora = false, diaFijo = '' }) {
  const hoy = t.estado === 'activa' && t.compromiso === L.hoyISO();
  const botonHoy = `<button class="ico compromiso ${hoy ? 'on' : ''}" data-a="compromiso" data-id="${t.id}" title="${hoy ? 'Planificada para hoy: tocá para cambiarla' : 'Me comprometo a hacerla hoy'}" aria-pressed="${hoy}">${ICONO.sol}</button>`;
  const n = datos.imagenes?.[t.id];
  const nueva = nuevaHoy(t) ? '<span class="chip-nueva" title="Se activó hoy">nueva hoy</span>' : '';
  const datosFila = `${fechas}
          ${conHora && t.limite && t.estado === 'activa' ? `<button type="button" class="chip-limite" data-a="menuLimite" data-id="${t.id}" title="Límite por día: ${A.minCorto(t.limite)} · tocá para cambiarlo">⏳ ${A.minCorto(t.limite)}</button>` : ''}
          ${t.notas?.trim() || Ls.tiene(t) ? `<button class="chip-dato" data-a="ficha" data-id="${t.id}" title="${esc(resumenListas(t))}" aria-label="Ver notas y listas">${etiquetaListas(t) || `${ICONO.nota}<span>nota</span>`}</button>` : ''}
          ${n ? `<button class="chip-img" data-a="verImagenes" data-id="${t.id}" title="Ver imágenes" aria-label="Ver ${n} imagen${n === 1 ? '' : 'es'}">${ICONO.imagen}${n}</button>` : ''}${nueva}`;
  return `<div class="item fila2 ${hoy ? 'comprometida' : ''} ${diferida(t) ? 'diferida' : ''} ${state.destello === t.id ? 'destello' : ''} ${clases}" data-drag-id="${t.id}" ${atributos}>
      <button class="caja" data-a="toggle" data-id="${t.id}" aria-label="Completar"></button>
      ${conHora ? bloqueHora(t, { vacia: true }) : ''}
      <span class="f2-cuerpo">
        <span class="f2-l1">${titulo(t, 'item-texto')}</span>
        <span class="f2-l2"><span class="f2-izq">${izquierda}${datosFila}</span></span>
      </span>
      <span class="f2-der">
        ${conHora ? marcaChoque(t.id) : ''}
        <span class="f2-pila"><span class="f2-acc"><button type="button" class="ico" data-a="reprogramar" data-id="${t.id}" title="Reprogramar" aria-label="Reprogramar" aria-haspopup="menu">${ICONO.calendario}</button><button type="button" class="ico" data-a="menuFila" data-id="${t.id}" title="Más acciones" aria-label="Más acciones" aria-haspopup="menu">${ICONO.mas}</button></span>${conHora ? `<span class="f2-cuenta">${pastillaHora(t)}</span>` : ''}</span>
        ${conHora ? `${t.compromiso === L.hoyISO() && t.estado === 'activa' ? botonCrono(t) : ''}` : diaFijo && hoy ? '' : botonHoy}${diaFijo}
      </span>
      ${asa}
    </div>`;
}

// ---------- Menús de la fila: 📅 Reprogramar y ⋯ ----------
function abrirMenuFila(id, ancla, clase, html) {
  const previo = document.getElementById('selector-desde');
  const mismo = previo?.dataset.menu === `${clase}:${id}` && !ancla.punto;
  cerrarSelectorDesde();
  if (mismo) return null; // segundo toque en el mismo botón: se cierra
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = `selector-desde menu-fila ${clase}`;
  el.dataset.menu = `${clase}:${id}`;
  el.setAttribute('role', 'menu');
  el.innerHTML = html;
  document.body.appendChild(el);
  const r = ancla.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(ancla.punto ? r.left : r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${r.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - el.offsetHeight - 6) : r.bottom + 6}px`;
  const fila = ancla.fila || ancla.closest?.('.item');
  fila?.classList.add('abierta');
  el._alCerrar = () => fila?.classList.remove('abierta');
  // ↑ ↓ recorren el menú.
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const bs = [...el.querySelectorAll('button.mf')];
    bs[(bs.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]?.focus();
  });
  el.querySelector('button.mf')?.focus({ preventScroll: true });
  return el;
}
const opcionFila = (m, icono, texto, dato = '', clase = '') => `<button type="button" role="menuitem" class="mf ${clase}" data-m="${m}">${icono}<span>${texto}</span>${dato ? `<small>${esc(dato)}</small>` : ''}</button>`;
// Un punto fijo como ancla, para cuadros que se abren después de cerrar el menú o de redibujar la fila.
const anclaFija = (el) => { const r = el.getBoundingClientRect(); return { getBoundingClientRect: () => r, closest: () => null }; };

function abrirReprogramar(id, ancla) {
  const t = porId(id);
  if (!t) return;
  const hoy = L.hoyISO();
  const dia = (n) => isoMasDe(hoy, n);
  const el = abrirMenuFila(id, ancla, 'mf-reprogramar', `
    ${Dia.atajosDia().map(([nombre, iso], n) => opcionFila(`dia${n}`, n ? ICONO.calendario : ICONO.sol, nombre, Dia.fechaDia(iso), iso === t.compromiso ? 'elegido' : '')).join('')}
    <label class="mf mf-fecha">${ICONO.calendario}<span>Otro día…</span>${t.compromiso && t.compromiso > dia(2) ? `<small>${esc(Dia.nombreDia(t.compromiso))}</small>` : ''}<input type="date" min="${hoy}" aria-label="Otro día" /></label>
    ${t.compromiso ? opcionFila('sacar', ICONO.menos, 'Sin fecha', 'sigue en su objetivo') : ''}
    <span class="mf-sep"></span>
    ${opcionFila('hora', ICONO.reloj, t.hora ? 'Cambiar hora…' : 'Ponerle hora…', t.hora ? `${t.hora}${t.horaFin ? `–${t.horaFin}` : ''}` : '')}`);
  if (!el) return;
  const fija = anclaFija(ancla);
  const fecha = el.querySelector('input');
  fecha.addEventListener('click', () => { try { fecha.showPicker?.(); } catch { /* se escribe */ } });
  fecha.addEventListener('change', () => { if (fecha.value < hoy) return; cerrarSelectorDesde(); planificarEn(id, fecha.value); });
  el.addEventListener('click', (e) => {
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (!m) return;
    cerrarSelectorDesde();
    if (m === 'hora') return abrirHorario(id, fija);
    planificarEn(id, { dia0: hoy, dia1: dia(1), dia2: dia(2), sacar: null }[m]);
  });
}
function abrirMasAcciones(id, ancla) {
  const t = porId(id);
  if (!t) return;
  const objetivo = t.padreId && t.padreId !== db.SUELTAS ? porId(t.padreId)?.titulo : 'Sin ámbito';
  const el = abrirMenuFila(id, ancla, 'mf-acciones', `
    ${opcionFila('ficha', ICONO.nota, 'Abrir ficha', 'o tocá el nombre')}
    ${opcionFila('mover', ICONO.mover, 'Mover a…', objetivo)}
    ${opcionFila('vence', ICONO.bandera, 'Vence…', t.hasta ? Dia.nombreDia(t.hasta) : 'sin fecha')}
    ${opcionFila('desde', ICONO.reloj_arena, 'Disponible desde…', diferida(t) ? Dia.nombreDia(t.desde) : '')}
    <span class="mf-sep"></span>
    ${opcionFila('posible', ICONO.posible, 'Pasar a posible')}
    ${t.origen ? '' : opcionFila('frecuente', ICONO.estrella, 'Guardar como frecuente')}
    ${opcionFila('rutina', ICONO.rutina, 'Convertir en rutina…')}
    <span class="mf-sep"></span>
    ${opcionFila('eliminar', ICONO.tacho, 'Eliminar', '', 'peligro')}`);
  if (!el) return;
  const fija = anclaFija(ancla);
  el.addEventListener('click', (e) => {
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (!m) return;
    cerrarSelectorDesde();
    if (m === 'ficha') abrirFicha(id, fija);
    else if (m === 'mover') abrirSelectorObjetivo(fija, { actual: t.padreId, excluir: id, titulo: `Mover "${t.titulo}" a…`, alElegir: (d) => moverTarea(id, d) });
    else if (m === 'vence') abrirSelectorVence(id, fija);
    else if (m === 'desde') abrirSelectorDesde(id, fija);
    else if (m === 'posible') acciones.hacerPosible({ id });
    else if (m === 'frecuente') guardarFrecuente(id);
    else if (m === 'rutina') abrirFicha(id, fija, { convertir: true });
    else if (m === 'eliminar') acciones.eliminar({ id });
  });
}
// Cambia el objetivo de una tarea o rutina; una idea, además, queda clasificada.
function moverTarea(id, destino) {
  const t = porId(id);
  if (!t) return;
  if (esObjetivo(t, L.indexar(datos.tareas)) && destino !== db.SUELTAS && !S.recibeObjetivos(porId(destino))) return aviso('Un objetivo va directo en un ámbito');
  if (t.estado === 'sin_clasificar' || t.estado === 'algun_dia') return clasificarIdea(id, { estado: 'activa', padreId: destino }, `Guardada en ${destino === db.SUELTAS ? 'Sin ámbito' : D.caminoDe(destino, new Map(datos.tareas.map((x) => [x.id, x])))}`);
  return moverRutina(id, destino);
}
document.addEventListener('contextmenu', (e) => {
  const fila = e.target.closest?.('.item.fila2[data-drag-id]:not(.ocurrencia), .mu-t[data-t]');
  if (!fila || e.target.closest('.crono, input, textarea, a')) return;
  e.preventDefault();
  const r = { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, width: 0, height: 0 };
  abrirMasAcciones(fila.dataset.dragId || fila.dataset.t, { punto: true, fila, getBoundingClientRect: () => r });
});
// Un clic en el nombre abre la ficha; doble clic lo deja editar (se espera un instante para distinguirlos).
let clicNombre = null;
let bajoEn = null;
app.addEventListener('pointerdown', (e) => { bajoEn = { x: e.clientX, y: e.clientY }; }, true);
app.addEventListener('click', (e) => {
  const el = e.target.closest?.('[data-ficha], .item:not(.evento) [data-editable], .rutina [data-editable], .posible [data-editable]');
  if (!el || el.closest('.objetivo > .obj-cab')) return;
  clearTimeout(clicNombre);
  if (e.detail >= 2 || e.ctrlKey || e.metaKey) return;
  if (bajoEn && Math.hypot(e.clientX - bajoEn.x, e.clientY - bajoEn.y) > 6) return; // fue un arrastre
  const id = el.dataset.ficha || el.dataset.editable;
  const fija = anclaFija(el);
  clicNombre = setTimeout(() => { if (state.renombrando !== id) abrirFicha(id, fija); }, 260);
});

// Un clic en el nombre de un ámbito o de un objetivo abre su mundo; doble clic lo edita.
app.addEventListener('click', (e) => {
  const el = e.target.closest?.('.obj-cab .obj-titulo[data-editable]');
  if (!el) return;
  clearTimeout(clicNombre);
  if (e.detail >= 2 || e.ctrlKey || e.metaKey) return;
  clicNombre = setTimeout(() => { if (!state.renombrando) acciones.abrirMundo({ id: el.dataset.editable }); }, 260);
});

// Ocurrencia de una rutina en la columna del día. Las dos clases comparten la fila:
// casilla → hora → ⟲ y título → objetivo abajo → pastilla → tirador. La de bloque es solo una línea fina.
function filaRutina(o) {
  if (o.grupo) return filaGrupo(o);
  const r = porId(o.rutinaId);
  const ch = chipObjetivo({ ...o, id: o.rutinaId });
  const bloque = o.clase === 'bloque';
  const regla = esc(r ? A.resumenRegla(r) : '');
  const e = o.hora ? A.estadoHora(o) : null;
  const acciones = `<span class="f2-acc">
      <button class="ico" data-a="saltearRutina" data-id="${o.rutinaId}" data-dia="${o.fecha}" title="Saltear este día" aria-label="Saltear este día">${ICONO.saltear}</button>
      <label class="ico mover-rutina" title="Mover a otro día">${ICONO.calendario}<input type="date" data-mover-rutina="${o.rutinaId}" data-dia="${o.fecha}" min="${L.hoyISO()}" aria-label="Mover a otro día" /></label>
    </span>`;
  // Solo reserva el horario: una línea fina. Las acciones aparecen al pasar el mouse.
  if (bloque) {
    return `<div class="item ocurrencia rutina-bloque ${o.hora ? `con-hora ${e?.estado || ''}` : 'sin-hora'}" data-drag-id="${o.id}" title="${regla}">
      ${o.hora ? `<b data-ficha="${o.rutinaId}">${o.hora}</b>` : ''}<span class="hl" data-ficha="${o.rutinaId}"></span><span class="ro-t" data-ficha="${o.rutinaId}">${esc(o.titulo)}${o.hora && o.horaFin ? ` · ${A.duracion(o.hora, o.horaFin)}` : ''}</span>${e?.estado === 'curso' ? pastillaHora(o) : ''}${marcaChoque(o.id)}<span class="hl" data-ficha="${o.rutinaId}"></span>${o.horaFin ? `<b data-ficha="${o.rutinaId}">${o.horaFin}</b>` : ''}
      ${acciones}
    </div>`;
  }
  return `<div class="item fila2 ocurrencia rutina-tilde ${o.hora ? `con-hora ${e?.estado || ''}` : 'sin-hora'}" data-drag-id="${o.id}">
      <button class="caja" data-a="tildarRutina" data-id="${o.rutinaId}" data-dia="${o.fecha}" aria-label="Hecha"></button>
      ${bloqueHora(o, { vacia: true })}
      <span class="f2-cuerpo">
        <span class="f2-l1">
          <span class="ru-tit" title="${regla}">${ICONO.rutina}<span class="item-texto" data-ficha="${o.rutinaId}">${esc(o.titulo)}</span>${o.cambiada ? `<span class="ru-cambiada" title="Hora cambiada solo este día${r?.hora ? ` (la de siempre: ${r.hora})` : ''}">${o.fecha === L.hoyISO() ? 'solo hoy' : 'solo ese día'}</span>` : ''}</span>
        </span>
        <span class="f2-l2"><span class="f2-izq">${ch || '<span class="chip-suelta">suelta</span>'}${r && Ls.tiene(r) ? `<button class="chip-dato" data-a="ficha" data-id="${r.id}" title="${esc(resumenListas(r))}" aria-label="Ver listas">${etiquetaListas(r)}</button>` : ''}</span></span>
      </span>
      <span class="f2-der">${marcaChoque(o.id)}<span class="f2-pila">${acciones}<span class="f2-cuenta">${pastillaHora(o)}</span></span>${o.fecha === L.hoyISO() ? '<span class="lugar-crono" aria-hidden="true"></span>' : ''}</span>
      ${asa}
    </div>`;
}

// ---------- Grupo de rutinas en Hoy ----------
function filaGrupo(o) {
  const idx = L.indexar(datos.tareas);
  const k = `${o.rutinaId}:${o.fecha}`;
  state.gruposPlegados = state.gruposPlegados || new Map();
  const abierto = state.gruposPlegados.has(k) ? !state.gruposPlegados.get(k) : !o.hecha;
  const esHoy = o.fecha === L.hoyISO();
  const pasoCrono = crono && o.pasos.find((p) => p.id === crono.tareaId);
  const e = o.hora ? A.estadoHora(o) : null;
  const barra = o.pasos.filter((p) => p.toca).map((p) => `<i class="${p.hecha || p.salteada ? 'ok' : o.actual?.id === p.id ? 'ahora' : ''}"></i>`).join('');
  const sub = o.hecha
    ? `${o.hechos} de ${o.total} · hecho`
    : `${o.hechos} de ${o.total}${o.actual ? ` · paso ${o.pasos.filter((p) => p.toca).findIndex((p) => p.id === o.actual.id) + 1}: ${esc(o.actual.titulo)}` : ''}`;
  const play = esHoy && !o.hecha && o.actual
    ? `<button type="button" class="crono ${pasoCrono ? 'on' : ''}" data-a="cronoGrupo" data-id="${o.rutinaId}" data-dia="${o.fecha}" title="${pasoCrono ? 'Pausar' : `Cronometrar el paso actual (${esc(o.actual.titulo)})`}"><span class="ci">${pasoCrono ? '❚❚' : '▶'}</span><span class="ct" ${pasoCrono ? `data-crono-t="${pasoCrono.id}"` : ''}>${pasoCrono ? textoCrono(pasoCrono.id) : ''}</span></button>${pasoCrono ? botonDescartar : ''}`
    : '';
  let n = 0;
  const pasos = o.pasos.map((p) => {
    const num = p.toca ? ++n : '–';
    const amb = L.ancestros(porId(p.id) || {}, idx).filter((a) => !a.sistema).map((a) => a.titulo).join(' › ');
    const hora = p.hecha ? (porId(p.id)?.hechaA?.[o.fecha] ? `✓ ${horaDe(porId(p.id).hechaA[o.fecha])}` : '✓') : p.salteada ? 'salteado' : crono?.tareaId === p.id ? `<span data-crono-t="${p.id}">${textoCrono(p.id)}</span>` : A.minCorto(p.dur);
    return `<div class="gp ${p.toca ? '' : 'no-toca'} ${p.hecha ? 'hecho' : ''} ${o.actual?.id === p.id ? 'ahora' : ''}">
        <span class="gp-n">${num}</span>
        ${p.toca ? `<button class="caja ${p.hecha ? 'on' : ''}" data-a="tildarRutina" data-id="${p.id}" data-dia="${o.fecha}" aria-label="${p.hecha ? 'Hecho' : 'Marcar hecho'}">${p.hecha ? '✓' : ''}</button>` : '<span class="lugar-caja"></span>'}
        <span class="gp-tit"><span data-ficha="${p.id}">${esc(p.titulo)}</span>${p.toca ? '' : `<small>no toca ${esHoy ? 'hoy' : 'ese día'} (${esc(A.resumenRegla(porId(p.id) || {}).split(' · ')[0])})</small>`}</span>
        ${amb ? `<span class="chip-suelta gp-amb">${esc(amb)}</span>` : ''}
        <span class="gp-d">${hora}</span>
      </div>`;
  }).join('');
  return `<div class="item grupo-ru ${o.hecha ? 'hecho' : ''} ${o.hora ? `con-hora ${e?.estado || ''}` : 'sin-hora'}" data-drag-id="${o.id}">
      <div class="gr-cab">
        ${bloqueHora(o, { vacia: true })}
        <button type="button" class="gr-tit" data-a="plegarGrupo" data-k="${k}" data-abierto="${abierto ? 1 : 0}" aria-expanded="${abierto}">
          <b>${I.GRUPO}${esc(o.titulo)}</b>
          <small>${sub}${o.durTotal ? ` · ${A.minCorto(o.durTotal)}` : ''}</small>
          <span class="gr-barra">${barra}</span>
        </button>
        ${play}
        ${o.hecha ? '<span class="gr-ok">✓</span>' : ''}
        ${asa}
      </div>
      ${abierto ? `<div class="gr-pasos">${pasos}</div>` : ''}
    </div>`;
}
// Pasa el cronómetro al próximo paso del grupo cuando se tilda el que corría.
async function seguirGrupo(pasoId, dia) {
  if (!crono || crono.tareaId !== pasoId || dia !== L.hoyISO()) return;
  const o = A.ocurrencias(datos.tareas, dia).find((x) => x.grupo && x.pasos.some((p) => p.id === pasoId));
  if (!o) return;
  if (o.actual) { await iniciarCrono(o.actual.id); aviso(`Sigue: ${o.actual.titulo}`); }
  else { await pararCrono(); await render(); aviso(`${o.titulo}: listo`); }
}

// ---------- Vista Rutinas (columna izquierda y ampliada) ----------
const MOMENTOS = [['manana', 'Mañana'], ['tarde', 'Tarde'], ['noche', 'Noche'], ['sin', 'Sin hora'], ['pausa', 'En pausa']];
function datosRutinas(coincide = () => true) {
  const hoy = L.hoyISO();
  const todas = datos.tareas.filter((t) => t.estado === 'rutina');
  const enGrupo = A.grupoDe(datos.tareas);
  const fila = (r) => ({ r, pausada: A.enPausa(r, hoy), espera: !A.enPausa(r, hoy) && A.porEmpezar(r, hoy), sem: r.esGrupo ? A.semanaGrupo(r, datos.tareas, hoy) : A.semanaRutina(r, hoy, enGrupo.get(r.id)), choques: r.esGrupo || enGrupo.has(r.id) ? [] : A.choquesRutina(r, todas, hoy), momento: A.momentoRutina(r, hoy) });
  // Los pasos de un grupo no van sueltos: se listan debajo de su grupo.
  const lista = todas.filter((r) => !enGrupo.has(r.id) && (coincide(r) || (r.esGrupo && (r.pasos || []).some((id) => porId(id) && coincide(porId(id))))))
    .map((r) => ({ ...fila(r), pasos: r.esGrupo ? (r.pasos || []).map(porId).filter((p) => p && p.estado === 'rutina').map(fila) : null }))
    .sort((a, b) => (a.r.hora || '99').localeCompare(b.r.hora || '99') || a.r.titulo.localeCompare(b.r.titulo));
  const activas = todas.filter((r) => !A.enPausa(r, hoy) && !A.porEmpezar(r, hoy));
  // Las que solo ocupan horario no se tildan: no entran en el porcentaje.
  const sem = activas.filter((r) => !r.esGrupo && (enGrupo.has(r.id) || r.regla?.clase !== 'bloque')).map((r) => A.semanaRutina(r, hoy, enGrupo.get(r.id))).reduce((a, x) => ({ h: a.h + x.hechas, t: a.t + x.tocaban }), { h: 0, t: 0 });
  return { todas, lista, activas: activas.filter((r) => !r.esGrupo).length, pausadas: todas.filter((r) => A.enPausa(r, hoy)).length, fijos: A.minutosFijos(activas, hoy), pct: sem.t ? Math.round((sem.h / sem.t) * 100) : null };
}
const cuantosPasos = (g) => { const n = (g.pasos || []).filter((id) => porId(id)?.estado === 'rutina').length; return `${n} ${n === 1 ? 'paso' : 'pasos'}`; };
// El tipo de rutina, siempre primero: un grupo, una que se tilda o una que solo ocupa horario. Los pasos no lo llevan.
const tipoRu = (x, num) => (num ? '' : x.r.esGrupo ? `<span class="ru-tipo grupo">Grupo${x.pasos?.length ? ` · ${cuantosPasos(x.r)}` : ''}</span>${x.pasos?.length ? '' : ' · sin pasos no aparece en Hoy'}` : x.r.regla?.clase === 'bloque' ? '<span class="ru-tipo">Solo horario</span>' : '<span class="ru-tipo tilde">Se tilda</span>');
const claseRu = (x, num) => `${x.pausada ? 'pausada' : ''} ${x.r.esGrupo ? 'es-grupo' : ''} ${num ? 'ru-paso' : x.r.regla?.clase === 'bloque' && !x.r.esGrupo ? 'es-fija' : ''}`;
// El grupo sin pasos lleva el botón dentro de su tarjeta (cumplimientoRu).
const agregarPasoRu = (x, clase = '') => (x.pasos.length ? `<button type="button" class="ru-agregar-paso ${clase}" data-a="agregarPaso" data-id="${x.r.id}">+ Agregar paso</button>` : '');
const durGrupoRu = (g) => (g.pasos || []).map(porId).filter((p) => p?.estado === 'rutina').reduce((a, p) => a + A.durPaso(p), 0);
const reglaRu = (r) => {
  const base = A.resumenRegla(r).replace(/ · \d\d:\d\d(–\d\d:\d\d)?/, '').replace(' · solo bloque', '');
  const dura = r.esGrupo ? durGrupoRu(r) : A.grupoDe(datos.tareas).get(r.id) ? A.durPaso(r) : 0;
  return [base === 'Todos los días' ? '' : base, dura ? A.minCorto(dura) : ''].filter(Boolean).join(' · '); // los días, solo cuando no son todos
};
// En un paso, los minutos se tocan para cambiarlos ahí mismo.
const reglaPaso = (r) => { const dura = A.minCorto(A.durPaso(r)), base = reglaRu(r).slice(0, -dura.length); return `${esc(base)}<button type="button" class="ru-min" data-a="minutosPaso" data-id="${r.id}" title="Cambiar los minutos" aria-label="${dura}: cambiar los minutos">${dura}</button>`; };
const lugarRu = (r, idx) => L.ancestros(r, idx).filter((a) => !a.sistema).pop()?.titulo || ''; // solo el último nivel; el camino entero queda al pasar el mouse
// El renglón de datos: tipo, días, estado y lugar, sin huecos entre medio.
const datosRu = (...partes) => partes.filter(Boolean).join(' · ');
const semMini = (sem) => `<span class="ru-sem" title="Últimos 7 días (el último es hoy)">${sem.dias.map((d, i) => `<i class="${d}${i === 6 ? ' hoy' : ''}"></i>`).join('')}</span>`;
const cumpl = (x) => {
  if (x.pausada) return '';
  if (!x.sem.tocaban) return '<span class="ru-cumpl nada">—</span>';
  const baja = x.sem.hechas / x.sem.tocaban < 0.75;
  return `<span class="ru-cumpl ${baja ? 'baja' : ''}" title="Cumplidas de las que tocaban en los últimos 7 días">${x.sem.hechas}/${x.sem.tocaban}</span>`;
};
// Las que solo ocupan horario no se tildan: no llevan cumplimiento (los lugares vacíos mantienen las columnas).
const cumplimientoRu = (x, num) => (x.r.esGrupo && !x.pasos?.length ? `<button type="button" class="ru-sin-pasos" data-a="agregarPaso" data-id="${x.r.id}">+ Agregar pasos</button>` : claseRu(x, num).includes('es-fija') ? '<span></span><span></span>' : `${semMini(x.sem)}${cumpl(x)}`);
// Horario completo. El de un grupo termina cuando terminan sus pasos.
function horaRu(r) {
  if (!r.hora) return '—';
  const [h, m] = r.hora.split(':').map(Number), dura = r.esGrupo ? durGrupoRu(r) : 0, fin = Math.min(1439, h * 60 + m + dura);
  const hasta = !r.esGrupo ? r.horaFin : dura ? `${String(Math.floor(fin / 60)).padStart(2, '0')}:${String(fin % 60).padStart(2, '0')}` : '';
  return `${r.hora}${hasta ? `<span>–${hasta}</span>` : ''}`;
}
function gruposRutinas(lista, idx, agrupar) {
  if (agrupar === 'ambito') {
    const m = new Map();
    for (const x of lista) {
      const cam = caminoRu(x.r, idx);
      const k = x.pausada ? '~pausa' : cam || '~sin';
      if (!m.has(k)) m.set(k, { k, etq: x.pausada ? 'En pausa' : cam || 'Sin ámbito', sub: cam.includes(' › '), xs: [] });
      m.get(k).xs.push(x);
    }
    return [...m.values()].sort((a, b) => (a.k.startsWith('~') - b.k.startsWith('~')) || (a.k === '~pausa') - (b.k === '~pausa') || a.etq.localeCompare(b.etq, 'es'));
  }
  return MOMENTOS.map(([k, etq]) => ({ k, etq, xs: lista.filter((x) => x.momento === k) })).filter((g) => g.xs.length);
}
const fijosGrupo = (g) => { const m = A.minutosFijos(g.xs.map((x) => x.r), L.hoyISO()); return m ? `${A.minCorto(m)} fijas` : ''; };
const resumenRu = (d) => [`${d.activas} ${d.activas === 1 ? 'activa' : 'activas'}`, d.pausadas ? `${d.pausadas} en pausa` : '', d.fijos ? `${A.minCorto(d.fijos)} fijas por día` : '', d.pct != null ? `${d.pct}% esta semana` : ''].filter(Boolean).join(' · ');

function filaColRu(x, idx, num = null) {
  return `<div class="ru-fila ${claseRu(x, num)}" data-ru-fila="${x.r.id}">
      <span class="ru-hz ${x.r.hora && !num ? '' : 'sin'}">${num || horaRu(x.r)}</span>
      <span class="ru-cuerpo">
        ${nombreRu(x.r, idx, `${x.r.esGrupo ? '' : ''}${x.choques.length ? `<span class="ru-choque" title="Se pisa con ${esc(x.choques.join(', '))}">⚠</span>` : ''}`)}
        <small title="${esc(`${A.resumenRegla(x.r).replace(' · solo bloque', '')} · ${caminoRu(x.r, idx) || 'Sin ámbito'}`)}">${datosRu(tipoRu(x, num), num ? reglaPaso(x.r) : esc(reglaRu(x.r)), x.pausada ? `en pausa${x.r.vuelve ? `, vuelve el ${Dia.fechaDia(x.r.vuelve)}` : ''}` : x.espera ? `empieza ${paraDia(A.empiezaRutina(x.r))}` : '', esc(lugarRu(x.r, idx)))}</small>
      </span>
      ${x.pausada || x.espera ? '' : cumplimientoRu(x, num)}
      <button type="button" class="ico ru-menu" data-a="menuRutina" data-id="${x.r.id}" title="Opciones" aria-label="Opciones">⋯</button>
    </div>`;
}
function columnaRutinas(idx, coincide) {
  const d = datosRutinas(coincide);
  const grupos = gruposRutinas(d.lista, idx, 'momento');
  return `<p class="ru-resumen">${resumenRu(d)}</p>
    <div class="ru-lista">${grupos.map((g) => `<div class="ru-grupo"><p class="ru-gt">${esc(g.etq)}${fijosGrupo(g) ? ` <small>${fijosGrupo(g)}</small>` : ''}</p>
      ${g.xs.map((x) => filaColRu(x, idx) + (x.pasos ? `${x.pasos.map((p, i) => filaColRu(p, idx, i + 1)).join('')}${agregarPasoRu(x)}` : '')).join('')}</div>`).join('') || '<p class="ru-vacio">Todavía no hay rutinas.</p>'}</div>
    <form data-form="nuevaRutina" class="col-entrada ru-nueva"><input id="nueva-rutina" name="titulo" placeholder="+ Nueva rutina…" aria-label="Nombre de la rutina nueva" autocomplete="off" enterkeyhint="done" /><button type="submit" class="ru-crear">Crear</button>
      <div class="ru-tipos" role="group" aria-label="Tipo de rutina">${[['tilde', 'Se tilda', '', 'Se marca hecha cada vez'], ['bloque', 'Solo horario', I.HORARIO, 'Reserva el horario, no se tilda'], ['grupo', 'Grupo', I.GRUPO, 'Varios pasos seguidos, que se tildan uno por uno']].map(([v, t, ico, ayuda]) => `<button type="button" data-a="tipoRutina" data-v="${v}" aria-pressed="${(state.tipoRutina || 'tilde') === v}" title="${ayuda}">${ico}${t}</button>`).join('')}</div></form>`;
}

function filaAmpRu(x, idx, amb, num = null) {
  return `<div class="ra-fila ${claseRu(x, num)}" data-ru-fila="${x.r.id}">
              <span class="ru-hz ${x.r.hora && !num ? '' : 'sin'}">${num || horaRu(x.r)}</span>
              <span class="ra-nom">${nombreRu(x.r, idx)}${amb(x.r) && (num || state.rutinasAgrupar !== 'ambito') ? `<span class="ra-amb" title="${esc(amb(x.r))}">${esc(lugarRu(x.r, idx))}</span>` : ''}${x.choques.length ? `<span class="ru-choque">⚠ choca con ${esc(x.choques.join(', '))}</span>` : ''}</span>
              <span class="ra-regla" title="${esc(A.resumenRegla(x.r).replace(' · solo bloque', ''))}">${datosRu(tipoRu(x, num), num ? reglaPaso(x.r) : esc(reglaRu(x.r)))}</span>
              ${x.pausada ? `<span class="ra-desde">${x.r.vuelve ? `en pausa, vuelve el ${Dia.fechaDia(x.r.vuelve)}` : `en pausa desde ${Dia.fechaDia(x.r.pausada)}`}</span>` : x.espera ? `<span class="ra-desde">empieza ${paraDia(A.empiezaRutina(x.r))}</span>` : cumplimientoRu(x, num)}
              <span class="ra-acc">
                ${x.pausada ? `<button type="button" data-a="pausarRutina" data-id="${x.r.id}">▶ Reanudar</button>` : `<button type="button" data-a="reglaRutina" data-id="${x.r.id}">Regla</button><button type="button" data-a="horaRutinaTodos" data-id="${x.r.id}">Hora</button><button type="button" data-a="pausarRutina" data-id="${x.r.id}" title="Pausar">⏸</button>`}
                <button type="button" data-a="menuRutina" data-id="${x.r.id}" title="Más" aria-label="Más">⋯</button>
              </span>
            </div>`;
}
function vistaRutinasAmpliada() {
  if (!state.rutinasAmp) return '';
  const idx = L.indexar(datos.tareas);
  const d = datosRutinas();
  const grupos = gruposRutinas(d.lista, idx, state.rutinasAgrupar);
  const seg = (v, t) => `<button type="button" class="pan-rango ${state.rutinasAgrupar === v ? 'on' : ''}" data-a="rutinasAgrupar" data-v="${v}">${t}</button>`;
  const amb = (r) => caminoRu(r, idx);
  return `<div class="panorama-fondo" data-a="cerrarRutinas"></div>
    <div class="panorama rutinas-amp" role="dialog" aria-label="Rutinas">
      <div class="pan-cab">
        <h2>${ICONO.rutina} Rutinas</h2>
        <span class="ru-resumen">${resumenRu(d)}</span>
        <div class="pan-rangos">${seg('momento', 'Momento del día')}${seg('ambito', 'Ámbito')}</div>
        <button type="button" class="pan-cerrar" data-a="cerrarRutinas" aria-label="Cerrar (Esc)" title="Cerrar (Esc)">✕</button>
      </div>
      <div class="pan-cuerpo">
        ${grupos.map((g) => `<section class="pan-grupo ${g.sub ? 'ra-sub' : ''}"><h3><span class="pan-dia">${esc(g.etq)}</span><span class="pan-resumen">${state.rutinasAgrupar === 'momento' && g.k === 'pausa' ? 'no aparecen en Hoy; conservan su historia' : fijosGrupo(g)}</span></h3>
          ${g.xs.map((x) => filaAmpRu(x, idx, amb) + (x.pasos ? `${x.pasos.map((p, i) => filaAmpRu(p, idx, amb, i + 1)).join('')}${agregarPasoRu(x, 'ra')}` : '')).join('')}</section>`).join('') || '<p class="pan-vacio">Todavía no hay rutinas.</p>'}
        <p class="ra-ley"><span><i class="h"></i>hecha</span><span><i class="s"></i>salteada</span><span><i class="m"></i>a medias</span><span><i class="n"></i>no hecha</span><span><i class="x"></i>no tocaba</span><span><i class="p hoy"></i>hoy</span></p>
      </div>
    </div>`;
}

async function renombrarTarea(id, nombre) {
  const t = porId(id);
  const nuevo = (nombre || '').trim();
  if (!t || !nuevo || nuevo === t.titulo) return;
  await registrar(`renombrar "${t.titulo}"`);
  await db.guardarTarea(id, { titulo: nuevo });
  await render(); programarSubida();
  avisoDeshacer(`Nombre: "${nuevo}"`);
}
const nombreRu = (r, idx, extra = '') => (state.renombrandoRu === r.id
  ? `<input class="ru-renombrar" data-ru-ren="${r.id}" value="${esc(r.titulo)}" aria-label="Nuevo nombre" />`
  : `<button type="button" class="ru-nombre" data-id="${r.id}" data-ru-dbl="${r.id}" title="Abrir la ficha · doble clic: cambiar nombre"><i class="punto-obj" style="background:${colorHecha(r, idx)}"></i>${r.esGrupo ? I.GRUPO : r.regla?.clase === 'bloque' ? I.HORARIO : ''}${esc(r.titulo)}${extra}</button>`);
// Un clic en el nombre abre la ficha; doble clic lo deja editar (se espera un instante para distinguirlos).
let clicRu = null;
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-ru-dbl]');
  if (!b) return;
  clearTimeout(clicRu);
  if (e.detail >= 2) { cerrarSelectorDesde(); return empezarRenombrarRu(b.dataset.ruDbl); }
  clicRu = setTimeout(() => { if (b.isConnected) abrirFicha(b.dataset.ruDbl, b); }, 260);
});
async function empezarRenombrarRu(id) {
  state.renombrandoRu = id;
  await render();
  const inp = document.querySelector(`[data-ru-ren="${CSS.escape(id)}"]`);
  if (inp) { inp.focus(); inp.select(); }
}
document.addEventListener('keydown', (e) => {
  const inp = e.target.closest?.('[data-ru-ren]');
  if (!inp) return;
  if (e.key === 'Enter') { e.preventDefault(); inp.blur(); }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); inp.dataset.cancelar = '1'; inp.blur(); }
}, true);
document.addEventListener('focusout', (e) => {
  const inp = e.target.closest?.('[data-ru-ren]');
  if (!inp) return;
  const id = inp.dataset.ruRen;
  state.renombrandoRu = null;
  if (inp.dataset.cancelar) render(); else renombrarTarea(id, inp.value).then(() => { if (state.renombrandoRu == null) render(); });
});
const caminoRu = (r, idx) => L.ancestros(r, idx).filter((a) => !a.sistema).map((a) => a.titulo).join(' › ');
// Selector de destino (igual que en el celular): ámbitos, objetivos y subámbitos con su camino completo, con buscador.
function abrirSelectorObjetivo(ancla, { actual = null, excluir = null, titulo = 'Guardar en…', alElegir }) {
  cerrarSelectorDesde();
  const idx = L.indexar(datos.tareas);
  const conHijas = new Set(datos.tareas.filter((x) => x.padreId && !P.fuera(x)).map((x) => x.padreId));
  const ops = datos.tareas
    .filter((x) => x.estado === 'activa' && !x.sistema && (x.objetivo || conHijas.has(x.id)) && !E.esEvento(x) && x.id !== excluir && !(excluir && L.ancestros(x, idx).some((a) => a.id === excluir)))
    .map((x) => ({ id: x.id, camino: [caminoRu(x, idx), x.titulo].filter(Boolean).join(' › '), ambito: !!x.ambito }))
    .sort((a, b) => a.camino.localeCompare(b.camino, 'es'));
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde selector-objetivo';
  el.innerHTML = `<p class="sd-titulo">${esc(titulo)}</p>
    <input class="so-buscar" placeholder="Buscar ámbito u objetivo…" autocomplete="off" />
    <div class="so-lista">
      <button type="button" class="so-op ${!actual || actual === db.SUELTAS ? 'on' : ''}" data-dest="${db.SUELTAS}">Sin ámbito</button>
      ${ops.map((o) => `<button type="button" class="so-op ${o.id === actual ? 'on' : ''}" data-dest="${o.id}">${o.ambito ? '◇ ' : '◎ '}${esc(o.camino)}</button>`).join('')}
    </div>`;
  document.body.appendChild(el);
  const r = ancla.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${r.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - el.offsetHeight - 6) : r.bottom + 6}px`;
  const buscar = el.querySelector('.so-buscar');
  buscar.focus();
  el.querySelector('.so-op.on')?.scrollIntoView({ block: 'nearest' });
  const norm = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  buscar.addEventListener('input', () => { const q = norm(buscar.value.trim()); el.querySelectorAll('.so-op').forEach((b) => { b.hidden = !!q && !norm(b.textContent).includes(q); }); });
  buscar.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.querySelector('.so-op:not([hidden])')?.click(); } });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dest]');
    if (!b) return;
    cerrarSelectorDesde();
    alElegir(b.dataset.dest);
  });
}
// ---------- Clasificar ideas ----------
const algunDia = () => datos.tareas.filter((t) => t.estado === 'algun_dia').sort((a, b) => (b.actualizada || 0) - (a.actualizada || 0));
function filaPapelera(f) {
  const hace = D.antiguedad(f.cuando).texto.replace('de ', '');
  return `<div class="lb-fila lb-pap"><span class="lb-que"><span class="item-texto" title="${esc(f.t.titulo)}">${esc(f.t.titulo)}</span><small title="${esc(P.textoFila(f))}">${esc(P.textoFila(f))}</small></span><small>${hace}</small>
        <button type="button" class="lb-volver" data-a="recuperar" data-id="${f.t.id}" title="Vuelve al lugar donde estaba">Recuperar</button>
        <button type="button" class="ico peligro" data-a="eliminarDefinitivo" data-id="${f.t.id}" title="Eliminar definitivamente" aria-label="Eliminar definitivamente">${ICONO.tacho}</button></div>`;
}
function listasBandeja() {
  const ad = algunDia(), pap = P.filas(datos.tareas);
  const ver = state.verListaBandeja;
  const recientes = pap.filter((f) => f.reciente);
  const de = state.verPapeleraVieja ? pap : recientes;
  const viejas = P.cantidad(pap) - P.cantidad(de);
  const algun = () => ad.map((t) => `<div class="lb-fila"><span class="item-texto">${esc(t.titulo)}</span><small>${D.antiguedad(t.actualizada).texto.replace('de ', '')}</small>
        <button type="button" class="boton-clasificar" data-a="clasificar" data-id="${t.id}">Clasificar ▾</button>
        <button type="button" class="lb-volver" data-a="volverABandeja" data-id="${t.id}">A clasificar</button></div>`).join('') || '<p class="sd-ayuda chica">Nada guardado para algún día.</p>';
  const papelera = () => `${de.map(filaPapelera).join('') || `<p class="sd-ayuda chica">${viejas ? 'Nada en los últimos 30 días.' : 'La Papelera está vacía.'}</p>`}
      ${pap.length ? `<div class="lb-pie">${viejas ? `<button type="button" class="lb-volver" data-a="verPapeleraVieja">Ver ${viejas} de hace más de 30 días</button>` : ''}<button type="button" class="lb-volver lb-vaciar" data-a="vaciarPapelera">Vaciar papelera</button></div>` : ''}`;
  return `<div class="listas-bandeja">
      <button type="button" class="lb-tab ${ver === 'algun' ? 'on' : ''}" data-a="verListaBandeja" data-v="algun">☁ Algún día${ad.length ? ` · ${ad.length}` : ''}</button>
      <button type="button" class="lb-tab ${ver === 'desc' ? 'on' : ''}" data-a="verListaBandeja" data-v="desc">Papelera${recientes.length ? ` · ${recientes.length}` : ''}</button>
    </div>
    ${ver === 'algun' || ver === 'desc' ? `<div class="lb-lista">${ver === 'algun' ? algun() : papelera()}</div>` : ''}`;
}
// Pregunta antes de algo que no se puede deshacer.
function confirmar({ titulo, texto, boton }, siAcepta) {
  document.getElementById('deshacer')?.classList.remove('visible');
  document.getElementById('confirmar')?.remove();
  const el = document.createElement('div');
  el.id = 'confirmar';
  el.className = 'corte-fondo';
  el.innerHTML = `<div class="corte" role="alertdialog" aria-label="Confirmar"><h3>${esc(titulo)}</h3><p class="corte-de">${esc(texto)}</p>
      <div class="corte-pie"><button type="button" data-no>Cancelar</button><button type="button" class="peligro" data-si>${esc(boton)}</button></div></div>`;
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-no]')) return el.remove();
    if (e.target.closest('[data-si]')) { el.remove(); siAcepta(); }
  });
  el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') el.remove(); });
  document.body.appendChild(el);
  el.querySelector('[data-no]').focus();
}
async function eliminarDefinitivo(fs, texto) {
  if (crono && fs.some((f) => f.t.id === crono.tareaId || f.adentro.some((x) => x.id === crono.tareaId))) await pararCrono();
  await db.eliminarDefinitivo(fs);
  await render(); programarSubida();
  aviso(texto);
}
// Aplica un destino a una idea (o a algo de Algún día) y ofrece Deshacer.
async function clasificarIdea(id, cambios, texto) {
  const t = porId(id);
  if (!t) return;
  await registrar(`clasificar "${t.titulo}"`);
  const base = t.estado === 'sin_clasificar' || t.estado === 'algun_dia' ? sugeridos(t.titulo) : {};
  await db.guardarTarea(id, { ...base, ...cambios });
  await render(); programarSubida();
  avisoDeshacer(texto);
}
function abrirClasificar(id, ancla) {
  cerrarSelectorDesde();
  const t = porId(id);
  if (!t) return;
  const sug = D.sugerirDestino(t.titulo, datos.tareas);
  const hoy = L.hoyISO();
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde menu-clasificar';
  el.innerHTML = `<p class="sd-titulo">Clasificar</p><p class="sd-ayuda hz-de"></p>
    ${sug ? `<button type="button" class="mc-op mc-sug" data-m="sug">✓ Guardar en ${esc(sug.camino)}</button>` : ''}
    <div class="mc-fila">${Dia.chipsDia('hz-chip', { sinFecha: true })}</div>
    <button type="button" class="mc-op" data-m="guardar">◎ Guardar en…</button>
    <div class="mc-fila"><button type="button" class="hz-chip" data-m="rutina">⟲ Rutina</button><button type="button" class="hz-chip" data-m="frecuente">★ Frecuente</button><button type="button" class="hz-chip" data-m="posible">◌ Posible</button><button type="button" class="hz-chip" data-m="cita">📅 Cita</button></div>
    <div class="mc-cita" hidden><input type="date" name="cfecha" min="${hoy}" value="${hoy}" /><input type="time" name="cini" /><button type="button" class="hz-chip on" data-m="citaOk">Crear cita</button></div>
    <div class="mc-fila mc-pie"><button type="button" class="hz-chip" data-m="algun">☁ Algún día</button><button type="button" class="hz-chip mc-desc" data-m="descartar">Descartar</button></div>`;
  el.querySelector('.hz-de').textContent = t.titulo;
  document.body.appendChild(el);
  const r = ancla.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${r.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - el.offsetHeight - 6) : r.bottom + 6}px`;
  const destinoBase = (d) => ({ estado: 'activa', padreId: d || db.SUELTAS });
  const fin = (fn) => { cerrarSelectorDesde(); fn(); };
  const enSug = sug ? ` · en ${sug.camino}` : '';
  const planificar = (dia) => (Dia.yaPaso(dia) ? aviso('Elegí un día desde hoy') : fin(() => clasificarIdea(id, { ...destinoBase(sug?.id), compromiso: dia }, `Planificada para ${paraDia(dia)}${enSug}`)));
  el.addEventListener('change', (e) => {
    if (e.target.name === 'fecha' && e.target.value >= '2000') planificar(e.target.value);
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.dia) return planificar(b.dataset.dia);
    if ('sinfecha' in b.dataset) return fin(() => clasificarIdea(id, destinoBase(sug?.id), `Sin fecha${sug ? enSug : ' · en Sin ámbito'}`));
    const m = b.dataset.m;
    if (m === 'sug') return fin(() => clasificarIdea(id, destinoBase(sug.id), `Guardada en ${sug.camino}`));
    if (m === 'guardar') return abrirSelectorObjetivo(ancla, { actual: sug?.id || null, titulo: `¿Dónde guardo "${t.titulo}"?`, alElegir: (d) => clasificarIdea(id, destinoBase(d), `Guardada en ${d === db.SUELTAS ? 'Sin ámbito' : D.caminoDe(d, new Map(datos.tareas.map((x) => [x.id, x])))}`) });
    if (m === 'rutina') return fin(() => clasificarIdea(id, { estado: 'rutina', padreId: sug?.id || db.SUELTAS, regla: { frecuencia: 'diaria', clase: 'tilde', desde: hoy } }, 'Ahora es una rutina diaria (cambiá la regla desde la vista Rutinas)'));
    if (m === 'frecuente') return fin(async () => { await crearFrecuente(t.titulo, sug?.id || db.SUELTAS); await db.descartarVarias([id], { convertida: true }); await render(); });
    if (m === 'posible') return abrirSelectorObjetivo(ancla, { actual: sug?.id || null, titulo: `¿De qué objetivo es plan B "${t.titulo}"?`, alElegir: (d) => clasificarIdea(id, { estado: 'posible', padreId: d }, 'Guardada como posible') });
    if (m === 'cita') { el.querySelector('.mc-cita').hidden = false; el.querySelector('[name=cini]').focus(); return; }
    if (m === 'citaOk') {
      const f = el.querySelector('[name=cfecha]').value, i = el.querySelector('[name=cini]').value;
      if (!f || !i) return aviso('Poné la fecha y la hora de la cita');
      if (Dia.yaPaso(f)) return aviso('Elegí un día desde hoy');
      return fin(() => clasificarIdea(id, { tipo: 'cita', estado: 'activa', padreId: null, fecha: f, inicio: i, fin: null }, `Cita ${paraDia(f)} ${i}`));
    }
    if (m === 'algun') return fin(() => clasificarIdea(id, { estado: 'algun_dia' }, 'Guardada para algún día ☁'));
    if (m === 'descartar') return fin(() => acciones.descartarIdea({ id }));
  });
}

// ---------- Pasos de los grupos ----------
async function cambiarPasos(gid, pasos, texto, minutos = null) {
  const g = porId(gid);
  if (!g) return;
  await registrar(texto);
  // Una rutina está en un solo grupo: se saca de cualquier otro.
  for (const otro of datos.tareas.filter((x) => A.esGrupo(x) && x.id !== gid && (x.pasos || []).some((id) => pasos.includes(id)))) {
    await db.guardarTarea(otro.id, { pasos: otro.pasos.filter((id) => !pasos.includes(id)) });
  }
  await db.guardarTarea(gid, { pasos });
  if (minutos) await db.guardarTarea(pasos[pasos.length - 1], { duracion: minutos });
  await render(); programarSubida();
  avisoDeshacer(texto);
}
// "Afeitada 5" → Afeitada, 5 minutos. Sin número al final, los minutos quedan sin definir.
function conMinutos(texto) {
  const m = texto.match(/^(.*\S)\s+(\d{1,3})\s*(?:'|′|m|min|minutos)?$/i);
  return m && Number(m[2]) > 0 ? { nombre: m[1], min: Number(m[2]) } : { nombre: texto, min: null };
}
async function cambiarMinutos(id, n) {
  const r = porId(id);
  if (!r || n === A.durPaso(r)) return;
  await registrar(`duración de "${r.titulo}"`);
  await db.guardarTarea(id, { duracion: n });
  await render(); programarSubida();
  avisoDeshacer(`${r.titulo}: ${A.minCorto(n)}`);
}
// El campo ocupa el lugar del botón: Enter o salir guarda, Esc cancela.
function editarMinutos(id, boton) {
  const r = porId(id);
  if (!r) return;
  const c = document.createElement('input');
  Object.assign(c, { type: 'number', min: 1, max: 600, value: A.durPaso(r), className: 'ru-min-campo' });
  c.setAttribute('aria-label', `Minutos de ${r.titulo}`);
  let listo = false;
  const cerrar = (guardar) => {
    if (listo || !c.isConnected) return;
    listo = true;
    const n = Math.min(600, Math.round(Number(c.value)));
    c.replaceWith(boton);
    if (guardar && n > 0) cambiarMinutos(id, n);
  };
  c.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); cerrar(true); } if (e.key === 'Escape') cerrar(false); });
  c.addEventListener('blur', () => cerrar(true));
  boton.replaceWith(c);
  c.focus(); c.select();
}
function moverPaso(gid, id, d) {
  const g = porId(gid);
  const p = [...(g?.pasos || [])];
  const i = p.indexOf(id), j = i + d;
  if (i < 0 || j < 0 || j >= p.length) return;
  [p[i], p[j]] = [p[j], p[i]];
  cambiarPasos(gid, p, `Orden de ${g.titulo}`);
}
// alCrear: además de elegir, deja escribir uno nuevo (Enter o el botón que aparece arriba).
function abrirListaRutinas(ancla, { titulo, opciones, alElegir, alCrear = null, minutos = false }) {
  cerrarSelectorDesde();
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde selector-objetivo';
  el.innerHTML = `<p class="sd-titulo">${esc(titulo)}</p>
    ${alCrear ? `<input class="so-buscar" placeholder="${minutos ? 'Paso nuevo y minutos, por ej.: Afeitada 5' : 'Escribí el paso…'}" aria-label="Nombre del paso" autocomplete="off" enterkeyhint="done" /><button type="button" class="so-crear" hidden></button>` : opciones.length > 6 ? '<input class="so-buscar" placeholder="Buscar…" autocomplete="off" />' : ''}
    ${alCrear && opciones.length ? '<p class="sd-ayuda chica">O elegí una rutina que ya tenés</p>' : ''}
    <div class="so-lista"${alCrear && !opciones.length ? ' hidden' : ''}>${opciones.map((o) => `<button type="button" class="so-op" data-dest="${o.id}">${esc(o.texto)}${o.sub ? `<small class="so-sub"> · ${esc(o.sub)}</small>` : ''}</button>`).join('') || '<p class="sd-ayuda chica" style="padding:8px">No hay opciones.</p>'}</div>`;
  document.body.appendChild(el);
  const r = ancla.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${r.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - el.offsetHeight - 6) : r.bottom + 6}px`;
  const buscar = el.querySelector('.so-buscar');
  if (buscar) { buscar.focus(); buscar.addEventListener('input', () => { const q = buscar.value.trim().toLowerCase(); el.querySelectorAll('.so-op').forEach((b) => { b.hidden = !!q && !b.textContent.toLowerCase().includes(q); }); }); }
  if (alCrear) {
    const boton = el.querySelector('.so-crear'), escrito = () => buscar.value.replace(/\s+/g, ' ').trim();
    const crear = () => {
      const t = escrito();
      if (!t) return;
      const buscarIgual = (x) => opciones.find((o) => o.texto.toLowerCase() === x.toLowerCase()); // si ya existe con ese nombre, se usa esa
      const entera = buscarIgual(t), { nombre, min } = minutos && !entera ? conMinutos(t) : { nombre: t, min: null }, igual = entera || buscarIgual(nombre);
      cerrarSelectorDesde();
      igual ? alElegir(igual.id, min) : alCrear(nombre, min);
    };
    buscar.addEventListener('input', () => { boton.hidden = !escrito(); const { nombre, min } = minutos ? conMinutos(escrito()) : { nombre: escrito(), min: null }; boton.textContent = `+ Agregar "${nombre}"${min ? ` · ${A.minCorto(min)}` : ''}`; });
    buscar.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); crear(); } });
    boton.addEventListener('click', crear);
  }
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-dest]'); if (!b) return; cerrarSelectorDesde(); alElegir(b.dataset.dest); });
}
function abrirAgregarPaso(gid, ancla) {
  const g = porId(gid);
  const idx = L.indexar(datos.tareas);
  const enGrupo = A.grupoDe(datos.tareas);
  const ops = datos.tareas.filter((r) => r.estado === 'rutina' && !r.esGrupo && !(g.pasos || []).includes(r.id))
    .map((r) => ({ id: r.id, texto: r.titulo, sub: [caminoRu(r, idx), enGrupo.get(r.id) ? `en ${enGrupo.get(r.id).titulo}` : ''].filter(Boolean).join(' · ') }))
    .sort((a, b) => a.texto.localeCompare(b.texto, 'es'));
  abrirListaRutinas(ancla, { titulo: `Agregar paso a ${g.titulo}`, opciones: ops, minutos: true, alCrear: (nombre, min) => crearPaso(gid, nombre, min), alElegir: (id, min) => cambiarPasos(gid, [...(g.pasos || []), id], `"${porId(id)?.titulo}" ahora es un paso de ${g.titulo}`, min) });
}
// Un paso nuevo, escrito ahí mismo. La lista vuelve a abrirse para seguir con el próximo.
async function crearPaso(gid, nombre, min) {
  await registrar(`paso nuevo "${nombre}"`);
  const p = await db.crearHija(db.SUELTAS, nombre);
  await db.guardarTarea(p.id, { estado: 'rutina', regla: { frecuencia: 'diaria', clase: 'tilde', desde: L.hoyISO() }, duracion: min || 10 });
  await db.guardarTarea(gid, { pasos: [...(porId(gid)?.pasos || []), p.id] });
  await render(); programarSubida();
  const donde = state.rutinasAmp ? '.panorama ' : '';
  const ancla = document.querySelector(`${donde}[data-a="agregarPaso"][data-id="${gid}"]`) || document.querySelector(`${donde}[data-ru-fila="${gid}"]`);
  if (ancla) abrirAgregarPaso(gid, ancla);
  avisoDeshacer(`Paso agregado: ${nombre}`);
}
function abrirAgregarAGrupo(rid, ancla) {
  const r = porId(rid);
  const ops = datos.tareas.filter(A.esGrupo).map((g) => ({ id: g.id, texto: g.titulo, sub: `${(g.pasos || []).length} pasos` }));
  abrirListaRutinas(ancla, { titulo: `Agregar "${r.titulo}" a…`, opciones: ops, alElegir: (gid) => cambiarPasos(gid, [...(porId(gid).pasos || []), rid], `"${r.titulo}" ahora es un paso de ${porId(gid).titulo}`) });
}

async function crearRutinaEn(titulo, destino, clase) {
  try { localStorage.setItem('rutinaDestino', destino); } catch { /* */ }
  vaciarNuevaRutina();
  await registrar(`nueva rutina "${titulo.trim()}"`);
  const h = await db.crearHija(destino, titulo);
  await db.guardarTarea(h.id, { estado: 'rutina', regla: { frecuencia: 'diaria', clase, desde: L.hoyISO() } });
  await render();
  const btn = document.querySelector(`[data-ru-fila="${h.id}"] [data-a="menuRutina"]`) || document.querySelector(`[data-ru-fila="${h.id}"]`);
  // La que solo ocupa horario necesita uno: se pide primero.
  if (btn && clase === 'bloque') abrirHorario(`r:${h.id}:${L.hoyISO()}`, btn, { alcance: 'todos' });
  else if (btn) abrirReglaRutina(h.id, btn);
  avisoDeshacer(clase === 'bloque' ? 'Rutina creada: ponele el horario' : 'Rutina creada: elegí cada cuánto se repite');
}
function vaciarNuevaRutina() { const c = document.getElementById('nueva-rutina'); if (c) c.value = ''; state.tipoRutina = 'tilde'; }
async function crearGrupo(titulo) {
  vaciarNuevaRutina();
  await registrar(`nuevo grupo "${titulo}"`);
  const g = await db.crearHija(db.SUELTAS, titulo);
  await db.guardarTarea(g.id, { estado: 'rutina', esGrupo: true, pasos: [], regla: { frecuencia: 'diaria', clase: 'tilde', desde: L.hoyISO() } });
  await render();
  const ancla = document.querySelector(`[data-ru-fila="${g.id}"] [data-a="agregarPaso"]`);
  if (ancla) abrirAgregarPaso(g.id, ancla);
  avisoDeshacer('Grupo creado: agregale pasos');
}
async function moverRutina(id, destino) {
  const r = porId(id);
  if (!r || destino === r.padreId) return;
  await registrar(`mover "${r.titulo}"`);
  await db.guardarTarea(id, { padreId: destino });
  await render(); programarSubida();
  avisoDeshacer(`"${r.titulo}" ahora está en ${destino === db.SUELTAS ? 'Sin ámbito' : [caminoRu(porId(destino), L.indexar(datos.tareas)), porId(destino)?.titulo].filter(Boolean).join(' › ')}`);
}

// Menú ⋯ de una rutina: regla, hora, pausar/reanudar, volver a tarea, borrar.
function abrirMenuRutina(id, ancla) {
  cerrarSelectorDesde();
  const r = porId(id);
  if (!r) return;
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde menu-rutina';
  const grupoDeR = A.grupoDe(datos.tareas).get(id);
  el.innerHTML = `<p class="sd-titulo">${ICONO.rutina}${esc(r.titulo)}</p>
    <button type="button" data-m="nombre">Cambiar nombre</button>
    <button type="button" data-m="regla">Cada cuánto y cuándo empieza…</button>
    <button type="button" data-m="hora">Hora (todos los días)…</button>
    ${r.esGrupo ? '<button type="button" data-m="paso">+ Agregar paso…</button>' : ''}
    ${grupoDeR ? `<button type="button" data-m="subir">↑ Subir en ${esc(grupoDeR.titulo)}</button><button type="button" data-m="bajar">↓ Bajar</button><button type="button" data-m="dur">Duración en el grupo (${A.minCorto(A.durPaso(r))})…</button><button type="button" data-m="sacar">Sacar del grupo</button>` : !r.esGrupo && datos.tareas.some(A.esGrupo) ? '<button type="button" data-m="agrupar">Agregar a un grupo…</button>' : ''}
    <button type="button" data-m="mover">Mover a…</button>
    <button type="button" data-m="pausa">${A.enPausa(r, L.hoyISO()) ? '▶ Reanudar' : '⏸ Pausar…'}</button>
    <button type="button" data-m="tarea">Volver a tarea</button>
    <button type="button" data-m="borrar" class="peligro">Eliminar</button>`;
  document.body.appendChild(el);
  const rr = ancla.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(rr.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${rr.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, rr.top - el.offsetHeight - 6) : rr.bottom + 6}px`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    const m = b.dataset.m;
    cerrarSelectorDesde();
    if (m === 'nombre') empezarRenombrarRu(id);
    else if (m === 'paso') abrirAgregarPaso(id, ancla);
    else if (m === 'agrupar') abrirAgregarAGrupo(id, ancla);
    else if (m === 'subir' || m === 'bajar') moverPaso(grupoDeR.id, id, m === 'subir' ? -1 : 1);
    else if (m === 'sacar') cambiarPasos(grupoDeR.id, (grupoDeR.pasos || []).filter((x) => x !== id), `"${r.titulo}" ya no está en ${grupoDeR.titulo}`);
    else if (m === 'dur') {
      const v = prompt(`Duración de "${r.titulo}" dentro del grupo, en minutos`, String(A.durPaso(r)));
      const n = Math.round(Number(v));
      if (n > 0) { registrar(`duración de "${r.titulo}"`).then(() => db.guardarTarea(id, { duracion: n })).then(() => { render(); programarSubida(); avisoDeshacer(`Duración: ${A.minCorto(n)}`); }); }
    }
    else if (m === 'regla') abrirReglaRutina(id, ancla);
    else if (m === 'hora') abrirHorario(`r:${id}:${L.hoyISO()}`, ancla, { alcance: 'todos' });
    else if (m === 'mover') abrirSelectorObjetivo(ancla, { actual: r.padreId, excluir: id, titulo: `Mover "${r.titulo}" a…`, alElegir: (d) => moverRutina(id, d) });
    else if (m === 'pausa') acciones.pausarRutina({ id }, ancla);
    else if (m === 'tarea') acciones.rutinaATarea({ id });
    else if (m === 'borrar') acciones.eliminar({ id });
  });
}

// Por cuánto se pausa: una semana, hasta una fecha o hasta reanudarla a mano.
function abrirPausa(id, ancla) {
  cerrarSelectorDesde();
  const r = porId(id), hoy = L.hoyISO();
  if (!r) return;
  const semana = A.isoMas(hoy, 7);
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde menu-rutina';
  el.innerHTML = `<p class="sd-titulo">${ICONO.rutina}Pausar ${esc(r.titulo)}</p>
    <button type="button" data-vuelve="${semana}">Una semana (vuelve el ${Dia.fechaDia(semana)})</button>
    <button type="button" data-vuelve="">Hasta que yo la reanude</button>
    <label class="ru-vuelve">Vuelve el <input type="date" min="${A.isoMas(hoy, 1)}" /></label>
    <div class="sd-pie"><button type="button" class="sd-ir" data-fecha>Pausar hasta esa fecha</button></div>`;
  document.body.appendChild(el);
  const rr = (ancla?.isConnected ? ancla : document.querySelector(`[data-ru-fila="${CSS.escape(id)}"]`) || document.body).getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(rr.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${rr.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, rr.top - el.offsetHeight - 6) : rr.bottom + 6}px`;
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const vuelve = 'fecha' in b.dataset ? el.querySelector('input').value : b.dataset.vuelve;
    if ('fecha' in b.dataset && !(vuelve > hoy)) return aviso('Elegí una fecha desde mañana');
    cerrarSelectorDesde();
    await registrar(`pausar "${r.titulo}"`);
    await db.guardarTarea(id, A.alPausar(porId(id), hoy, vuelve || null));
    await render(); programarSubida();
    avisoDeshacer(`"${r.titulo}" en pausa${vuelve ? ` hasta el ${Dia.fechaDia(vuelve)}` : ''}: no aparece en Hoy`);
  });
}

// Rutinas dentro de su ámbito u objetivo.
function bloqueRutinas(rutinas) {
  return `<div class="rutinas">
      ${rutinas.map((r) => `<div class="rutina" data-id="${r.id}">
          <span class="ru-ico">${ICONO.rutina}</span>
          <span class="ru-texto">${titulo(r, 'item-texto')}${A.grupoDe(datos.tareas).get(r.id) ? `<span class="tag-grupo">${I.GRUPO}en ${esc(A.grupoDe(datos.tareas).get(r.id).titulo)}</span>` : ''}${r.esGrupo ? `<span class="tag-grupo">${I.GRUPO}Grupo · ${cuantosPasos(r)}</span>` : ''}<span class="ru-regla">${esc(A.resumenRegla(r))}</span></span>
          <span class="ru-acciones">
            <button type="button" class="ru-regla-btn" data-a="reglaRutina" data-id="${r.id}">Cada cuánto</button>
            ${botonesEdicion(r, false)}
          </span>
        </div>`).join('')}
    </div>`;
}

// Editor de la regla de una rutina.
function abrirReglaRutina(id, ancla) {
  cerrarSelectorDesde();
  const r = porId(id);
  if (!r) return;
  const g = r.regla || { frecuencia: 'diaria', clase: 'tilde' };
  const empezaba = A.empiezaRutina(r) || L.hoyISO();
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde regla-rutina';
  el.setAttribute('role', 'dialog');
  const opt = (v, txt) => `<label class="rr-opc"><input type="radio" name="frecuencia" value="${v}" ${(g.frecuencia || 'diaria') === v ? 'checked' : ''} /> ${txt}</label>`;
  el.innerHTML = `
    <p class="sd-titulo">${ICONO.rutina}${esc(r.titulo)}</p>
    <div class="rr-grupo">
      ${opt('diaria', 'Todos los días')}
      ${opt('semanal', 'Algunos días de la semana')}
      <span class="rr-dias">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="rr-dia"><input type="checkbox" name="dias" value="${d}" ${(g.dias || []).includes(d) ? 'checked' : ''} /><span>${A.LETRAS[d]}</span></label>`).join('')}</span>
      ${opt('cadaN', `Cada <input type="number" name="cada" min="1" max="60" value="${g.cada || 2}" class="rr-num" /> días`)}
      ${opt('mensual', `El día <input type="number" name="diaMes" min="1" max="31" value="${g.diaMes || 1}" class="rr-num" /> de cada mes`)}
    </div>
    <label class="ru-vuelve rr-empieza" title="Hasta ese día no aparece en Hoy ni avisa">Empieza el <input type="date" name="empieza" value="${empezaba}" /></label>
    <div class="sd-horas"><span>Hora</span><input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" autocomplete="off" class="campo-hora" name="hora" value="${r.hora || ''}" /><span>a</span><input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" autocomplete="off" class="campo-hora" name="horaFin" value="${r.horaFin || ''}" /></div>
    <div class="rr-clase">
      <label><input type="radio" name="clase" value="tilde" ${(g.clase || 'tilde') === 'tilde' ? 'checked' : ''} /> Con tilde <small>(se marca hecha)</small></label>
      <label><input type="radio" name="clase" value="bloque" ${g.clase === 'bloque' ? 'checked' : ''} /> Solo bloque <small>(reserva el horario)</small></label>
    </div>
    <div class="sd-pie"><button type="button" class="sd-ir" data-guardar>Guardar</button></div>`;
  document.body.appendChild(el);
  const rr = ancla.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.max(8, Math.min(rr.right - w, innerWidth - w - 8))}px`;
  el.style.top = `${rr.bottom + h + 8 > innerHeight ? Math.max(8, rr.top - h - 6) : rr.bottom + 6}px`;
  el.querySelector('[data-guardar]').addEventListener('click', async () => {
    const v = (n) => el.querySelector(`[name="${n}"]`)?.value;
    const frecuencia = el.querySelector('[name="frecuencia"]:checked')?.value || 'diaria';
    const dias = [...el.querySelectorAll('[name="dias"]:checked')].map((x) => Number(x.value));
    const hora = v('hora') || null, horaFin = (v('hora') && v('horaFin')) || null;
    const empieza = v('empieza');
    if (frecuencia === 'semanal' && !dias.length) return aviso('Elegí al menos un día');
    if (!(empieza >= '2000')) return aviso('Elegí qué día empieza');
    if (hora && horaFin && horaFin <= hora) return aviso('La hora de fin es anterior al inicio');
    cerrarSelectorDesde();
    await registrar(`regla de "${r.titulo}"`);
    await db.guardarTarea(id, { ...A.alCambiarRegla(r, { ...g, frecuencia, dias, cada: Number(v('cada')) || 2, diaMes: Number(v('diaMes')) || 1, clase: el.querySelector('[name="clase"]:checked')?.value || 'tilde', desde: g.desde || empezaba }, L.hoyISO(), empieza === empezaba ? null : empieza), hora, horaFin });
    await render();
    avisoDeshacer(empieza > L.hoyISO() ? `Rutina actualizada: empieza ${paraDia(empieza)}` : 'Rutina actualizada');
  });
  // Al tocar un día, se elige "Algunos días de la semana".
  el.querySelectorAll('[name="dias"]').forEach((c) => c.addEventListener('change', () => { el.querySelector('[name="frecuencia"][value="semanal"]').checked = true; }));
}

async function marcarRutina(id, dia, valor) {
  const r = porId(id);
  if (!r) return;
  const registro = { ...(r.registro || {}) };
  if (valor == null) delete registro[dia];
  else registro[dia] = valor;
  await registrar(`rutina "${r.titulo}"`);
  await db.guardarTarea(id, { registro });
  await render();
}
document.addEventListener('change', async (e) => {
  const el = e.target.closest?.('[data-mover-rutina]');
  if (!el || !el.value) return;
  const dia = el.dataset.dia;
  if (el.value === dia) return;
  await marcarRutina(el.dataset.moverRutina, dia, { movida: el.value });
  avisoDeshacer(`Movida a ${paraDia(el.value)}`);
});

// Fila compacta de una línea: A clasificar y completadas.
function itemCompacto(t, { check = true } = {}) {
  const hecha = t.estado === 'completada';
  return `<div class="item ${hecha ? 'hecha' : ''} ${state.destello === t.id ? 'destello' : ''}" data-drag-id="${t.id}">
      ${check ? `<button class="caja ${hecha ? 'marcada' : ''}" data-a="toggle" data-id="${t.id}" aria-label="${hecha ? 'Marcar como pendiente' : 'Completar'}">${hecha ? ICONO.check : ''}</button>` : ''}
      ${titulo(t, 'item-texto')}
      ${t.notas?.trim() || Ls.tiene(t) ? `<button class="chip-nota" data-a="ficha" data-id="${t.id}" title="${esc(resumenListas(t))}" aria-label="Ver notas y listas">${etiquetaListas(t) || '📝'}</button>` : ''}
      ${datos.imagenes?.[t.id] ? `<button class="chip-img" data-a="verImagenes" data-id="${t.id}" title="Ver imágenes">${ICONO.imagen}${datos.imagenes[t.id]}</button>` : ''}
      ${t.estado === 'sin_clasificar' ? extrasIdea(t) : `<span class="acciones-item">${botonesEdicion(t, false)}</span>`}
      ${hecha ? '' : asa}
    </div>`;
}
// Idea de A clasificar: antigüedad, destino sugerido y botón Clasificar (Descartar en vez de Eliminar).
function extrasIdea(t) {
  const an = D.antiguedad(t.creada);
  const sug = D.sugerirDestino(t.titulo, datos.tareas);
  return `<span class="idea-extra">
      ${sug ? `<button type="button" class="chip-sugerido" data-a="aceptarSugerido" data-id="${t.id}" data-dest="${sug.id}" title="Guardar en ${esc(sug.camino)}">¿${esc(sug.camino.split(' › ').slice(-2).join(' › '))}?</button>` : ''}
      <span class="idea-edad ${an.vieja ? 'vieja' : ''}" title="Anotada ${an.texto}">${an.texto}</span>
    </span>
    <span class="acciones-item">
      <button type="button" class="boton-clasificar" data-a="clasificar" data-id="${t.id}">Clasificar ▾</button>
      <button class="ico" data-a="ficha" data-id="${t.id}" title="Notas e imágenes" aria-label="Notas e imágenes">${ICONO.nota}</button>
      <button class="ico" data-a="descartarIdea" data-id="${t.id}" title="Descartar" aria-label="Descartar">✕</button>
    </span>`;
}

// conChip: columna del día (objetivo como chip, sin el día). Si no, dentro de un objetivo (solo fechas).
function item(t, { check = true, conChip = false } = {}) {
  if (t.estado !== 'activa' || !check) return itemCompacto(t, { check });
  if (conChip) {
    const ch = chipObjetivo(t);
    return fila2({ t, izquierda: ch || '<span class="chip-suelta">suelta</span>', fechas: fechasFila(t, { conDia: false, conDesde: false }), conHora: true, clases: t.hora ? `con-hora ${A.estadoHora(t)?.estado || ''}` : '' });
  }
  return fila2({ t, fechas: fechasFila(t, { conDia: false }) });
}

function cuandoTexto(t) {
  const dia = Dia.nombreDia(t.fecha).replace(/^[HM]/, (c) => c.toLowerCase());
  return t.inicio ? `${dia} ${t.inicio}` : dia;
}

function pastillaCuenta(t) {
  const c = E.cuenta(t);
  if (!c) return t.tipo === 'info' ? '<span class="cuenta todo">todo el día</span>' : '';
  return `<span class="cuenta ${c.estado}" data-cuenta="${t.id}">${c.estado === 'pronto' && t.tipo !== 'cita' ? ICONO.reloj : ''}${c.texto}</span>`;
}

// Cita o información. compacto: dentro de un objetivo o en "Próximos días".
function itemEvento(t, { referencia = '', compacto = false, soloHora = false } = {}) {
  return itemEventoBase(t, { referencia, compacto, soloHora });
}
function itemEventoBase(t, { referencia = '', compacto = false, soloHora = false } = {}) {
  const termino = E.cuenta(t)?.estado === 'termino';
  const base = `item evento ${t.tipo} ${termino ? 'terminada' : ''}`;
  if (compacto) {
    return `<div class="${base} mini" data-drag-id="${t.id}">
        <span class="ico-evento">${t.tipo === 'cita' ? ICONO.reloj : ICONO.info}</span>
        ${referencia && soloHora ? `<span class="item-texto-con-camino"><span class="ref-camino">${referencia} ›</span>${titulo(t, 'item-texto')}</span>` : titulo(t, 'item-texto')}
        <span class="cuando">${soloHora ? (t.inicio ? `${t.inicio}${t.fin ? '–' + t.fin : ''}` : 'todo el día') : cuandoTexto(t)}</span>
        ${botonesEdicion(t)}
        ${asa}
      </div>`;
  }
  const camino = referencia ? `<span class="ref-camino">${referencia} ›</span>` : '';
  if (t.tipo === 'cita') {
    const pronto = ['pronto', 'ahora'].includes(E.cuenta(t)?.estado);
    return `<div class="${base} ${pronto ? 'cita-pronto' : ''}" data-drag-id="${t.id}">
        <div class="hora-cita" data-a="horario" data-id="${t.id}" title="Cambiar el horario" role="button"><b>${t.inicio || '—'}</b>${E.duracionTexto(t) ? `<small>${E.duracionTexto(t)}</small>` : ''}</div>
        <span class="ico-personas" aria-hidden="true">${ICONO.personas}</span>
        <span class="item-texto-con-camino">${camino}${titulo(t, 'item-texto')}</span>
        ${marcaChoque(t.id)}${pastillaCuenta(t)}
        ${botonesEdicion(t)}
        ${asa}
      </div>`;
  }
  return `<div class="${base} con-hora-col" data-drag-id="${t.id}">
      ${t.inicio ? `<div class="hora-cita hora-info-col" data-a="horario" data-id="${t.id}" title="Cambiar el horario" role="button"><b>${t.inicio}</b><small>${E.duracionTexto(t) || 'momento'}</small></div>` : `<div class="hora-cita hora-info-col sin-hora" data-a="horario" data-id="${t.id}" title="Ponerle horario" role="button"><b>+ hora</b></div>`}
      ${titulo(t, 'item-texto')}
      ${marcaChoque(t.id)}${pastillaCuenta(t)}
      ${botonesEdicion(t)}
      ${asa}
    </div>`;
}

// La cuenta regresiva se actualiza sola, sin redibujar el tablero.
// Si pasó la medianoche, se redibuja todo: se activan las diferidas, cambia HOY.
let diaVisto = L.hoyISO();
setInterval(() => {
  if (L.hoyISO() !== diaVisto) { diaVisto = L.hoyISO(); render(); return; }
  let redibujar = false;
  document.querySelectorAll('[data-cuenta]').forEach((el) => {
    const t = porId(el.dataset.cuenta);
    const c = t && E.cuenta(t);
    if (!c) return;
    el.className = `cuenta ${c.estado}`;
    el.innerHTML = `${c.estado === 'pronto' && t.tipo !== 'cita' ? ICONO.reloj : ''}${c.texto}`;
    const ev = el.closest('.evento');
    if (ev && t.tipo === 'cita') ev.classList.toggle('cita-pronto', c.estado === 'pronto' || c.estado === 'ahora');
    if (ev && c.estado === 'termino' && !ev.classList.contains('terminada') && !state.verPasadas && ev.closest('[data-lista="hoy"]')) redibujar = true;
    ev?.classList.toggle('terminada', c.estado === 'termino');
  });
  // Línea de hora y tareas con hora: se actualiza el texto; si algo cambió de lugar, se redibuja.
  document.querySelectorAll('[data-hora-actual]').forEach((el) => { el.textContent = A.horaActual(); });
  document.querySelectorAll('[data-cuenta-hora]').forEach((el) => {
    const id = el.dataset.cuentaHora;
    const t = id.startsWith('r:') ? A.ocurrencias(datos.tareas, id.split(':')[2]).find((o) => o.id === id) : porId(id);
    const e = t && A.estadoHora(t);
    if (!e) return;
    if (!el.classList.contains(e.estado)) redibujar = true;
    el.textContent = textoCuentaHora(id, e);
  });
  if (document.querySelector('.con-linea')) redibujar = true; // la línea avanza dentro del bloque
  const ocupado = state.arrastrandoAlgo || state.renombrando || document.getElementById('selector-desde') || document.getElementById('visor');
  if (!ocupado && firmaDia() !== firmaDiaVista) redibujar = true;
  if (redibujar && !ocupado) render();
}, 30_000);

// Qué está arriba, en curso y pendiente en Hoy: si cambia, la lista se reacomoda.
function firmaDia() {
  if (diaVista() !== L.hoyISO()) return '';
  const hoy = L.hoyISO();
  const items = [...datos.tareas.filter((t) => t.estado === 'activa' && ((E.esEvento(t) && t.fecha === hoy) || (t.compromiso === hoy && t.hora))), ...A.ocurrencias(datos.tareas, hoy)];
  return items.map((t) => `${t.id}:${A.lugarEnElDia(t, E.cuenta)}:${t.hora ? A.estadoHora(t)?.estado : ''}`).join('|');
}

// Orden manual: lo nuevo (sin orden todavía) arriba, del más reciente al más viejo; después, el orden elegido.
function ordenManual(lista, clave = (t) => t.orden) {
  return lista.sort((a, b) => {
    const ka = clave(a), kb = clave(b);
    const sa = ka == null, sb = kb == null;
    if (sa && sb) return b.creada - a.creada;
    if (sa !== sb) return sa ? -1 : 1;
    return ka - kb;
  });
}

// Se muestra si coincide con la búsqueda él mismo o algo de lo que contiene.
const coincideArbol = (t, idx, coincide) => coincide(t) || L.descendientes(t, idx).some(coincide);

// Cuenta solo tareas (no objetivos) en todos los niveles.
function contarTareas(o, idx) {
  const ds = L.descendientes(o, idx).filter((d) => !esObjetivo(d, idx) && !E.esEvento(d) && (d.estado === 'activa' || d.estado === 'completada'));
  const hechas = ds.filter((d) => d.estado === 'completada').length;
  return { hechas, pendientes: ds.length - hechas };
}

// ctx identifica dónde se dibuja la tarjeta: el mismo objetivo puede aparecer dentro de su padre
// y, si está fijado, también como tarjeta propia en la columna.
// Qué tiene adentro un objetivo o ámbito plegado: tareas, rutinas y lo que es para hoy (contando los anidados).
function resumenObjetivo(o, idx) {
  const hoy = L.hoyISO();
  let tareas = 0, rutinas = 0, deHoy = 0, subs = 0;
  const recorrer = (id) => {
    for (const h of idx.hijas.get(id) || []) {
      if (h.estado === 'rutina') { rutinas += 1; continue; }
      if (h.estado !== 'activa' || E.esEvento(h)) continue;
      if (esObjetivo(h, idx)) { subs += 1; recorrer(h.id); continue; }
      tareas += 1;
      if (h.compromiso && h.compromiso <= hoy) deHoy += 1;
    }
  };
  recorrer(o.id);
  const partes = [subs && `${subs} ${o.ambito ? (subs === 1 ? 'objetivo' : 'objetivos') : subs === 1 ? 'sub' : 'subs'}`, tareas && `${tareas} ${tareas === 1 ? 'tarea' : 'tareas'}`, rutinas && `${rutinas} ${rutinas === 1 ? 'rutina' : 'rutinas'}`, deHoy && `<b class="res-hoy">⚑ ${deHoy} hoy</b>`].filter(Boolean);
  return partes.length ? partes.join(' · ') : '<span class="res-vacio">vacío</span>';
}

// Abre la carpeta de Drive que le corresponde (la propia o la del objetivo de arriba). Sin carpeta, no hay botón.
function botonCarpeta(t, texto = '') {
  const c = carpetaDe(t, porId);
  if (!c) return '';
  const txt = `Abrir la carpeta de Drive${c.de.id === t.id ? '' : ` de ${c.de.titulo}`}`;
  return `<a class="${texto ? 'fo-b con-carpeta' : 'ico-carpeta'}" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" draggable="false" title="${esc(txt)}" aria-label="${esc(txt)}">${I.CARPETA}${texto}</a>`;
}

// ---------- Objetivos en foco (arriba de la pestaña Objetivos; las reglas están en foco.js) ----------
const lugarObj = (o, idx) => { const p = L.ancestros(o, idx).filter((a) => !a.sistema).pop(); return p ? `<small class="fo-lugar">${esc(p.titulo)}</small>` : ''; };
const nombreFoco = (o) => `<button type="button" class="fo-nombre" data-a="abrirMundo" data-id="${o.id}" title="Ver solo este objetivo">${esc(o.titulo)}</button>`;
const botonDatosObj = (o, texto = '⋯') => `<button type="button" class="fo-b" data-a="datosObjetivo" data-id="${o.id}" title="Tipo, fecha límite, atraso y carpeta de Drive" ${texto === '⋯' ? 'aria-label="Tipo, fecha límite, atraso y carpeta de Drive"' : ''}>${texto}</button>`;
function filaFoco(x) {
  const { o, paso, dia, nivel, faltan } = x;
  const cuanto = faltan < 0 ? 'Venció' : faltan === 0 ? 'Es hoy' : faltan === 1 ? 'Mañana' : `${faltan} días`;
  const cuando = !paso ? '' : dia ? Dia.enFrase(dia) : paso.compromiso ? `quedó del ${Dia.fechaDia(paso.compromiso)}` : 'sin día';
  return `<div class="fo-fila n${nivel}" data-foco="${o.id}">
      <div class="fo-cab"><span class="fo-txt"><span class="fo-l1"><i class="fo-punto"></i>${nombreFoco(o)}<b class="fo-nivel">${F.NIVEL[nivel]}</b>${botonCarpeta(o)}</span><span class="fo-porque">${esc(x.porque)}</span></span>
        <span class="fo-cuando"><b>${cuanto}</b><small>${Dia.fechaDia(o.hasta)}${o.atraso ? ` · ${F.ATRASO[o.atraso]}` : ''}</small></span></div>
      <div class="fo-paso"><span>${paso ? `<small>Lo próximo:</small> <button type="button" class="fo-tarea" data-a="ficha" data-id="${paso.id}" title="Abrir la ficha">${esc(paso.titulo)}</button> <small>· ${esc(cuando)}</small>` : '<small>Todavía no tiene tareas</small>'}</span>
        ${paso ? `<button type="button" class="fo-b ${dia ? '' : 'fuerte'}" data-a="plan" data-id="${paso.id}">${dia ? 'Cambiar día' : 'Planificar'}</button>` : ''}${botonPaso(o, !paso)}${botonDatosObj(o)}</div>
      ${campoPaso(o)}
    </div>`;
}
function vistaFoco(idx) {
  const { foco, sinFecha, mantenimiento } = repartirFoco(idx);
  if (!foco.length && !sinFecha.length && !mantenimiento.length) return '';
  const riesgo = foco.filter((x) => x.nivel === 0).length;
  return `<div class="foco-obj">
      <section><h3>En foco <small>${!foco.length ? 'ningún objetivo tiene fecha límite todavía' : riesgo ? `${riesgo} en riesgo de ${foco.length}` : 'ninguno en riesgo'}</small></h3>${foco.map(filaFoco).join('')}</section>
      ${sinFecha.length ? `<section><h3>Con resultado, sin fecha <small>no entran en foco hasta que tengan una</small></h3>${sinFecha.map(({ o }) => `<div class="fo-simple" data-foco="${o.id}"><span class="fo-txt">${nombreFoco(o)}${lugarObj(o, idx)}</span>${botonCarpeta(o)}${botonPaso(o)}${botonDatosObj(o, 'Poner fecha')}${campoPaso(o)}</div>`).join('')}</section>` : ''}
      ${mantenimiento.length ? `<section><button type="button" class="fo-plegar" data-a="verMantenimiento" aria-expanded="${!!state.verMantenimiento}">${ICONO.chevron}De mantenimiento <small>${mantenimiento.length} · se sostienen, no vencen</small></button>
        ${state.verMantenimiento ? mantenimiento.map(({ o, rutinas }) => `<div class="fo-simple" data-foco="${o.id}"><span class="fo-txt">${nombreFoco(o)}${lugarObj(o, idx)}</span><small>${rutinas ? `${rutinas} ${rutinas === 1 ? 'rutina' : 'rutinas'}` : 'sin rutinas'}</small>${botonCarpeta(o)}${botonDatosObj(o)}</div>`).join('') : ''}</section>` : ''}
      <h3>Todo por ámbito</h3>
    </div>`;
}
// Tipo, fecha límite y qué pasa si se atrasa. Se guarda todo junto, con un solo Deshacer.
function abrirDatosObjetivo(id, ancla) {
  cerrarSelectorDesde();
  const o = porId(id);
  if (!o) return;
  const n = { tipo: F.tipoDe(o, L.indexar(datos.tareas)), atraso: o.atraso ?? null };
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde datos-objetivo';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `Tipo y fecha de ${o.titulo}`);
  const chip = (campo, v, t) => `<button type="button" class="hz-chip" data-campo="${campo}" data-v="${v}">${t}</button>`;
  el.innerHTML = `<p class="sd-titulo">${ICONO.objetivo}${esc(o.titulo)}</p>
    <div class="do-campo"><span>Tipo</span><div class="hz-fila">${chip('tipo', 'resultado', 'Con resultado')}${chip('tipo', 'mantenimiento', 'De mantenimiento')}</div></div>
    <p class="sd-ayuda chica" data-ayuda></p>
    <div data-resultado>
      <label class="do-campo"><span>Fecha límite</span><input type="date" value="${o.hasta || ''}" /></label>
      <div class="do-campo"><span>Si se atrasa</span><div class="hz-fila">${F.ATRASO.map((t, i) => chip('atraso', i, t.charAt(0).toUpperCase() + t.slice(1))).join('')}</div></div>
    </div>
    <label class="do-campo"><span>Carpeta</span><input type="url" name="carpeta" value="${esc(o.carpeta || '')}" placeholder="Enlace de la carpeta de Drive" autocomplete="off" /></label>
    <div class="sd-pie">${o.hasta ? '<button type="button" data-sin>Quitar fecha</button>' : ''}<button type="button" class="sd-ir" data-guardar>Guardar</button></div>`;
  const input = el.querySelector('input[type="date"]'), campoCarpeta = el.querySelector('[name="carpeta"]'), quitar = el.querySelector('[data-sin]');
  const ubicar = () => {
    const r = ancla.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${r.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - el.offsetHeight - 6) : r.bottom + 6}px`;
  };
  const pintar = () => {
    el.querySelectorAll('[data-campo]').forEach((b) => { const si = String(n[b.dataset.campo]) === b.dataset.v; b.classList.toggle('on', si); b.setAttribute('aria-pressed', si); });
    const mant = n.tipo === 'mantenimiento';
    el.querySelector('[data-resultado]').hidden = mant;
    if (quitar) quitar.hidden = mant;
    el.querySelector('[data-ayuda]').textContent = mant ? 'Se sostiene con rutinas: no termina ni se atrasa.' : 'Termina cuando se logra. Con fecha, entra en foco.';
  };
  const guardar = async (hasta) => {
    const mant = n.tipo === 'mantenimiento';
    const carpeta = campoCarpeta.value.trim() ? limpiarCarpeta(campoCarpeta.value) : null;
    if (campoCarpeta.value.trim() && !carpeta) { campoCarpeta.focus(); return aviso('Pegá el enlace de una carpeta de Drive'); }
    const nuevo = { tipoObj: n.tipo, hasta: mant ? null : hasta, atraso: mant ? null : n.atraso, carpeta };
    const soloCarpeta = (o.hasta ?? null) === nuevo.hasta && (o.atraso ?? null) === nuevo.atraso && F.tipoDe(o, L.indexar(datos.tareas)) === n.tipo;
    cerrarSelectorDesde();
    if (Object.entries(nuevo).every(([k, v]) => (o[k] ?? null) === v)) return;
    await registrar(`tipo y fecha de "${o.titulo}"`);
    await db.guardarTarea(id, nuevo);
    if (mant && !soloCarpeta) state.verMantenimiento = true;
    await render(); programarSubida();
    avisoDeshacer(soloCarpeta && carpeta !== (o.carpeta ?? null) ? `Carpeta de "${o.titulo}" ${carpeta ? 'guardada' : 'quitada'}` : mant ? `"${o.titulo}" es de mantenimiento` : nuevo.hasta ? `"${o.titulo}" en foco: hasta el ${Dia.fechaDia(nuevo.hasta)}` : `"${o.titulo}" quedó sin fecha`);
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.campo) { n[b.dataset.campo] = b.dataset.campo === 'atraso' ? Number(b.dataset.v) : b.dataset.v; pintar(); return; }
    if ('sin' in b.dataset) return guardar(null);
    if (input.validity.badInput) { input.focus(); return aviso('La fecha está incompleta'); }
    guardar(input.value || null);
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); el.querySelector('[data-guardar]').click(); } });
  document.body.appendChild(el);
  pintar(); ubicar();
  el.querySelector('.hz-chip.on')?.focus();
}
// "+ Tarea": el campo se abre en la misma tarjeta y queda listo para cargar varios. state.pasoDia: undefined = el día que diga el texto.
const botonPaso = (o, fuerte = false) => { const si = state.pasoEn === o.id; return `<button type="button" class="fo-b ${fuerte && !si ? 'fuerte' : ''}" data-a="pasoFoco" data-id="${o.id}" aria-expanded="${si}" ${si ? '' : `title="Agregar una tarea a ${esc(o.titulo)}"`}>${si ? 'Listo' : '+ Tarea'}</button>`; };
const campoPaso = (o) => (state.pasoEn !== o.id ? '' : `<form data-form="pasoFoco" data-id="${o.id}" class="fo-nuevo" novalidate>
      <input id="paso-foco" name="titulo" placeholder="Tarea nueva, por ej.: Pedir presupuesto mañana" aria-label="Tarea nueva de ${esc(o.titulo)}" autocomplete="off" enterkeyhint="done" />
      <div class="hz-fila">${Dia.chipsDia('hz-chip')}<button type="button" class="hz-chip" data-sinfecha>Sin día</button></div>
      <p class="sd-ayuda chica" aria-live="polite"></p>
    </form>`);
// El texto y el día que se van a guardar: manda el botón tocado; si no se tocó ninguno, el día escrito al final.
function leerPaso(texto) {
  const leido = Dia.leerDia(texto), elegido = state.pasoDia;
  const dia = elegido === undefined ? leido?.dia || null : elegido;
  return { dia, titulo: leido && leido.dia === dia ? leido.titulo : texto.trim() };
}
function pintarPaso() {
  const f = document.querySelector('.fo-nuevo');
  if (!f) return;
  const { dia, titulo: nombre } = leerPaso(f.titulo.value);
  let atajo = false;
  f.querySelectorAll('button[data-dia]').forEach((b) => { const si = b.dataset.dia === dia; atajo ||= si; b.classList.toggle('on', si); b.setAttribute('aria-pressed', si); });
  const sin = f.querySelector('[data-sinfecha]'), otro = f.querySelector('.otro-dia');
  sin.classList.toggle('on', !dia); sin.setAttribute('aria-pressed', !dia);
  otro.classList.toggle('on', !!dia && !atajo);
  otro.querySelector('span').textContent = dia && !atajo ? Dia.fechaDia(dia) : 'Otro día…';
  f.querySelector('p').textContent = nombre ? `Enter guarda "${nombre}" ${dia ? `para ${paraDia(dia)}` : 'sin día'}.` : 'Enter guarda y podés seguir con otra.';
}
async function guardarPaso(id, texto) {
  const { dia, titulo: nombre } = leerPaso(texto), nuevoTitulo = S.leerTitulo(texto);
  if (nuevoTitulo) { const c = document.getElementById('paso-foco'); if (c) c.value = ''; return mundo.crearTitulo(porId(id), nuevoTitulo); }
  if (!nombre) return;
  if (Dia.yaPaso(dia)) return aviso('Elegí un día desde hoy');
  const campo = document.getElementById('paso-foco');
  if (campo) campo.value = '';
  state.pasoDia = undefined;
  await registrar(`agregar "${nombre}"`);
  const t = await db.crearHija(id, nombre);
  if (dia) await db.guardarTarea(t.id, { compromiso: dia });
  await render();
  avisoDeshacer(`Tarea agregada ${dia ? `para ${paraDia(dia)}` : 'sin día'}`);
}
async function abrirPaso(id) {
  const campo = document.getElementById('paso-foco');
  if (campo) campo.value = '';
  Object.assign(state, { pasoEn: id, pasoDia: undefined });
  await render();
  const nuevo = document.getElementById('paso-foco');
  if (nuevo) { nuevo.closest('[data-foco]').scrollIntoView({ block: 'nearest' }); nuevo.focus(); }
}
const elegirDiaPaso = (dia) => { state.pasoDia = dia; pintarPaso(); document.getElementById('paso-foco')?.focus(); };
document.addEventListener('input', (e) => { if (e.target.id === 'paso-foco') pintarPaso(); });
document.addEventListener('change', (e) => { if (e.target.closest?.('.fo-nuevo .otro-dia') && e.target.value >= '2000') elegirDiaPaso(e.target.value); });
document.addEventListener('click', (e) => { const b = e.target.closest?.('.fo-nuevo [data-dia], .fo-nuevo [data-sinfecha]'); if (b) elegirDiaPaso(b.dataset.dia || null); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target.closest?.('.fo-nuevo')) { e.preventDefault(); e.stopPropagation(); e.target.closest('.fo-nuevo').titulo.value = ''; state.pasoEn = null; render(); } }, true);

// Al completar una tarea de un objetivo en foco que se queda sin nada planificado: qué ofrecer después.
const repartirFoco = (idx) => F.repartir(datos.tareas, idx, L.hoyISO(), { esObj: (t) => esObjetivo(t, idx), esEvento: E.esEvento, orden: ordenManual, espera: (t) => Dep.espera(t, porId) });
function enFocoDe(t) {
  const idx = L.indexar(datos.tareas), { foco } = repartirFoco(idx);
  for (const a of L.ancestros(t, idx).reverse()) { const x = foco.find((y) => y.o.id === a.id); if (x) return x; }
  return null;
}
function pedirElQueSigue(t, texto) {
  const x = enFocoDe(t);
  if (!x || x.dia) return false;
  avisoDeshacer(`${texto} · ${x.paso ? `en "${x.o.titulo}" sigue "${x.paso.titulo}", sin día` : `"${x.o.titulo}" se quedó sin tareas`}`, deshacer, 'Deshacer', [
    x.paso && { txt: 'Planificar', alTocar: (b) => abrirSelectorPlan(x.paso.id, b) },
    { txt: x.paso ? 'Otra tarea' : 'Agregar tarea', alTocar: () => { if (state.mundo) return acciones.abrirMundo({ id: x.o.id }).then(() => document.getElementById('mu-nuevo')?.focus()); state.vistaObj = 'objetivos'; try { localStorage.setItem('vistaObj', 'objetivos'); } catch {} state.busqueda = ''; enfocar([]); abrirPaso(x.o.id); } },
  ].filter(Boolean));
  return true;
}

function tarjetaObjetivo(o, idx, ctx, coincide, copia = false, ruta = []) {
  const clave = `${ctx}_${o.id}`;
  const rutaPropia = [...ruta, clave];
  const buscando = !!(state.busqueda || '').trim();
  const abierto = state.abiertos.has(clave) || buscando;
  const enfocado = !buscando && state.foco === clave;
  const enCamino = !buscando && !enfocado && state.rutaFoco.includes(clave);
  const ctxHijos = `${ctx}_${o.id.slice(0, 8)}`;
  const { hechas, pendientes } = o.ambito ? { hechas: 0, pendientes: 0 } : contarTareas(o, idx);
  const hijas = idx.hijas.get(o.id) || [];
  const hoyISO = L.hoyISO();
  const activas = ordenManual(hijas.filter((h) => h.estado === 'activa' && (!E.esEvento(h) || h.fecha >= hoyISO))).filter((h) => coincideArbol(h, idx, coincide));
  const completadas = hijas
    .filter((h) => h.estado === 'completada' && !esObjetivo(h, idx))
    .sort((a, b) => (b.completada || 0) - (a.completada || 0))
    .filter(coincide);
  const posibles = ordenManual(hijas.filter((h) => h.estado === 'posible')).filter(coincide);
  const rutinas = ordenManual(hijas.filter((h) => h.estado === 'rutina')).filter(coincide);
  const verPosibles = state.posiblesAbiertos.has(o.id) || buscando;
  const revelado = ctx === 'r';
  const fijoRuta = revelado ? state.revelado.fijo : o.id;
  const camino = copia ? rutaClicable(o, idx, fijoRuta, buscando) : '';
  const dibujar = (h) => (E.esEvento(h) ? itemEvento(h, { compacto: true }) : esObjetivo(h, idx) ? tarjetaObjetivo(h, idx, ctxHijos, coincide, false, rutaPropia) : item(h));
  // Las tareas, bajo sus títulos. Un ámbito plegado muestra igual sus objetivos: es el título del grupo.
  const contenido = S.porTitulo(activas, o).map((g) => `${g.id ? `<p class="tit-fila" data-titulo="${g.id}">${esc(g.nombre)}</p>` : ''}${g.tareas.map(dibujar).join('')}`).join('');
  const objetivosDentro = o.ambito ? activas.filter((h) => !E.esEvento(h) && esObjetivo(h, idx)).map(dibujar).join('') : '';
  const mant = !o.ambito && !o.sistema && F.tipoDe(o, idx) === 'mantenimiento';

  const clases = ['objetivo', o.ambito && 'ambito', o.sistema && 'sin-ambito', revelado && 'revelado', state.revelado?.fijo === o.id && !state.revelado.sinResaltar && !copia && 'resaltado', o.sistema && 'sistema', abierto && 'abierto', copia && 'copia', o.padreId && !copia && 'anidado', enfocado && 'enfocado', enCamino && 'camino-foco']
    .filter(Boolean)
    .join(' ');

  const botonCompletar = o.ambito || o.sistema || revelado ? '' : `<button class="ico completar-obj" data-a="completarObjetivo" data-id="${o.id}" title="Lo logré" aria-label="Lo logré">${ICONO.logro}</button>`;
  return `<article class="${clases}" data-id="${o.id}" ${o.ambito ? `style="--c-amb: ${colorAmbito(o)}"` : ''}>
      <header class="obj-cab">
        ${o.sistema || revelado ? '<span class="asa-espacio"></span>' : '<span class="asa asa-obj" title="Arrastrá para mover" aria-label="Mover">⋮⋮</span>'}
        <button class="plegar" data-a="plegar" data-ruta="${rutaPropia.join('|')}" aria-label="${abierto ? 'Plegar' : 'Desplegar'}" aria-expanded="${abierto}">${ICONO.chevron}</button>
        <div class="obj-info">
          ${camino ? `<span class="obj-camino">${camino}</span>` : ''}
          ${o.sistema ? `<span class="obj-titulo">Sin ámbito <small>tareas sueltas</small></span>` : `<span class="obj-nombre">${o.ambito ? `<span class="ico-ambito" title="Ámbito">${ICONO.ambito}</span>` : `<span class="ico-tipo-obj ${mant ? 'mant' : ''}" title="${mant ? 'Objetivo de mantenimiento: se sostiene' : 'Objetivo: se logra'}">${mant ? I.SOSTENER : ICONO.objetivo}</span>`}${titulo(o, 'obj-titulo')}</span>`}
          ${!abierto && !copia ? `<span class="obj-resumen">${resumenObjetivo(o, idx)}</span>` : ''}
        </div>
        ${o.padreId && !o.sistema && !revelado && !copia ? `<button type="button" class="ico agregar-aqui" data-a="agregarAqui" data-clave="${clave}" data-ruta="${rutaPropia.join('|')}" title="Agregar en ${esc(o.titulo)}" aria-label="Agregar en ${esc(o.titulo)}">+</button>` : ''}
        <div class="obj-meta">
          ${o.sistema ? '' : botonCarpeta(o)}
          ${o.hasta && !o.ambito ? `<button type="button" class="chip-objetivo" data-a="datosObjetivo" data-id="${o.id}" title="Fecha límite. Tocá para cambiarla.">${ICONO.objetivo}${Dia.fechaDia(o.hasta)}</button>` : ''}
          ${!(hechas + pendientes) ? '' : `<span class="contador-obj" title="${hechas} completada${hechas === 1 ? '' : 's'} de ${hechas + pendientes}"><i class="mini-barra"><i style="width:${Math.round((hechas / (hechas + pendientes)) * 100)}%"></i></i>${hechas} de ${hechas + pendientes} hechas</span>`}
        </div>
        ${revelado ? `<button class="volver-fijado" data-a="volverFijado" title="Volver al subobjetivo fijado (Esc)">← ${esc(porId(state.revelado.fijo)?.titulo || 'Volver')}</button>` : ''}
        ${botonCompletar}
        ${o.sistema ? '' : botonesEdicion(o).replace('<span class="acciones-item">', (x) => `${x}${o.ambito || !o.objetivo && !hijas.length ? '' : `<button class="ico" data-a="datosObjetivo" data-id="${o.id}" title="Tipo, fecha límite, atraso y carpeta de Drive" aria-label="Tipo, fecha límite y carpeta">${ICONO.bandera}</button>`}`)}
        ${o.padreId && !revelado
          ? `<button class="fijar ${o.fijado ? 'on' : ''}" data-a="fijar" data-id="${o.id}" title="${o.fijado ? 'Quitar de la columna Objetivos' : 'Mostrar también en la columna Objetivos'}" aria-pressed="${!!o.fijado}">${ICONO.pin}</button>`
          : ''}
      </header>
      ${abierto
        ? `<div class="obj-cuerpo">
            ${conLogro(o) && !mant && state.renombrando !== o.id ? `<p class="obj-logra"><span>Se logra cuando</span> ${esc(fraseLogro(o.resultado))}</p>` : ''}
            <div class="items lista-arrastre lista-mixta" data-lista="objetivo" data-id="${o.id}">${contenido}</div>
            <form data-form="agregarAObjetivo" data-id="${o.id}" data-ctx="${ctxHijos}" class="mini-form">
              <input id="agregar_${clave}" name="titulo" placeholder="+ Agregar en ${esc(o.sistema ? 'Sin ámbito' : o.titulo)}…" autocomplete="off" />
              <button type="button" class="mini-boton mini-mas" data-a="masOpciones" aria-expanded="false" title="Crear como rutina, frecuente, posible u objetivo">Más tipos ▾</button>
              <span class="mini-menu" hidden>
              <button type="button" data-a="crearRutina" class="mini-boton" title="Crear como rutina (se repite)">${ICONO.rutina}Rutina</button>
              <button type="button" data-a="abrirBanco" data-obj="${o.id}" class="mini-boton" title="Tareas frecuentes de ${esc(o.sistema ? 'Sin ámbito' : o.titulo)}">★ Frecuente</button>
              ${o.ambito ? '' : '<button type="button" data-a="crearPosible" class="mini-boton" title="Crear como tarea posible (plan B: quizás nunca haga falta)">◌ Posible</button>'}
              ${o.ambito ? `<button type="button" data-a="crearSub" class="mini-boton" title="Crear como objetivo de este ámbito">${ICONO.objetivo}Objetivo</button>` : ''}
              </span>
            </form>
            ${!rutinas.length ? '' : o.ambito || o.sistema || mant ? bloqueRutinas(rutinas) : loEmpuja(rutinas)}
            ${posibles.length ? bloquePosibles(o, posibles, verPosibles) : ''}
          </div>`
        : objetivosDentro ? `<div class="items lista-arrastre lista-mixta del-ambito" data-lista="objetivo" data-id="${o.id}">${objetivosDentro}</div>`
        : `<div class="items lista-arrastre lista-mixta plegada" data-lista="objetivo" data-id="${o.id}" data-vacio="Soltar en ${esc(o.titulo)}"></div>`}
    </article>`;
}

// Tareas posibles: plan B dentro de su objetivo. Plegadas; no aparecen en Tareas, Hoy ni el celular.
// En un objetivo con resultado las rutinas no se listan: una línea dice cuáles lo empujan y cómo vienen.
function loEmpuja(rutinas) {
  const xs = rutinasDe(rutinas[0].padreId);
  return `<p class="lo-empuja">${xs.length === 1 ? 'Lo empuja una rutina' : `Lo empujan ${xs.length} rutinas`}: ${xs.map((x) => `<span data-ficha="${x.r.id}">${esc(x.r.titulo)}</span>${x.sem.tocaban ? ` (${x.sem.hechas} de ${x.sem.tocaban} en 7 días)` : ''}`).join(', ')}</p>`;
}
// Las rutinas de un ámbito u objetivo, con su regla y su cumplimiento.
function rutinasDe(id) {
  const hoy = L.hoyISO(), grupos = A.grupoDe(datos.tareas);
  return ordenManual(datos.tareas.filter((r) => r.padreId === id && r.estado === 'rutina'))
    .map((r) => ({ r, regla: A.enPausa(r, hoy) ? 'en pausa' : A.resumenRegla(r), sem: r.esGrupo ? A.semanaGrupo(r, datos.tareas, hoy) : r.regla?.clase === 'bloque' && !grupos.has(r.id) ? { hechas: 0, tocaban: 0 } : A.semanaRutina(r, hoy, grupos.get(r.id)) }));
}

function bloquePosibles(o, posibles, abierto) {
  return `<div class="posibles ${abierto ? 'abierto' : ''}">
      <button type="button" class="pos-cab" data-a="verPosibles" data-id="${o.id}" aria-expanded="${abierto}">◌ ${posibles.length} posible${posibles.length === 1 ? '' : 's'}</button>
      ${abierto ? posibles.map((h) => `<div class="posible" data-id="${h.id}">
          <span class="pos-ico" aria-hidden="true">◌</span>
          <span class="pos-texto">${titulo(h, 'item-texto')}${h.condicion && state.renombrando !== h.id ? `<span class="pos-cond">${esc(h.condicion)}</span>` : ''}</span>
          <span class="pos-acciones">
            <button type="button" class="pos-activar" data-a="activarPosible" data-id="${h.id}" title="Ya hace falta: pasa a ser una tarea normal">Activar</button>
            ${botonesEdicion(h, false)}
          </span>
        </div>`).join('') : ''}
    </div>`;
}

// Columna Objetivos: los objetivos de primer nivel y los anidados que se fijaron.
const clavePanel = (t) => t.ordenPanel ?? (t.padreId ? null : t.orden);

// Un objetivo con algún subobjetivo fijado se oculta: se llega a él desde la ruta del fijado.
function ocultosPorFijados(idx) {
  const ocultos = new Set();
  if ((state.busqueda || '').trim()) return ocultos; // al buscar se ve todo
  for (const t of datos.tareas) {
    if (t.estado === 'activa' && t.fijado && t.padreId && esObjetivo(t, idx)) L.ancestros(t, idx).forEach((a) => ocultos.add(a.id));
  }
  return ocultos;
}

// Ruta de un objetivo fijado: cada nivel se puede tocar para abrirlo. "+N" avisa cuántas cosas más tiene ese nivel.
function rutaClicable(o, idx, fijoId, buscando) {
  const ocultos = ocultosPorFijados(idx);
  const cadena = [...L.ancestros(o, idx), o];
  return cadena.slice(0, -1).map((a, i) => {
    const siguiente = cadena[i + 1];
    const otras = (idx.hijas.get(a.id) || []).filter((h) => h.estado === 'activa' && h.id !== siguiente.id && !(E.esEvento(h) && h.fecha < L.hoyISO())).length;
    const extra = !buscando && ocultos.has(a.id) && otras ? `<span class="ruta-mas" title="${otras} elemento${otras === 1 ? '' : 's'} más en ${esc(a.titulo)}">+${otras}</span>` : '';
    return `<button type="button" class="ruta-link" data-a="revelar" data-fijo="${fijoId}" data-anc="${a.id}" ${globo(a, `Abrir ${a.titulo}`)}>${esc(a.titulo)}${extra}</button><span class="ruta-sep">›</span>`;
  }).join('');
}

function objetivosDelPanel(idx) {
  const ocultos = ocultosPorFijados(idx);
  const lista = ordenManual(
    datos.tareas.filter((t) => t.estado === 'activa' && esObjetivo(t, idx) && (!t.padreId || t.fijado) && !t.sistema && !ocultos.has(t.id)),
    clavePanel
  );
  const sueltas = datos.tareas.find((t) => t.id === db.SUELTAS);
  return sueltas ? [sueltas, ...lista] : lista;
}

// Objetivos logrados, del más reciente al más viejo.
function bloqueLogros(idx) {
  const logros = datos.tareas.filter((t) => t.estado === 'completada' && t.objetivo && !t.ambito).sort((a, b) => (b.completada || 0) - (a.completada || 0));
  if (!logros.length) return '';
  return `<div class="logros ${state.verLogros ? 'abierto' : ''}">
      <button type="button" class="logros-cab" data-a="verLogros" aria-expanded="${state.verLogros}">${ICONO.logro} ${logros.length} logrado${logros.length === 1 ? '' : 's'}</button>
      ${state.verLogros ? `<ul class="logros-lista">${logros.map((o) => `<li>
          <span class="logro-txt"><b>${esc(o.titulo)}</b>${o.resultado ? `<span>${esc(o.resultado)}</span>` : ''}</span>
          <span class="logro-fecha">${o.completada ? Dia.fechaDia(isoDe(new Date(o.completada))) : ''}</span>
          <button type="button" class="logro-reabrir" data-a="reabrirObjetivo" data-id="${o.id}" title="Volver a abrirlo">Reabrir</button>
        </li>`).join('')}</ul>` : ''}
    </div>`;
}

// ---------- Huecos libres ----------
function filaHueco(h) {
  const alto = Math.round(24 + Math.min(36, Math.log2(1 + h.min / 15) * 12));
  return `<div class="hueco" data-hueco-ini="${h.ini}" style="height:${alto}px" title="Soltá una tarea acá para ponerle este horario"><span class="hl"></span><span class="ht"><b>libre</b> · ${A.duracionTexto(h.min)} · ${h.ini}–${h.fin}${h.finJornada ? ' · fin de la jornada' : ''}</span><span class="hl"></span></div>`;
}

// ---------- Cuadro "Horario": un solo lugar para la fecha y las horas de cualquier elemento ----------
const sumarMin = (hhmm, min) => { const [h, m] = hhmm.split(':').map(Number); const x = h * 60 + m + min; return x >= 24 * 60 || x < 0 ? null : `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const minEntre = (a, b) => { const [h1, m1] = a.split(':').map(Number), [h2, m2] = b.split(':').map(Number); return h2 * 60 + m2 - (h1 * 60 + m1); };

// Datos de horario de cualquier elemento del día, con el mismo formato.
function horarioDe(id) {
  if (id?.startsWith('r:')) {
    const [, rid, iso] = id.split(':');
    const r = porId(rid);
    if (!r) return null;
    const hd = A.horaRutina(r, iso);
    return { tipo: 'rutina', id: rid, titulo: r.titulo, fecha: iso, ini: hd.hora, fin: hd.horaFin, cambiada: hd.cambiada, alcance: 'dia' };
  }
  const t = porId(id);
  if (!t) return null;
  if (E.esEvento(t)) return { tipo: t.tipo, id, titulo: t.titulo, fecha: t.fecha, ini: t.inicio || null, fin: t.fin || null };
  return { tipo: 'tarea', id, titulo: t.titulo, fecha: t.compromiso || null, ini: t.hora || null, fin: t.horaFin || null };
}

async function guardarHorario(h, { fecha, ini, fin }) {
  if (ini && fin && fin <= ini) return aviso('La hora de fin es anterior al inicio'), false;
  if (h.tipo !== 'rutina' && Dia.yaPaso(fecha, h.fecha)) return aviso('Elegí un día desde hoy'), false;
  if (!ini) fin = null;
  if (h.tipo === 'cita' && !ini) return aviso('Una cita necesita hora de inicio'), false;
  await registrar(`horario de "${h.titulo}"`);
  let dia = fecha;
  if (h.tipo === 'rutina') {
    const r = porId(h.id);
    const horasDia = { ...(r.horasDia || {}) };
    if (h.alcance === 'todos') { delete horasDia[h.fecha]; await db.guardarTarea(h.id, { hora: ini, horaFin: fin, horasDia }); }
    else if (h.alcance === 'volver') { delete horasDia[h.fecha]; await db.guardarTarea(h.id, { horasDia }); ini = r.hora || null; fin = r.horaFin || null; }
    else { horasDia[h.fecha] = { hora: ini, horaFin: fin }; await db.guardarTarea(h.id, { horasDia }); }
    if (h.ini && !ini) await db.guardarTarea(h.id, A.alFinalDeLasHoras());
    dia = h.fecha;
  }
  else if (h.tipo === 'tarea') {
    const t = porId(h.id);
    const cambios = { hora: ini, horaFin: fin, compromiso: fecha || (ini ? diaVista() : t.compromiso || null) };
    if (cambios.compromiso && t.desde && t.desde > cambios.compromiso) cambios.desde = null;
    await db.guardarTarea(h.id, cambios);
    await cargar(); await reajustarEtapa(h.id);
    dia = cambios.compromiso;
  } else await db.guardarTarea(h.id, { fecha: fecha || h.fecha, inicio: ini, fin });
  await render();
  const otraFecha = dia && dia !== diaVista() ? ` · para ${paraDia(dia)}` : '';
  const alcanceTxt = h.tipo !== 'rutina' ? '' : h.alcance === 'todos' ? ' · todos los días' : h.alcance === 'volver' ? ' · la de siempre' : ' · solo este día';
  avisoDeshacer((ini ? `Horario: ${ini}${fin ? `–${fin}` : ''}` : 'Sin hora') + alcanceTxt + otraFecha + (ini ? choqueDe(h.tipo === 'rutina' ? `r:${h.id}:${h.fecha}` : h.id, dia) : ''));
  return true;
}

// Tarea soltada sobre un hueco: empieza cuando empieza el hueco y se pregunta la hora de fin.
async function ponerEnHueco(id, ini) {
  const h = horarioDe(id);
  const dur = h?.ini && h?.fin ? minEntre(h.ini, h.fin) : 0; // una atrasada conserva su duración
  if (!h || !(await guardarHorario(h, { fecha: diaVista(), ini, fin: dur ? sumarMin(ini, dur) : null }))) return;
  const fila = document.querySelector(`[data-lista="hoy"] [data-drag-id="${CSS.escape(id)}"]`);
  if (fila) abrirHorario(id, fila, { focoFin: true });
}

function abrirHorario(id, ancla, { focoFin = false, alcance = null } = {}) {
  cerrarSelectorDesde();
  const h = horarioDe(id);
  if (!h) return;
  if (alcance && h.tipo === 'rutina') h.alcance = alcance;
  if (h.tipo === 'tarea' && h.fecha && h.fecha < L.hoyISO()) h.fecha = diaVista(); // atrasada: se propone el día que se mira
  const DURS = [15, 30, 45, 60];
  const durActual = h.ini && h.fin ? minEntre(h.ini, h.fin) : null;
  let dur = durActual || 30;
  let durTocada = false;
  let camposTocados = false;
  const hoy = L.hoyISO();
  const conDias = h.tipo !== 'rutina';
  const expandido = focoFin;
  const actual = h.ini ? `ahora: <b>${h.tipo === 'rutina' ? (h.cambiada ? `${h.fecha === hoy ? 'hoy' : paraDia(h.fecha)} (cambiada)` : 'todos los días') : (h.fecha === hoy ? 'hoy' : paraDia(h.fecha))} ${h.ini}${h.fin ? `–${h.fin}` : ''}</b>` : 'sin hora';
  const rTodos = h.tipo === 'rutina' ? porId(h.id) : null;
  const alcanceHtml = h.tipo === 'rutina' ? `<div class="hz-alcance" role="radiogroup" aria-label="A qué días se aplica">
      <button type="button" class="hz-chip ${h.alcance === 'dia' ? 'on' : ''}" data-alcance="dia">Solo ${h.fecha === hoy ? 'hoy' : 'este día'}</button>
      <button type="button" class="hz-chip ${h.alcance === 'todos' ? 'on' : ''}" data-alcance="todos">Todos los días</button>
      ${h.cambiada ? `<button type="button" class="hz-quitar hz-volver" data-volver>↺ Volver a la de siempre${rTodos?.hora ? ` (${rTodos.hora}${rTodos.horaFin ? `–${rTodos.horaFin}` : ''})` : ''}</button>` : ''}
    </div>` : '';
  const campo = (n, v, etq) => `<input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" autocomplete="off" class="campo-hora" name="${n}" value="${v || ''}" aria-label="${etq}" />`;
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde horario';
  el.setAttribute('role', 'dialog');
  el.innerHTML = `
    <div class="hz-cab"><p class="sd-titulo">${ICONO.reloj}Horario</p><span class="hz-actual">${actual}</span></div>
    <p class="sd-ayuda hz-de">${esc(h.titulo)}</p>
    ${alcanceHtml}
    <form class="hz-form" novalidate>
      <p class="hz-etq">Empieza</p>
      <div class="hz-fila">${[0, 5, 10, 15].map((m) => `<button type="button" class="hz-chip go" data-en="${m}">${m ? `en ${m}′` : 'Ahora'}</button>`).join('')}<button type="button" class="hz-chip hueco" data-hueco>⤓ Hueco <small></small></button></div>
      <p class="hz-etq">Dura</p>
      <div class="hz-fila">${DURS.map((m) => `<button type="button" class="hz-chip" data-dur="${m}">${m < 60 ? `${m}′` : '1 h'}</button>`).join('')}</div>
      <div class="hz-mas" ${expandido ? '' : 'hidden'}>
        ${conDias ? `<div class="hz-fila">${Dia.chipsDia('hz-chip', { elegido: h.fecha || hoy, sinFecha: h.tipo === 'tarea' && !!h.fecha })}</div>` : ''}
        <div class="sd-horas"><span>Hora</span>${campo('ini', h.ini, 'Hora de inicio')}<span>a</span>${campo('fin', h.fin, 'Hora de fin (opcional)')}<button type="submit" class="primario">Guardar</button></div>
      </div>
      <div class="hz-pie">
        <button type="button" class="hz-chip sec" data-mas ${expandido ? 'hidden' : ''}>📅 Otro día u hora…</button>
        ${h.tipo !== 'cita' && h.ini ? '<button type="button" class="hz-quitar" data-sinhora>Quitar hora</button>' : ''}
      </div>
    </form>`;
  document.body.appendChild(el);
  const ubicar = () => {
    const r = ancla.getBoundingClientRect();
    const w = el.offsetWidth, hh = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    el.style.top = `${r.bottom + hh + 8 > innerHeight ? Math.max(8, r.top - hh - 6) : r.bottom + 6}px`;
  };
  ubicar();
  const form = el.querySelector('form');
  const ahoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const huecoCon = (dia) => proximoHueco({ ...h, ini: '00:00', fin: sumarMin('00:00', dur) }, dia);
  const pintarHueco = () => { const ini = huecoCon(hoy); const b = el.querySelector('[data-hueco]'); b.querySelector('small').textContent = ini || '—'; b.disabled = !ini; };
  const marcar = () => { el.querySelectorAll('[data-dur]').forEach((b) => b.classList.toggle('on', Number(b.dataset.dur) === dur)); pintarHueco(); };
  marcar();
  const guardar = async (o) => { el.remove(); await guardarHorario(h, o); };
  // Si solo se cambió la duración de un bloque que ya tenía hora, se guarda al cerrar el cuadro.
  el._alCerrar = () => {
    if (durTocada && h.ini && !camposTocados) { const fin = sumarMin(h.ini, dur); if (fin && fin !== h.fin) guardarHorario(h, { fecha: h.fecha, ini: h.ini, fin }); }
  };
  const aplicar = () => { const ini = normHora(form.ini.value); if (ini) { const f = sumarMin(ini, dur); if (f) { form.fin.value = f; form.fin.classList.add('auto'); } } };
  form.ini.addEventListener('input', () => { camposTocados = true; if (/^\d{2}:\d{2}$/.test(form.ini.value)) aplicar(); });
  form.ini.addEventListener('change', () => { camposTocados = true; });
  form.fin.addEventListener('input', () => { camposTocados = true; form.fin.classList.remove('auto'); });
  form.fecha?.addEventListener('change', () => {
    if (form.fecha.value < '2000') return; // sin fecha, o el año todavía se está escribiendo
    Dia.marcarDia(el, form.fecha.value);
    if (!camposTocados && form.fecha.value) guardar({ fecha: form.fecha.value, ini: h.ini, fin: h.fin });
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.alcance) { h.alcance = b.dataset.alcance; el.querySelectorAll('[data-alcance]').forEach((x) => x.classList.toggle('on', x === b)); return; }
    if ('volver' in b.dataset) { el.remove(); h.alcance = 'volver'; await guardarHorario(h, { fecha: h.fecha, ini: null, fin: null }); return; }
    if (b.dataset.en !== undefined) {
      const ini = sumarMin('00:00', Math.min(1439, ahoraMin() + Number(b.dataset.en)));
      return guardar({ fecha: h.tipo === 'rutina' ? h.fecha : hoy, ini, fin: sumarMin(ini, dur) });
    }
    if ('hueco' in b.dataset) { const ini = huecoCon(hoy); if (ini) guardar({ fecha: h.tipo === 'rutina' ? h.fecha : hoy, ini, fin: sumarMin(ini, dur) }); return; }
    if (b.dataset.dur) { dur = Number(b.dataset.dur); durTocada = true; marcar(); if (camposTocados && normHora(form.ini.value)) aplicar(); return; }
    if ('mas' in b.dataset) { el.querySelector('.hz-mas').hidden = false; b.hidden = true; ubicar(); form.ini.focus(); return; }
    if (b.dataset.dia) {
      if (form.fecha) form.fecha.value = b.dataset.dia;
      Dia.marcarDia(el, b.dataset.dia);
      if (!camposTocados) guardar({ fecha: b.dataset.dia, ini: h.ini, fin: h.fin });
      return;
    }
    if ('sinhora' in b.dataset) { el.remove(); await guardarHorario(h, { fecha: h.fecha, ini: null, fin: null }); return; }
    if ('sinfecha' in b.dataset) { el.remove(); await planificarEn(h.id, null); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ini = normHora(form.ini.value) || null, fin = normHora(form.fin.value) || null;
    const fecha = form.fecha?.value || h.fecha;
    if (ini === h.ini && fin === h.fin && fecha === h.fecha) return el.remove();
    if (await guardarHorario(h, { fecha: conDias ? fecha : null, ini, fin })) el.remove();
  });
  if (expandido) (focoFin ? form.fin : form.ini).focus();
  else el.querySelector('[data-en="0"]').focus();
}

// ---------- Resolver una superposición desde la ⚠ ----------
// Opciones: mover a después del otro (conservando la duración), pasar al próximo hueco libre, saltear una rutina hoy.
// Las citas no se mueven: si la ⚠ es de una cita, se mueve lo otro.
const claveFranja = (h) => (h.tipo === 'rutina' ? `r:${h.id}:${h.fecha}` : h.id);
const movible = (h) => h && (h.tipo === 'tarea' || h.tipo === 'info');
function choquesSi(h, ini, fin, dia) {
  const fr = A.franjasDelDia(datos.tareas, dia, E.esEvento).map((f) => (f.id === claveFranja(h) ? { ...f, hora: ini, horaFin: fin } : f));
  return A.superposiciones(fr).get(claveFranja(h)) || [];
}
function proximoHueco(h, dia) {
  const dur = h.fin ? minEntre(h.ini, h.fin) : 0;
  const aM = (x) => { const [a, b] = x.split(':').map(Number); return a * 60 + b; };
  // Un bloque no puede contener a otro bloque ni a un momento puntual; un momento solo evita los bloques.
  const ocupados = A.franjasDelDia(datos.tareas, dia, E.esEvento).filter((f) => f.id !== claveFranja(h) && (f.horaFin || dur > 0)).map((f) => [aM(f.hora), f.horaFin ? aM(f.horaFin) : aM(f.hora) + 1]).sort((a, b) => a[0] - b[0]);
  const ahora = new Date();
  let ini = Math.max(360, dia === L.hoyISO() ? ahora.getHours() * 60 + ahora.getMinutes() + 1 : 360);
  for (const [a, b] of ocupados) {
    if (ini + Math.max(dur, 1) <= a) break;
    if (b > ini) ini = b;
  }
  if (ini + dur > 1439) return null;
  return sumarMin('00:00', ini);
}
function abrirResolver(id, ancla) {
  cerrarSelectorDesde();
  const dia = diaVista();
  const h = horarioDe(id);
  const otros = choquesDia.get(id) || [];
  if (!h || !otros.length) return;
  const opciones = [];
  const salteos = new Set();
  const opcionMover = (m, ini, etiqueta) => {
    const fin = m.fin ? sumarMin(ini, minEntre(m.ini, m.fin)) : null;
    if ((m.fin && !fin) || ini === m.ini) return;
    const nuevos = choquesSi(m, ini, fin, dia);
    opciones.push({ etiqueta, previa: `${ini}${fin ? `–${fin}` : ''}`, choque: nuevos.length ? A.textoChoque(nuevos) : '', aplicar: () => guardarHorario(m, { fecha: m.fecha, ini, fin }) });
  };
  for (const o of otros) {
    const oh = horarioDe(o.id);
    if (movible(h) && o.horaFin) opcionMover(h, o.horaFin, `Mover a después de ${o.titulo}`);
    else if (!movible(h) && movible(oh) && h.fin) opcionMover(oh, h.fin, `Mover ${oh.titulo} a después de ${h.titulo}`);
    for (const r of [h, oh]) if (r?.tipo === 'rutina' && !salteos.has(r.id)) {
      salteos.add(r.id);
      opciones.push({ etiqueta: `Saltear ${r.titulo} hoy`, previa: '', choque: '', aplicar: () => acciones.saltearRutina({ id: r.id, dia: r.fecha }) });
    }
  }
  const objetivo = movible(h) ? h : otros.map((o) => horarioDe(o.id)).find(movible);
  if (objetivo) {
    const ini = proximoHueco(objetivo, dia);
    if (ini) opcionMover(objetivo, ini, objetivo === h ? 'Pasar al próximo hueco libre' : `Pasar ${objetivo.titulo} al próximo hueco libre`);
  }
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde resolver';
  el.setAttribute('role', 'dialog');
  el.innerHTML = `
    <p class="sd-titulo"><span class="rs-ico">⚠</span>Superposición</p>
    <p class="sd-ayuda"><b>${esc(h.titulo)}</b> (${h.ini}${h.fin ? `–${h.fin}` : ''}) se superpone con ${otros.map((o) => `<b>${esc(o.titulo)}</b> (${o.hora}${o.horaFin ? `–${o.horaFin}` : ''})`).join(', ')}.</p>
    <div class="rs-lista">${opciones.length ? opciones.map((op, i) => `<button type="button" class="rs-op" data-op="${i}"><span>${esc(op.etiqueta)}</span>${op.previa ? `<b>→ ${op.previa}</b>` : ''}${op.choque ? `<small>⚠ ${esc(op.choque)}</small>` : ''}</button>`).join('') : '<p class="sd-ayuda chica">No hay una solución automática: son dos citas. Cambiá el horario de una tocando su hora.</p>'}</div>`;
  document.body.appendChild(el);
  const r = ancla.getBoundingClientRect();
  const w = el.offsetWidth, hh = el.offsetHeight;
  el.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
  el.style.top = `${r.bottom + hh + 8 > innerHeight ? Math.max(8, r.top - hh - 6) : r.bottom + 6}px`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-op]');
    if (!b) return;
    cerrarSelectorDesde();
    opciones[Number(b.dataset.op)].aplicar();
  });
  el.querySelector('.rs-op')?.focus();
}

// ---------- Banco de tareas frecuentes ----------
// Una frecuente es una plantilla (estado 'frecuente'): título, objetivo de destino, veces usada y último uso.
// Al usarla se crea una tarea normal que recuerda su origen; la plantilla queda en el banco.

const normal = (x) => (x || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
const frecuentes = () => datos.tareas.filter((t) => t.estado === 'frecuente')
  .sort((a, b) => (b.usos || 0) - (a.usos || 0) || (b.ultimoUso || 0) - (a.ultimoUso || 0) || a.titulo.localeCompare(b.titulo));
const nombreObj = (id) => { const o = porId(id); return !o ? 'Sin ámbito' : o.sistema ? 'Sin ámbito' : o.titulo; };
const destinoValido = (id) => { const o = porId(id); return o && o.estado === 'activa' ? id : db.SUELTAS; };

async function usarFrecuente(fid, dia) {
  const f = porId(fid);
  if (!f) return;
  await registrar(`agregar "${f.titulo}"`);
  const t = await db.capturar(f.titulo);
  await db.guardarTarea(t.id, { estado: 'activa', padreId: destinoValido(f.padreId), origen: f.id, compromiso: dia || null });
  await db.guardarTarea(f.id, { usos: (f.usos || 0) + 1 });
  await render();
  avisoDeshacer(dia ? `Planificada para ${paraDia(dia)} (en ${nombreObj(destinoValido(f.padreId))})` : `Agregada en ${nombreObj(destinoValido(f.padreId))}, sin fecha`);
}

async function crearFrecuente(titulo, padreId) {
  const ya = frecuentes().find((f) => normal(f.titulo) === normal(titulo));
  if (ya) return aviso('Ya está en el banco de frecuentes');
  await registrar(`guardar "${titulo}" como frecuente`);
  const usos = datos.tareas.filter((t) => t.estado === 'completada' && normal(t.titulo) === normal(titulo)).length;
  const f = await db.capturar(titulo);
  await db.guardarTarea(f.id, { estado: 'frecuente', padreId: destinoValido(padreId), usos, ultimoUso: null });
  await render();
  avisoDeshacer('Guardada en el banco de frecuentes ★');
}

function guardarFrecuente(id) {
  const t = porId(id);
  if (t) crearFrecuente(t.titulo, t.padreId);
}

// Detección: al completar por tercera vez el mismo título, se pregunta si se guarda como frecuente. Nunca se agrega sola.
async function detectarFrecuente(t) {
  if (t.origen || t.objetivo || E.esEvento(t)) return;
  const n = normal(t.titulo);
  if (frecuentes().some((f) => normal(f.titulo) === n)) return;
  const veces = datos.tareas.filter((x) => x.estado === 'completada' && normal(x.titulo) === n).length;
  if (veces < 3) return;
  const no = (await db.leerAjuste('frecuentesNo', [])) || [];
  if (no.includes(n)) return;
  document.getElementById('sugerir-frec')?.remove();
  const el = document.createElement('div');
  el.id = 'sugerir-frec';
  el.className = 'sugerir-frec';
  el.innerHTML = `<span>Completaste “<b></b>” ${veces} veces. ¿La guardás como frecuente?</span>
    <button type="button" data-si class="primario">★ Guardar</button><button type="button" data-no>No</button>`;
  el.querySelector('b').textContent = t.titulo;
  document.body.appendChild(el);
  el.querySelector('[data-si]').onclick = () => { el.remove(); crearFrecuente(t.titulo, t.padreId); };
  el.querySelector('[data-no]').onclick = async () => { el.remove(); await db.guardarAjuste('frecuentesNo', [...no, n]); };
  setTimeout(() => el.remove(), 20000);
}

function opcionesDestino(actual) {
  const idx = L.indexar(datos.tareas);
  const objs = datos.tareas.filter((o) => o.estado === 'activa' && (o.id === db.SUELTAS || (esObjetivo(o, idx) && !o.sistema)));
  const etq = (o) => (o.id === db.SUELTAS ? 'Sin ámbito' : [...L.ancestros(o, idx).filter((a) => !a.sistema), o].map((a) => a.titulo).join(' › '));
  return objs.map((o) => [o.id, etq(o)]).sort((a, b) => (a[0] !== db.SUELTAS) - (b[0] !== db.SUELTAS) || a[1].localeCompare(b[1]))
    .map(([id, txt]) => `<option value="${id}" ${id === actual ? 'selected' : ''}>${esc(txt)}</option>`).join('');
}

// Desplegable del banco. objetivo: solo las frecuentes de ese objetivo o ámbito (y lo que cuelga de él).
function abrirBanco(ancla, objetivo = null) {
  cerrarSelectorDesde();
  const enDia = !objetivo;
  const dia = enDia ? diaVista() : L.hoyISO();
  let marcado = enDia;
  const idx = L.indexar(datos.tareas);
  const lista = () => frecuentes().filter((f) => !objetivo || f.padreId === objetivo || L.ancestros(f, idx).some((a) => a.id === objetivo));
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde banco-frec';
  el.setAttribute('role', 'dialog');
  const pintar = (editando = null) => {
    const fs = lista();
    el.innerHTML = `
      <p class="sd-titulo">★ Frecuentes${objetivo ? ` · <span class="bf-de">${esc(nombreObj(objetivo))}</span>` : ''}</p>
      <div class="bf-cab"><span>Agregar para</span><button type="button" class="bf-chip ${marcado ? 'on' : ''}" data-chip aria-pressed="${marcado}">${dia === L.hoyISO() ? `${ICONO.sol} Hoy` : `${ICONO.calendario} ${esc(nombreDia(dia))}`}</button></div>
      <p class="sd-ayuda chica">${marcado ? `Van a ${esc(paraDia(dia))}.` : 'Sin marcar: van a su objetivo, sin fecha.'}</p>
      <div class="bf-lista">${fs.length ? fs.map((f) => editando === f.id
        ? `<form class="bf-editar" data-editar-form="${f.id}">
            <input name="titulo" value="${esc(f.titulo)}" aria-label="Título" required />
            <select name="padre" aria-label="Objetivo">${opcionesDestino(f.padreId)}</select>
            <div class="bf-editar-pie"><button type="button" data-cancelar>Cancelar</button><button type="submit" class="primario">Guardar</button></div>
          </form>`
        : `<div class="bf-fila">
            <button type="button" class="bf-usar" data-usar="${f.id}" title="Agregar"><span class="bf-tit">${esc(f.titulo)}</span><small>${esc(nombreObj(destinoValido(f.padreId)))}${f.usos ? ` · ${f.usos} ${f.usos === 1 ? 'vez' : 'veces'}` : ''}</small></button>
            <button type="button" class="ico" data-editar="${f.id}" title="Editar" aria-label="Editar">${ICONO.lapiz}</button>
            <button type="button" class="ico peligro" data-quitar="${f.id}" title="Quitar del banco (no borra las tareas ya creadas)" aria-label="Quitar del banco">${ICONO.tacho}</button>
          </div>`).join('') : `<p class="bf-vacio">${objetivo ? 'Este objetivo todavía no tiene frecuentes.' : 'Todavía no hay frecuentes.'} Guardá una desde el menú ⋯ de cualquier tarea.</p>`}</div>`;
    el.querySelector(editando ? '.bf-editar input' : '.bf-usar, [data-chip]')?.focus();
  };
  pintar();
  document.body.appendChild(el);
  const r = ancla.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
  el.style.top = `${r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-chip]')) { marcado = !marcado; return pintar(); }
    const usar = e.target.closest('[data-usar]');
    if (usar) { cerrarSelectorDesde(); return usarFrecuente(usar.dataset.usar, marcado ? dia : null); }
    const ed = e.target.closest('[data-editar]');
    if (ed) return pintar(ed.dataset.editar);
    if (e.target.closest('[data-cancelar]')) return pintar();
    const q = e.target.closest('[data-quitar]');
    if (q) {
      const f = porId(q.dataset.quitar);
      await registrar(`quitar "${f.titulo}" del banco`);
      await db.descartarTarea(f.id);
      await render();
      pintar();
      avisoDeshacer('Quitada del banco de frecuentes');
    }
  });
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target.closest('[data-editar-form]');
    const f = porId(form.dataset.editarForm);
    const titulo = form.titulo.value.trim();
    if (!f || !titulo) return;
    await registrar(`editar la frecuente "${f.titulo}"`);
    await db.guardarTarea(f.id, { titulo, padreId: form.padre.value });
    await render();
    pintar();
  });
}

// Autocompletar: al escribir en un campo de ingreso se sugiere una frecuente; Tab (o clic) la agrega.
const CAMPOS_FREC = '#ingreso-hoy, #ingreso, #ingreso-objetivo, form[data-form="agregarAObjetivo"] input[name="titulo"]';
function sugerenciaPara(valor) {
  const q = normal(valor);
  if (q.length < 2) return null;
  const fs = frecuentes();
  return fs.find((f) => normal(f.titulo).startsWith(q)) || fs.find((f) => normal(f.titulo).includes(q)) || null;
}
function aceptarSugerencia(input) {
  const fid = input.dataset.frec;
  if (!fid) return false;
  const enDia = input.id === 'ingreso-hoy';
  input.value = '';
  delete input.dataset.frec;
  document.getElementById('sug-frec')?.remove();
  usarFrecuente(fid, enDia ? diaVista() : null);
  return true;
}
document.addEventListener('input', (e) => {
  const input = e.target;
  if (!input.matches?.(CAMPOS_FREC)) return;
  document.getElementById('sug-frec')?.remove();
  delete input.dataset.frec;
  if (input.id === 'ingreso-hoy' && state.tipoHoy !== 'tarea') return;
  if (input.value.includes('#')) return;
  const f = sugerenciaPara(input.value);
  if (!f) return;
  input.dataset.frec = f.id;
  const el = document.createElement('div');
  el.id = 'sug-frec';
  el.className = 'sug-frec';
  el.innerHTML = `<span class="sf-est">★</span><span class="sf-tit"></span><small></small><kbd>Tab</kbd>`;
  el.querySelector('.sf-tit').textContent = f.titulo;
  el.querySelector('small').textContent = `${nombreObj(destinoValido(f.padreId))} · ${input.id === 'ingreso-hoy' ? paraDia(diaVista()) : 'sin fecha'}`;
  const r = input.getBoundingClientRect();
  el.style.left = `${r.left}px`;
  el.style.top = `${r.bottom + 4}px`;
  el.style.minWidth = `${Math.min(r.width, 360)}px`;
  el.addEventListener('mousedown', (ev) => { ev.preventDefault(); aceptarSugerencia(input); });
  document.body.appendChild(el);
});
document.addEventListener('keydown', (e) => {
  if (!e.target.matches?.(CAMPOS_FREC)) return;
  if (e.key === 'Tab' && !e.shiftKey && e.target.dataset.frec) { e.preventDefault(); aceptarSugerencia(e.target); }
  else if (e.key === 'Escape') document.getElementById('sug-frec')?.remove();
}, true);
document.addEventListener('focusout', (e) => { if (e.target.matches?.(CAMPOS_FREC)) setTimeout(() => document.getElementById('sug-frec')?.remove(), 120); });

// ---------- "#" en Nueva tarea: elegir el objetivo mientras se escribe ----------
function objetivosParaNumeral() {
  const idx = L.indexar(datos.tareas);
  return datos.tareas.filter((o) => o.estado === 'activa' && !o.sistema && esObjetivo(o, idx))
    .map((o) => ({ o, ruta: [...L.ancestros(o, idx).filter((a) => !a.sistema), o].map((a) => a.titulo).join(' › ') }));
}
// "Comprar clavos #Mejoras de casa" → { obj, limpio: "Comprar clavos" }
function objetivoDeNumeral(titulo) {
  const m = titulo.match(/^(.*?)\s*#([^#]+)$/);
  if (!m || !m[1].trim()) return null;
  const q = normal(m[2]);
  const cand = objetivosParaNumeral();
  const hit = cand.find((c) => normal(c.o.titulo) === q) || cand.find((c) => normal(c.o.titulo).startsWith(q));
  return hit ? { obj: hit.o, limpio: m[1].trim() } : null;
}
document.addEventListener('input', (e) => {
  const input = e.target;
  if (input.id !== 'ingreso-objetivo') return;
  document.getElementById('sug-num')?.remove();
  const m = input.value.match(/#([^#]*)$/);
  if (!m || state.vistaObj !== 'tareas' || filtroActivo()) return;
  const q = normal(m[1]);
  const cand = objetivosParaNumeral().filter((c) => !q || normal(c.o.titulo).includes(q))
    .sort((a, b) => normal(b.o.titulo).startsWith(q) - normal(a.o.titulo).startsWith(q)).slice(0, 6);
  if (!cand.length) return;
  const el = document.createElement('div');
  el.id = 'sug-num';
  el.className = 'sug-num';
  el.innerHTML = cand.map((c, i) => `<button type="button" class="${i === 0 ? 'on' : ''}" data-id="${c.o.id}">${c.o.ambito ? '◇' : '◎'} <span></span></button>`).join('') + '<small><kbd>Tab</kbd> elige · <kbd>↑</kbd><kbd>↓</kbd> cambia</small>';
  el.querySelectorAll('button span').forEach((sp, i) => { sp.textContent = cand[i].ruta; });
  const r = input.getBoundingClientRect();
  el.style.left = `${r.left}px`; el.style.top = `${r.bottom + 4}px`; el.style.minWidth = `${Math.min(r.width, 380)}px`;
  el.addEventListener('mousedown', (ev) => { const b = ev.target.closest('button'); if (b) { ev.preventDefault(); elegirNumeral(input, b.dataset.id); } });
  document.body.appendChild(el);
});
function elegirNumeral(input, id) {
  const o = porId(id);
  if (!o) return;
  input.value = input.value.replace(/#([^#]*)$/, `#${o.titulo}`);
  document.getElementById('sug-num')?.remove();
  input.focus();
}
document.addEventListener('keydown', (e) => {
  const el = document.getElementById('sug-num');
  if (!el || e.target.id !== 'ingreso-objetivo') return;
  const bs = [...el.querySelectorAll('button')];
  const i = bs.findIndex((b) => b.classList.contains('on'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const j = (i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length;
    bs.forEach((b, k) => b.classList.toggle('on', k === j));
  } else if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); elegirNumeral(e.target, bs[Math.max(0, i)].dataset.id); }
  else if (e.key === 'Escape') el.remove();
}, true);
document.addEventListener('focusout', (e) => { if (e.target.id === 'ingreso-objetivo') setTimeout(() => document.getElementById('sug-num')?.remove(), 150); });

// ---------- Teclado: paneles y listas ----------
// 1 2 3 saltan de panel · ↑↓ moverse · Espacio tildar · Enter editar · Supr eliminar · H hoy · M mañana · T horario
// Alt+↑↓ reordenar · ← → plegar en Objetivos · ? ayuda. Las letras solo fuera de los campos; todo con Deshacer.
const PANELES = { obj: '.columna-obj', hoy: '.columna-hoy', der: '.columna-bandeja' };
const FILAS = {
  obj: '[data-lista="tareas"] > .item[data-drag-id], .lista-objetivos article.objetivo, .lista-objetivos .item[data-drag-id]',
  hoy: '[data-lista="hoy"] > [data-drag-id]',
  der: '[data-lista="bandeja"] > .item[data-drag-id]',
};
const idDeFila = (el) => el?.dataset.dragId || el?.dataset.id || null;
const filasPanel = (p) => { const c = document.querySelector(PANELES[p]); return c ? [...c.querySelectorAll(FILAS[p])].filter((x) => x.offsetParent !== null && !x.closest('.plegada')) : []; };
const filasTareas = () => filasPanel('obj');
function marcarSeleccion() {
  document.querySelectorAll('.seleccionada').forEach((x) => x.classList.remove('seleccionada'));
  document.querySelectorAll('.panel-activo').forEach((x) => x.classList.remove('panel-activo'));
  if (!state.panelTeclado) return null;
  document.querySelector(PANELES[state.panelTeclado])?.classList.add('panel-activo');
  if (!state.selTarea) return null;
  const fila = filasPanel(state.panelTeclado).find((x) => idDeFila(x) === state.selTarea);
  if (fila) (fila.matches('article') ? fila.querySelector('.obj-cab') || fila : fila).classList.add('seleccionada');
  return fila || null;
}
function ayudaTeclado() {
  document.getElementById('ayuda-teclado')?.remove();
  const el = document.createElement('div');
  el.id = 'ayuda-teclado';
  el.className = 'panorama-fondo ayuda-fondo';
  const k = (t) => `<kbd>${t}</kbd>`;
  const fila = (teclas, que) => `<div class="at-fila"><span>${teclas}</span><span>${que}</span></div>`;
  el.innerHTML = `<div class="ayuda-teclado" role="dialog" aria-label="Atajos de teclado">
      <h2>Atajos de teclado</h2>
      <div class="at-grupos">
        <section><h3>Paneles</h3>${fila(k('1'), 'Objetivos / Tareas')}${fila(k('2'), 'Hoy')}${fila(k('3'), 'A clasificar')}${fila(k('N'), 'Anotar una idea')}${fila(k('?'), 'Esta ayuda')}</section>
        <section><h3>En una lista</h3>${fila(k('↑') + k('↓'), 'Moverse')}${fila(k('Espacio'), 'Tildar')}${fila(k('Enter'), 'Cambiar el nombre')}${fila('Clic en el nombre', 'Abrir la ficha')}${fila('Clic derecho', 'Más acciones')}${fila(k('Supr'), 'Eliminar')}${fila(k('H') + ' ' + k('M'), 'Planificar para hoy / mañana')}${fila(k('T'), 'Horario')}${fila(k('Alt') + '+' + k('↑') + k('↓'), 'Subir / bajar en la lista')}${fila(k('←') + ' ' + k('→'), 'Plegar / desplegar (Objetivos)')}${fila(k('Esc'), 'Quitar la selección')}</section>
        <section><h3>Siempre</h3>${fila(k('Ctrl') + '+' + k('Z'), 'Deshacer')}${fila(k('Ctrl') + '+' + k('Y'), 'Rehacer')}${fila(k('Ctrl') + '+' + k('V'), 'Pegar imagen o texto en la tarea señalada')}${fila(k('#'), 'Elegir objetivo al escribir una tarea')}${fila(k('Tab'), 'Aceptar una sugerencia')}</section>
      </div>
      <p class="at-pie">Las letras solas funcionan cuando no estás escribiendo en un campo. Todo lo que cambia algo tiene Deshacer.</p>
    </div>`;
  el.addEventListener('click', (e) => { if (e.target === el) el.remove(); });
  document.body.appendChild(el);
}
async function moverFila(fila, dir) {
  const lista = fila.parentElement;
  let otro = dir < 0 ? fila.previousElementSibling : fila.nextElementSibling;
  while (otro && !otro.matches('[data-drag-id], article.objetivo')) otro = dir < 0 ? otro.previousElementSibling : otro.nextElementSibling;
  if (!otro || !lista?.dataset.lista) return;
  const items = [...lista.children].filter((x) => x.matches('[data-drag-id], article.objetivo'));
  const oldIndex = items.indexOf(fila);
  if (dir < 0) lista.insertBefore(fila, otro); else lista.insertBefore(fila, otro.nextSibling);
  await alSoltar({ item: fila, from: lista, to: lista, oldIndex, newIndex: oldIndex + dir });
}
document.addEventListener('keydown', async (e) => {
  if (state.vista !== 'inicio' || e.ctrlKey || e.metaKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]') || document.getElementById('selector-desde') || state.panorama || state.rutinasAmp || document.querySelector('.visor')) return;
  if (document.getElementById('ayuda-teclado')) { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); document.getElementById('ayuda-teclado').remove(); } return; }
  if (e.key === '?') { e.preventDefault(); return ayudaTeclado(); }
  if (!e.altKey && ['1', '2', '3'].includes(e.key)) {
    e.preventDefault();
    state.panelTeclado = { 1: 'obj', 2: 'hoy', 3: 'der' }[e.key];
    const filas = filasPanel(state.panelTeclado);
    if (!filas.some((x) => idDeFila(x) === state.selTarea)) state.selTarea = idDeFila(filas[0]);
    marcarSeleccion()?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (!state.panelTeclado && !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
  const panel = state.panelTeclado || (state.vistaObj === 'tareas' && document.activeElement?.closest?.('.columna-obj') ? 'obj' : 'hoy');
  const filas = filasPanel(panel);
  if (!filas.length) return;
  const i = filas.findIndex((x) => idDeFila(x) === state.selTarea);
  const fila = i >= 0 ? filas[i] : null;
  const id = fila ? state.selTarea : null;
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.altKey) { if (fila) { e.preventDefault(); await moverFila(fila, e.key === 'ArrowDown' ? 1 : -1); marcarSeleccion()?.scrollIntoView({ block: 'nearest' }); } return; }
  if (e.altKey) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    state.panelTeclado = panel;
    const j = i < 0 ? 0 : Math.max(0, Math.min(filas.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
    state.selTarea = idDeFila(filas[j]);
    marcarSeleccion()?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (e.key === 'Escape') { state.selTarea = null; state.panelTeclado = null; marcarSeleccion(); return; }
  if (!id) return;
  const t = porId(id.startsWith('r:') ? id.split(':')[1] : id);
  if (!t) return;
  const esTarea = !id.startsWith('r:') && !E.esEvento(t) && !fila.matches('article');
  const siguiente = () => idDeFila(filas[i + 1] || filas[i - 1]);
  const k = e.key.toLowerCase();
  if (e.key === ' ') {
    e.preventDefault();
    if (id.startsWith('r:')) { const [, rid, dia] = id.split(':'); return acciones.tildarRutina({ id: rid, dia }); }
    if (!esTarea) return;
    const sig = siguiente(); await acciones.toggle({ id }); state.selTarea = sig; marcarSeleccion();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (!id.startsWith('r:')) acciones.editarT({ id });
  } else if (e.key === 'Delete' || e.key === 'Supr') {
    e.preventDefault();
    if (id.startsWith('r:') || t.sistema) return;
    const sig = siguiente(); await acciones.eliminar({ id }); state.selTarea = sig; marcarSeleccion();
  } else if (k === 'h' && esTarea) { e.preventDefault(); await planificarEn(id, L.hoyISO()); marcarSeleccion(); }
  else if (k === 'm' && esTarea) { e.preventDefault(); await planificarEn(id, isoMasDe(L.hoyISO(), 1)); marcarSeleccion(); }
  else if (k === 't' && !fila.matches('article')) { e.preventDefault(); abrirHorario(id, fila); }
});

// ← → : en el árbol de Objetivos primero pliegan/despliegan; si no hay nada que hacer, cambian de panel.
const ORDEN_PANELES = ['obj', 'hoy', 'der'];
state.selPorPanel = state.selPorPanel || {};
function cambiarPanel(dir, desde) {
  const actual = state.panelTeclado || 'hoy';
  const destino = ORDEN_PANELES[ORDEN_PANELES.indexOf(actual) + dir];
  if (!destino) return false;
  const filas = filasPanel(destino);
  if (!filas.length) return false; // panel vecino vacío: la selección se queda donde está
  if (state.selTarea) state.selPorPanel[actual] = state.selTarea;
  let elegida = filas.find((x) => idDeFila(x) === state.selPorPanel[destino]);
  if (!elegida) {
    const y = desde ? desde.getBoundingClientRect().top + desde.getBoundingClientRect().height / 2 : 0;
    elegida = filas.reduce((mejor, x) => { const r = x.getBoundingClientRect(); const d = Math.abs(r.top + Math.min(r.height, 60) / 2 - y); return !mejor || d < mejor.d ? { x, d } : mejor; }, null).x;
  }
  state.panelTeclado = destino;
  state.selTarea = idDeFila(elegida);
  marcarSeleccion()?.scrollIntoView({ block: 'nearest' });
  return true;
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  if (state.vista !== 'inicio' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]') || document.getElementById('selector-desde') || state.panorama || state.rutinasAmp || document.querySelector('.visor') || document.getElementById('ayuda-teclado')) return;
  if (!state.panelTeclado) return;
  const filas = filasPanel(state.panelTeclado);
  const fila = filas.find((x) => idDeFila(x) === state.selTarea) || null;
  const der = e.key === 'ArrowRight';
  e.preventDefault();
  if (fila && state.panelTeclado === 'obj' && fila.closest('.lista-objetivos')) {
    const art = fila.matches('article') ? fila : null;
    const b = art?.querySelector('.obj-cab .plegar');
    const abierto = b?.getAttribute('aria-expanded') === 'true';
    if (art && b && der && !abierto) return b.click();
    if (art && b && !der && abierto) return b.click();
    if (!der) {
      const padre = (art || fila).parentElement?.closest('article.objetivo');
      if (padre) { state.selTarea = idDeFila(padre); marcarSeleccion()?.scrollIntoView({ block: 'nearest' }); }
      return;
    }
  }
  cambiarPanel(der ? 1 : -1, fila);
});

// Clic en una fila (fuera de botones, casilla y chips) la selecciona; clic en un espacio vacío quita la selección.
document.addEventListener('click', (e) => {
  if (state.vista !== 'inicio') return;
  if (e.target.closest('#selector-desde, .panorama, .panorama-fondo, .visor, #deshacer, #aviso, #ayuda-teclado, .sug-frec, .sug-num, .sugerir-frec')) return;
  for (const p of ORDEN_PANELES) {
    const cont = e.target.closest(PANELES[p]);
    if (!cont) continue;
    const fila = e.target.closest(FILAS[p]);
    if (fila && cont.contains(fila)) {
      if (e.target.closest('button, input, a, textarea, select, label, [data-a]') && !e.target.closest('.obj-cab') ) return;
      if (e.target.closest('.obj-cab button, .obj-cab input, .obj-cab [data-a]')) return;
      state.panelTeclado = p;
      state.selTarea = idDeFila(fila);
      state.selPorPanel[p] = state.selTarea;
      marcarSeleccion();
      return;
    }
  }
  if (e.target.closest('button, input, a, textarea, select, label, [data-a], .item, article.objetivo')) return;
  if (state.selTarea || state.panelTeclado) { state.selTarea = null; state.panelTeclado = null; marcarSeleccion(); }
});

// ---------- Chip de objetivo (vista Tareas) ----------
function abrirChipObjetivo(ancla) {
  cerrarSelectorDesde();
  const idx = L.indexar(datos.tareas);
  const f = filtroActivo();
  const opciones = [];
  const agregar = (o, nivel) => {
    opciones.push({ o, nivel });
    datos.tareas.filter((h) => h.padreId === o.id && h.estado === 'activa' && esObjetivo(h, idx) && !h.sistema)
      .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)).forEach((h) => agregar(h, nivel + 1));
  };
  objetivosDelPanel(idx).forEach((o) => agregar(o, 0));
  const padre = f && L.ancestros(f, idx).filter((a) => !a.sistema).at(-1);
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde chip-obj-lista';
  el.setAttribute('role', 'dialog');
  const pintar = (q = '') => {
    const nq = normal(q);
    const vis = opciones.filter((x) => !nq || normal(x.o.id === db.SUELTAS ? 'sin ambito' : x.o.titulo).includes(nq));
    el.querySelector('.co-lista').innerHTML =
      (padre && !nq ? `<button type="button" class="co-op co-padre" data-id="${padre.id}">↑ ${esc(padre.titulo)}</button>` : '') +
      vis.map((x) => `<button type="button" class="co-op ${f?.id === x.o.id ? 'on' : ''}" data-id="${x.o.id}" style="padding-left:${10 + (nq ? 0 : x.nivel * 14)}px">${x.o.id === db.SUELTAS ? 'Sin ámbito' : `${x.o.ambito ? '◇' : '◎'} ${esc(x.o.titulo)}`}</button>`).join('') ||
      '<p class="sd-ayuda chica">Nada coincide.</p>';
  };
  el.innerHTML = `<input class="co-busca" placeholder="Buscar objetivo…" aria-label="Buscar objetivo" /><div class="co-lista"></div>`;
  pintar();
  document.body.appendChild(el);
  const r = ancla.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${r.bottom + 6}px`;
  const busca = el.querySelector('.co-busca');
  busca.addEventListener('input', () => pintar(busca.value));
  busca.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = el.querySelector('.co-op:not(.co-padre)') || el.querySelector('.co-op'); if (b) { e.preventDefault(); b.click(); } } });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (!b) return;
    cerrarSelectorDesde();
    state.filtroTareas = b.dataset.id;
    render();
  });
  busca.focus();
}

// ---------- Ficha de la tarea: notas e imágenes ----------
let urlsFicha = [];
// Los mismos campos que la ficha del celular. Cada cambio se guarda en el momento y se puede deshacer.
// convertir: abre con la regla a la vista, para pasar la tarea a rutina.
const FRECUENCIAS = [['diaria', 'Todos los días'], ['semanal', 'Algunos días'], ['cadaN', 'Cada N días'], ['mensual', 'Una vez por mes']];
async function abrirFicha(id, ancla, { convertir = false } = {}) {
  const fija = anclaFija(ancla);
  cerrarSelectorDesde();
  const t = porId(id);
  if (!t || P.fuera(t)) return;
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde ficha';
  el.dataset.tarea = id;
  el.setAttribute('role', 'dialog');
  el.innerHTML = `
    <p class="sd-titulo">${ICONO.nota}<input class="fi-tit" aria-label="Nombre" title="Tocá para cambiar el nombre" /></p>
    <div class="fi-filas"></div>
    <div class="fi-caja-notas"></div>
    <div class="fi-links"></div>
    ${E.esEvento(t) ? '' : '<div class="fi-listas"></div>'}
    <div class="fi-imgs"></div>
    <div class="fi-acc"></div>
    ${E.esEvento(t) ? '' : '<div class="fi-tiempo"></div>'}
    <p class="sd-ayuda chica">Se guarda solo. Ctrl+V con una imagen la agrega a la tarea.</p>`;
  const tit = el.querySelector('.fi-tit');
  tit.value = t.titulo;
  tit.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); tit.blur(); } if (e.key === 'Escape') { e.stopPropagation(); tit.value = porId(id)?.titulo || t.titulo; tit.blur(); } });
  tit.addEventListener('change', () => renombrarTarea(id, tit.value));
  document.body.appendChild(el);
  let registrado = false;
  const hoyDe = () => (porId(id)?.estado === 'rutina' ? A.ocurrencias(datos.tareas, L.hoyISO()).find((o) => o.id === `r:${id}:${L.hoyISO()}` && !o.hecha && !o.grupo) : null);
  // Se ofrece completar cuando no queda nada sin tildar, ni en las notas ni en las listas: cada una revisa lo suyo y acá se mira lo de las listas.
  const puedeCompletar = () => { const x = porId(id); return !!x && !Ls.quedaEnListas(x, datos.tareas, L.hoyISO()) && (!!hoyDe() || (x.estado === 'activa' && !E.esEvento(x) && !esObjetivo(x, L.indexar(datos.tareas)))); };
  const alCompletar = () => { const o = hoyDe(); cerrarSelectorDesde(); return acciones.toggle({ id: o ? o.id : id }); };
  const notas = N.montarNotas(el.querySelector('.fi-caja-notas'), {
    placeholder: 'Notas… (podés pegar texto o imágenes con Ctrl+V)',
    leerNotas: () => porId(id)?.notas || '',
    // Lo escrito de corrido es un solo paso de Deshacer; cada cambio de la lista (tildar, mover, quitar) es otro.
    escribir: async (texto, { escribiendo }) => {
      if (!escribiendo || !registrado) await registrar(`notas de "${t.titulo}"`);
      registrado = escribiendo;
      await db.guardarTarea(id, { notas: texto });
      await render();
      programarSubida();
      pintarLinks();
    },
    puedeCompletar,
    alCompletar,
  });
  const cajaListas = el.querySelector('.fi-listas');
  const listas = cajaListas && Ls.montarEnTarea(cajaListas, id, apiListas, { puedeCompletar, alCompletar });
  el._alCerrar = notas.cerrar;
  const campos = camposFicha(el, id, fija, convertir);
  const acomodar = () => {
    const r = fija.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(r.bottom + 6, innerHeight - el.offsetHeight - 8))}px`;
  };
  acomodar();
  // Al redibujar el tablero (un cambio, un Deshacer, algo que llegó del celular) la ficha muestra lo último.
  el._refrescar = () => {
    const x = porId(id);
    if (!x || P.fuera(x)) return cerrarSelectorDesde();
    if (document.activeElement !== tit) tit.value = x.titulo;
    notas.refrescar();
    listas?.refrescar();
    pintarLinks();
    campos();
  };
  const links = el.querySelector('.fi-links');
  function pintarLinks() { const us = [...new Set((porId(id)?.notas || '').match(/https?:\/\/[^\s)]+/g) || [])]; links.innerHTML = us.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\//, '').slice(0, 48))}</a>`).join(''); }
  pintarLinks();
  await pintarImagenesFicha(id);
  pintarTiempoFicha(id);
  acomodar();
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sumar-tiempo], [data-borrar-ses]');
    if (!b) return;
    if (b.dataset.sumarTiempo) {
      const fin = Date.now();
      await db.guardarSesion({ tareaId: id, inicio: fin - Number(b.dataset.sumarTiempo) * 60000, fin, hecho: '', proximo: '' });
    } else {
      const sid = b.dataset.borrarSes;
      await db.cambiarSesion(sid, { borrada: true });
      avisoDeshacer('Tramo borrado', async () => { await db.cambiarSesion(sid, { borrada: false }); await render(); pintarTiempoFicha(id); programarSubida(); });
    }
    await cargar(); await render(); pintarTiempoFicha(id); programarSubida();
  });
  el.addEventListener('change', async (e) => {
    if (e.target.name === 'limite') {
      let v = e.target.value;
      if (v === 'otro') { const r = prompt('Límite por día, en minutos', String(porId(id)?.limite || 90)); v = r && Number(r) > 0 ? String(Math.round(Number(r))) : String(porId(id)?.limite || 0); }
      const n = Number(v) || null;
      await registrar(`límite de "${t.titulo}"`);
      await db.guardarTarea(id, { limite: n });
      await render(); await reajustarEtapa(id);
      return avisoDeshacer(n ? `Límite: ${A.minCorto(n)} por día` : 'Sin límite');
    }
    const c = e.target.closest('[data-ses]');
    if (!c) return;
    const x = datos.sesiones.find((y) => y.id === c.dataset.ses);
    if (!x || !c.value) return pintarTiempoFicha(id);
    const [hh, mm] = c.value.split(':').map(Number);
    const base = new Date(x.inicio); base.setHours(hh, mm, 0, 0);
    const cambios = c.dataset.campo === 'inicio' ? { inicio: base.getTime() } : { fin: base.getTime() };
    const ini = cambios.inicio ?? x.inicio, fin = cambios.fin ?? x.fin;
    if (fin <= ini) { aviso('El fin tiene que ser después del inicio'); return pintarTiempoFicha(id); }
    await db.cambiarSesion(x.id, cambios);
    await cargar(); await render(); pintarTiempoFicha(id); programarSubida();
  });
  if (convertir) return;
  notas.enfocar();
}
// Filas de la ficha (objetivo, fecha y hora, vence, desde, límite, regla) y sus acciones. Devuelve la función que las repinta.
function camposFicha(el, id, fija, convertir) {
  const filas = el.querySelector('.fi-filas'), acc = el.querySelector('.fi-acc');
  let nuevaRegla = convertir ? { frecuencia: 'diaria', clase: 'tilde' } : null; // regla en borrador, antes de convertir en rutina
  let forma = '';
  const campo = (n, etq) => `<input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" autocomplete="off" class="campo-hora" name="${n}" aria-label="${etq}" />`;
  const quitar = (que, txt) => `<button type="button" class="fi-x" data-quitar="${que}" title="${txt}" aria-label="${txt}">×</button>`;
  const horario = () => {
    const t = porId(id);
    return t.estado === 'rutina' ? { ...horarioDe(`r:${id}:${L.hoyISO()}`), ini: t.hora || null, fin: t.horaFin || null, alcance: 'todos' } : horarioDe(id);
  };
  const pintar = () => {
    const t = porId(id);
    const evento = E.esEvento(t), rutina = t.estado === 'rutina', idea = t.estado === 'sin_clasificar' || t.estado === 'algun_dia';
    const objetivo = !evento && !rutina && esObjetivo(t, L.indexar(datos.tareas));
    const abierta = t.estado === 'activa' || t.estado === 'posible' || idea;
    if (rutina) nuevaRegla = null;
    const g = rutina ? t.regla || { frecuencia: 'diaria', clase: 'tilde' } : nuevaRegla;
    const carpeta = carpetaDe(t, porId);
    const f = JSON.stringify([t.estado, evento, objetivo, t.origen, g, t.limite, carpeta?.url, carpeta?.de.titulo]);
    if (f !== forma) {
      forma = f;
      filas.innerHTML = `
        ${evento ? '' : '<button type="button" class="fi-fila" data-objetivo><span class="fi-etq">Objetivo</span><span class="fi-val"></span><span class="fi-flecha">›</span></button>'}
        ${carpeta ? `<a class="fi-fila" href="${esc(carpeta.url)}" target="_blank" rel="noopener noreferrer"><span class="fi-etq">Carpeta</span><span class="fi-val">${I.CARPETA}Abrir en Drive${carpeta.de.id === id ? '' : ` · ${esc(carpeta.de.titulo)}`}</span><span class="fi-flecha">↗</span></a>` : ''}
        ${objetivo ? '' : `<div class="fi-fila"><span class="fi-etq">${rutina ? 'Horario' : 'Fecha y hora'}</span><span class="fi-campos">${rutina ? '' : `<input type="date" name="dia" min="${L.hoyISO()}" aria-label="Fecha" />`}${campo('ini', 'Hora de inicio')}<span>a</span>${campo('fin', 'Hora de fin (opcional)')}${evento ? '' : quitar('dia', rutina ? 'Quitar la hora' : 'Quitar la fecha')}</span></div>`}
        ${evento || rutina ? '' : `<div class="fi-fila"><span class="fi-etq">Vence</span><span class="fi-campos"><input type="date" name="hasta" aria-label="Vence" />${quitar('hasta', 'Quitar el vencimiento')}</span></div>
        <div class="fi-fila"><span class="fi-etq" title="Hasta ese día no aparece entre las disponibles">Desde</span><span class="fi-campos"><input type="date" name="desde" aria-label="Disponible desde" />${quitar('desde', 'Activar ahora')}</span></div>`}
        ${evento || objetivo ? '' : `<label class="fi-fila"><span class="fi-etq">Límite por día</span><span class="fi-campos">${selectLimite(t.limite)}</span></label>`}
        ${g ? `<div class="fi-regla"><p class="fi-tiempo-tit">${rutina ? 'Se repite' : 'Convertir en rutina: ¿cada cuánto?'}</p>
          <div class="fi-chips">${FRECUENCIAS.map(([v, txt]) => `<button type="button" class="hz-chip ${(g.frecuencia || 'diaria') === v ? 'on' : ''}" data-frec="${v}">${txt}</button>`).join('')}</div>
          ${g.frecuencia === 'semanal' ? `<div class="fi-chips">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="hz-chip fi-dia-sem ${(g.dias || []).includes(d) ? 'on' : ''}" data-dia-sem="${d}">${A.LETRAS[d]}</button>`).join('')}</div>` : ''}
          ${g.frecuencia === 'cadaN' ? `<label class="fi-num">Cada <input type="number" name="cada" min="1" max="60" value="${g.cada || 2}" class="rr-num" /> días</label>` : ''}
          ${g.frecuencia === 'mensual' ? `<label class="fi-num">El día <input type="number" name="diaMes" min="1" max="31" value="${g.diaMes || 1}" class="rr-num" /> de cada mes</label>` : ''}
          <label class="fi-num fi-empieza" title="Hasta ese día no aparece en Hoy ni avisa">Empieza el <input type="date" name="empieza" value="${(rutina ? A.empiezaRutina(t) : g.desde) || L.hoyISO()}" /></label>
          <div class="fi-chips"><button type="button" class="hz-chip ${g.clase === 'bloque' ? '' : 'on'}" data-clase="tilde" title="Se marca hecha">Con tilde</button><button type="button" class="hz-chip ${g.clase === 'bloque' ? 'on' : ''}" data-clase="bloque" title="Reserva el horario">Solo bloque</button></div>
          ${rutina ? '' : '<div class="fi-chips fi-convertir"><button type="button" class="hz-chip" data-cancelar-regla>Cancelar</button><button type="button" class="hz-chip primario" data-hacer-rutina>Convertir en rutina</button></div>'}</div>` : ''}`;
      acc.innerHTML = evento || rutina || objetivo || g || !abierta ? '' : `
        ${idea ? `<button type="button" data-acc="hoy">${ICONO.sol}Planificar para hoy</button>` : ''}
        ${t.estado === 'posible' ? '<button type="button" data-acc="activar">Volver a activa</button>' : `<button type="button" data-acc="posible">${ICONO.posible}Pasar a posible</button>`}
        ${t.origen ? '' : `<button type="button" data-acc="frecuente">${ICONO.estrella}Guardar como frecuente</button>`}
        <button type="button" data-acc="rutina">${ICONO.rutina}Convertir en rutina</button>`;
    }
    // Los valores se actualizan sin tocar el campo en el que se está escribiendo.
    const val = filas.querySelector('[data-objetivo] .fi-val');
    if (val) {
      const donde = t.padreId && t.padreId !== db.SUELTAS ? [caminoRu(t, L.indexar(datos.tareas))].join('') : '';
      val.textContent = idea ? 'Sin clasificar: elegí un objetivo' : donde || (t.objetivo ? 'Primer nivel' : 'Sin ámbito');
      val.title = val.textContent;
    }
    const h = objetivo ? {} : horario();
    const poner = (n, v) => { const c = filas.querySelector(`[name="${n}"]`); if (c && c !== document.activeElement) c.value = v || ''; };
    poner('dia', h.fecha); poner('ini', h.ini); poner('fin', h.fin); poner('hasta', t.hasta); poner('desde', diferida(t) ? t.desde : '');
    const ver = (que, si) => { const b = filas.querySelector(`[data-quitar="${que}"]`); if (b) b.style.visibility = si ? '' : 'hidden'; };
    ver('dia', rutina ? h.ini : h.fecha); ver('hasta', t.hasta); ver('desde', diferida(t));
  };
  const cambiarRegla = async (cambios, empieza = null) => {
    const t = porId(id);
    if (t.estado !== 'rutina') { nuevaRegla = { ...nuevaRegla, ...cambios, ...(empieza ? { desde: empieza } : {}) }; return pintar(); }
    await registrar(`regla de "${t.titulo}"`);
    await db.guardarTarea(id, A.alCambiarRegla(t, { desde: L.hoyISO(), ...(t.regla || { frecuencia: 'diaria', clase: 'tilde' }), ...cambios }, L.hoyISO(), empieza));
    await render(); programarSubida();
    avisoDeshacer(empieza ? `Empieza ${paraDia(empieza)}` : `Regla: ${A.resumenRegla(porId(id))}`);
  };
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const t = porId(id);
    if ('objetivo' in b.dataset) return abrirSelectorObjetivo(fija, { actual: t.padreId, excluir: id, titulo: `Mover "${t.titulo}" a…`, alElegir: async (d) => { await moverTarea(id, d); abrirFicha(id, fija); } });
    if (b.dataset.quitar === 'dia') return t.estado === 'rutina' ? guardarHorario(horario(), { ini: null, fin: null }) : planificarEn(id, null);
    if (b.dataset.quitar === 'hasta') return ponerVence(id, null);
    if (b.dataset.quitar === 'desde') return ponerDesde(id, null);
    if (b.dataset.frec) { const g = nuevaRegla || t.regla || {}; return cambiarRegla({ frecuencia: b.dataset.frec, ...(b.dataset.frec === 'semanal' && !g.dias?.length ? { dias: [new Date().getDay()] } : {}) }); }
    if (b.dataset.diaSem) {
      const d = Number(b.dataset.diaSem), antes = (nuevaRegla || t.regla || {}).dias || [];
      const dias = antes.includes(d) ? antes.filter((x) => x !== d) : [...antes, d];
      return dias.length ? cambiarRegla({ dias }) : aviso('Elegí al menos un día');
    }
    if (b.dataset.clase) return cambiarRegla({ clase: b.dataset.clase });
    if ('cancelarRegla' in b.dataset) { nuevaRegla = null; return pintar(); }
    if ('hacerRutina' in b.dataset) {
      await registrar(`convertir "${t.titulo}" en rutina`);
      await db.guardarTarea(id, { estado: 'rutina', regla: { ...nuevaRegla, desde: nuevaRegla.desde || L.hoyISO() }, compromiso: null, padreId: t.padreId || db.SUELTAS });
      await render(); programarSubida();
      return avisoDeshacer('Ahora es una rutina ⟲');
    }
    const a = b.dataset.acc;
    if (a === 'hoy') return clasificarIdea(id, { estado: 'activa', padreId: t.padreId || db.SUELTAS, compromiso: L.hoyISO() }, 'Planificada para hoy');
    if (a === 'activar') return acciones.activarPosible({ id });
    if (a === 'posible') return t.padreId ? acciones.hacerPosible({ id }) : abrirSelectorObjetivo(fija, { titulo: `¿De qué objetivo es plan B "${t.titulo}"?`, alElegir: async (d) => { await clasificarIdea(id, { estado: 'posible', padreId: d }, 'Guardada como posible'); abrirFicha(id, fija); } });
    if (a === 'frecuente') return guardarFrecuente(id);
    if (a === 'rutina') { nuevaRegla = { frecuencia: 'diaria', clase: 'tilde' }; pintar(); filas.querySelector('.fi-regla')?.scrollIntoView({ block: 'nearest' }); }
  });
  filas.addEventListener('change', async (e) => {
    const c = e.target, t = porId(id);
    if (c.type === 'date' && c.value && c.value < '2000') return; // el año todavía se está escribiendo
    if (c.name === 'hasta') return ponerVence(id, c.value || null);
    if (c.name === 'desde') { if (c.value || diferida(t)) await ponerDesde(id, c.value || null); return; }
    if (c.name === 'empieza') return c.value ? cambiarRegla({}, c.value) : undefined;
    if (c.name === 'cada') return cambiarRegla({ cada: Math.min(60, Math.max(1, Number(c.value) || 2)) });
    if (c.name === 'diaMes') return cambiarRegla({ diaMes: Math.min(31, Math.max(1, Number(c.value) || 1)) });
    if (!['dia', 'ini', 'fin'].includes(c.name)) return;
    const h = horario();
    const evento = E.esEvento(t);
    if (c.name === 'dia' && !c.value) { if (evento) { c.value = h.fecha; return; } return planificarEn(id, null); }
    if (c.name === 'dia' && Dia.yaPaso(c.value, h.fecha)) { c.value = h.fecha || ''; return aviso('Elegí un día desde hoy'); }
    const v = (n) => filas.querySelector(`[name="${n}"]`)?.value || null;
    const ini = normHora(v('ini')) || null;
    let fin = normHora(v('fin')) || null;
    if (c.name === 'fin' && !ini) { c.value = ''; return aviso('Primero poné la hora de inicio'); }
    if (c.name === 'ini' && ini && h.ini && h.fin && fin === h.fin) fin = sumarMin(ini, minEntre(h.ini, h.fin)); // se corre entera, con su duración
    if (t.estado === 'sin_clasificar') { await planificarEn(id, v('dia') || L.hoyISO()); if (c.name === 'dia' || !ini) return; } // ponerle día la clasifica
    if (ini === h.ini && fin === h.fin && (v('dia') || null) === h.fecha) return;
    if (!(await guardarHorario(h, { fecha: v('dia') || h.fecha, ini, fin }))) { c.value = (c.name === 'dia' ? h.fecha : h[c.name]) || ''; }
  });
  filas.addEventListener('focusout', () => setTimeout(() => { if (el.isConnected && porId(id)) pintar(); }, 0));
  pintar();
  return pintar;
}
// Ficha: los tramos trabajados hoy, para ajustarlos o borrarlos, y botones para sumar tiempo a mano.
function pintarTiempoFicha(id) {
  const caja = document.querySelector(`.ficha[data-tarea="${CSS.escape(id)}"] .fi-tiempo`);
  if (!caja) return;
  const desde = new Date(); desde.setHours(0, 0, 0, 0);
  const tramos = datos.sesiones.filter((x) => x.tareaId === id && !x.borrada && x.fin >= desde.getTime()).sort((a, b) => a.inicio - b.inicio);
  const total = tramos.reduce((acc, x) => acc + C.durSesion(x), 0);
  // Historia: días anteriores, del más reciente al más viejo, cada uno desplegable.
  const viejos = datos.sesiones.filter((x) => x.tareaId === id && !x.borrada && x.fin < desde.getTime()).sort((a, b) => b.inicio - a.inicio);
  const porDia = new Map();
  for (const x of viejos) { const k = isoDe(new Date(x.inicio)); if (!porDia.has(k)) porDia.set(k, []); porDia.get(k).push(x); }
  const totalHist = total + viejos.reduce((acc, x) => acc + C.durSesion(x), 0);
  const ayer = new Date(desde); ayer.setDate(ayer.getDate() - 1);
  const nombreDia = (k) => (k === isoDe(ayer) ? 'Ayer' : new Date(`${k}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace(',', '').replace(/-/g, '/').replace('.', ''));
  const abiertos = new Set([...caja.querySelectorAll('.fi-dia[open]')].map((d) => d.dataset.dia));
  const fila = (x) => { const n = C.pausasDentro(x); return `<div class="fi-tramo"><input type="time" data-ses="${x.id}" data-campo="inicio" value="${horaDe(x.inicio)}" aria-label="Inicio" />–<input type="time" data-ses="${x.id}" data-campo="fin" value="${horaDe(x.fin)}" aria-label="Fin" /><span>${esc(minutosTexto(C.durSesion(x)))}</span><button type="button" class="ico" data-borrar-ses="${x.id}" title="Borrar este tramo" aria-label="Borrar este tramo">×</button>${n ? `<small class="fi-pausas">${n} ${n === 1 ? 'pausa' : 'pausas'} · ${A.minCorto(Math.max(1, Math.round(C.pausasMs(x) / 60000)))}</small>` : ''}</div>`; };
  const historia = [...porDia].map(([k, xs]) => {
    const suma = xs.reduce((acc, x) => acc + C.durSesion(x), 0);
    return `<details class="fi-dia" data-dia="${k}" ${abiertos.has(k) ? 'open' : ''}><summary><span>${esc(nombreDia(k))}</span><span>${esc(minutosTexto(suma))}${xs.length > 1 ? ` (${xs.length})` : ''}</span></summary>
      ${[...xs].sort((a, b) => a.inicio - b.inicio).map(fila).join('')}</details>`;
  }).join('');
  caja.innerHTML = `${viejos.length ? `<p class="fi-tiempo-tit fi-tiempo-total">Tiempo trabajado en total · ${esc(minutosTexto(totalHist))}</p>` : ''}
    <p class="fi-tiempo-tit">${viejos.length ? 'Hoy' : 'Tiempo trabajado hoy'}${total ? ` · ${esc(minutosTexto(total))}${tramos.length > 1 ? ` (${tramos.length})` : ''}` : ''}</p>
    ${tramos.map(fila).join('')}
    <div class="fi-sumar-tiempo">${[15, 30, 60].map((m) => `<button type="button" data-sumar-tiempo="${m}">+${m < 60 ? `${m}′` : '1 h'}</button>`).join('')}<span>trabajados</span></div>
    ${historia ? `<div class="fi-historia">${historia}</div>` : ''}`;
}
async function pintarImagenesFicha(id) {
  const caja = document.querySelector(`.ficha[data-tarea="${CSS.escape(id)}"] .fi-imgs`);
  if (!caja) return;
  urlsFicha.forEach((u) => URL.revokeObjectURL(u)); urlsFicha = [];
  const imgs = await db.imagenesDe(id);
  caja.innerHTML = imgs.map((im, i) => `<span class="fi-img" data-i="${i}"><span class="fi-espera"></span><button type="button" class="fi-quitar" data-img="${im.id}" aria-label="Quitar imagen">×</button></span>`).join('');
  imgs.forEach(async (im, i) => {
    const blob = await blobDe(im);
    const sp = caja.querySelector(`[data-i="${i}"] .fi-espera`);
    if (blob && sp) { const u = URL.createObjectURL(blob); urlsFicha.push(u); sp.outerHTML = `<img src="${u}" alt="Imagen ${i + 1}" data-ver="${i}" />`; }
  });
  caja.onclick = async (e) => {
    const q = e.target.closest('[data-img]');
    if (q) { await db.borrarImagen(q.dataset.img); await render(); programarSubida(); return pintarImagenesFicha(id); }
    const v = e.target.closest('[data-ver]');
    if (v) abrirVisor(id, Number(v.dataset.ver));
  };
}
async function agregarImagenesPegadas(id, archivos) {
  const nuevas = await db.agregarImagenes(id, archivos);
  await render();
  programarSubida();
  pintarImagenesFicha(id);
  avisoDeshacer(`${archivos.length === 1 ? 'Imagen agregada' : `${archivos.length} imágenes agregadas`} a "${porId(id)?.titulo || 'la tarea'}"`, async () => {
    await db.borrarImagenes(nuevas); render(); programarSubida(); pintarImagenesFicha(id);
  });
}

// ---------- Pegar con Ctrl+V ----------
// En la ficha: imagen → a la tarea; texto → a las notas (lo hace el campo). Con una tarea señalada (teclado o mouse encima):
// imagen → se adjunta; texto → al final de sus notas. Imagen sin tarea señalada → idea nueva en A clasificar.
let filaBajoMouse = null;
app.addEventListener('mouseover', (e) => { filaBajoMouse = e.target.closest?.('.item[data-drag-id]:not(.evento), article.objetivo') || null; });
app.addEventListener('mouseleave', () => { filaBajoMouse = null; });
document.addEventListener('paste', async (e) => {
  if (state.vista !== 'inicio') return;
  const archivos = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  const ficha = e.target.closest?.('.ficha');
  if (ficha) { if (archivos.length) { e.preventDefault(); agregarImagenesPegadas(ficha.dataset.tarea, archivos); } return; }
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const sel = state.selTarea && !state.selTarea.startsWith('r:') ? state.selTarea : null;
  const id = sel || idDeFila(filaBajoMouse);
  const t = id && porId(id);
  if (t && !E.esEvento(t)) {
    if (archivos.length) { e.preventDefault(); return agregarImagenesPegadas(id, archivos); }
    const texto = e.clipboardData?.getData('text/plain')?.trim();
    if (texto) {
      e.preventDefault();
      await registrar(`pegar en las notas de "${t.titulo}"`);
      await db.guardarTarea(id, { notas: [t.notas?.trim(), texto].filter(Boolean).join('\n') });
      await render();
      return avisoDeshacer(`Texto agregado a las notas de "${t.titulo}"`);
    }
    return;
  }
  if (archivos.length) {
    e.preventDefault();
    const d = new Date();
    const titulo = `Imagen pegada ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    await registrar(`pegar "${titulo}"`);
    const nueva = await db.capturar(titulo);
    await db.agregarImagenes(nueva.id, archivos);
    await render();
    programarSubida();
    avisoDeshacer(`${titulo}: quedó en A clasificar`);
  }
});

// ---------- Completadas: marco "Hecho hoy" y vista panorámica ----------

const ICONO_AMPLIAR = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>';
const horaDe = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// Todo lo completado: tareas, objetivos logrados y rutinas hechas, de lo más nuevo a lo más viejo.
function hechasEntradas(idx) {
  const out = [];
  const enGrupo = A.grupoDe(datos.tareas);
  for (const g of datos.tareas.filter(A.esGrupo)) {
    // Un grupo cuenta como hecho el día que se hicieron todos sus pasos (los pasos no salen sueltos).
    const dias = new Set();
    for (const id of g.pasos || []) for (const [iso, v] of Object.entries(porId(id)?.registro || {})) if (v === 'hecha') dias.add(iso);
    for (const iso of dias) {
      const pasos = A.pasosDelDia(g, datos.tareas, iso).filter((x) => x.toca);
      if (pasos.length && pasos.every((x) => x.hecha || x.salteada)) out.push({ tipo: 'rutina', t: g, cuando: Math.max(0, ...pasos.map((x) => porId(x.id)?.hechaA?.[iso] || 0)), dia: iso });
    }
  }
  for (const t of datos.tareas) {
    if (t.estado === 'rutina' && (enGrupo.has(t.id) || t.esGrupo)) continue;
    if (t.estado === 'completada' && t.completada && !E.esEvento(t) && !t.sistema) {
      out.push({ tipo: esObjetivo(t, idx) ? 'logro' : 'tarea', t, cuando: t.completada, dia: isoDe(new Date(t.completada)) });
    }
    if (t.estado === 'rutina') {
      for (const [iso, v] of Object.entries(t.registro || {})) if (v === 'hecha') out.push({ tipo: 'rutina', t, cuando: 0, dia: iso });
    }
  }
  return out.sort((a, b) => b.dia.localeCompare(a.dia) || (b.tipo === 'logro') - (a.tipo === 'logro') || b.cuando - a.cuando);
}

function colorHecha(t, idx) {
  const anc = L.ancestros(t, idx).filter((a) => !a.sistema);
  const raiz = anc[0] || (esObjetivo(t, idx) && !t.sistema ? t : null);
  return raiz?.ambito ? colorAmbito(raiz) : raiz ? 'var(--violeta)' : 'var(--suave)';
}

function filaHecha(e, idx, { panorama = false } = {}) {
  const { t } = e;
  if (e.tipo === 'avance') {
    const anc = L.ancestros(t, idx).filter((a) => !a.sistema);
    const sigue = t.estado !== 'activa' ? '' : !t.compromiso ? 'sigue sin fecha'
      : t.compromiso === L.hoyISO() && t.hora ? `sigue a las ${t.hora}` : `sigue ${paraDia(t.compromiso)}`;
    return `<div class="item hecha fila-hecha avance" ${t.estado === 'eliminada' ? '' : `data-a="ficha" data-id="${t.id}" title="Ver el tiempo en la ficha"`}>
        <span class="hecha-avance" aria-label="Avance"><i class="medio"></i></span>
        <span class="hecha-cuerpo"><span class="item-texto">${esc(P.nombre(t))}</span>${lineaTiempoHecha(t, { extra: sigue })}</span>
        <span class="punto-obj" style="background:${colorHecha(t, idx)}" title="${esc(anc.map((a) => a.titulo).join(' › ') || 'Suelta')}"></span>
        <span class="hecha-hora">${horaDe(e.s.fin)}</span>
      </div>`;
  }
  const hora = e.cuando ? horaDe(e.cuando) : '';
  const caja = e.tipo === 'logro'
    ? `<span class="hecha-logro" title="Objetivo logrado">${ICONO.logro}</span>`
    : e.tipo === 'rutina'
      ? `<button class="caja marcada" data-a="tildarRutina" data-id="${t.id}" data-dia="${e.dia}" aria-label="Marcar como no hecha">${ICONO.check}</button>`
      : `<button class="caja marcada" data-a="toggle" data-id="${t.id}" aria-label="Marcar como pendiente">${ICONO.check}</button>`;
  const anc = L.ancestros(t, idx).filter((a) => !a.sistema);
  const origen = panorama
    ? (e.tipo === 'tarea' ? chipObjetivo(t, idx) || '<span class="chip-suelta">suelta</span>' : e.tipo === 'logro' && anc.length ? `<span class="hecha-de">en ${esc(anc.map((a) => a.titulo).join(' › '))}</span>` : e.tipo === 'rutina' ? `<span class="chip-rutina">${ICONO.rutina}</span>` : '')
    : `<span class="punto-obj" style="background:${colorHecha(t, idx)}" title="${esc(anc.map((a) => a.titulo).join(' › ') || 'Suelta')}"></span>`;
  return `<div class="item hecha fila-hecha ${e.tipo}">
      ${caja}
      ${!panorama && e.tipo === 'tarea' ? `<span class="hecha-cuerpo"><span class="item-texto">${esc(t.titulo)}</span>${lineaTiempoHecha(t, { terminada: true })}</span>` : `<span class="item-texto">${esc(t.titulo)}</span>`}
      ${panorama ? `<span class="hecha-origen">${origen}</span>` : origen}
      ${e.tipo === 'logro' && panorama ? `<button type="button" class="logro-reabrir" data-a="reabrirObjetivo" data-id="${t.id}" title="Volver a abrirlo">Reabrir</button>` : ''}
      <span class="hecha-hora">${hora}</span>
    </div>`;
}

// Segunda línea de una fila de Hecho hoy: ⏱ real (sesiones) · plan · diferencia o cómo sigue.
function lineaTiempoHecha(t, { terminada = false, extra = '' } = {}) {
  const desde = new Date(); desde.setHours(0, 0, 0, 0);
  const r = A.resumenTiempo(t, datos.sesiones, { terminada, desde: desde.getTime() });
  if (!r) return extra ? `<span class="hecha-tiempo">${esc(extra)}</span>` : '';
  const dif = r.dif ? ` <b class="dif ${r.dif > 0 ? 'mas' : 'menos'}">${r.dif > 0 ? '+' : '−'}${A.minCorto(Math.abs(r.dif))}</b>` : '';
  return `<span class="hecha-tiempo">${r.texto}${dif}${extra ? ` · ${esc(extra)}` : ''}</span>`;
}

// Tareas trabajadas hoy que siguen abiertas: una fila ◐ por tarea, en el lugar de su última sesión.
function avancesDeHoy() {
  const desde = new Date(); desde.setHours(0, 0, 0, 0);
  const ultima = new Map();
  for (const x of datos.sesiones) {
    if (x.borrada || x.fin < desde.getTime()) continue;
    const t = porId(x.tareaId);
    if (!t || E.esEvento(t) || (t.estado === 'completada' && t.completada >= desde.getTime()) || (t.estado === 'rutina' && (t.registro || {})[L.hoyISO()] === 'hecha')) continue;
    if (!ultima.has(t.id) || ultima.get(t.id).fin < x.fin) ultima.set(t.id, x);
  }
  return [...ultima.values()].map((x) => ({ tipo: 'avance', t: porId(x.tareaId), s: x, cuando: x.fin, dia: L.hoyISO() }));
}
function trabajadoHoy() {
  const desde = new Date(); desde.setHours(0, 0, 0, 0);
  const ms = datos.sesiones.filter((x) => !x.borrada && x.fin >= desde.getTime()).reduce((a, x) => a + C.durSesion(x, desde.getTime()), 0);
  return Math.round(ms / 60000);
}
const minutosTexto = (ms) => L.formatoMinutos(Math.max(1, Math.round(ms / 60000)));

function marcoHecho(idx) {
  const terminadas = hechasEntradas(idx).filter((e) => e.dia === L.hoyISO());
  const hoy = [...terminadas, ...avancesDeHoy()].sort((a, b) => (b.tipo === 'logro') - (a.tipo === 'logro') || b.cuando - a.cuando);
  return `<section class="columna columna-hecho">
      <div class="hecho-cab">
        <h2 class="titulo-zona">${ICONO.check} Hecho hoy${terminadas.length ? ` <span class="contador">${terminadas.length}</span>` : ''}${trabajadoHoy() ? ` <span class="hecho-total" title="Tiempo trabajado hoy">⏱ ${A.minCorto(trabajadoHoy())} trabajadas</span>` : ''}</h2>
        <button type="button" class="boton-panorama" data-a="abrirPanorama" title="Ver todo lo completado" aria-label="Ver todo lo completado">${ICONO_AMPLIAR}</button>
      </div>
      <div class="items hecho-lista" data-vacio="Todavía nada hoy.">${hoy.map((e) => filaHecha(e, idx)).join('')}</div>
    </section>`;
}

function grupoDe(iso, hoyIso) {
  const d = (a) => new Date(`${a}T12:00:00`);
  const dias = Math.round((d(hoyIso) - d(iso)) / 86400000);
  if (dias === 0) return ['0', 'Hoy'];
  if (dias === 1) return ['1', 'Ayer'];
  if (dias < 7) return [iso, d(iso).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'short' }).replace(',', '')];
  const x = d(iso); x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return [`s${isoDe(x)}`, `Semana del ${x.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })}`];
}

function vistaPanorama() {
  if (!state.panorama) return '';
  const idx = L.indexar(datos.tareas);
  const hoyIso = L.hoyISO();
  const hace = (n) => { const x = new Date(`${hoyIso}T12:00:00`); x.setDate(x.getDate() - n); return isoDe(x); };
  const desde = state.panRango === 'semana' ? hace(6) : state.panRango === 'mes' ? hace(29) : '';
  const sinTilde = (x) => (x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const q = sinTilde(state.panBusca.trim());
  const f = state.panFiltro;
  const es = hechasEntradas(idx)
    .filter((e) => !desde || e.dia >= desde)
    .filter((e) => !f || e.t.id === f || (e.t.padreId || null) === f || L.ancestros(e.t, idx).some((a) => a.id === f))
    .filter((e) => !q || sinTilde(e.t.titulo).includes(q));
  const grupos = [];
  for (const e of es) {
    const [k, etq] = grupoDe(e.dia, hoyIso);
    let g = grupos.at(-1);
    if (!g || g.k !== k) grupos.push((g = { k, etq, es: [] }));
    g.es.push(e);
  }
  const resumenDe = (g) => {
    const n = g.es.filter((e) => e.tipo !== 'logro').length;
    const objs = new Set(g.es.filter((e) => e.tipo !== 'logro').map((e) => L.ancestros(e.t, idx).find((a) => !a.sistema)?.id).filter(Boolean)).size;
    const logr = g.es.filter((e) => e.tipo === 'logro').length;
    return [n && `${n} hecha${n === 1 ? '' : 's'}`, objs && `${objs} objetivo${objs === 1 ? '' : 's'}`, logr && `${logr} logrado${logr === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
  };
  // El filtro copia la lista del panel de Objetivos, en su mismo orden.
  const opciones = objetivosDelPanel(idx);
  const rango = (v, txt) => `<button type="button" class="pan-rango ${state.panRango === v ? 'on' : ''}" data-a="panRango" data-v="${v}" aria-pressed="${state.panRango === v}">${txt}</button>`;
  return `<div class="panorama-fondo" data-a="cerrarPanorama"></div>
    <div class="panorama" role="dialog" aria-label="Completadas">
      <div class="pan-cab">
        <h2>${ICONO.check} Completadas</h2>
        <div class="pan-filtros">
          <label class="buscador">${ICONO.buscar}<input id="pan-busca" type="search" placeholder="Buscar" value="${esc(state.panBusca)}" aria-label="Buscar en completadas" /></label>
          <select data-cambio="panFiltro" aria-label="Filtrar por objetivo o ámbito">
            <option value="">Todos los objetivos</option>
            ${opciones.map((o) => `<option value="${o.id}" ${f === o.id ? 'selected' : ''}>${o.ambito ? '◇ ' : o.id === db.SUELTAS ? '' : '◎ '}${esc(o.id === db.SUELTAS ? 'Sin ámbito' : o.titulo)}</option>`).join('')}
          </select>
          <div class="pan-rangos">${rango('semana', 'Semana')}${rango('mes', 'Mes')}${rango('todo', 'Todo')}</div>
        </div>
        <button type="button" class="pan-cerrar" data-a="cerrarPanorama" aria-label="Cerrar (Esc)" title="Cerrar (Esc)">✕</button>
      </div>
      <div class="pan-cuerpo">
        ${grupos.length ? grupos.map((g) => `<section class="pan-grupo">
            <h3><span class="pan-dia">${esc(g.etq)}</span><span class="pan-resumen">${resumenDe(g)}</span></h3>
            <div class="items">${g.es.map((e) => filaHecha(e, idx, { panorama: true })).join('')}</div>
          </section>`).join('') : `<p class="pan-vacio">${q || f ? 'Nada coincide.' : 'Nada completado en este período.'}</p>`}
      </div>
    </div>`;
}

// ---------- Selector "Disponible desde" ----------

function isoDe(d) { return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
function atajosDesde() {
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x; };
  const lunes = d(((8 - new Date().getDay()) % 7) || 7);
  const mes = new Date(); mes.setMonth(mes.getMonth() + 1, 1);
  return [['Mañana', d(1)], ['El lunes', lunes], ['En una semana', d(7)], ['El mes que viene', mes]].map(([n, f]) => [n, isoDe(f)]);
}

function cerrarSelectorDesde() {
  const el = document.getElementById('selector-desde');
  if (!el) return;
  el.remove();
  el._alCerrar?.(); // p. ej., el cuadro de Horario guarda una duración cambiada
}

function abrirSelectorDesde(id, ancla) {
  cerrarSelectorDesde();
  const t = porId(id);
  if (!t) return;
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde';
  el.setAttribute('role', 'dialog');
  el.innerHTML = `
    <p class="sd-titulo">${ICONO.reloj_arena}Disponible desde</p>
    <p class="sd-ayuda">Hasta ese día no aparece entre las disponibles.</p>
    <div class="sd-atajos">${atajosDesde().map(([n, f]) => `<button type="button" data-fecha="${f}">${n}<small>${Dia.fechaDia(f)}</small></button>`).join('')}</div>
    <label class="sd-fecha">Otra fecha<input type="date" min="${isoDe(new Date(Date.now() + 864e5))}" value="${diferida(t) ? t.desde : ''}" /></label>
    ${diferida(t) ? '<button type="button" class="sd-activar" data-fecha="">Activar ahora</button>' : ''}`;
  document.body.appendChild(el);
  const r = ancla.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
  el.style.top = `${r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
  const elegir = async (fecha) => {
    cerrarSelectorDesde();
    await ponerDesde(id, fecha || null);
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-fecha]'); if (b) elegir(b.dataset.fecha); });
  el.querySelector('input').addEventListener('change', (e) => e.target.value && elegir(e.target.value));
  el.querySelector('button')?.focus();
}

// Los botones de otro día abren el calendario al tocar cualquier parte.
document.addEventListener('click', (e) => { if (e.target.matches('.otro-dia input, .atr-otro input')) try { e.target.showPicker?.(); } catch { /* se escribe */ } });

// Cierra el selector con Esc o con un clic afuera.
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.getElementById('selector-desde')) { e.stopPropagation(); cerrarSelectorDesde(); } }, true);
document.addEventListener('pointerdown', (e) => {
  const sel = document.getElementById('selector-desde');
  if (sel && e.target.isConnected && !sel.contains(e.target) && !e.target.closest('[data-a="diferir"], [data-a="plan"], [data-a="compromiso"], [data-a="vence"], [data-a="reglaRutina"], [data-a="menuRutina"], [data-a="horaRutinaTodos"], [data-a="menuLimite"], [data-a="agregarPaso"], [data-a="datosObjetivo"], [data-a="clasificar"], [data-a="reprogramar"], [data-a="menuFila"], [data-a="muDia"], .crono')) cerrarSelectorDesde();
}, true);

// ---------- Selector de vencimiento: solo un calendario ----------
function abrirSelectorVence(id, ancla) {
  cerrarSelectorDesde();
  const t = porId(id);
  if (!t) return;
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde';
  el.setAttribute('role', 'dialog');
  el.innerHTML = `
    <p class="sd-titulo">${ICONO.bandera}Vence el</p>
    <p class="sd-ayuda">¿Qué pasa si no la hacés a tiempo? Poné vencimiento solo si hay un plazo real.</p>
    <label class="sd-fecha">Fecha<input type="date" value="${t.hasta || ''}" /></label>
    ${t.hasta ? '<div class="sd-pie"><button type="button" class="sd-quitar" data-quitar>Quitar vencimiento</button></div>' : ''}`;
  document.body.appendChild(el);
  const r = ancla.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
  el.style.top = `${r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
  const input = el.querySelector('input');
  input.addEventListener('change', () => { if (input.value) { cerrarSelectorDesde(); ponerVence(id, input.value); } });
  el.querySelector('[data-quitar]')?.addEventListener('click', () => { cerrarSelectorDesde(); ponerVence(id, null); });
  input.focus();
  try { input.showPicker?.(); } catch {}
}

async function ponerVence(id, fecha) {
  const t = porId(id);
  if (!t || t.hasta === fecha) return;
  await registrar(fecha ? `vencimiento de "${t.titulo}"` : `quitar el vencimiento de "${t.titulo}"`);
  await db.guardarTarea(id, { hasta: fecha });
  await render();
  avisoDeshacer(fecha ? `Vence ${paraDia(fecha)}` : 'Sin vencimiento');
}

// ---------- Selector "Planificar para" (fecha de compromiso) ----------
// Se abre desde el chip 📅 de una tarea planificada para otro día, o desde el ☀ de una de hoy.
function abrirSelectorPlan(id, ancla) {
  cerrarSelectorDesde();
  const t = porId(id);
  if (!t) return;
  const hoy = L.hoyISO();
  const el = document.createElement('div');
  el.id = 'selector-desde';
  el.className = 'selector-desde';
  el.setAttribute('role', 'dialog');
  el.innerHTML = `
    <p class="sd-titulo">${ICONO.calendario}Planificar para</p>
    <p class="sd-ayuda">${t.compromiso ? `Ahora: ${esc(paraDia(t.compromiso))}.` : 'Sin día planificado.'}</p>
    <div class="hz-fila">${Dia.chipsDia('hz-chip', { elegido: t.compromiso >= hoy ? t.compromiso : null, sinFecha: !!t.compromiso })}</div>
    <p class="sd-ayuda chica">El horario se cambia tocando la hora de la tarea.</p>
    ${t.compromiso && t.compromiso > hoy ? `<div class="sd-pie"><button type="button" class="sd-ir" data-ir="${t.compromiso}">Ver ese día</button></div>` : ''}`;
  document.body.appendChild(el);
  const r = ancla.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
  el.style.top = `${r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
  el.addEventListener('click', (e) => {
    const ir = e.target.closest('[data-ir]');
    if (ir) { cerrarSelectorDesde(); return irADia(ir.dataset.ir); }
    const b = e.target.closest('[data-dia], [data-sinfecha]');
    if (b) { cerrarSelectorDesde(); planificarEn(id, b.dataset.dia || null); }
  });
  el.querySelector('input').addEventListener('change', (e) => { if (e.target.value >= '2000') { cerrarSelectorDesde(); planificarEn(id, e.target.value); } });
  el.querySelector('button, input')?.focus();
}

// Hora (y fin opcional) de una tarea planificada. Sin día, se planifica para hoy.
async function ponerHora(id, hora, horaFin, { cerrar = true } = {}) {
  const t = porId(id);
  if (!t) return;
  if (hora && horaFin && horaFin <= hora) return aviso('La hora de fin es anterior al inicio');
  if (!hora) horaFin = null;
  if ((t.hora || null) === hora && (t.horaFin || null) === horaFin) return;
  await registrar(`hora de "${t.titulo}"`);
  const cambios = { hora, horaFin };
  if (hora && !t.compromiso) cambios.compromiso = diaVista();
  await db.guardarTarea(id, cambios);
  if (cerrar) cerrarSelectorDesde();
  await render();
  avisoDeshacer(hora ? `Reservada a las ${hora}${horaFin ? `–${horaFin}` : ''}${choqueDe(id, cambios.compromiso || t.compromiso)}` : 'Sin hora');
}

// Pone (o quita, con null) la fecha de compromiso. Si estaba diferida hasta después de ese día, se activa.
async function planificarEn(id, dia) {
  const t = porId(id);
  if (!t || E.esEvento(t) || (dia && t.compromiso === dia)) return;
  if (Dia.yaPaso(dia)) return aviso('Elegí un día desde hoy');
  const idx = L.indexar(datos.tareas);
  if (esObjetivo(t, idx)) return aviso('Los objetivos no se planifican para un día: arrastrá sus tareas');
  const cuando = dia ? paraDia(dia) : '';
  await registrar(dia ? `planificar "${t.titulo}"` : `quitar el día de "${t.titulo}"`);
  const cambios = { compromiso: dia };
  if (!dia) Object.assign(cambios, { hora: null, horaFin: null });
  if (t.estado === 'sin_clasificar') Object.assign(cambios, sugeridos(t.titulo), { estado: 'activa', padreId: db.SUELTAS });
  const activar = dia && t.desde && t.desde > dia;
  if (activar) cambios.desde = null;
  await db.guardarTarea(id, cambios);
  await render();
  avisoDeshacer((!dia ? 'Sin fecha: sigue en su objetivo' : activar ? `Disponible desde el ${Dia.fechaDia(t.desde)}: la activé y la planifiqué para ${cuando}` : `Planificada para ${cuando}`) + (t.hora ? choqueDe(id, dia) : '') + antesVa(t, dia));
}
// Se puede planificar igual, pero se avisa.
function antesVa(t, dia) {
  const x = dia && Dep.espera(t, porId).find((y) => !y.compromiso || y.compromiso > dia);
  return x ? ` · ⚠ antes va "${x.titulo}"` : '';
}

async function ponerDesde(id, fecha) {
  const t = porId(id);
  if (!t) return;
  const hoy = L.hoyISO();
  const difiere = fecha && fecha > hoy;
  const sacaDeHoy = difiere && t.compromiso === hoy;
  await registrar(difiere ? `diferir "${t.titulo}"` : `activar "${t.titulo}"`);
  await db.guardarTarea(id, { desde: difiere ? fecha : null, ...(sacaDeHoy ? { compromiso: null } : {}) });
  await render();
  avisoDeshacer(!difiere
    ? 'Activada: ya está disponible'
    : sacaDeHoy
      ? `Diferida hasta el ${Dia.fechaDia(fecha)} y retirada de HOY`
      : `Diferida: aparece el ${Dia.fechaDia(fecha)}`);
}

// ---------- Vista Tareas: todas las tareas pendientes en una lista plana, con el camino hasta su objetivo ----------

const tareasPlanas = (idx) =>
  ordenManual(
    datos.tareas.filter((t) => t.estado === 'activa' && t.padreId && !E.esEvento(t) && !esObjetivo(t, idx)),
    (t) => t.ordenTareas
  );

// Para juntar: el objetivo raíz y el objetivo inmediato de cada tarea.
const raizDe = (t, idx) => L.ancestros(t, idx)[0]?.id || t.padreId;

// Colores para elegir en un ámbito.
const COLORES_AMBITO = ['#6b9bff', '#34d399', '#f0b45a', '#ff8a80', '#b9a4ff', '#4fd1c5', '#f472b6', '#a3a3a3'];
const colorAmbito = (a) => a?.color || COLORES_AMBITO[[...(a?.id || '')].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORES_AMBITO.length];

// Cada objetivo raíz tiene su color, para la línea que une las tareas seguidas.
function colorDe(id) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 62%)`;
}

function filaTarea(t, idx, continua, colorClave) {
  const anc = L.ancestros(t, idx); // de la raíz a su objetivo inmediato
  const raiz = anc[0], obj = anc[anc.length - 1];
  const color = raiz?.ambito ? colorAmbito(raiz) : raiz && !raiz.sistema ? colorDe(raiz.id) : 'var(--borde)';
  const ruta = anc.map((a) => a.titulo).join(' › ');
  const ayuda = 'Clic: ver solo sus tareas · Ctrl+clic: abrir el objetivo';
  const donde = !obj ? '' : obj.sistema
    ? `<button type="button" class="chip-raiz suelta" data-a="filtrarObj" data-id="${obj.id}" data-tarea="${t.id}" title="${ayuda}">suelta</button>`
    : `<button type="button" class="ruta-link ft-obj" data-a="filtrarObj" data-id="${obj.id}" data-tarea="${t.id}" data-nombre="${esc(obj.titulo)}" title="${esc(ruta)}\n${ayuda}"><i style="background:${color}"></i><span>${esc(obj.titulo)}</span></button>`;
  return fila2({
    t,
    clases: `fila-tarea ${continua ? 'continua' : ''}`,
    atributos: `data-raiz="${raiz?.id || ''}" style="--c-raiz: ${colorClave ? colorDe(colorClave) : color}"`,
    izquierda: donde,
    fechas: chipVence(t),
    diaFijo: diaDeTarea(t),
  });
}
// "hoy", "mañana", "lun 28 dic" o "+ día"; una diferida muestra desde cuándo está disponible.
function diaDeTarea(t) {
  if (diferida(t) && !t.compromiso) return `<button type="button" class="ft-dia" data-a="diferir" data-id="${t.id}" title="Diferida: disponible desde el ${Dia.fechaDia(t.desde)}. Tocá para cambiarla.">${ICONO.reloj_arena}${Dia.enFrase(t.desde).replace(/^el /, '')}</button>`;
  const hoy = L.hoyISO(), d = t.compromiso;
  const txt = d ? `${Dia.enFrase(d).replace(/^el /, '')}${t.hora ? ` ${t.hora}` : ''}` : '+ día';
  return `<button type="button" class="ft-dia ${!d ? 'sin' : d === hoy ? 'hoy' : d < hoy ? 'atrasada' : ''}" data-a="plan" data-id="${t.id}" title="${!d ? 'Elegir el día' : d < hoy ? 'Quedó sin hacer ese día. Tocá para cambiarlo.' : 'Cambiar el día'}">${txt}</button>`;
}

// Filtro activo (si el objetivo ya no está activo, se quita solo).
function filtroActivo() {
  const f = state.filtroTareas && porId(state.filtroTareas);
  if (!f || f.estado !== 'activa') state.filtroTareas = null;
  return state.filtroTareas ? f : null;
}

// Lo que se ve en la vista Tareas, en orden. Con filtro: solo ese objetivo, juntado de a un subobjetivo por vez.
function tareasVisibles(idx, coincide) {
  const f = filtroActivo();
  let lista = tareasPlanas(idx);
  if (f) {
    lista = ordenJuntado(lista.filter((t) => L.ancestros(t, idx).some((a) => a.id === f.id)), idx);
  }
  lista = lista.filter(coincide);
  return lista;
}

function vistaTareas(idx, coincide) {
  const f = filtroActivo();
  const visibles = tareasVisibles(idx, coincide);
  const todas = visibles.filter((t) => !diferida(t)), diferidas = visibles.filter(diferida);
  const hoyIso = L.hoyISO();
  const filtrosRapidos = { todas: () => true, sin: (t) => !t.compromiso || t.compromiso < hoyIso, hoy: (t) => t.compromiso === hoyIso, vencen: (t) => !!t.hasta };
  const nVencen = visibles.filter(filtrosRapidos.vencen).length; // también las diferidas: un vencimiento no se esconde
  const fr = filtrosRapidos[state.filtroRapido] && !(state.filtroRapido === 'vencen' && !nVencen) ? state.filtroRapido : 'todas';
  const lista = fr === 'vencen' ? visibles.filter(filtrosRapidos.vencen) : todas.filter(filtrosRapidos[fr]);
  const nivel = f ? L.ancestros(f, idx).length + 1 : 0; // con filtro, las tandas son sus subobjetivos
  let anterior = null;
  const filaDe = (t) => {
    const camino = L.ancestros(t, idx);
    const k = camino[nivel]?.id || (f ? `directa_${f.id}` : t.padreId);
    const html = filaTarea(t, idx, k === anterior, f ? k : null);
    anterior = k;
    return html;
  };
  const filas = lista.map(filaDe);
  const chipObj = f
    ? `<span class="chip-obj on" title="${lista.length} tarea${lista.length === 1 ? '' : 's'}"><button type="button" class="chip-obj-nombre" data-a="chipObjetivo">${f.ambito ? '◇' : '◎'} ${esc(f.titulo)}</button><button type="button" class="chip-obj-quitar" data-a="quitarFiltro" aria-label="Quitar el filtro (Esc)" title="Quitar el filtro (Esc)">×</button></span>`
    : '<button type="button" class="chip-obj" data-a="chipObjetivo">◎ Objetivo ▾</button>';
  const buscando = !!(state.busqueda || '').trim();
  const vacio = buscando ? 'Nada coincide.' : fr !== 'todas' ? 'Ninguna tarea en este filtro.' : f ? `No hay tareas pendientes en ${esc(f.titulo)}.` : 'No hay tareas pendientes en los objetivos.';
  const chipFr = (k, txt, n = todas.filter(filtrosRapidos[k]).length) => `<button type="button" class="fr-chip ${fr === k ? 'on' : ''}" data-a="filtroRapido" data-v="${k}" aria-pressed="${fr === k}">${txt} <span class="seg-n">${n}</span></button>`;
  const ayudaTareas = '<button type="button" class="ayuda-tareas" data-a="ayudaTeclado" title="Atajos y ayuda (?)" aria-label="Atajos y ayuda">?</button>';
  // Las diferidas van aparte, al final: no se cuentan ni se ordenan con las demás.
  const abiertas = state.diferidasAbiertas || buscando;
  anterior = null;
  const grupoDif = fr === 'todas' && diferidas.length
    ? `<div class="ft-diferidas"><button type="button" class="fo-plegar" data-a="verDiferidas" aria-expanded="${abiertas}">${ICONO.chevron}Diferidas <small>${diferidas.length}</small></button>${abiertas ? `<div class="items lista-plana">${diferidas.map(filaDe).join('')}</div>` : ''}</div>`
    : '';
  return `<div class="fila-filtros">${chipObj}<div class="fr-chips">${chipFr('todas', 'Todas')}${chipFr('sin', 'Sin planificar')}${chipFr('hoy', 'Hoy')}${nVencen ? chipFr('vencen', 'Vencen', nVencen) : ''}</div>${ayudaTareas}</div><div class="items lista-plana lista-arrastre" data-lista="tareas" data-vacio="${vacio}">${filas.join('')}</div>${grupoDif}`;
}

// Juntar: cada objetivo queda donde está su primera tarea, y lo mismo en cada nivel hacia abajo
// (dentro de Upgrade Hogar, las de Lavadero seguidas, incluidas las de sus subobjetivos).
function ordenJuntado(lista, idx) {
  const caminos = new Map(lista.map((t) => [t.id, L.ancestros(t, idx).map((a) => a.id)]));
  const juntar = (tareas, nivel) => {
    if (tareas.length < 2) return tareas;
    const grupos = new Map();
    for (const t of tareas) {
      const k = caminos.get(t.id)[nivel] ?? '·'; // '·': tareas directas de este nivel
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(t);
    }
    return [...grupos].flatMap(([k, g]) => (k === '·' ? g : juntar(g, nivel + 1)));
  };
  return juntar(lista, 0);
}

// Campo de Planificadas HOY: crea una tarea, una cita o una información según el chip elegido.
// ---------- Días ----------
// Día que muestra la columna: hoy salvo que se haya elegido otro (nunca uno pasado).
function diaVista() {
  const hoy = L.hoyISO();
  if (!state.diaVista || state.diaVista <= hoy) state.diaVista = null;
  return state.diaVista || hoy;
}
const paraDia = Dia.enFrase;
const isoMasDe = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return isoDe(d); };
function irADia(iso) {
  if (!iso) return;
  state.diaVista = iso > L.hoyISO() ? iso : null;
  state.fechaHoy = null;
  render();
}
// Lo que hay en un día: tareas planificadas para ese día y citas o informaciones con esa fecha.
const tareasDelDia = (iso, idx) => datos.tareas.filter((t) => t.estado === 'activa' && t.compromiso === iso && !E.esEvento(t) && !esObjetivo(t, idx));
const eventosDelDia = (iso) => datos.tareas.filter((t) => t.estado === 'activa' && E.esEvento(t) && t.fecha === iso);

// Selector: flechas, el nombre del día y una tira con los próximos días (un punto si tienen algo).
function selectorDia(idx) {
  const dia = diaVista();
  const hoy = L.hoyISO();
  const tira = Array.from({ length: 8 }, (_, i) => isoMasDe(hoy, i));
  const pastilla = (iso) => {
    const d = new Date(iso + 'T12:00');
    const n = tareasDelDia(iso, idx).length + eventosDelDia(iso).length;
    const ini = iso === hoy ? 'Hoy' : d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
    return `<button type="button" class="dia-tira ${iso === dia ? 'on' : ''}" data-a="dia" data-v="${iso}" title="${nombreDia(iso)}${n ? ` · ${n}` : ''}">
        <span class="dt-dia">${ini}</span><span class="dt-num">${d.getDate()}</span><span class="dt-punto ${n ? 'si' : ''}"></span>
      </button>`;
  };
  const fuera = !tira.includes(dia);
  return `<div class="selector-dia">
      <div class="sd-cab">
        <button type="button" class="sd-flecha" data-a="diaMas" data-n="-1" ${dia === hoy ? 'disabled' : ''} aria-label="Día anterior">‹</button>
        <h2 class="titulo-dia">${dia === hoy ? ICONO.sol : ICONO.calendario}<span>${nombreDia(dia)}</span></h2>
        <button type="button" class="sd-huecos ${state.verHuecos ? 'on' : ''}" data-a="verHuecos" title="${state.verHuecos ? 'Ocultar' : 'Mostrar'} los huecos libres" aria-pressed="${state.verHuecos}">${ICONO_HUECOS}</button>
        <button type="button" class="sd-flecha" data-a="diaMas" data-n="1" aria-label="Día siguiente">›</button>
      </div>
      <div class="tira-dias">${tira.map(pastilla).join('')}
        <label class="dia-tira otra ${fuera ? 'on' : ''}" title="Ir a otra fecha">${ICONO.calendario}${fuera ? `<span class="dt-num">${new Date(dia + 'T12:00').getDate()}</span>` : ''}<input type="date" data-ir-dia min="${hoy}" value="${dia}" aria-label="Ir a otra fecha" /></label>
      </div>
    </div>`;
}
document.addEventListener('change', (e) => { if (e.target.matches('[data-ir-dia]') && e.target.value) irADia(e.target.value); });

// Título de un día: "Hoy · vie 25 dic", "Mañana · sáb 26 dic" o "Dom 27 dic".
function nombreDia(iso) {
  const n = Dia.nombreDia(iso), f = Dia.fechaDia(iso);
  return n === f ? f[0].toUpperCase() + f.slice(1) : `${n} · ${f}`;
}

// ---------- Sin hacer de días anteriores ----------
// Una tarea planificada para un día que ya pasó no se arrastra sola: se avisa arriba de Hoy y se decide qué hacer.
const atrasadas = (idx) =>
  datos.tareas
    .filter((t) => t.estado === 'activa' && t.compromiso && t.compromiso < L.hoyISO() && !E.esEvento(t) && !esObjetivo(t, idx))
    .sort((a, b) => b.compromiso.localeCompare(a.compromiso));

// Vencen en 3 días o menos (o ya vencieron) y no están planificadas para hoy ni para otro día.
function porVencer(idx) {
  const atr = new Set(atrasadas(idx).map((t) => t.id));
  return datos.tareas
    .filter((t) => t.estado === 'activa' && t.hasta && L.diasHasta(t.hasta) <= 3 && !(t.compromiso && t.compromiso >= L.hoyISO()) && !atr.has(t.id) && !E.esEvento(t) && !esObjetivo(t, idx))
    .sort((a, b) => a.hasta.localeCompare(b.hasta));
}

function bloqueVencen(idx) {
  const lista = porVencer(idx);
  if (!lista.length) return '';
  const vencidas = lista.filter((t) => L.diasHasta(t.hasta) < 0).length;
  const titulo = vencidas === lista.length
    ? `${lista.length} vencida${lista.length === 1 ? '' : 's'} sin planificar`
    : `${lista.length} vence${lista.length === 1 ? '' : 'n'} pronto y no está${lista.length === 1 ? '' : 'n'} planificada${lista.length === 1 ? '' : 's'}`;
  const camino = (t) => L.ancestros(t, idx).filter((a) => !a.sistema).map((a) => esc(a.titulo)).join(' › ');
  const cuando = (t) => { const n = L.diasHasta(t.hasta); return n < 0 ? `venció hace ${-n} día${n === -1 ? '' : 's'}` : n === 0 ? 'vence hoy' : n === 1 ? 'vence mañana' : `vence en ${n} días`; };
  return `<div class="atrasadas vencen ${state.verVencen ? 'abierto' : ''}">
      <button type="button" class="atr-cab" data-a="verVencen" aria-expanded="${state.verVencen}">
        ${ICONO.chevron}<span>${ICONO.bandera} ${titulo}</span><small>${state.verVencen ? 'ocultar' : 'decidir'}</small>
      </button>
      ${state.verVencen ? `<ul class="atr-lista">${lista.map((t) => `<li class="atr-fila">
            <span class="atr-texto">${camino(t) ? `<span class="ref-camino">${camino(t)} ›</span>` : ''}<span>${esc(t.titulo)}</span></span>
            <span class="atr-cuando">${cuando(t)}</span>
            <span class="atr-acciones">
              <button type="button" data-a="atrasadaA" data-id="${t.id}" data-v="hoy" title="Planificarla para hoy">${ICONO.sol}Hoy</button>
              <label class="atr-otro" title="Planificarla para otro día">${ICONO.calendario}<input type="date" data-atrasada="${t.id}" min="${isoMasDe(L.hoyISO(), 1)}" aria-label="Planificarla para otro día" /></label>
              <button type="button" data-a="vence" data-id="${t.id}" title="Cambiar el vencimiento">${ICONO.bandera}</button>
            </span>
          </li>`).join('')}</ul>` : ''}
    </div>`;
}

function deCuando(iso) {
  const dias = -L.diasHasta(iso);
  if (dias === 1) return 'de ayer';
  return `del ${Dia.fechaDia(iso)}`;
}

function bloqueAtrasadas(idx) {
  const lista = atrasadas(idx);
  if (!lista.length) return '';
  const fechas = [...new Set(lista.map((t) => t.compromiso))];
  const titulo = `${lista.length} sin hacer ${fechas.length === 1 ? deCuando(fechas[0]) : 'de días anteriores'}`;
  const camino = (t) => L.ancestros(t, idx).filter((a) => !a.sistema).map((a) => esc(a.titulo)).join(' › ');
  return `<div class="atrasadas ${state.verAtrasadas ? 'abierto' : ''}">
      <button type="button" class="atr-cab" data-a="verAtrasadas" aria-expanded="${state.verAtrasadas}">
        ${ICONO.chevron}<span>${titulo}</span><small>${state.verAtrasadas ? 'ocultar' : 'decidir'}</small>
      </button>
      ${state.verAtrasadas ? `
        <ul class="atr-lista">${lista.map((t) => `<li class="atr-fila">
            <span class="atr-texto">${camino(t) ? `<span class="ref-camino">${camino(t)} ›</span>` : ''}<span>${esc(t.titulo)}</span></span>
            <span class="atr-cuando">${deCuando(t.compromiso)}</span>
            <span class="atr-acciones">
              ${Dia.atajosDia().map(([nombre, iso]) => `<button type="button" data-a="atrasadaA" data-id="${t.id}" data-v="${iso}" title="Pasarla ${iso === L.hoyISO() ? 'a hoy' : `al ${Dia.fechaDia(iso)}`}">${nombre}</button>`).join('')}
              <label class="atr-otro" title="Pasarla a otro día">Otro día…<input type="date" data-atrasada="${t.id}" min="${isoMasDe(L.hoyISO(), 1)}" aria-label="Pasarla a otro día" /></label>
              <button type="button" data-a="atrasadaA" data-id="${t.id}" data-v="" title="Quitarle la fecha (sigue en su objetivo)">Sin fecha</button>
              <button type="button" class="atr-hora" data-a="horario" data-id="${t.id}" title="Pasarla a hoy con horario">+ hora</button>
              <button type="button" class="atr-borrar" data-a="atrasadaEliminar" data-id="${t.id}" title="Eliminar" aria-label="Eliminar">${ICONO.tacho}</button>
            </span>
          </li>`).join('')}</ul>
        ${lista.length > 1 ? `<div class="atr-todas"><button type="button" data-a="atrasadasTodas" data-v="hoy">${ICONO.sol}Todas a hoy</button><button type="button" data-a="atrasadasTodas" data-v="">Todas sin fecha</button></div>` : ''}` : ''}
    </div>`;
}

async function moverAtrasadas(ids, fecha) {
  const dia = fecha === 'hoy' ? L.hoyISO() : fecha || null;
  if (Dia.yaPaso(dia)) return aviso('Elegí un día desde hoy');
  await registrar(ids.length === 1 ? `reprogramar "${porId(ids[0])?.titulo}"` : 'reprogramar tareas sin hacer');
  for (const id of ids) await db.guardarTarea(id, { compromiso: dia });
  await render();
  const n = ids.length === 1 ? 'Pasada' : `${ids.length} tareas pasadas`;
  avisoDeshacer(!dia ? (ids.length === 1 ? 'Sin fecha: sigue en su objetivo' : `${ids.length} tareas sin fecha`) : `${n} para ${paraDia(dia)}`);
}
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-atrasada]') && e.target.value >= '2000') moverAtrasadas([e.target.dataset.atrasada], e.target.value);
});

function campoHoy() {
  const tipo = state.tipoHoy;
  const chip = (v, texto) => `<button type="button" class="chip-tipo ${tipo === v ? `on ${v}` : ''}" data-a="tipoHoy" data-v="${v}" aria-pressed="${tipo === v}">${texto}</button>`;
  const diaTxt = paraDia(diaVista());
  const placeholder = { tarea: `Agregar una tarea para ${diaTxt}…`, cita: diaTxt === 'hoy' ? 'Nueva cita (por ejemplo, Dentista)…' : `Nueva cita para ${diaTxt}…`, info: diaTxt === 'hoy' ? 'Nueva información (por ejemplo, Boca – River)…' : `Nueva información para ${diaTxt}…` }[tipo];
  // La fecha la da el selector de día de arriba: acá solo se eligen las horas.
  const horas = tipo === 'tarea'
    ? ''
    : `<span class="horas-entrada">
        <input type="hidden" name="fecha" value="${diaVista()}" />
        <input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" autocomplete="off" class="campo-hora" name="inicio" aria-label="Hora de inicio" ${tipo === 'cita' ? 'required' : ''} />
        <span class="sep">–</span>
        <input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" autocomplete="off" class="campo-hora" name="fin" aria-label="Hora de fin (opcional)" />
      </span>`;
  return `<form data-form="ingresarHoy" class="entrada-hoy tipo-${tipo}">
      <input id="ingreso-hoy" name="titulo" placeholder="${placeholder}" autocomplete="off" enterkeyhint="done" />
      <div class="entrada-hoy-pie">
        <span class="chips-tipo">${chip('tarea', 'Tarea')}${chip('cita', 'Cita')}${chip('info', 'Información')}<button type="button" class="chip-tipo chip-frec" data-a="abrirBanco" title="Banco de tareas frecuentes">★ Frecuentes</button></span>
        ${horas}
      </div>
      <button type="submit" class="oculto" tabindex="-1">Agregar</button>
    </form>`;
}

// Campo de ingreso de cada columna: lo que se escribe queda en esa columna.
function campoColumna(id, destino, placeholder, objetivo = '') {
  return `<form data-form="ingresar" class="col-entrada">
      <input type="hidden" name="destino" value="${destino}" />
      ${objetivo ? `<input type="hidden" name="objetivo" value="${objetivo}" />` : ''}
      <input id="${id}" name="titulo" placeholder="${placeholder}" autocomplete="off" enterkeyhint="done" />
    </form>`;
}

function vistaInicio() {
  const idx = L.indexar(datos.tareas);
  const q = (state.busqueda || '').trim().toLowerCase();
  const coincide = (t) => !q || t.titulo.toLowerCase().includes(q);
  const bandeja = ordenManual(enBandeja()).filter(coincide);
  const panel = objetivosDelPanel(idx).filter((o) => coincideArbol(o, idx, coincide));
  // Columna del día: lo planificado para el día elegido (hoy, salvo que se cambie con el selector).
  const dia = diaVista();
  choquesDia = A.superposiciones(A.franjasDelDia(datos.tareas, dia, E.esEvento));
  const esHoy = dia === L.hoyISO();
  const tareasHoy = tareasDelDia(dia, idx);
  const eventosHoy = eventosDelDia(dia);
  const rutinasDia = A.ocurrencias(datos.tareas, dia);
  const todoHoy = A.ordenDelDia([...tareasHoy, ...eventosHoy, ...rutinasDia.filter((o) => !o.hecha)], E.esEvento, dia).filter(coincide);
  // Línea de hora (solo en Hoy): arriba lo que ya pasó, justo debajo lo que está en curso, después lo pendiente.
  const lugar = (t) => (esHoy ? A.lugarEnElDia(t, E.cuenta) : 'pendiente');
  const pasada = (t) => lugar(t) === 'pasado';
  const hayPasadas = esHoy && todoHoy.some(pasada);
  // También lo terminado: las tareas tildadas hoy (estuvieran planificadas para hoy o no).
  const hechasHoy = esHoy
    ? datos.tareas.filter((t) => t.estado === 'completada' && t.completada && isoDe(new Date(t.completada)) === dia && !E.esEvento(t) && !esObjetivo(t, idx)).filter(coincide).sort((a, b) => b.completada - a.completada)
    : [];
  const rutinasHechas = esHoy ? rutinasDia.filter((o) => o.hecha) : [];
  const hayTerminado = hayPasadas;
  const pasadasHoy = todoHoy.filter(pasada);
  const enCurso = todoHoy.filter((t) => lugar(t) === 'curso');
  const atrasadasHoy = todoHoy.filter((t) => lugar(t) === 'atrasada');
  const hoy = [...enCurso, ...todoHoy.filter((t) => lugar(t) === 'pendiente')];
  // Huecos libres entre lo que tiene hora (hoy desde ahora; otros días desde las 6:00, hasta las 23:59).
  const ahoraMin = (() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); })();
  const hz = state.verHuecos && !q ? A.huecos(hoy, E.esEvento, { desde: esHoy ? Math.max(360, ahoraMin) : 360 }) : null;
  const textoTerminado = state.verPasadas ? 'Ocultar lo que ya pasó' : 'Mostrar lo que ya pasó';
  const botonTerminado = hayTerminado
    ? `<button type="button" class="boton-pasadas ${state.verPasadas ? 'on' : ''}" data-a="verPasadas" title="${textoTerminado}" aria-label="${textoTerminado}" aria-pressed="${state.verPasadas}">${ICONO.historial}</button>`
    : '';
  const filaDia = (t) => (t.virtual ? filaRutina(t) : E.esEvento(t) ? itemEvento(t, { referencia: L.ancestros(t, idx).map((x) => esc(x.titulo)).join(' › ') }) : item(t, { conChip: true }));
  // Una sola línea: si hay algo en curso, la línea cruza el primero; si no, va entre lo pasado y lo pendiente.
  const lineaHtml = `<span class="lh-hora" data-hora-actual>${A.horaActual()}</span><span class="lh-raya"></span>${botonTerminado}`;
  const lineaBloque = '<span class="lh-raya"></span>';
  const iconoPasadas = esHoy
    ? `${state.verPasadas && pasadasHoy.length ? `<div class="items pasadas-hoy">${pasadasHoy.map(filaDia).join('')}</div>` : ''}
       ${atrasadasHoy.length ? `<div class="items atrasadas-hoy lista-arrastre" data-lista="atrasadas">${atrasadasHoy.map(filaDia).join('')}</div>` : ''}
       ${enCurso.length ? `<div class="hora-sobre-bloque"><span class="lh-hora" data-hora-actual>${A.horaActual()}</span><span class="lh-pista"></span>${botonTerminado}</div>` : `<div class="linea-hora" role="separator" aria-label="Hora actual">${lineaHtml}</div>`}`
    : '';
  const avanceDe = (t) => (E.esEvento(t) ? A.progresoEvento(t, E.finDe) : A.estadoHora(t)?.progreso || 0);
  const conLinea = (html, t) => html
    .replace(/class="/, `style="--avance:${Math.round(avanceDe(t) * 100)}%" class="con-linea `)
    .replace(/<\/div>\s*$/, `<span class="linea-en-bloque" role="separator" aria-label="Hora actual">${lineaBloque}</span></div>`);
  const bloqueHechasHoy = state.verPasadas && (hechasHoy.length || rutinasHechas.length)
    ? `<div class="items completadas hechas-hoy">${rutinasHechas.map((o) => `<div class="item hecha ocurrencia-hecha"><button class="caja marcada" data-a="tildarRutina" data-id="${o.rutinaId}" data-dia="${o.fecha}" aria-label="Marcar como no hecha">${ICONO.check}</button><span class="item-texto">${esc(o.titulo)}</span><span class="chip-rutina">${ICONO.rutina}</span></div>`).join('')}${hechasHoy.map((t) => item(t)).join('')}</div>`
    : '';
  const nCitas = eventosHoy.filter((t) => t.tipo === 'cita').length;
  const nInfo = eventosHoy.length - nCitas;
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const resumen = [nCitas && plural(nCitas, 'cita', 'citas'), tareasHoy.length && plural(tareasHoy.length, 'tarea', 'tareas'), nInfo && plural(nInfo, 'aviso', 'avisos')].filter(Boolean).join(' · ');
  const camino = (t) => L.ancestros(t, idx).map((a) => esc(a.titulo)).join(' › ');

  return `
    <div class="columnas">


      <section class="columna columna-obj">
        <div class="cab-objetivos">
          <div class="pestanas" role="tablist">
            <button role="tab" class="pestana ${state.vistaObj === 'objetivos' ? 'on' : ''}" data-a="vistaObj" data-v="objetivos" aria-selected="${state.vistaObj === 'objetivos'}">Objetivos</button>
            <button role="tab" class="pestana ${state.vistaObj === 'tareas' ? 'on' : ''}" data-a="vistaObj" data-v="tareas" aria-selected="${state.vistaObj === 'tareas'}">Tareas</button>
            <button role="tab" class="pestana ${state.vistaObj === 'rutinas' ? 'on' : ''}" data-a="vistaObj" data-v="rutinas" aria-selected="${state.vistaObj === 'rutinas'}">Rutinas</button>
            <button role="tab" class="pestana ${state.vistaObj === 'listas' ? 'on' : ''}" data-a="vistaObj" data-v="listas" aria-selected="${state.vistaObj === 'listas'}">Listas</button>
          </div>
          ${state.vistaObj === 'rutinas' ? `<button type="button" class="boton-panorama ru-ampliar" data-a="abrirRutinas" title="Ver ampliado" aria-label="Ver rutinas ampliado">${ICONO_AMPLIAR}</button>` : ''}
          ${state.vistaObj === 'tareas' ? `<button class="juntar" data-a="juntar" title="Deja seguidas las tareas de un mismo objetivo, respetando el orden en que aparecen">${ICONO.objetivo}Juntar por objetivo</button>` : ''}
        </div>
        ${state.vistaObj === 'listas' ? '<div id="hueco-listas"></div>' : state.vistaObj === 'rutinas' ? columnaRutinas(idx, coincide) : state.vistaObj === 'tareas' ? `${filtroActivo()
          ? campoColumna('ingreso-objetivo', 'enObjetivo', `Nueva tarea en ${esc(filtroActivo().titulo)}…`, filtroActivo().id)
          : campoColumna('ingreso-objetivo', 'suelta', 'Nueva tarea…')}${vistaTareas(idx, coincide)}` : `
        ${campoColumna('ingreso-objetivo', 'objetivo', state.tipoNuevo === 'ambito' ? 'Nuevo ámbito (Hogar, Salud, Trabajo…)…' : 'Nuevo objetivo…')}
        <div class="chips-nuevo">
          <button type="button" class="chip-tipo ${state.tipoNuevo === 'objetivo' ? 'on' : ''}" data-a="tipoNuevo" data-v="objetivo">${ICONO.objetivo} Objetivo</button>
          <button type="button" class="chip-tipo ${state.tipoNuevo === 'ambito' ? 'on' : ''}" data-a="tipoNuevo" data-v="ambito">${ICONO.ambito} Ámbito</button>
        </div>
        ${q ? '' : avisoSubobjetivos(idx) + vistaFoco(idx)}
        <div class="lista-objetivos lista-arrastre" data-lista="panel" data-vacio="${q ? 'Nada coincide.' : 'Todavía no hay objetivos.'}">${panel
          .map((o) => {
            const anc = state.revelado?.fijo === o.id && porId(state.revelado.ancestro);
            if (anc) return tarjetaObjetivo(anc, idx, 'r', coincide, !!anc.padreId);
            return o.padreId ? tarjetaObjetivo(o, idx, 'f', coincide, true) : tarjetaObjetivo(o, idx, 'p', coincide);
          })
          .join('')}</div>`}
      </section>

      <section class="columna columna-hoy">
        ${selectorDia(idx)}
        ${esHoy ? bloqueAtrasadas(idx) + bloqueVencen(idx) : ''}
        ${campoHoy()}
        ${iconoPasadas}
        <div class="items lista-arrastre" data-lista="hoy" data-vacio="${q ? 'Nada coincide.' : esHoy ? 'Nada planificado para hoy. Marcá ☀ en una tarea, arrastrala acá o agregá una cita.' : `Nada para ${esc(paraDia(dia))}. Arrastrá una tarea acá o agregá una cita.`}">${(hz?.arriba ? filaHueco(hz.arriba) : '') + hoy.map((t, i) => (esHoy && i === 0 && enCurso.length ? conLinea(filaDia(t), t) : filaDia(t)) + (hz?.despues.has(i) ? filaHueco(hz.despues.get(i)) : '')).join('')}</div>
      </section>

      <div class="col-izq">
      <section class="columna columna-bandeja ${bandeja.length || q ? '' : 'vacia'}">
        <h2 class="titulo-zona">A clasificar${enBandeja().length ? ` <span class="contador ${enBandeja().some((t) => D.antiguedad(t.creada).vieja) ? 'viejo' : ''}" title="${enBandeja().some((t) => D.antiguedad(t.creada).vieja) ? 'Hay ideas de hace 3 días o más' : ''}">${enBandeja().length}</span>` : ''}</h2>
        ${campoColumna('ingreso', 'bandeja', 'Anotá una idea…  (atajo: N)')}
        <div class="items lista-arrastre" data-lista="bandeja" data-vacio="${q ? 'Nada coincide.' : 'Nada sin clasificar.'}">${bandeja.map((t) => item(t, { check: false })).join('')}</div>
        ${listasBandeja()}
      </section>
      ${marcoHecho(idx)}
      </div>
    </div>`;
}

const sugeridos = (titulo) => {
  const s = L.sugerirClasificacion(titulo);
  return { ...s, minutos: s.divisible === false ? s.minutos : null };
};

// ---------- Arrastre animado (SortableJS) ----------

let ordenables = [];
// Mientras se arrastra una tarea, si el puntero pasa sobre un día de la tira, ese día se marca; al soltar, se planifica ahí.
let diaSoltar = null;
document.addEventListener('pointermove', (e) => {
  if (!document.body.classList.contains('arrastrando-tarea')) return;
  const dia = document.elementFromPoint(e.clientX, e.clientY)?.closest('.dia-tira[data-v]');
  const v = dia?.dataset.v || null;
  if (v === diaSoltar) return;
  document.querySelectorAll('.dia-tira.recibe').forEach((x) => x.classList.remove('recibe'));
  dia?.classList.add('recibe');
  diaSoltar = v;
}, true);
let bloque = null; // ids que se mueven juntos en la vista Tareas
let teclaBloque = false;
document.addEventListener('pointerdown', (e) => { teclaBloque = e.altKey || e.shiftKey; }, true);

const acepta = {
  bandeja: (el) => el.classList.contains('item') && !el.classList.contains('evento') && !el.classList.contains('ocurrencia'),
  hoy: (el, lista, from) => el.classList.contains('item') && from?.el?.dataset.lista !== 'atrasadas', // lo atrasado tiene hora: se cambia tocándola
  atrasadas: () => false,
  panel: (el) => el.classList.contains('objetivo'),
  tareas: (el) => el.classList.contains('fila-tarea') && !el.classList.contains('ocurrencia'),
  // Las informaciones no pertenecen a objetivos; las citas sí.
  // Un objetivo solo entra en un ámbito.
  objetivo: (el, lista) => (!el.classList.contains('objetivo') || !!lista.closest('.objetivo')?.classList.contains('ambito')) && !el.classList.contains('info') && !el.classList.contains('ocurrencia') && !el.classList.contains('ambito') && (lista.dataset.id !== db.SUELTAS || el.classList.contains('item')),
};

function activarArrastre() {
  ordenables.forEach((o) => o.destroy());
  ordenables = [];
  if (state.vista !== 'inicio') return;

  document.querySelectorAll('.lista-arrastre').forEach((lista) => {
    const tipo = lista.dataset.lista;
    ordenables.push(
      Sortable.create(lista, {
        group: { name: 'todo', pull: true, put: (to, from, el) => acepta[tipo](el, lista, from) },
        draggable: '.item, .objetivo:not(.sistema)',
        handle: '.item, .asa-obj',
        filter: '.marca-choque, .caja, .plegar, .fijar, .ico, .renombrar, input, .chip-img, .chip-raiz, .ruta-link, .chip-desde, .chip-plan, .ft-dia',
        preventOnFilter: false,
        animation: 180,
        easing: 'cubic-bezier(0.2, 0, 0, 1)',
        forceFallback: true, // mismo arrastre animado en todos los navegadores
        fallbackOnBody: true,
        // Entre objetivos de la columna, intercambio simple; dentro de un objetivo, ajustes para listas anidadas.
        swapThreshold: tipo === 'panel' ? 0.5 : 0.65,
        invertSwap: tipo !== 'panel',
        emptyInsertThreshold: 20,
        ghostClass: 'fantasma',
        chosenClass: 'elegido',
        dragClass: 'arrastrado',
        delayOnTouchOnly: true,
        delay: 150,
        // En Hoy, lo que tiene hora se ordena solo: no cambia de lugar, pero se puede llevar a otro día u objetivo.
        onMove: (evt) => !(evt.from === evt.to && ['hoy', 'atrasadas'].includes(tipo) && horarioDe(evt.dragged.dataset.dragId)?.ini),
        // Los recuadros "Soltar en…" solo aparecen al arrastrar una tarea, no un objetivo.
        onStart: (evt) => {
          state.arrastrandoAlgo = true;
          if (!evt.item.classList.contains('objetivo')) document.body.classList.add('arrastrando-tarea');
          // Con Alt o Shift, en la vista Tareas: se lleva todo el bloque del mismo objetivo.
          bloque = null;
          if (tipo === 'tareas' && teclaBloque && evt.item.dataset.raiz) {
            const r = evt.item.dataset.raiz;
            bloque = [...lista.children].filter((c) => c.dataset.raiz === r).map((c) => c.dataset.dragId);
            lista.querySelectorAll(`[data-raiz="${r}"]`).forEach((c) => c !== evt.item && c.classList.add('en-bloque'));
            evt.item.classList.add('lider-bloque');
          }
        },
        onEnd: (evt) => {
          state.arrastrandoAlgo = false;
          document.body.classList.remove('arrastrando-tarea');
          document.querySelectorAll('.dia-tira.recibe').forEach((x) => x.classList.remove('recibe'));
          const dia = diaSoltar;
          diaSoltar = null;
          if (dia && evt.item.classList.contains('ocurrencia')) { aviso('Para mover una rutina de día, usá 📅 en la rutina'); return render(); }
          if (dia && evt.item.classList.contains('item') && !evt.item.classList.contains('evento')) {
            bloque = null;
            document.querySelectorAll('.en-bloque, .lider-bloque').forEach((c) => c.classList.remove('en-bloque', 'lider-bloque'));
            return planificarEn(evt.item.dataset.dragId, dia).then(() => render());
          }
          if (dia && evt.item.classList.contains('evento')) { aviso('Para mover una cita de día, tocá su hora y cambiá la fecha'); return render(); }
          alSoltar(evt);
        },
      })
    );
  });
}

async function alSoltar(evt) {
  const { item: el, from, to } = evt;
  document.querySelectorAll('.en-bloque, .lider-bloque').forEach((c) => c.classList.remove('en-bloque', 'lider-bloque'));
  if (to.dataset.lista !== 'tareas') bloque = null;
  if (from === to && evt.oldIndex === evt.newIndex) return;
  const id = el.dataset.dragId || el.dataset.id;
  const t = porId(id);
  if (!t) return render();
  const destino = to.dataset.lista;
  const destinoId = to.dataset.id || null;
  const antesDeEl = el.previousElementSibling;
  const huecoIni = destino === 'hoy' && antesDeEl?.classList.contains('hueco') ? antesDeEl.dataset.huecoIni : null;
  const idx = L.indexar(datos.tareas);
  if (destino === 'hoy' && from !== to && E.esEvento(t) && t.fecha !== diaVista()) {
    aviso(`Esta ${t.tipo === 'cita' ? 'cita' : 'información'} es del ${Dia.fechaDia(t.fecha)}: tocá su hora y cambiá la fecha`);
    return render();
  }
  await registrar(`mover "${t.titulo}"`);

  if (from !== to) {
    const base = t.estado === 'sin_clasificar' ? sugeridos(t.titulo) : {};
    if (destino === 'bandeja') {
      await db.guardarTarea(id, { estado: 'sin_clasificar', padreId: null, compromiso: null });
      avisoDeshacer('Volvió a A clasificar');
    } else if (destino === 'hoy' && E.esEvento(t)) {
      // ya está en HOY por su fecha: solo cambia el orden
    } else if (destino === 'hoy') {
      // Soltar en HOY = comprometerse. Si venía de A clasificar, queda en Tareas sueltas.
      const dia = diaVista();
      const cuando = paraDia(dia);
      const cambios = { compromiso: dia };
      if (t.estado === 'sin_clasificar') Object.assign(cambios, base, { estado: 'activa', padreId: db.SUELTAS });
      const activar = t.desde && t.desde > dia;
      if (activar) cambios.desde = null;
      await db.guardarTarea(id, cambios);
      avisoDeshacer(activar ? `Disponible desde el ${Dia.fechaDia(t.desde)}: la activé y la planifiqué para ${cuando}` : t.estado === 'sin_clasificar' ? `Planificada para ${cuando} (en Tareas sueltas)` : `Planificada para ${cuando}`);
    } else if (destino === 'panel') {
      if (t.padreId) {
        await db.guardarTarea(id, { padreId: null, fijado: false });
        avisoDeshacer('Ahora es un objetivo de primer nivel');
      }
    } else {
      if (destinoId === id || L.descendientes(t, idx).some((d) => d.id === destinoId)) {
        aviso('Un objetivo no puede ir dentro de sí mismo.');
        return render();
      }
      if (esObjetivo(t, idx) && !S.recibeObjetivos(porId(destinoId))) { aviso('Un objetivo va directo en un ámbito'); return render(); }
      if (t.padreId !== destinoId) {
        await db.guardarTarea(id, { ...base, estado: 'activa', padreId: destinoId });
        avisoDeshacer(`Ahora está dentro de ${porId(destinoId)?.titulo || 'el objetivo'}`);
      }
    }
  }

  // Dentro de un objetivo, la tarea queda bajo el título que tiene arriba.
  if (destino === 'objetivo') {
    let e = el.previousElementSibling;
    while (e && !e.matches('.tit-fila')) e = e.previousElementSibling;
    if ((e?.dataset.titulo || null) !== (t.tituloId || null)) await db.guardarTarea(id, { tituloId: e?.dataset.titulo || null });
  }
  // HOY y Tareas son vistas: su orden se guarda aparte para no tocar el lugar de cada tarea en su objetivo.
  let ids = [...new Set([...to.children].map((c) => c.dataset.dragId || c.dataset.id).filter(Boolean))];
  if (destino === 'tareas' && bloque?.length > 1) {
    // El bloque entero va donde se soltó la tarea arrastrada, en el orden que tenía.
    const resto = ids.filter((x) => x === id || !bloque.includes(x));
    const i = resto.indexOf(id);
    ids = [...resto.slice(0, i), ...bloque, ...resto.slice(i + 1)];
    avisoDeshacer(`Se movieron juntas ${bloque.length} tareas de ${porId(raizDe(t, idx))?.titulo || 'ese objetivo'}`);
  }
  bloque = null;
  if (destino === 'hoy') {
    // Lo que tiene hora se ordena solo. Lo que no, toma la hora de la franja libre donde se soltó o queda intercalado ahí.
    await cargar();
    const suelta = porId(id);
    if (huecoIni && !E.esEvento(t) && suelta?.estado === 'activa') return ponerEnHueco(id, huecoIni);
    const idCol = el.dataset.dragId || id;
    if (!horarioDe(idCol)?.ini) {
      const dia = diaVista();
      const general = A.ordenDelDia([...tareasDelDia(dia, L.indexar(datos.tareas)), ...eventosDelDia(dia), ...A.ocurrencias(datos.tareas, dia)], E.esEvento, dia);
      await db.guardarLugares(A.intercalar(general, ids, idCol, E.esEvento, dia));
    }
    return render();
  }
  if (destino === 'tareas') {
    // Con filtro o búsqueda se ve solo una parte: esas tareas cambian de lugar entre sí, el resto queda igual.
    const visibles = new Set(ids);
    const general = tareasPlanas(idx).map((x) => x.id);
    const cola = [...ids];
    ids = general.map((x) => (visibles.has(x) ? cola.shift() : x));
  }
  const campo = destino === 'panel' ? 'ordenPanel' : destino === 'tareas' ? 'ordenTareas' : 'orden';
  await db.guardarOrden(ids, campo);
  await render();
}

// ---------- Ahora: el hueco ----------

function vistaAhora() {
  const opciones = [5, 15, 30, 60, 120];
  let html = `
    <section class="panel">
      <h2>¿Cuánto tiempo tenés?</h2>
      <div class="opciones">
        ${opciones.map((m) => `<button class="opcion ${state.hueco === m ? 'on' : ''}" data-a="hueco" data-m="${m}">${L.formatoMinutos(m)}</button>`).join('')}
        <form data-form="huecoLibre" class="en-linea"><input type="number" name="m" min="1" max="600" placeholder="otro" aria-label="Otros minutos" /> min</form>
      </div>
    </section>`;

  if (state.hueco) {
    const props = L.propuestasParaHueco(state.hueco, datos.tareas, datos.sesiones);
    const n = enBandeja().length;
    const mostradas = props.slice(0, state.verMas ? 8 : 3);
    html += `<section class="propuestas">
      <p class="subtitulo">Lo más importante para ${L.formatoMinutos(state.hueco)}:</p>
      ${mostradas.map(tarjetaPropuesta).join('') || '<p class="vacio">No hay tareas activas que entren en este tiempo. Revisá la bandeja o creá tareas en la sección Tareas.</p>'}
      ${props.length > mostradas.length ? `<button class="enlace" data-a="verMas">Ver más opciones</button>` : ''}
      ${n && state.hueco >= 5
        ? `<article class="tarjeta bandeja-card">
            <div class="accion">También podés</div>
            <h3>Procesar la bandeja</h3>
            <p class="motivos">${plural(n, 'tarea espera', 'tareas esperan')} · unos ${minutosBandeja(n)} min · se puede de a una</p>
            <div class="acciones"><button data-a="procesar">Procesar</button></div>
          </article>`
        : ''}
    </section>`;
  } else {
    html += `<p class="vacio">Elegí cuánto tiempo tenés y la app te propone lo más importante que entra. Si una tarea se puede cortar, te propone avanzarla aunque no la termines.</p>`;
  }

  if (datos.costos.length) {
    const total = datos.costos.reduce((s, c) => s + Number(c.minutos || 0), 0);
    html += `<p class="nota">Tus costos fijos ocupan ${L.formatoMinutos(total)} por día (${datos.costos.map((c) => esc(c.nombre)).join(', ')}).</p>`;
  }
  return html;
}

function tarjetaPropuesta(p, i) {
  return `<article class="tarjeta ${i === 0 ? 'destacada' : ''}">
      ${camino(p.camino)}
      <div class="accion">${p.accion}</div>
      <h3>${esc(p.tarea.titulo)}</h3>
      ${p.proximo ? `<p class="proximo">Próximo paso: ${esc(p.proximo)}</p>` : ''}
      ${p.motivos.length ? `<p class="motivos">${esc(p.motivos.join(' · '))}</p>` : ''}
      <div class="acciones">
        <button class="primario" data-a="empezar" data-id="${p.tarea.id}">Empezar</button>
        <button data-a="abrir" data-id="${p.tarea.id}">Ver</button>
      </div>
    </article>`;
}

// ---------- Sesión de trabajo ----------

function tiempoSesion() {
  const sa = datos.sesionActiva;
  if (!sa) return '';
  return L.formatoMinutos(Math.max(0, Math.floor((Date.now() - sa.inicio) / 60000)));
}

function vistaSesion() {
  const sa = datos.sesionActiva;
  const t = sa && porId(sa.tareaId);
  if (!t) return `<p class="vacio">No hay ninguna sesión en curso. Elegí algo en Ahora.</p>`;
  const idx = L.indexar(datos.tareas);
  const ult = L.ultimaSesion(t.id, datos.sesiones);
  return `<section class="panel sesion">
      ${camino(L.ancestros(t, idx))}
      <div class="accion">Trabajando en</div>
      <h2>${esc(t.titulo)}</h2>
      ${ult ? `<p class="proximo">Donde quedaste: ${esc(ult.proximo)}</p>` : ''}
      <p class="reloj">Llevás <span id="reloj">${tiempoSesion()}</span></p>
      <p class="sesion-atras">¿Empezaste antes? ${[5, 10, 15, 30].map((m) => `<button type="button" class="chip-atras" data-a="atrasarSesion" data-m="${m}">−${m}′</button>`).join('')}</p>
      <form data-form="cerrarSesion" class="formulario">
        <label>¿Qué hiciste?<textarea name="hecho" rows="3" placeholder="Una o dos líneas alcanzan"></textarea></label>
        <label>Próximo paso<input name="proximo" placeholder="Por dónde vas a retomar" /></label>
        <label class="check"><input type="checkbox" name="terminada" /> La tarea quedó terminada</label>
        <div class="acciones">
          <button class="primario" type="submit">Guardar sesión</button>
          <button type="button" data-a="cancelarSesion">Cancelar sesión</button>
        </div>
      </form>
    </section>`;
}

setInterval(() => {
  const el = document.getElementById('reloj');
  if (el) el.textContent = tiempoSesion();
}, 15000);

// ---------- Bandeja ----------

// ---------- Árbol de tareas ----------

function fila(t, idx) {
  const prog = L.progreso(t, idx);
  const vivas = L.hijasVivas(t, idx);
  let siguiente = '';
  if (t.estado === 'activa') {
    if (vivas.length) siguiente = L.proximoPaso(t, datos.tareas, datos.sesiones).texto;
    else if (t.objetivo) siguiente = 'Agregale sus tareas';
    else siguiente = L.ultimaSesion(t.id, datos.sesiones)?.proximo || '';
  }
  return `<li class="fila clic ${t.estado}" data-a="abrir" data-id="${t.id}">
      <div class="fila-texto">
        <strong>${esc(t.titulo)}</strong>
        <span class="etiquetas">${etiquetas(t, idx)}</span>
        ${siguiente ? `<span class="sub">→ ${esc(siguiente)}</span>` : ''}
      </div>
      ${prog ? `<span class="progreso" title="${prog.hechas} de ${prog.total}"><span style="width:${Math.round((prog.hechas / prog.total) * 100)}%"></span></span>` : ''}
    </li>`;
}

function ordenar(lista, idx) {
  return lista.sort((a, b) => {
    if (a.estado !== b.estado) return a.estado === 'activa' ? -1 : 1;
    return L.puntaje(b, idx, datos.sesiones).puntaje - L.puntaje(a, idx, datos.sesiones).puntaje;
  });
}

function vistaArbol() {
  const idx = L.indexar(datos.tareas);
  const estados = state.verCompletadas ? ['activa', 'completada'] : ['activa'];
  const raices = ordenar(datos.tareas.filter((t) => !t.padreId && estados.includes(t.estado)), idx);
  return `<section class="panel">
      <div class="cabecera">
        <h2>Tareas</h2>
        <label class="check"><input type="checkbox" data-cambio="verCompletadas" ${state.verCompletadas ? 'checked' : ''} /> Ver completadas</label>
      </div>
      <form data-form="nuevaRaiz" class="en-linea agregar">
        <input name="titulo" placeholder="Nueva tarea u objetivo" autocomplete="off" />
        <button type="submit">Crear</button>
      </form>
      ${raices.length ? `<ul class="lista">${raices.map((t) => fila(t, idx)).join('')}</ul>` : '<p class="vacio">Todavía no hay tareas activas. Clasificá la bandeja o creá una acá.</p>'}
    </section>`;
}

function vistaDetalle() {
  const t = porId(state.tareaId);
  if (!t) { state.tareaId = null; return vistaArbol(); }
  const idx = L.indexar(datos.tareas);
  const ancestros = L.ancestros(t, idx);
  const hijas = ordenar((idx.hijas.get(t.id) || []).filter((h) => h.estado === 'activa' || h.estado === 'completada'), idx);
  const vivas = L.hijasVivas(t, idx);
  const prog = L.progreso(t, idx);
  const ids = [t.id, ...L.descendientes(t, idx).map((x) => x.id)];
  const sesiones = datos.sesiones.filter((s) => ids.includes(s.tareaId)).sort((a, b) => b.fin - a.fin);
  const minutosTotales = Math.round(sesiones.reduce((s, x) => s + C.durSesion(x), 0) / 60000);
  const impEf = L.importanciaEfectiva(t, idx);
  const E = L.ETIQUETAS;

  const detalles = [
    ['Propósito', E.proposito[t.proposito]],
    ['Impulso', E.impulso[t.impulso]],
    ['Disparador', E.disparador[t.disparador]],
    ['Ventana', t.desde || t.hasta ? `${t.desde ? 'desde ' + t.desde : ''}${t.desde && t.hasta ? ' · ' : ''}${t.hasta ? 'hasta ' + t.hasta : ''}` : null],
    ['Si se posterga', E.consecuencia[t.consecuencia]],
    ['Se puede cortar', t.divisible == null ? null : t.divisible ? 'Sí' : `No${t.minutos ? ` (unos ${t.minutos} min)` : ''}`],
    ['Importancia', t.importancia ? `${E.importancia[t.importancia]}${impEf > t.importancia ? ` (hereda ${E.importancia[impEf].toLowerCase()} del objetivo)` : ''}` : null],
  ].filter(([, v]) => v);

  let paso = '';
  if (vivas.length && t.estado === 'activa') {
    const pp = L.proximoPaso(t, datos.tareas, datos.sesiones);
    paso = `<div class="proximo-bloque">
        <div><span class="accion">Próximo paso</span><p>${esc(pp.texto)}</p>${pp.tarea.id !== t.id ? `<span class="sub">en ${esc(pp.tarea.titulo)}</span>` : ''}</div>
        <button class="primario" data-a="empezar" data-id="${pp.tarea.id}">Empezar</button>
      </div>`;
  }

  const acciones = [];
  if (t.estado === 'activa') {
    if (!vivas.length) acciones.push(`<button class="primario" data-a="empezar" data-id="${t.id}">Trabajar en esto</button>`);
    acciones.push(`<button data-a="completar" data-id="${t.id}">Completar</button>`);
    acciones.push(`<button data-a="descartar" data-id="${t.id}">Descartar</button>`);
  } else {
    acciones.push(`<button data-a="reactivar" data-id="${t.id}">Reactivar</button>`);
  }
  acciones.push(`<button data-a="editar">Editar</button>`);

  return `
    <div class="migas"><button class="enlace" data-a="raiz">Tareas</button>${ancestros.map((a) => ` › <button class="enlace" data-a="abrir" data-id="${a.id}">${esc(a.titulo)}</button>`).join('')} › <span>${esc(t.titulo)}</span></div>
    <section class="panel">
      <h2 class="${t.estado}">${esc(t.titulo)}</h2>
      ${t.estado !== 'activa' ? `<p class="subtitulo">${t.estado === 'completada' ? `Completada ${L.haceCuanto(t.completada)}` : 'Descartada'}</p>` : ''}
      <div class="etiquetas">${etiquetas(t, idx)}</div>
      ${prog ? `<div class="avance"><span class="progreso ancho"><span style="width:${Math.round((prog.hechas / prog.total) * 100)}%"></span></span><span class="sub">${prog.hechas} de ${prog.total} tareas internas terminadas</span></div>` : ''}
      ${paso}
      ${detalles.length ? `<dl class="detalles">${detalles.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
      ${t.notas ? `<p class="notas">${esc(t.notas)}</p>` : ''}
      <div class="acciones">${acciones.join('')}</div>
    </section>
    <section class="panel">
      <h3>Tareas dentro</h3>
      ${hijas.length ? `<ul class="lista">${hijas.map((h) => fila(h, idx)).join('')}</ul>` : '<p class="vacio">Ninguna todavía. Si esta tarea es un objetivo, agregale los pasos.</p>'}
      <form data-form="nuevaHija" class="en-linea agregar">
        <input name="titulo" placeholder="Agregar una tarea dentro" autocomplete="off" />
        <button type="submit">Agregar</button>
      </form>
    </section>
    <section class="panel">
      <h3>Bitácora</h3>
      ${sesiones.length
        ? `<p class="subtitulo">${plural(sesiones.length, 'sesión', 'sesiones')} · ${L.formatoMinutos(minutosTotales)} en total</p>
           <ol class="bitacora">${sesiones.map((s) => {
             const de = porId(s.tareaId);
             return `<li>
               <span class="fecha">${L.formatoFecha(s.fin)}</span>
               <div>
                 ${s.tareaId !== t.id && de ? `<span class="sub">${esc(de.titulo)}</span>` : ''}
                 <p>${esc(s.hecho) || '—'}</p>
                 ${s.proximo ? `<p class="prox">→ ${esc(s.proximo)}</p>` : ''}
               </div>
             </li>`;
           }).join('')}</ol>`
        : '<p class="vacio">Todavía no hay sesiones. Cada vez que trabajes en esto, lo que anotes al cortar queda acá.</p>'}
    </section>`;
}

function select(nombre, mapa, valor, vacio = '—') {
  return `<select name="${nombre}"><option value="">${vacio}</option>${Object.entries(mapa)
    .map(([k, v]) => `<option value="${k}" ${String(valor) === k ? 'selected' : ''}>${v}</option>`)
    .join('')}</select>`;
}

function vistaEditar() {
  const t = porId(state.tareaId);
  if (!t) { state.editando = false; return vistaArbol(); }
  const idx = L.indexar(datos.tareas);
  const prohibidos = new Set([t.id, ...L.descendientes(t, idx).map((x) => x.id)]);
  const posibles = datos.tareas
    .filter((x) => x.estado === 'activa' && !prohibidos.has(x.id))
    .map((x) => ({ id: x.id, ruta: [...L.ancestros(x, idx), x].map((a) => a.titulo).join(' › ') }))
    .sort((a, b) => a.ruta.localeCompare(b.ruta, 'es'));
  const E = L.ETIQUETAS;
  return `<section class="panel">
      <h2>Editar tarea</h2>
      <form data-form="editar" class="formulario">
        <label>Título<input name="titulo" value="${esc(t.titulo)}" required /></label>
        <div class="dos">
          <label>Propósito${select('proposito', E.proposito, t.proposito)}</label>
          <label>Impulso${select('impulso', E.impulso, t.impulso)}</label>
          <label>Disparador${select('disparador', E.disparador, t.disparador)}</label>
          <label>Si se posterga${select('consecuencia', E.consecuencia, t.consecuencia)}</label>
          <label>Se puede hacer desde<input type="date" name="desde" value="${t.desde || ''}" /></label>
          <label>Tiene que estar hasta<input type="date" name="hasta" value="${t.hasta || ''}" /></label>
          <label>Se puede cortar${select('divisible', { true: 'Sí', false: 'No' }, t.divisible)}</label>
          <label>Minutos (si no se puede cortar)<input type="number" min="1" name="minutos" value="${t.minutos || ''}" /></label>
          <label>Importancia${select('importancia', E.importancia, t.importancia)}</label>
          <label>Va dentro de<select name="padreId"><option value="">Ninguna (independiente)</option>${posibles
            .map((p) => `<option value="${p.id}" ${t.padreId === p.id ? 'selected' : ''}>${esc(p.ruta)}</option>`)
            .join('')}</select></label>
        </div>
        <label>Notas<textarea name="notas" rows="3">${esc(t.notas)}</textarea></label>
        <div class="acciones"><button class="primario" type="submit">Guardar</button><button type="button" data-a="cancelarEdicion">Cancelar</button></div>
      </form>
    </section>`;
}

// ---------- Ajustes ----------

function vistaAjustes() {
  const total = datos.costos.reduce((s, c) => s + Number(c.minutos || 0), 0);
  return `
    <section class="panel">
      <h3>Hora fija para procesar la bandeja</h3>
      <p class="ayuda">Desde esta hora, si quedan tareas sin clasificar, la app te lo recuerda. Lo que proceses en los huecos ya no queda para esta cita.</p>
      <form data-form="horaFija" class="en-linea"><input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" autocomplete="off" class="campo-hora" name="hora" value="${datos.horaFija || ''}" /><button type="submit">Guardar</button></form>
    </section>
    <section class="panel">
      <h3>Costos fijos del día</h3>
      <p class="ayuda">Lo que tiene impulso propio (cocinar, comer, lavar los platos): no se tilda, pero ocupa tiempo.</p>
      ${datos.costos.length
        ? `<ul class="lista">${datos.costos.map((c) => `<li class="fila"><div class="fila-texto"><strong>${esc(c.nombre)}</strong><span class="sub">${L.formatoMinutos(Number(c.minutos))} por día</span></div><button class="enlace" data-a="borrarCosto" data-id="${c.id}">Quitar</button></li>`).join('')}</ul>
           <p class="subtitulo">Total: ${L.formatoMinutos(total)} por día</p>`
        : ''}
      <form data-form="costo" class="en-linea agregar">
        <input name="nombre" placeholder="Por ejemplo: cocinar y comer" required />
        <input type="number" name="minutos" min="1" placeholder="min" required class="corto" />
        <button type="submit">Agregar</button>
      </form>
    </section>
    <section class="panel">
      <h3>Tus datos</h3>
      <p class="ayuda">Todo se guarda en este navegador. Si se borran los datos del navegador, se pierde: exportá un backup de vez en cuando.</p>
      <div class="acciones">
        <button data-a="exportar">Exportar backup (JSON)</button>
        <label class="boton">Importar backup<input type="file" accept="application/json,.json" data-cambio="importar" hidden /></label>
      </div>
    </section>`;
}

// ---------- Acciones ----------

const acciones = {
  ir: ({ v }) => { state.vista = v; if (v === 'arbol') { state.editando = false; } render(); },
  raiz: () => { state.tareaId = null; state.editando = false; render(); },
  abrir: ({ id }) => { state.vista = 'arbol'; state.tareaId = id; state.editando = false; render(); },
  hueco: ({ m }) => { state.hueco = Number(m); state.verMas = false; render(); },
  verMas: () => { state.verMas = true; render(); },
  masTarde: async () => { await db.guardarAjuste('bannerDescartado', L.hoyISO()); render(); },

  empezar: async ({ id }) => {
    if (datos.sesionActiva && datos.sesionActiva.tareaId !== id) {
      aviso('Ya hay una sesión en curso. Cerrala antes de empezar otra.');
      state.vista = 'sesion';
      return render();
    }
    if (!datos.sesionActiva) await db.guardarAjuste('sesionActiva', { tareaId: id, inicio: Date.now() });
    state.vista = 'sesion';
    render();
  },
  atrasarSesion: async ({ m }) => {
    const sa = datos.sesionActiva;
    if (!sa) return;
    await db.guardarAjuste('sesionActiva', { ...sa, inicio: sa.inicio - Number(m) * 60000 });
    await render();
    aviso(`Sesión desde las ${horaDe(sa.inicio - Number(m) * 60000)}`);
  },
  cancelarSesion: async () => {
    await db.guardarAjuste('sesionActiva', null);
    state.vista = 'ahora';
    aviso('Sesión cancelada');
    render();
  },

  completar: async ({ id }) => { await db.completarTarea(id); aviso('Completada'); render(); },
  descartar: async ({ id }) => { await db.descartarTarea(id); aviso('Descartada'); render(); },
  reactivar: async ({ id }) => { await db.reactivarTarea(id); aviso('Reactivada'); render(); },
  editar: () => { state.editando = true; render(); },
  cancelarEdicion: () => { state.editando = false; render(); },

  descartarBandeja: async ({ id }) => { await db.descartarTarea(id); render(); },
  toggle: async ({ id }) => {
    if (id?.startsWith('r:')) { const [, rid, dia] = id.split(':'); return acciones.tildarRutina({ id: rid, dia }); }
    const t = porId(id);
    if (!t) return;
    const reabrir = t.estado === 'completada';
    await registrar(reabrir ? `reabrir "${t.titulo}"` : `completar "${t.titulo}"`);
    if (!reabrir && crono?.tareaId === id) await pararCrono();
    const eraElPaso = !reabrir && (!!t.compromiso || enFocoDe(t)?.paso?.id === id);
    const esperaban = reabrir ? [] : Dep.esperanA(id, datos.tareas);
    if (reabrir) await db.reactivarTarea(id);
    else await db.completarTarea(id);
    if (!reabrir && t.origen && porId(t.origen)) await db.guardarTarea(t.origen, { ultimoUso: Date.now() });
    // Las posibles que quedaron sin usar dejan de tener sentido cuando se termina lo que las contiene.
    const sinUsar = reabrir ? [] : L.descendientes(t, L.indexar(datos.tareas)).filter((d) => d.estado === 'posible');
    if (sinUsar.length) await db.descartarVarias(sinUsar.map((d) => d.id));
    await render();
    if (!reabrir) detectarFrecuente(t);
    const texto = reabrir ? 'Marcada como pendiente' : sinUsar.length ? `Completada · se descartaron ${sinUsar.length} posible${sinUsar.length === 1 ? '' : 's'} sin usar` : 'Completada';
    const ya = esperaban.map((x) => porId(x.id)).filter((x) => x?.estado === 'activa' && !Dep.espera(x, porId).length);
    if (ya.length) {
      const sinDia = ya.find((x) => !x.compromiso);
      return avisoDeshacer(`${texto} · ya podés: ${Dep.enLista(ya.map((x) => `"${x.titulo}"`))}`, deshacer, 'Deshacer', sinDia ? [{ txt: 'Planificar', alTocar: (b) => abrirSelectorPlan(sinDia.id, b) }] : []);
    }
    if (!eraElPaso || !pedirElQueSigue(t, texto)) avisoDeshacer(texto);
  },
  // Acordeón: queda desplegado solo el camino hasta el objetivo elegido, que pasa a ser el foco.
  plegar: ({ ruta }) => {
    const claves = ruta.split('|');
    const clave = claves.at(-1);
    if (state.abiertos.has(clave)) enfocar(claves.slice(0, -1));
    else enfocar(claves);
    // Desplegar no mueve el cursor al campo de nueva tarea: así se puede seguir navegando con el teclado.
    if (document.activeElement?.matches?.('input, textarea')) document.activeElement.blur();
    render().then(() => marcarSeleccion());
  },
  compromiso: async ({ id }, el) => {
    const t = porId(id);
    if (!t) return;
    const hoy = L.hoyISO();
    if (t.compromiso === hoy && el) return abrirSelectorPlan(id, el); // ya es de hoy: elegir otro día o quitarla
    const quitar = t.compromiso === hoy;
    await registrar(quitar ? `quitar el compromiso de "${t.titulo}"` : `comprometerse con "${t.titulo}"`);
    const activar = !quitar && diferida(t);
    await db.guardarTarea(id, { compromiso: quitar ? null : hoy, ...(activar ? { desde: null } : {}) });
    await render();
    avisoDeshacer(quitar ? 'Compromiso de hoy quitado' : activar ? `Disponible desde el ${Dia.fechaDia(t.desde)}: la activé y la planifiqué` : 'Comprometida para hoy');
  },
  conectarDrive: () => {
    if (sync.conectado()) return sincronizar(true);
    if (!sync.listo()) return aviso('Cargando… probá de nuevo en un segundo');
    estadoSync.fase = 'conectando';
    pintarSync();
    // Se va a la página de GitHub; al volver, la sesión queda abierta y se sincroniza sola.
    sync.conectar().catch(() => { estadoSync.fase = sync.conectadoAntes() ? 'reconectar' : 'apagado'; pintarSync(); aviso('No se pudo abrir el inicio de sesión'); });
  },
  dia: ({ v }) => irADia(v),
  recopiarPrueba: async () => { await db.prepararPrueba(true); await render(); aviso('Copia de prueba renovada con tus datos reales'); },
  verAtrasadas: () => { state.verAtrasadas = !state.verAtrasadas; render(); },
  atrasadaA: ({ id, v }) => moverAtrasadas([id], v),
  atrasadaEliminar: ({ id }) => acciones.eliminar({ id, dice: 'Eliminada' }),
  atrasadasTodas: ({ v }) => moverAtrasadas(atrasadas(L.indexar(datos.tareas)).map((t) => t.id), v),
  diaMas: ({ n }) => irADia(isoMasDe(diaVista(), Number(n))),
  tipoHoy: ({ v }) => {
    state.tipoHoy = v;
    render().then(() => document.getElementById('ingreso-hoy')?.focus());
  },
  verImagenes: ({ id }) => abrirVisor(id),
  // Abre el objetivo superior en el lugar del subobjetivo fijado, con el camino hasta él desplegado.
  revelar: ({ fijo, anc }) => {
    const idx = L.indexar(datos.tareas);
    const f = porId(fijo);
    if (!f || !porId(anc)) return;
    const cadena = [...L.ancestros(f, idx), f];
    const desde = cadena.findIndex((x) => x.id === anc);
    const claves = [];
    let ctx = 'r';
    for (const x of cadena.slice(desde, -1)) {
      claves.push(`${ctx}_${x.id}`);
      ctx = `${ctx}_${x.id.slice(0, 8)}`;
    }
    state.revelado = { fijo, ancestro: anc };
    enfocar(claves);
    render().then(() => document.querySelector('.objetivo.resaltado')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  },
  volverFijado: () => { enfocar([]); render(); },
  vistaObj: ({ v }) => {
    state.vistaObj = v;
    try { localStorage.setItem('vistaObj', v); } catch {}
    enfocar([]);
    render();
  },
  filtrarObj: ({ id, tarea }, el, e) => {
    if (e?.ctrlKey || e?.metaKey) return acciones.irAObjetivo({ id, tarea });
    state.filtroTareas = id;
    render();
  },
  verDiferidas: () => {
    state.diferidasAbiertas = !state.diferidasAbiertas;
    try { localStorage.setItem('diferidasAbiertas', state.diferidasAbiertas ? '1' : '0'); } catch {}
    render();
  },
  diferir: ({ id }, el) => abrirSelectorDesde(id, el),
  plan: ({ id }, el) => abrirSelectorPlan(id, el),
  vence: ({ id }, el) => abrirSelectorVence(id, el),
  datosObjetivo: ({ id }, el) => abrirDatosObjetivo(id, el),
  // El mismo botón abre el campo y, abierto, es "Listo": guarda lo escrito y lo cierra.
  pasoFoco: async ({ id }) => {
    if (state.pasoEn !== id) return abrirPaso(id);
    const texto = document.getElementById('paso-foco')?.value || '';
    state.pasoEn = null;
    if (texto.trim()) await guardarPaso(id, texto); else render();
  },
  verMantenimiento: () => { state.verMantenimiento = !state.verMantenimiento; render(); },
  minutosPaso: ({ id }, el) => editarMinutos(id, el),
  verVencen: () => { state.verVencen = !state.verVencen; render(); },
  verPasadas: () => {
    state.verPasadas = !state.verPasadas;
    try { localStorage.setItem('verPasadas', state.verPasadas ? '1' : '0'); } catch {}
    render();
  },
  quitarFiltro: () => { state.filtroTareas = null; render(); },
  juntar: async () => {
    const idx = L.indexar(datos.tareas);
    const lista = tareasPlanas(idx);
    const nuevo = ordenJuntado([...lista], idx);
    if (nuevo.every((t, i) => t === lista[i])) return aviso('Ya están juntas');
    await registrar('juntar por objetivo');
    await db.guardarOrden(nuevo.map((t) => t.id), 'ordenTareas');
    await render();
    avisoDeshacer('Tareas juntadas por objetivo');
  },
  // El mundo de un ámbito o de un objetivo. Al salir, la pantalla vuelve como estaba.
  abrirMundo: async ({ id, tarea }) => {
    const o = porId(id);
    if (!o || o.sistema) return;
    if (!state.mundo) state.scrollTablero = window.scrollY;
    cerrarSelectorDesde();
    const campo = document.getElementById('mu-nuevo');
    if (campo) campo.value = '';
    Object.assign(state, { mundo: id, mundoTitulo: null, mundoHechas: false, renombrando: null, destello: tarea || null });
    await render();
    window.scrollTo(0, 0);
    if (!tarea) return;
    document.querySelector('.mu-t.destello')?.scrollIntoView({ block: 'nearest' });
    setTimeout(() => { state.destello = null; document.querySelectorAll('.mu-t.destello').forEach((x) => x.classList.remove('destello')); }, 2500);
  },
  salirMundo: async () => { cerrarSelectorDesde(); Object.assign(state, { mundo: null, renombrando: null }); await render(); window.scrollTo(0, state.scrollTablero || 0); },
  verConversion: () => abrirConversion(),
  // Desde la vista Tareas: abre "Sin ámbito" en la vista Objetivos y remarca la tarea.
  irAObjetivo: ({ id, tarea }) => {
    const idx = L.indexar(datos.tareas);
    const destino = porId(id);
    if (!destino) return;
    if (!destino.sistema) return acciones.abrirMundo({ id, tarea });
    // Se despliega el camino hasta la tarea (aunque se haya tocado un nivel más alto), para poder remarcarla.
    const t = porId(tarea);
    const cadena = t && L.ancestros(t, idx).some((x) => x.id === id) ? L.ancestros(t, idx) : [...L.ancestros(destino, idx), destino];
    const raiz = cadena[0];
    state.vistaObj = 'objetivos';
    try { localStorage.setItem('vistaObj', 'objetivos'); } catch {}
    enfocar([]);
    let ctx = 'p';
    if (ocultosPorFijados(idx).has(raiz.id)) {
      // La raíz está oculta por un subobjetivo fijado: se abre en el lugar de ese fijado.
      const fijo = L.descendientes(raiz, idx).find((d) => d.fijado && d.estado === 'activa' && esObjetivo(d, idx));
      state.revelado = { fijo: fijo.id, ancestro: raiz.id, sinResaltar: true };
      ctx = 'r';
    }
    const claves = [];
    for (const x of cadena) {
      claves.push(`${ctx}_${x.id}`);
      ctx = `${ctx}_${x.id.slice(0, 8)}`;
    }
    enfocar(claves);
    state.destello = tarea;
    render().then(() => document.querySelector('.item.destello')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    setTimeout(() => { state.destello = null; document.querySelector('.item.destello')?.classList.remove('destello'); }, 2500);
  },
  editarT: ({ id }) => { state.renombrando = id; render(); },
  eliminar: async ({ id, dice = 'Eliminado' }) => {
    const t = porId(id);
    if (!t) return;
    const idx = L.indexar(datos.tareas);
    const afectadas = [t, ...L.descendientes(t, idx)].filter((x) => !P.fuera(x));
    await registrar(`eliminar "${t.titulo}"`);
    await db.descartarVarias(afectadas.map((x) => x.id));
    await render();
    const extra = afectadas.length - 1;
    avisoDeshacer(`${dice}: ${t.titulo}${extra ? ` (y ${extra} elemento${extra === 1 ? '' : 's'} adentro)` : ''}`);
  },
  // Botón "Objetivo" del campo de un objetivo: Enter agrega una tarea; este botón, un objetivo anidado.
  crearRutina: (_, el) => {
    const form = el.closest('form');
    formularios.agregarAObjetivo({ titulo: form.titulo.value, destino: 'rutina' }, form);
  },
  reglaRutina: ({ id }, el) => abrirReglaRutina(id, el),
  tildarRutina: async ({ id, dia }) => {
    const r = porId(id);
    const hecha = (r?.registro || {})[dia] === 'hecha';
    if (A.grupoDe(datos.tareas).get(id)) { const hechaA = { ...(r.hechaA || {}) }; if (hecha) delete hechaA[dia]; else hechaA[dia] = Date.now(); await db.guardarTarea(id, { hechaA }); }
    await marcarRutina(id, dia, hecha ? null : 'hecha');
    avisoDeshacer(hecha ? 'Marcada como no hecha' : 'Rutina hecha');
    if (!hecha) await seguirGrupo(id, dia);
  },
  saltearRutina: async ({ id, dia }) => { await marcarRutina(id, dia, 'salteada'); avisoDeshacer(`Salteada ${paraDia(dia)}`); },
  crearPosible: (_, el) => {
    const form = el.closest('form');
    formularios.agregarAObjetivo({ titulo: form.titulo.value, destino: 'posible' }, form);
  },
  chipObjetivo: (_, el) => abrirChipObjetivo(el),
  masOpciones: (_, el) => { const m = el.nextElementSibling; m.hidden = !m.hidden; el.setAttribute('aria-expanded', String(!m.hidden)); el.classList.toggle('on', !m.hidden); },
  ayudaTeclado: () => ayudaTeclado(),
  ficha: ({ id }, el) => abrirFicha(id, el),
  filtroRapido: ({ v }) => { state.filtroRapido = v; render(); },
  tipoNuevo: ({ v }) => { state.tipoNuevo = v; render().then(() => document.getElementById('ingreso-objetivo')?.focus()); },
  verLogros: () => { state.verLogros = !state.verLogros; render(); },
  horario: ({ id }, el) => abrirHorario(id, el),
  resolverChoque: ({ id }, el) => abrirResolver(id, el),
  verHuecos: () => { state.verHuecos = !state.verHuecos; try { localStorage.setItem('verHuecos', state.verHuecos ? '1' : '0'); } catch {} render(); },
  abrirBanco: ({ obj }, el) => abrirBanco(el, obj || null),
  guardarFrecuente: ({ id }) => guardarFrecuente(id),
  reprogramar: ({ id }, el) => abrirReprogramar(id, el),
  menuFila: ({ id }, el) => abrirMasAcciones(id, el),
  menuLimite: ({ id }, el) => abrirMenuLimite(id, el),
  agregarPaso: ({ id }, el) => abrirAgregarPaso(id, el),
  clasificar: ({ id }, el) => abrirClasificar(id, el),
  aceptarSugerido: ({ id, dest }) => clasificarIdea(id, { estado: 'activa', padreId: dest }, `Guardada en ${D.caminoDe(dest, new Map(datos.tareas.map((x) => [x.id, x])))}`),
  descartarIdea: async ({ id }) => { const t = porId(id); if (!t) return; await registrar(`descartar "${t.titulo}"`); await db.descartarTarea(id); await render(); programarSubida(); avisoDeshacer(`Descartada: ${t.titulo}`); },
  volverABandeja: async ({ id }) => { const t = porId(id); if (!t) return; await registrar(`volver a clasificar "${t.titulo}"`); await db.guardarTarea(id, { estado: 'sin_clasificar', padreId: null, compromiso: null }); await render(); programarSubida(); avisoDeshacer('Volvió a A clasificar'); },
  verListaBandeja: ({ v }) => { state.verListaBandeja = state.verListaBandeja === v ? null : v; state.verPapeleraVieja = false; render(); },
  verPapeleraVieja: () => { state.verPapeleraVieja = true; render(); },
  recuperar: async ({ id }) => {
    const f = P.fila(datos.tareas, id);
    if (!f) return;
    const { cambios, texto } = P.alRecuperar(f, datos.tareas);
    await registrar(`recuperar "${f.t.titulo}"`);
    await db.guardarVarias(cambios);
    await render(); programarSubida();
    avisoDeshacer(texto);
  },
  eliminarDefinitivo: ({ id }) => {
    const f = P.fila(datos.tareas, id);
    if (f) confirmar(P.preguntaEliminar(f), () => eliminarDefinitivo([f], 'Eliminada para siempre'));
  },
  vaciarPapelera: () => {
    const fs = P.filas(datos.tareas);
    if (fs.length) confirmar(P.preguntaVaciar(fs), () => eliminarDefinitivo(fs, 'Papelera vacía'));
  },
  plegarGrupo: ({ k, abierto }) => { state.gruposPlegados = state.gruposPlegados || new Map(); state.gruposPlegados.set(k, abierto === '1'); render(); },
  cronoGrupo: ({ id, dia }) => {
    const o = A.ocurrencias(datos.tareas, dia).find((x) => x.rutinaId === id);
    if (!o) return;
    if (crono && o.pasos.some((p) => p.id === crono.tareaId)) return pausarCrono();
    if (o.actual) tocarPlay(o.actual.id);
  },
  // Sin redibujar, para no perder lo escrito.
  tipoRutina: ({ v }, el) => {
    state.tipoRutina = v;
    el.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === el));
    document.getElementById('nueva-rutina').focus();
  },
  agregarAqui: async ({ clave, ruta }) => {
    for (const k of (ruta || '').split('|').filter(Boolean)) state.abiertos.add(k);
    state.abiertos.add(clave);
    await render();
    const inp = document.getElementById(`agregar_${clave}`);
    if (inp) { inp.scrollIntoView({ block: 'nearest' }); inp.focus(); }
  },
  crono: ({ id }) => (crono?.tareaId === id ? pausarCrono() : tocarPlay(id)),
  descartarCrono: () => descartarCrono(),
  abrirRutinas: () => { state.rutinasAmp = true; render(); },
  cerrarRutinas: () => { state.rutinasAmp = false; render(); },
  rutinasAgrupar: ({ v }) => { state.rutinasAgrupar = v; try { localStorage.setItem('rutinasAgrupar', v); } catch {} render(); },
  horaRutinaTodos: ({ id }, el) => abrirHorario(`r:${id}:${L.hoyISO()}`, el, { alcance: 'todos' }),
  pausarRutina: async ({ id }, el) => {
    const r = porId(id); if (!r) return;
    const hoy = L.hoyISO();
    if (!A.enPausa(r, hoy)) return abrirPausa(id, el);
    await registrar(`reanudar "${r.titulo}"`);
    await db.guardarTarea(id, A.alReanudar(r, hoy));
    await render(); programarSubida();
    avisoDeshacer(`"${r.titulo}" vuelve a aparecer en Hoy`);
  },
  rutinaATarea: async ({ id }) => {
    const r = porId(id); if (!r) return;
    await registrar(`volver a tarea "${r.titulo}"`);
    await db.guardarTarea(id, { estado: 'activa', regla: null, pausada: null, vuelve: null, pausas: null, reglasAntes: null, horasDia: null, compromiso: null, hora: null, horaFin: null });
    await render();
    avisoDeshacer(`"${r.titulo}" ahora es una tarea sin fecha`);
  },
  menuRutina: ({ id }, el) => abrirMenuRutina(id, el),
  abrirPanorama: () => { state.panorama = true; render().then(() => document.getElementById('pan-busca')?.focus()); },
  cerrarPanorama: () => { state.panorama = false; render(); },
  panRango: ({ v }) => { state.panRango = v; render(); },
  completarObjetivo: ({ id }) => {
    const o = porId(id);
    if (!o) return;
    const idx = L.indexar(datos.tareas), desc = L.descendientes(o, idx);
    const quedan = desc.filter((d) => d.estado === 'activa' && !esObjetivo(d, idx) && !E.esEvento(d)), rutinas = desc.filter((d) => d.estado === 'rutina');
    if (!quedan.length && !rutinas.length) return lograr(id, null);
    preguntarLogro(o, quedan, rutinas, S.ambitoDe(o, idx));
  },
  reabrirObjetivo: async ({ id }) => {
    const o = porId(id);
    if (!o) return;
    await registrar(`reabrir "${o.titulo}"`);
    await db.reactivarTarea(id);
    await render();
    avisoDeshacer('Objetivo abierto otra vez');
  },
  verPosibles: ({ id }) => {
    if (state.posiblesAbiertos.has(id)) state.posiblesAbiertos.delete(id);
    else state.posiblesAbiertos.add(id);
    render();
  },
  activarPosible: async ({ id }) => {
    const t = porId(id);
    if (!t) return;
    await registrar(`activar "${t.titulo}"`);
    await db.guardarTarea(id, { estado: 'activa', orden: null, ordenTareas: null });
    await render();
    avisoDeshacer('Activada: ya es una tarea normal');
  },
  hacerPosible: async ({ id }) => {
    const t = porId(id);
    if (!t) return;
    await registrar(`pasar a posible "${t.titulo}"`);
    await db.guardarTarea(id, { estado: 'posible', compromiso: null, hora: null, horaFin: null });
    state.posiblesAbiertos.add(t.padreId);
    await render();
    avisoDeshacer('Ahora es una tarea posible (plan B)');
  },
  crearSub: (_, el) => {
    const form = el.closest('form');
    formularios.agregarAObjetivo({ titulo: form.titulo.value, destino: 'objetivo' }, form);
  },
  fijar: async ({ id }) => {
    const t = porId(id);
    if (!t) return;
    await registrar(t.fijado ? `desfijar "${t.titulo}"` : `fijar "${t.titulo}"`);
    await db.guardarTarea(id, { fijado: !t.fijado, ordenPanel: null });
    await render();
    avisoDeshacer(t.fijado ? 'Ya no se muestra aparte en Objetivos' : 'Ahora también se muestra en Objetivos');
  },

  borrarCosto: async ({ id }) => { await db.borrarCostoFijo(id); render(); },
  exportar: async () => {
    const blob = new Blob([JSON.stringify(await db.exportarTodo(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tareas-backup-${L.hoyISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  },
};

// Antes de cerrar un objetivo con tareas sin hacer o con rutinas: qué pasa con cada cosa.
function preguntarLogro(o, quedan, rutinas, amb) {
  document.getElementById('confirmar')?.remove();
  const el = document.createElement('div'), una = rutinas.length === 1;
  el.id = 'confirmar';
  el.className = 'corte-fondo';
  el.innerHTML = `<div class="corte" role="dialog" aria-label="Lo logré"><h3>¿Lograste "${esc(o.titulo)}"?</h3>
      ${quedan.length ? `<p class="corte-de">${quedan.length === 1 ? `Queda una tarea sin hacer, "${esc(quedan[0].titulo)}": va a la Papelera.` : `Quedan ${quedan.length} tareas sin hacer: van a la Papelera.`}</p>` : ''}
      ${rutinas.length ? `<fieldset class="lg-rut"><legend>${una ? 'Su rutina' : 'Sus rutinas'}: ${esc(Dep.enLista(rutinas.map((r) => r.titulo)))}</legend>
        <label><input type="radio" name="rut" value="pasan" checked /> ${una ? 'Pasa' : 'Pasan'} a ${esc(amb?.titulo || 'Sin ámbito')} y ${una ? 'sigue' : 'siguen'} en Hoy</label>
        <label><input type="radio" name="rut" value="terminan" /> ${una ? 'Termina: va' : 'Terminan: van'} a la Papelera</label></fieldset>` : ''}
      <div class="corte-pie"><button type="button" data-no>Todavía no</button><button type="button" class="primario" data-si>Lo logré</button></div></div>`;
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-no]')) return el.remove();
    if (!e.target.closest('[data-si]')) return;
    const que = el.querySelector('[name="rut"]:checked')?.value || null;
    el.remove();
    lograr(o.id, que);
  });
  el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') el.remove(); });
  document.body.appendChild(el);
  el.querySelector('[data-si]').focus();
}
// rutinas: 'pasan' al ámbito, 'terminan' o null si no hay.
async function lograr(id, rutinas) {
  const o = porId(id), idx = L.indexar(datos.tareas), desc = L.descendientes(o, idx), amb = S.ambitoDe(o, idx);
  await registrar(`lograr "${o.titulo}"`);
  // Lo que quedó sin hacer o sin usar adentro se descarta; los subobjetivos abiertos también se cierran.
  const suyas = desc.filter((d) => d.estado === 'rutina');
  const descartar = desc.filter((d) => d.estado === 'posible' || (d.estado === 'activa' && !esObjetivo(d, idx)));
  const todas = [...descartar, ...(rutinas === 'terminan' ? suyas : [])];
  if (todas.length) await db.descartarVarias(todas.map((d) => d.id));
  if (rutinas === 'pasan') await db.guardarVarias(suyas.map((r) => ({ id: r.id, padreId: amb?.id || db.SUELTAS })));
  for (const x of [o, ...desc.filter((d) => d.estado === 'activa' && esObjetivo(d, idx))]) await db.completarTarea(x.id);
  if (state.mundo === id) Object.assign(state, { mundo: amb?.id || null, mundoTitulo: null });
  await render(); programarSubida();
  const n = descartar.length, r = suyas.length;
  avisoDeshacer(`Logrado: ${o.titulo}${n ? ` · se descartaron ${n} pendiente${n === 1 ? '' : 's'} o posible${n === 1 ? '' : 's'}` : ''}${r ? ` · ${r === 1 ? 'su rutina' : 'sus rutinas'} ${rutinas === 'pasan' ? `${r === 1 ? 'pasó' : 'pasaron'} a ${amb?.titulo || 'Sin ámbito'}` : r === 1 ? 'terminó' : 'terminaron'}` : ''}`);
}

// ---------- Subobjetivos de antes: en qué se convierte cada uno ----------
const subobjetivos = (idx) => S.anidados(datos.tareas, idx, (t) => esObjetivo(t, idx));
function avisoSubobjetivos(idx) {
  const n = subobjetivos(idx).filter((x) => !x.logrado).length;
  return n ? `<div class="conv-aviso"><p>${n === 1 ? 'Queda un subobjetivo' : `Quedan ${n} subobjetivos`} de antes. Ahora un objetivo tiene solo tareas, separadas por títulos.</p><button type="button" class="fo-b fuerte" data-a="verConversion">Ver en qué se ${n === 1 ? 'convierte' : 'convierten'}</button></div>` : '';
}
function abrirConversion() {
  document.getElementById('confirmar')?.remove();
  const idx = L.indexar(datos.tareas), xs = subobjetivos(idx), abiertos = xs.filter((x) => !x.logrado), logrados = xs.length - abiertos.length;
  if (!xs.length) return;
  const elegidos = new Map(xs.map((x) => [x.id, x.destino])), el = document.createElement('div');
  el.id = 'confirmar';
  el.className = 'corte-fondo';
  const que = (x) => (elegidos.get(x.id) === 'objetivo'
    ? `Pasa a ser un objetivo ${x.ambito ? `de ${x.ambito}` : 'sin ámbito'}, con todo lo suyo.`
    : `Queda como título en "${x.en}"${x.tareas ? `, con ${x.tareas === 1 ? 'su tarea' : `sus ${x.tareas} tareas`}` : ''}.${x.porque === 'solo agrupa tareas' || x.porque === 'se sostiene con rutinas' ? '' : ` Deja de mostrarse lo propio (${x.porque.replace(/^tiene (un |su |sus )?/, '').replace(/ propi[oa]$/, '')}).`}`);
  el.innerHTML = `<div class="corte conv" role="dialog" aria-label="Convertir los subobjetivos"><h3>En qué se convierte cada subobjetivo</h3>
      <p class="corte-de">Es una propuesta: podés cambiarla antes de convertir. Las tareas, sus días y sus notas quedan igual.</p>
      <div class="conv-lista">${abiertos.map((x) => `<div class="conv-fila" data-id="${x.id}"><div><b>${esc(x.titulo)}</b><small>en ${esc(x.en)} · ${esc(x.porque)}</small><p></p></div><div class="fr-chips"><button type="button" class="fr-chip" data-v="objetivo">Objetivo</button><button type="button" class="fr-chip" data-v="titulo">Título</button></div></div>`).join('')}</div>
      ${logrados ? `<p class="corte-de">${logrados === 1 ? 'Uno ya logrado pasa a su ámbito y sigue' : `${logrados} ya logrados pasan a su ámbito y siguen`} en Logrados.</p>` : ''}
      <div class="corte-pie"><button type="button" data-no>Ahora no</button><button type="button" class="primario" data-si>Convertir</button></div></div>`;
  const pintar = () => el.querySelectorAll('.conv-fila').forEach((f) => {
    f.querySelector('p').textContent = que(xs.find((x) => x.id === f.dataset.id));
    f.querySelectorAll('[data-v]').forEach((b) => { const si = elegidos.get(f.dataset.id) === b.dataset.v; b.classList.toggle('on', si); b.setAttribute('aria-pressed', si); });
  });
  el.addEventListener('click', async (e) => {
    if (e.target === el || e.target.closest('[data-no]')) return el.remove();
    const b = e.target.closest('[data-v]');
    if (b) { elegidos.set(b.closest('.conv-fila').dataset.id, b.dataset.v); return pintar(); }
    if (!e.target.closest('[data-si]')) return;
    el.remove();
    const ahora = L.indexar(datos.tareas), { cambios, fuera } = S.convertir(datos.tareas, ahora, (t) => esObjetivo(t, ahora), elegidos);
    await registrar('convertir los subobjetivos');
    await db.guardarVarias(cambios);
    if (fuera.length) await db.descartarVarias(fuera, { anulada: true });
    enfocar([]);
    await render(); programarSubida();
    const nt = fuera.length, no = abiertos.length - nt;
    avisoDeshacer(`Listo: ${[no && `${no} ${no === 1 ? 'pasó a objetivo' : 'pasaron a objetivos'}`, nt && `${nt} ${nt === 1 ? 'a título' : 'a títulos'}`].filter(Boolean).join(' y ')}`);
  });
  el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') el.remove(); });
  document.body.appendChild(el);
  pintar();
  el.querySelector('[data-si]').focus();
}

// ---------- El mundo de un ámbito o de un objetivo (mundo.js) ----------
const mundo = crearMundo({
  datos: () => datos, porId, estado: state, ICONO, esObj: esObjetivo, titulo, ordenManual, isoDe, aviso, render, colorAmbito, botonCarpeta, anclaFija, rutinasDe, planificarEn,
  cerrarCuadro: cerrarSelectorDesde,
  masAcciones: abrirMasAcciones,
  nuevoId: db.nuevoId,
  foco: repartirFoco,
  extras: (t) => { const x = `${chipVence(t)}${t.notas?.trim() || Ls.tiene(t) ? `<button type="button" class="chip-dato" data-a="ficha" data-id="${t.id}" title="${esc(resumenListas(t))}" aria-label="Ver notas y listas">${etiquetaListas(t) || `${ICONO.nota}<span>nota</span>`}</button>` : ''}`; return x && `<span class="mu-extras">${x}</span>`; },
  posibles: (o, idx) => { const xs = ordenManual((idx.hijas.get(o.id) || []).filter((h) => h.estado === 'posible')); return xs.length ? bloquePosibles(o, xs, state.posiblesAbiertos.has(o.id)) : ''; },
  guardar: async (que, cambios, texto, otros = []) => { await registrar(que); await db.guardarVarias(cambios); await render(); programarSubida(); avisoDeshacer(texto, deshacer, 'Deshacer', otros); },
  crearTarea: async (padreId, nombre, campos, texto) => { await registrar(`agregar "${nombre}"`); const t = await db.crearHija(padreId, nombre); await db.guardarTarea(t.id, campos); await render(); programarSubida(); avisoDeshacer(texto); },
  crearObjetivo: async (nombre, padreId) => { await registrar(`agregar "${nombre}"`); const o = await db.crearObjetivo(nombre); await db.guardarTarea(o.id, { padreId }); await render(); programarSubida(); avisoDeshacer(`Objetivo creado: ${nombre}`, deshacer, 'Deshacer', [{ txt: 'Abrirlo', alTocar: () => acciones.abrirMundo({ id: o.id }) }]); },
});
Object.assign(acciones, mundo.acciones);

// Historial para deshacer y rehacer: antes de cada cambio se guarda una foto de las tareas.
const historial = { atras: [], adelante: [] };

async function registrar(descripcion) {
  historial.atras.push({ descripcion, foto: await db.foto() });
  if (historial.atras.length > 50) historial.atras.shift();
  historial.adelante = [];
}

// Lo que llega del celular se suma a las fotos: deshacer algo de acá no lo descarta ni lo vuelve atrás.
function sumarAlHistorial(remotas, locales) {
  const aca = new Map(locales.map((t) => [t.id, t.actualizada || 0]));
  const nuevas = new Map(remotas.filter((t) => !aca.has(t.id) || (t.actualizada || 0) > aca.get(t.id)).map((t) => [t.id, t]));
  if (!nuevas.size) return;
  for (const paso of [...historial.atras, ...historial.adelante]) paso.foto = [...paso.foto.filter((t) => !nuevas.has(t.id)), ...nuevas.values()];
}

async function deshacer() {
  const paso = historial.atras.pop();
  if (!paso) return aviso('No hay nada para deshacer');
  historial.adelante.push({ descripcion: paso.descripcion, foto: await db.foto() });
  await db.restaurarFoto(paso.foto);
  state.renombrando = null;
  await render();
  avisoDeshacer(`Deshecho: ${paso.descripcion}`, rehacer, 'Rehacer');
}

async function rehacer() {
  const paso = historial.adelante.pop();
  if (!paso) return aviso('No hay nada para rehacer');
  historial.atras.push({ descripcion: paso.descripcion, foto: await db.foto() });
  await db.restaurarFoto(paso.foto);
  await render();
  avisoDeshacer(`Rehecho: ${paso.descripcion}`, deshacer);
}

function enfocar(claves) {
  if (!claves.length) state.revelado = null;
  state.abiertos = new Set(claves);
  state.foco = claves.at(-1) || null;
  state.rutaFoco = claves;
}

// Aviso con botón "Deshacer" (vive fuera del tablero para que no lo borre el redibujado).
// otros: botones antes de Deshacer, [{ txt, alTocar(boton) }]; con ellos el aviso dura más.
function avisoDeshacer(texto, accion = deshacer, etiqueta = 'Deshacer', otros = []) {
  let el = document.getElementById('deshacer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'deshacer';
    el.className = 'aviso-deshacer';
    document.body.appendChild(el);
  }
  el.innerHTML = '<span></span>';
  el.querySelector('span').textContent = texto;
  el.classList.toggle('con-opciones', otros.length > 0);
  for (const { txt, alTocar } of [...otros, { txt: etiqueta, alTocar: () => accion() }]) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: txt });
    b.onclick = () => { el.classList.remove('visible'); alTocar(b); };
    el.appendChild(b);
  }
  el.classList.add('visible');
  clearTimeout(avisoDeshacer.t);
  avisoDeshacer.t = setTimeout(() => el.classList.remove('visible'), otros.length ? 15000 : texto.includes('⚠') ? 12000 : 7000);
}

const formularios = {
  renombrar: async ({ titulo: nuevo }, form) => {
    const id = form.dataset.id;
    state.renombrando = null;
    const t = porId(id);
    const anterior = t?.titulo;
    const cambios = {};
    if (nuevo && nuevo.trim() && nuevo.trim() !== anterior) cambios.titulo = nuevo.trim();
    const fx = new FormData(form);
    if (fx.has('resultado')) {
      const r = fx.get('resultado').replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).join('\n').trim() || null;
      if (r !== (t.resultado || null)) {
        cambios.resultado = r;
      }
    }
    if (fx.has('condicion')) { const c = fx.get('condicion').trim() || null; if (c !== (t.condicion || null)) cambios.condicion = c; }
    if (form.elements.ambito) {
      // Ámbito: solo en el primer nivel, sin vencimiento ni posibles.
      const amb = fx.get('ambito') === 'on';
      if (!amb && t.ambito && datos.tareas.some((x) => x.padreId === id && x.estado === 'activa' && x.objetivo)) {
        aviso('Tiene objetivos adentro: movelos a otro ámbito antes de convertirlo');
        form.elements.ambito.checked = true;
      } else if (amb !== !!t.ambito) {
        cambios.ambito = amb;
        if (amb) Object.assign(cambios, { padreId: null, fijado: false, hasta: null, color: t.color || colorAmbito(t) });
      }
      if (amb && fx.get('color') && fx.get('color') !== t.color) cambios.color = fx.get('color');
    }
    const seguir = form.dataset.seguir === '1';
    if (Object.keys(cambios).length) {
      await registrar(`editar "${anterior}"`);
      await db.guardarTarea(id, cambios);
      if (seguir) state.renombrando = id;
      await render();
      if (seguir) document.querySelector(`form[data-form="renombrar"][data-id="${id}"] input[name="titulo"]`)?.focus();
      return avisoDeshacer(cambios.ambito === true ? 'Ahora es un ámbito: elegí su color' : cambios.ambito === false ? 'Ahora es un objetivo' : 'Cambios guardados');
    }
    if (seguir) state.renombrando = id;
    render();
  },
  capturar: async ({ titulo }, form) => {
    if (!titulo.trim()) return;
    await db.capturar(titulo);
    form.titulo.value = '';
    await render();
    aviso('Anotado en la bandeja');
  },
  ingresar: async ({ titulo, destino, objetivo }, form) => {
    if (!titulo.trim()) return;
    form.titulo.value = '';
    await registrar(`agregar "${titulo.trim()}"`);
    if (destino === 'hoy') {
      const t = await db.capturar(titulo);
      const dia = diaVista();
      await db.guardarTarea(t.id, { ...sugeridos(titulo), estado: 'activa', padreId: db.SUELTAS, compromiso: dia });
      await render();
      return avisoDeshacer(`Planificada para ${paraDia(dia)} (en Tareas sueltas)`);
    }
    if (destino === 'enObjetivo' && porId(objetivo)) {
      const t = await db.capturar(titulo);
      await db.guardarTarea(t.id, { ...sugeridos(titulo), estado: 'activa', padreId: objetivo });
      await render();
      return avisoDeshacer(`Tarea agregada en ${porId(objetivo).titulo}`);
    }
    if (destino === 'suelta' && objetivoDeNumeral(titulo)) {
      const { obj, limpio } = objetivoDeNumeral(titulo);
      const t = await db.capturar(limpio);
      await db.guardarTarea(t.id, { ...sugeridos(limpio), estado: 'activa', padreId: obj.id });
      await render();
      return avisoDeshacer(`Tarea agregada en ${obj.titulo}`);
    }
    if (destino === 'suelta') {
      const t = await db.capturar(titulo);
      await db.guardarTarea(t.id, { ...sugeridos(titulo), estado: 'activa', padreId: db.SUELTAS });
      await render();
      return avisoDeshacer('Tarea agregada (en Tareas sueltas)');
    }
    if (destino === 'objetivo') {
      const t = await db.crearObjetivo(titulo);
      const amb = state.tipoNuevo === 'ambito';
      if (amb) await db.guardarTarea(t.id, { ambito: true, color: colorAmbito(t) });
      enfocar([`p_${t.id}`]);
      await render();
      avisoDeshacer(amb ? 'Ámbito creado: agregale objetivos y tareas' : 'Objetivo creado: agregale tareas');
      return document.getElementById(`agregar_p_${t.id}`)?.focus();
    }
    await db.capturar(titulo);
    await render();
    avisoDeshacer('Anotado para clasificar');
  },
  ingresarHoy: async ({ titulo, fecha, inicio, fin }, form) => {
    const tipo = state.tipoHoy;
    if (!titulo.trim()) return;
    if (tipo === 'tarea') return formularios.ingresar({ titulo, destino: 'hoy' }, form);
    if (tipo === 'cita' && !inicio) return aviso('Poné la hora de inicio de la cita');
    if (inicio && fin && fin <= inicio) return aviso('La hora de fin es anterior al inicio');
    const dia = fecha || L.hoyISO();
    form.titulo.value = '';
    await registrar(`agregar "${titulo.trim()}"`);
    const t = await db.capturar(titulo);
    await db.guardarTarea(t.id, { tipo, estado: 'activa', padreId: null, fecha: dia, inicio: inicio || null, fin: fin || null });
    state.fechaHoy = dia;
    await render();
    document.getElementById('ingreso-hoy')?.focus();
    const nombre = tipo === 'cita' ? 'Cita' : 'Información';
    avisoDeshacer((dia === diaVista() ? `${nombre} agregada` : `${nombre} para ${paraDia(dia)} (se ve en ese día)`) + (inicio ? choqueDe(t.id, dia) : ''));
  },
  nuevaRutina: async ({ titulo }, form) => {
    const tipo = state.tipoRutina || 'tilde';
    if (!titulo.trim()) { form.titulo.focus(); return aviso(tipo === 'grupo' ? 'Falta el nombre del grupo' : 'Falta el nombre de la rutina'); }
    if (tipo === 'grupo') return crearGrupo(titulo.trim());
    let ultimo = null;
    try { ultimo = localStorage.getItem('rutinaDestino'); } catch { /* */ }
    if (ultimo && !porId(ultimo)) ultimo = null;
    abrirSelectorObjetivo(form.titulo, { actual: ultimo || db.SUELTAS, titulo: `¿Dónde guardo "${titulo.trim()}"?`, alElegir: (d) => crearRutinaEn(titulo, d, tipo) });
  },
  muNueva: async ({ titulo: texto }, form) => { if (!texto.trim()) return; form.titulo.value = ''; await mundo.crear(porId(form.dataset.id), texto); document.getElementById('mu-nuevo')?.focus(); },
  pasoFoco: ({ titulo: texto }, form) => guardarPaso(form.dataset.id, texto),
  agregarAObjetivo: async ({ titulo, destino }, form) => {
    if (!titulo.trim()) return;
    const id = form.dataset.id;
    const campo = form.querySelector('input[name="titulo"]').id;
    form.titulo.value = '';
    if (!destino && !porId(id).ambito && !porId(id).sistema && S.leerTitulo(titulo)) { await mundo.crearTitulo(porId(id), S.leerTitulo(titulo)); return document.getElementById(campo)?.focus(); }
    if (destino === 'objetivo' && !S.recibeObjetivos(porId(id))) return aviso('Un objetivo va directo en un ámbito');
    await registrar(`agregar "${titulo.trim()}"`);
    if (destino === 'objetivo') {
      const sub = await db.crearObjetivo(titulo);
      await db.guardarTarea(sub.id, { padreId: id });
    } else if (destino === 'rutina') {
      const h = await db.crearHija(id, titulo);
      await db.guardarTarea(h.id, { estado: 'rutina', regla: { frecuencia: 'diaria', clase: 'tilde', desde: L.hoyISO() } });
      await render();
      const btn = document.querySelector(`.rutina[data-id="${h.id}"] [data-a="reglaRutina"]`);
      if (btn) abrirReglaRutina(h.id, btn);
      return avisoDeshacer('Rutina creada: elegí cada cuánto se repite');
    } else if (destino === 'posible') {
      const h = await db.crearHija(id, titulo);
      await db.guardarTarea(h.id, { estado: 'posible' });
      state.posiblesAbiertos.add(id);
    } else {
      await db.crearHija(id, titulo);
    }
    await render();
    avisoDeshacer(destino === 'objetivo' ? 'Objetivo creado' : destino === 'posible' ? 'Posible agregada (podés anotarle cuándo haría falta con ✎)' : 'Tarea agregada');
    document.getElementById(campo)?.focus();
  },
  huecoLibre: ({ m }) => { if (Number(m) > 0) { state.hueco = Number(m); state.verMas = false; render(); } },
  cerrarSesion: async ({ hecho, proximo, terminada }) => {
    const sa = datos.sesionActiva;
    if (!sa) return;
    if (!terminada && !proximo.trim()) return aviso('Anotá el próximo paso: así retomar cuesta menos.');
    await db.guardarSesion({ tareaId: sa.tareaId, inicio: sa.inicio, fin: Date.now(), hecho, proximo });
    if (terminada) await db.completarTarea(sa.tareaId);
    await db.guardarAjuste('sesionActiva', null);
    state.vista = 'arbol';
    state.tareaId = sa.tareaId;
    state.editando = false;
    await render();
    aviso(terminada ? 'Sesión guardada y tarea terminada' : 'Sesión guardada en la bitácora');
  },
  nuevaRaiz: async ({ titulo }) => {
    if (!titulo.trim()) return;
    const t = await db.capturar(titulo);
    await render();
  },
  nuevaHija: async ({ titulo }) => {
    if (!titulo.trim()) return;
    await db.crearHija(state.tareaId, titulo);
    render();
  },
  editar: async (f) => {
    await db.guardarTarea(state.tareaId, {
      titulo: f.titulo.trim(),
      proposito: f.proposito || null,
      impulso: f.impulso || null,
      disparador: f.disparador || null,
      consecuencia: f.consecuencia || null,
      desde: f.desde || null,
      hasta: f.hasta || null,
      divisible: f.divisible === '' ? null : f.divisible === 'true',
      minutos: f.minutos ? Number(f.minutos) : null,
      importancia: f.importancia ? Number(f.importancia) : null,
      padreId: f.padreId || null,
      notas: f.notas,
    });
    state.editando = false;
    aviso('Guardado');
    render();
  },
  horaFija: async ({ hora }) => { await db.guardarAjuste('horaFija', hora || null); aviso('Guardado'); render(); },
  costo: async ({ nombre, minutos }) => { await db.agregarCostoFijo(nombre.trim(), Number(minutos)); render(); },
};

const cambios = {
  panFiltro: (el) => { state.panFiltro = el.value; render(); },
  verCompletadas: (el) => { state.verCompletadas = el.checked; render(); },
  importar: async (el) => {
    const archivo = el.files[0];
    if (!archivo) return;
    try {
      const contenido = JSON.parse(await archivo.text());
      if (!confirm('Importar reemplaza todos los datos actuales por los del backup. ¿Seguir?')) return;
      await db.importarTodo(contenido);
      aviso('Backup importado');
      render();
    } catch (e) {
      aviso(e.message || 'No se pudo leer el archivo.');
    }
  },
};

app.addEventListener('click', (e) => {
  // Con un objetivo enfocado, un clic en lo difuminado sale del foco.
  // Solo dentro de la columna Objetivos: las otras columnas siguen usables (por ejemplo, para arrastrar ideas).
  if (state.foco && e.target.closest('.columna:has(.enfocado)') && !e.target.closest('.enfocado') && !e.target.closest('[data-a="plegar"], [data-a="revelar"], [data-a="irAObjetivo"], [data-a="abrirMundo"], [data-a="filtrarObj"], [data-a="vistaObj"], [data-a="abrirRutinas"]')) {
    enfocar([]);
    return render();
  }
  const el = e.target.closest('[data-a]');
  if (!el) return;
  acciones[el.dataset.a]?.(el.dataset, el, e);
});

app.addEventListener('keydown', (e) => {
  if (!e.target.matches?.('textarea.renombrar-resultado')) return;
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); }
});
app.addEventListener('input', (e) => {
  if (!e.target.matches?.('textarea.renombrar-resultado')) return;
  e.target.style.height = 'auto';
  e.target.style.height = `${e.target.scrollHeight}px`;
});
app.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const campos = Object.fromEntries(new FormData(form));
  if (e.submitter?.name) campos[e.submitter.name] = e.submitter.value;
  formularios[form.dataset.form]?.(campos, form);
});

app.addEventListener('change', (e) => {
  const el = e.target.closest('[data-cambio]');
  if (el) cambios[el.dataset.cambio]?.(el);
});

app.addEventListener('input', (e) => {
  if (e.target.id === 'busqueda') { state.busqueda = e.target.value; render(); }
  if (e.target.id === 'pan-busca') { state.panBusca = e.target.value; render(); }
});

document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const campo = document.getElementById('ingreso') || document.getElementById('mu-nuevo') || document.getElementById('captura');
  if (campo) { e.preventDefault(); campo.focus(); }
});

app.addEventListener('dblclick', (e) => {
  const el = e.target.closest('[data-editable]');
  if (!el) return;
  state.renombrando = el.dataset.editable;
  render();
});

// Al salir del formulario de edición se guarda. Un clic dentro (casilla de ámbito, colores) no cuenta como salir.
let clicEnEdicion = 0;
app.addEventListener('pointerdown', (e) => { if (e.target.closest?.('form[data-form="renombrar"]')) clicEnEdicion = Date.now(); }, true);
app.addEventListener('focusout', (e) => {
  const form = e.target.closest?.('form[data-form="renombrar"]');
  if (!form) return;
  if (e.relatedTarget && form.contains(e.relatedTarget)) return;
  setTimeout(() => {
    if (!form.isConnected || form.contains(document.activeElement) || Date.now() - clicEnEdicion < 400) return;
    if (state.renombrando === form.dataset.id) formularios.renombrar({ titulo: form.titulo.value }, form);
  }, 0);
});
// Marcar "Es un ámbito" o elegir un color guarda en el momento y deja el formulario abierto.
app.addEventListener('change', (e) => {
  const form = e.target.closest?.('form[data-form="renombrar"]');
  if (!form || !['ambito', 'color'].includes(e.target.name)) return;
  form.dataset.seguir = '1';
  formularios.renombrar({ titulo: form.titulo.value }, form);
});

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const enCampo = e.target.closest?.('input, textarea, select, [contenteditable]');
  if (mod && !enCampo && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
    e.preventDefault();
    if (e.key.toLowerCase() === 'y' || e.shiftKey) rehacer();
    else deshacer();
    return;
  }
  if (e.key !== 'Escape') return;
  if (state.panorama) { state.panorama = false; render(); }
  else if (state.rutinasAmp) { state.rutinasAmp = false; render(); }
  else if (mundo.arrastrando()) mundo.soltar();
  else if (state.renombrando) { state.renombrando = null; render(); }
  else if (state.mundo) {
    // Primero vacía el campo; después sube de a un nivel, hasta volver al tablero.
    const campo = document.getElementById('mu-nuevo'), arriba = L.ancestros(porId(state.mundo), L.indexar(datos.tareas)).filter((a) => !a.sistema).pop();
    if (campo?.value) { campo.value = ''; campo.dispatchEvent(new Event('input', { bubbles: true })); }
    else if (arriba) acciones.abrirMundo({ id: arriba.id }); else acciones.salirMundo();
  }
  else if (state.vistaObj === 'tareas' && state.filtroTareas) { state.filtroTareas = null; render(); }
  else if (state.foco) { enfocar([]); render(); }
});

// ---------- Imágenes en las tareas (solo en la compu) ----------
// Se arrastran archivos de imagen sobre una tarea. Se guardan en el navegador y, con la sesión abierta, también en la nube.

const esArchivos = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
const destinoImagen = (e) => e.target.closest?.('.item[data-drag-id]:not(.evento)');
const limpiarDestinos = () => document.querySelectorAll('.recibe-imagen').forEach((x) => x.classList.remove('recibe-imagen'));

// Evita que el navegador abra la imagen si se suelta fuera de una tarea.
document.addEventListener('dragover', (e) => { if (esArchivos(e)) e.preventDefault(); });
document.addEventListener('drop', (e) => { if (esArchivos(e)) { e.preventDefault(); limpiarDestinos(); } });

app.addEventListener('dragover', (e) => {
  if (!esArchivos(e)) return;
  const it = destinoImagen(e);
  if (!it) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  if (!it.classList.contains('recibe-imagen')) { limpiarDestinos(); it.classList.add('recibe-imagen'); }
});
app.addEventListener('dragleave', (e) => {
  const it = destinoImagen(e);
  if (it && !it.contains(e.relatedTarget)) it.classList.remove('recibe-imagen');
});
app.addEventListener('drop', async (e) => {
  if (!esArchivos(e)) return;
  const it = destinoImagen(e);
  limpiarDestinos();
  if (!it) return;
  e.preventDefault();
  const archivos = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
  if (!archivos.length) return aviso('Solo se pueden agregar imágenes');
  const id = it.dataset.dragId;
  const nuevas = await db.agregarImagenes(id, archivos);
  await render();
  programarSubida();
  avisoDeshacer(`${archivos.length === 1 ? 'Imagen agregada' : `${archivos.length} imágenes agregadas`} a "${porId(id)?.titulo || 'la tarea'}"`, async () => {
    await db.borrarImagenes(nuevas);
    render();
    programarSubida();
  });
});

// Visor: las imágenes de una tarea en una tira horizontal, cada una con su × para eliminarla.
let urlsVisor = [];

function cerrarVisor() {
  document.getElementById('visor')?.remove();
  urlsVisor.forEach((u) => URL.revokeObjectURL(u));
  urlsVisor = [];
  document.removeEventListener('keydown', teclasVisor, true);
}

function teclasVisor(e) {
  const tira = document.querySelector('.visor-tira');
  if (e.key === 'Escape') { e.stopPropagation(); cerrarVisor(); }
  else if (tira && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault();
    tira.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * tira.clientWidth * 0.8, behavior: 'smooth' });
  }
}

// Si una imagen se agregó en otro navegador, se baja de la nube la primera vez que se ve.
async function blobDe(im) {
  if (im.blob) return im.blob;
  if (!sync.idValido(im.driveId) || !sync.conectado()) return null;
  try {
    const blob = await sync.bajarImagen(im.driveId);
    await db.guardarBlob(im.id, blob);
    return blob;
  } catch { return null; }
}

async function abrirVisor(tareaId, posicion = 0) {
  cerrarVisor();
  const t = porId(tareaId);
  const imgs = await db.imagenesDe(tareaId);
  if (!t || !imgs.length) return;
  const el = document.createElement('div');
  el.id = 'visor';
  el.className = 'visor-fondo';
  el.innerHTML = `
    <div class="visor" role="dialog" aria-modal="true" aria-label="Imágenes de ${esc(t.titulo)}">
      <div class="visor-cab">
        <span class="visor-titulo">${ICONO.imagen}<b>${esc(t.titulo)}</b><span>${imgs.length} imagen${imgs.length === 1 ? '' : 'es'}</span></span>
        <button class="visor-cerrar" aria-label="Cerrar">×</button>
      </div>
      <div class="visor-tira" tabindex="0">
        ${imgs.map((im, i) => `<figure class="visor-foto cargando" data-foto="${im.id}">
            <span class="visor-espera">Cargando…</span>
            <button class="visor-borrar" data-img="${im.id}" aria-label="Eliminar imagen ${i + 1}" title="Eliminar">×</button>
          </figure>`).join('')}
      </div>
      <p class="visor-pista">Desplazá para ver más · Arrastrá otras imágenes sobre la tarea para sumarlas</p>
    </div>`;
  document.body.appendChild(el);
  const tira = el.querySelector('.visor-tira');
  imgs.forEach(async (im, i) => {
    const blob = await blobDe(im);
    const fig = el.querySelector(`[data-foto="${im.id}"]`);
    if (!fig) return;
    fig.classList.remove('cargando');
    if (!blob) { fig.querySelector('.visor-espera').textContent = sync.conectado() ? 'No se pudo bajar la imagen' : 'Entrá con GitHub para verla'; return; }
    const url = URL.createObjectURL(blob);
    urlsVisor.push(url);
    fig.querySelector('.visor-espera').outerHTML = `<img src="${url}" alt="Imagen ${i + 1} de ${imgs.length}" />`;
    if (posicion) tira.scrollLeft = posicion;
  });
  tira.scrollLeft = posicion;
  tira.focus();
  tira.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); tira.scrollBy({ left: e.deltaY }); }
  }, { passive: false });
  el.addEventListener('click', async (e) => {
    if (e.target === el || e.target.closest('.visor-cerrar')) return cerrarVisor();
    const b = e.target.closest('.visor-borrar');
    if (!b) return;
    const id = b.dataset.img;
    await db.borrarImagen(id);
    const pos = tira.scrollLeft;
    await render();
    await abrirVisor(tareaId, pos);
    programarSubida();
    avisoDeshacer('Imagen eliminada', async () => {
      await db.restaurarImagenes([id]);
      await render();
      programarSubida();
      if (document.getElementById('visor')) abrirVisor(tareaId, pos);
    });
  });
  document.addEventListener('keydown', teclasVisor, true);
}

// Al volver a la app (por ejemplo, después de un rato), refrescar el banner y los tiempos.
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); sincronizar(true); } });

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
}

db.prepararPrueba().then(() => render()).then(() => { document.getElementById('ingreso')?.focus(); iniciarSync(); });
