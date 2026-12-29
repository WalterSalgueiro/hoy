const { chromium } = require('playwright');
const BASE = 'https://ulclegdqtromavbzoimw.supabase.co';
const srv = { filas: new Map(), archivos: new Map(), borrados: [], seq: 0 };
const ts = () => `${new Date().toISOString().slice(0, 23)}${String(++srv.seq % 1000).padStart(3, '0')}+00:00`;
const poner = (r) => srv.filas.set(`${r.tabla}:${r.id}`, { ...r, modificado: ts() });
const SES = { access_token: 'tok', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: 'U1', aud: 'authenticated', user_metadata: { user_name: 'prueba' } } };
async function manejar(route) {
  if (route.request().url().includes("avisos_celulares") && route.request().method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(srv.antelacion ? [{ config: srv.antelacion }] : []) });
  const q = route.request(), u = new URL(q.url()), m = q.method();
  if (u.hostname === 'localhost') return route.continue();
  if (u.origin !== BASE) return route.abort();
  const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
  if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (u.pathname === '/rest/v1/registros' && m === 'GET') {
    let f = [...srv.filas.values()].sort((a, b) => a.modificado.localeCompare(b.modificado));
    const p = u.searchParams;
    if (p.get('modificado')) { const d = p.get('modificado').slice(3); f = f.filter((x) => new Date(x.modificado) > new Date(d)); }
    for (const k of ['tabla', 'id']) { const v = p.get(k); if (v?.startsWith('eq.')) f = f.filter((x) => x[k] === v.slice(3)); if (v?.startsWith('in.')) f = f.filter((x) => v.slice(4, -1).replace(/"/g, '').split(',').includes(x[k])); }
    const o = Number(p.get('offset') || 0);
    return json(f.slice(o, o + Number(p.get('limit') || 1000)));
  }
  if (u.pathname === '/rest/v1/registros' && m === 'POST') {
    const ok = [];
    for (const r of JSON.parse(q.postData())) { const v = srv.filas.get(`${r.tabla}:${r.id}`); if (v && r.actualizada < v.actualizada) continue; poner(r); ok.push({ tabla: r.tabla, id: r.id }); }
    return json(ok, 201);
  }
  if (u.pathname.includes('/storage/v1/object')) {
    if (m === 'DELETE') { for (const p of JSON.parse(q.postData()).prefixes) { srv.borrados.push(p); srv.archivos.delete(p); } return json([]); }
    if (m === 'POST') { srv.archivos.set(decodeURIComponent(u.pathname.split('/imagenes/')[1]), 1); return json({ Key: 'x' }); }
    return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  }
  return json({}, 500);
}
const errores = [];
async function pagina(b, cual, extra = {}, init) {
  const c = await b.newContext({ timezoneId: 'America/Argentina/Buenos_Aires', locale: 'es-AR', colorScheme: 'dark', viewport: cual === 'movil' ? { width: 390, height: 800 } : { width: 1440, height: 900 }, serviceWorkers: 'block', ...extra });
  await c.route('**/*', manejar);
  await c.addInitScript(`localStorage.setItem('sb-ulclegdqtromavbzoimw-auth-token', ${JSON.stringify(JSON.stringify(SES))}); localStorage.setItem('sb-conectado','1');` + (cual === 'movil' ? "if(!localStorage.getItem('vistaMovil'))localStorage.setItem('vistaMovil','avanzada');" : '') + (init || ''));
  const p = await c.newPage();
  p.on('pageerror', (e) => errores.push(`${cual}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load|net::/.test(m.text())) errores.push(`${cual} consola: ${m.text()}`); });
  if (extra.hora) await p.clock.install({ time: extra.hora });
  await p.goto(`http://localhost:4173/${cual === 'movil' ? 'movil' : 'index'}.html`);
  await p.waitForSelector(cual === 'movil' ? '.cab' : '.columna-hoy');
  await p.waitForTimeout(900);
  return p;
}
let mal = 0;
const ver = (n, ok, d = '') => { if (!ok) mal++; console.log(`${ok ? 'ok  ' : 'MAL '} ${n}${ok ? '' : ` → ${typeof d === 'string' ? d : JSON.stringify(d)}`}`); };
const sembrar = (tabla, xs) => xs.forEach((x) => poner({ user_id: 'U1', tabla, id: x.id, datos: x, actualizada: x.actualizada }));
const dato = (id, tabla = 'tareas') => srv.filas.get(`${tabla}:${id}`)?.datos;
const iso = (n = 0) => { const d = new Date(Date.now() + n * 864e5); return d.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }); };
function semilla() {
  const a = Date.now() - 2 * 864e5, base = { creada: a, actualizada: a, completada: null, notas: '' };
  const T = (id, titulo, x) => ({ ...base, id, titulo, estado: 'activa', padreId: 'sueltas', ...x });
  sembrar('tareas', [
    T('sueltas', 'Tareas sueltas', { padreId: null, objetivo: true, sistema: true, creada: 0 }),
    T('hogar', 'Cuidado del Hogar', { padreId: null, objetivo: true, ambito: true, color: '#6b9bff', resultado: 'Casa en orden' }),
    T('alim', 'Alimentación', { padreId: 'hogar', objetivo: true }),
    T('eco', '4. Economía', { padreId: null, objetivo: true, ambito: true, color: '#ff8a80' }),
    T('viaje', 'Viaje al sur', { padreId: null, objetivo: true }),
    T('v1', 'Reservar pasajes', { padreId: 'viaje' }), T('v2', 'Comprar mochila', { padreId: 'viaje', estado: 'completada', completada: a }),
    T('t1', 'Pagar la cuota del club', { padreId: 'eco', compromiso: iso(), hora: '23:00', horaFin: '23:30', ordenHoy: 0 }),
    T('t2', 'Pedir turno para la revisión completa de la bicicleta antes del paseo de fin de año', { padreId: 'alim', compromiso: iso(), hora: '23:40', hasta: iso(3), notas: 'Llevar la cédula\nhttps://ejemplo.com', limite: 60, ordenHoy: 1 }),
    T('t3', 'Comprar pilas', { padreId: 'alim', compromiso: iso(), notas: 'secreto pilas', ordenHoy: 2 }),
    T('t4', 'Ordenar papeles', { padreId: 'eco', hasta: iso(20) }), T('t5', 'Suelta de prueba', {}),
    T('r1', 'Ejercicio', { padreId: 'hogar', estado: 'rutina', hora: '23:50', horaFin: '23:58', regla: { frecuencia: 'diaria', clase: 'tilde', desde: iso(-5) }, ordenHoy: 3 }),
    T('i1', 'Idea suelta', { padreId: null, estado: 'sin_clasificar' }), T('i2', 'Regar plantas', { padreId: null, estado: 'sin_clasificar' }),
    T('viejo', 'Cosa vieja', { estado: 'descartada', actualizada: Date.now() - 50 * 864e5, padreId: 'alim' }),
    T('vieja2', 'Lavar auto', { estado: 'descartada', padreId: null, actualizada: a + 500 }), T('frec', 'Lavar auto', { estado: 'frecuente', usos: 0, creada: a }),
  ]);
  const h = Date.now();
  sembrar('sesiones', [{ id: 's1', tareaId: 't3', inicio: h - 40 * 60000, fin: h - 20 * 60000, hecho: 'secreto sesión', proximo: '', actualizada: a }]);
  sembrar('imagenes', [{ id: 'im1', tareaId: 't3', nombre: 'secreto.png', creada: a, actualizada: a, driveId: 'sb:U1/im1' }]);
  srv.archivos.set('U1/im1', 1);
}
module.exports = { chromium, srv, pagina, ver, dato, iso, semilla, errores, fin: () => { ver('sin errores en las páginas', !errores.length, errores); console.log(mal ? `FALLARON ${mal}` : 'TODO BIEN'); } };
