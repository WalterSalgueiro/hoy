import { cpSync, mkdirSync, rmSync } from 'node:fs';
const D='/tmp/avisos-fn'; mkdirSync(D,{recursive:true});
for (const f of ['supabase/avisos/index.ts','supabase/avisos/motor.js','src/avisos.js','src/agenda.js','src/eventos.js','src/crono.js','src/siosi.js']) cpSync('../fuente/'+f, D+'/'+f.split('/').pop());
import { writeFileSync } from 'node:fs'; writeFileSync(D+'/package.json','{"type":"module"}');
const { procesar } = await import(D+'/motor.js');
let mal=0; const ver=(n,ok,d)=>{ if(!ok) mal++; console.log(ok?'ok  ':'MAL ',n,ok?'':JSON.stringify(d)); };
const T=(x)=>({estado:'activa',padreId:null,creada:0,...x});
const tareas=[T({id:'c',titulo:'Dentista',tipo:'cita',fecha:'2026-12-23',inicio:'15:30',fin:'16:00'}),T({id:'t',titulo:'Pagar',compromiso:'2026-12-23',hora:'15:10'}),
 T({id:'r',titulo:'Leer',estado:'rutina',hora:'15:10',regla:{frecuencia:'diaria',desde:'2026-12-01'}}),T({id:'h',titulo:'Hecha',estado:'rutina',hora:'15:10',regla:{frecuencia:'diaria',desde:'2026-12-01'},registro:{'2026-12-23':'hecha'}}),
 T({id:'m',titulo:'Medianoche',tipo:'cita',fecha:'2026-12-24',inicio:'00:05'}),T({id:'x',titulo:'Descartada',estado:'descartada',compromiso:'2026-12-23',hora:'15:10'})];
let marcas=new Set(), cel=[{endpoint:'e1',user_id:'u',zona:'America/Argentina/Buenos_Aires',config:{activo:true,cita:30,tarea:10,rutina:10}}], env=[], estado=201;
let crono=null; const db={crono:async()=>crono,celulares:async()=>cel,tareas:async()=>tareas,marcar:async(e,k)=>!marcas.has(e+k)&&!!marcas.add(e+k),desmarcar:async(e,k)=>marcas.delete(e+k),borrarCelular:async()=>{cel=[]}};
const enviar=async(c,m)=>{env.push(m.titulo+' — '+m.cuerpo);return estado};
const en=async(h,d='2026-12-23')=>{env=[];await procesar({db,enviar,ahora:Date.parse(`${d}T${h}:20-03:00`)});return env};
// cronómetro: Pintar 14:00–15:00 corriendo; Pagar y Leer 15:10 (10′), Dentista 15:30 (30′)
const fh=Date.parse('2026-12-23T15:00:00-03:00'); crono={tareaId:'p',titulo:'Pintar',inicio:fh-3600e3,finHora:fh};
await en('14:59'); ver('antes de la hora de fin: nada de fin',!env.some(x=>/fin de/.test(x)),env);
await en('15:00'); ver('hora de fin en un aviso, con lo que viene',env.filter(x=>x.startsWith('Llegó la hora de fin de Pintar')&&/Dentista/.test(x)).length===1,env); ver('el previo dice con qué está',env.some(x=>/^Cita: Dentista.*Estás con Pintar/.test(x)),env);
await en('15:01'); ver('no repite el fin',!env.length,env);
await en('15:10'); ver('recuerda al empezar',env.filter(x=>/^Ahora empieza (Pagar|Leer)/.test(x)).length===2,env);
marcas.clear(); crono.siguio=true; await en('15:01'); ver('si ya eligió seguir, no',!env.some(x=>/hora de fin/.test(x)),env);
marcas.clear(); crono={tareaId:'p',titulo:'Pintar',inicio:fh-3600e3,finHora:fh+20*60000}; await en('15:00'); ver('termina antes que Dentista: aviso común',env.some(x=>/^Cita: Dentista/.test(x)&&!/Estás/.test(x))&&env.some(x=>/^Tarea: Pagar.*Estás con/.test(x)),env);
marcas.clear(); crono={tareaId:'p',titulo:'Pintar',inicio:fh-4*3600e3,finHora:fh}; await en('15:00'); ver('olvidado hace más de 3 h: no',!env.some(x=>/fin de|Estás/.test(x)),env);
marcas.clear(); const cr=db.crono; db.crono=async()=>{throw new Error('x')}; await en('15:00'); ver('si falla el cronómetro, avisa igual',env.length===3,env); db.crono=cr; crono=null; marcas.clear();
ver('nada antes',!(await en('14:58')).length,env);
ver('cita 30 antes',(await en('15:00')).sort()[0]==='Cita: Dentista — Empieza en 30′ · 15:30–16:00'&&env.length===3,env); 
ver('no repite',!(await en('15:01')).length,env);
ver('cruza medianoche',(await en('23:40')).join()==='Cita: Medianoche — Empieza en 25′ · 00:05',env);
marcas.clear();estado=500;await en('15:05');ver('falla: reintenta',(await en('15:06')).length===3,env);
estado=410;await en('15:07');ver('410 borra el celular',cel.length===0);
console.log(mal?'FALLÓ':'TODO BIEN');
{
  const { mensajes } = await import(D + '/motor.js');
  const cfg = { activo: true, cita: 30, tarea: 10, rutina: 10 }, Z = 'America/Argentina/Buenos_Aires', en = (h) => Date.parse(`2026-12-23T${h}:20-03:00`);
  const s = (id, orden, x = {}) => T({ id, titulo: id, compromiso: '2026-12-23', siosi: { dia: '2026-12-23', orden }, ...x });
  const de = (ts, h, c = null, k = cfg) => mensajes(ts, k, c, Z, en(h));
  const ts = [s('Formulario', 0), s('Plomero', 1)];
  ver('18:00: recuerda la Sí o sí hoy, no la segunda', de(ts, '18:00').map((m) => `${m.titulo} — ${m.cuerpo}`).join() === 'Sí o sí hoy: Formulario — Todavía está sin hacer', de(ts, '18:00'));
  ver('antes y mucho después: no', !de(ts, '17:59').length && !de(ts, '18:06').length);
  ver('hecha: recuerda la que subió', de([{ ...ts[0], estado: 'completada' }, ts[1]], '18:00')[0]?.titulo === 'Sí o sí hoy: Plomero');
  ver('avisos desactivados o con el cronómetro en ella: no', !de(ts, '18:00', null, { ...cfg, activo: false }).length && !de(ts, '18:00', { tareaId: 'Formulario', titulo: 'x', inicio: en('17:30') }).length);
  ver('marca de otro día: no', !de([s('Vieja', 0, { compromiso: '2026-12-22', siosi: { dia: '2026-12-22', orden: 0 } })], '18:00').length);
  console.log(mal ? `FALLARON ${mal}` : 'TODO BIEN');
}
