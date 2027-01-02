// Corre las pruebas contra la app ya compilada (fuente/dist). Uso, desde la carpeta pruebas:
//   node correr.mjs                    todas
//   node correr.mjs mundo.js "hora.js cel"    solo esas
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TODAS = ['reglas.mjs', 'regla.mjs', 'estructura.mjs', 'leerdia.mjs', 'motor.mjs', 'siosi.mjs',
  'movil.js', 'ficha.js', 'cinco.js', 'listas.js', 'modulo.js', 'papelera.js', 'grupo.js', 'teclado.js', 'nueve.js',
  'hora.js cel', 'hora.js compu', 'orden.js cel', 'orden.js compu', 'sw.js', 'atras.js', 'tema.js', 'semana.js',
  'rutinas.js', 'rutinas.js compu', 'rutinas.js claro', 'dias.js', 'dias.js compu',
  'tipos.js oscuro', 'tipos.js claro', 'tipos.js compu', 'tipos.js compuclaro', 'tipos-ancha.js',
  'foco.js oscuro', 'pasos.js oscuro', 'pasos.js movil', 'mundo.js', 'mundo.js claro', 'objetivos.js', 'objetivos.js claro',
  'siosi.js simple', 'siosi.js cel claro', 'siosi.js compu', 'gestos.js simple', 'gestos.js cel', 'gestos.js compu', 'listas2.js compu', 'listas2.js cel', 'listas2.js simple'];
const lista = process.argv.length > 2 ? process.argv.slice(2) : TODAS, aqui = fileURLToPath(new URL('.', import.meta.url));
mkdirSync('/tmp/vid/m', { recursive: true }); // ahí van las capturas
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort'], { cwd: fileURLToPath(new URL('../fuente/', import.meta.url)), stdio: ['ignore', 'ignore', 'inherit'] });
for (let i = 0; i < 40; i++) { if (vite.exitCode !== null) process.exit(1); try { if ((await fetch('http://localhost:4173/')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 250)); }

const correr = (cual) => new Promise((listo) => {
  const p = spawn(process.execPath, cual.split(' '), { cwd: aqui }), corte = setTimeout(() => p.kill(), 60000);
  let sale = ''; p.stdout.on('data', (d) => { sale += d; }); p.stderr.on('data', (d) => { sale += d; });
  p.on('close', (codigo) => { clearTimeout(corte); listo({ cual, mal: codigo !== 0 || /^MAL|^ERR|Error/m.test(sale), sale }); });
});
const cola = [...lista], fallas = [];
await Promise.all([1, 2, 3, 4].map(async () => { while (cola.length) { const r = await correr(cola.shift()); console.log(`${r.mal ? 'FALLA' : 'bien '} ${r.cual}`); if (r.mal) fallas.push(r); } }));
vite.kill();
for (const f of fallas) console.log(`\n== ${f.cual}\n${f.sale.split('\n').filter((l) => !/^ok|^\s*at /.test(l)).join('\n').slice(0, 1500)}`);
console.log(fallas.length ? `\nFallaron ${fallas.length} de ${lista.length}` : `\nPasaron las ${lista.length}`);
process.exit(fallas.length ? 1 : 0);
