// Función "avisos" de Supabase: el reloj de la base la llama cada minuto y manda las notificaciones.
// Con GET devuelve la clave pública con la que cada celular se anota.
// Al instalarla van juntos index.ts, motor.js y, de fuente/src, avisos.js, agenda.js, eventos.js y crono.js.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { procesar } from './motor.js';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
// deno-lint-ignore no-explicit-any
const ok = ({ data, error }: { data: any; error: any }) => { if (error) throw new Error(error.message); return data; };

async function servidor() {
  const leer = async () => ok(await sb.from('avisos_servidor').select('llave_reloj,vapid').eq('id', 1).single());
  const s = await leer();
  if (s.vapid) return s;
  // Solo la primera llamada guarda las claves; si dos llegan juntas, queda un único par.
  ok(await sb.from('avisos_servidor').update({ vapid: webpush.generateVAPIDKeys() }).eq('id', 1).is('vapid', null));
  return leer();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  try {
    const s = await servidor();
    if (req.method === 'GET') return json({ clave: s.vapid.publicKey });
    if (req.headers.get('x-reloj') !== s.llave_reloj) return json({ error: 'no autorizado' }, 401);
    const db = {
      celulares: async () => ok(await sb.from('avisos_celulares').select('*')),
      tareas: async (u: string) => ok(await sb.rpc('avisos_tareas', { usuario: u })),
      // El cronómetro en marcha, con el nombre de su tarea.
      crono: async (u: string) => {
        const c = ok(await sb.from('registros').select('datos').eq('user_id', u).eq('tabla', 'crono').eq('id', 'actual').maybeSingle())?.datos;
        if (!c?.tareaId) return null;
        const t = ok(await sb.from('registros').select('titulo:datos->>titulo').eq('user_id', u).eq('tabla', 'tareas').eq('id', c.tareaId).maybeSingle());
        return { tareaId: c.tareaId, inicio: c.inicio, finHora: c.finHora, siguio: c.siguio, titulo: t?.titulo };
      },
      marcar: async (endpoint: string, clave: string) => ok(await sb.from('avisos_enviados').upsert({ endpoint, clave }, { onConflict: 'endpoint,clave', ignoreDuplicates: true }).select('clave')).length > 0,
      desmarcar: async (endpoint: string, clave: string) => ok(await sb.from('avisos_enviados').delete().eq('endpoint', endpoint).eq('clave', clave)),
      borrarCelular: async (endpoint: string) => ok(await sb.from('avisos_celulares').delete().eq('endpoint', endpoint)),
    };
    // deno-lint-ignore no-explicit-any
    const enviar = async (c: any, mensaje: unknown) => {
      const d = webpush.generateRequestDetails({ endpoint: c.endpoint, keys: c.claves }, JSON.stringify(mensaje), {
        vapidDetails: { subject: 'https://waltersalgueiro.github.io/hoy/', ...s.vapid }, TTL: 600, urgency: 'high',
      });
      const r = await fetch(d.endpoint, { method: d.method, headers: d.headers as HeadersInit, body: d.body });
      await r.body?.cancel();
      return r.status;
    };
    return json(await procesar({ db, enviar }));
  } catch (e) {
    console.error(e);
    return json({ error: 'falló el envío' }, 500);
  }
});
