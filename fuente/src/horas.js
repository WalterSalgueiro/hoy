// Campos de hora compartidos por la compu y el celular (clase .campo-hora).
// ---------- Campos de hora (se escriben con el teclado, sin selector) ----------
// Se tipean los dígitos: "1230" → 12:30. Al completar los minutos del inicio, el cursor salta a la hora de fin.
export function normHora(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (!d) return '';
  let h, m;
  if (d.length <= 2) { h = d; m = '00'; }
  else if (d.length === 3) { h = d.slice(0, 1); m = d.slice(1); }
  else { h = d.slice(0, 2); m = d.slice(2, 4); }
  if (Number(h) > 23 || Number(m) > 59) return '';
  return `${h.padStart(2, '0')}:${m}`;
}
const siguienteHora = (input) => {
  const caja = input.closest('form, .selector-desde, [role="dialog"], .horas-entrada, .sd-horas') || document;
  const todos = [...caja.querySelectorAll('.campo-hora')];
  return todos[todos.indexOf(input) + 1] || null;
};
document.addEventListener('keydown', (e) => {
  const input = e.target;
  if (!input.matches?.('.campo-hora')) return;
  if (e.key === 'Backspace' && input.value.endsWith(':') && input.selectionStart === input.value.length) {
    e.preventDefault();
    input.value = input.value.slice(0, -2);
  }
  if (e.key === 'Enter') input.value = normHora(input.value);
}, true);
document.addEventListener('input', (e) => {
  const input = e.target;
  if (!input.matches?.('.campo-hora')) return;
  let d = input.value.replace(/\D/g, '');
  if (d.length === 1 && Number(d) > 2) d = `0${d}`; // "9" es 09
  if (d.length === 3 && Number(d[2]) > 5) d = `${d.slice(0, 2)}0${d[2]}`; // "125" queda en 12:05
  d = d.slice(0, 4);
  input.value = d.length >= 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
  if (d.length === 4) {
    if (!normHora(d)) { input.classList.add('invalida'); return; }
    input.classList.remove('invalida');
    const sig = siguienteHora(input);
    if (sig) { sig.focus(); sig.select?.(); }
  } else input.classList.remove('invalida');
}, true);
// Al entrar a un campo con hora, queda seleccionada para escribir encima.
let horaRecienEnfocada = null;
document.addEventListener('focusin', (e) => { if (e.target.matches?.('.campo-hora')) { horaRecienEnfocada = e.target; e.target.select(); } });
document.addEventListener('mouseup', (e) => { if (e.target === horaRecienEnfocada) { e.preventDefault(); e.target.select(); } horaRecienEnfocada = null; });
// Antes de que se use el valor (cambio o envío), queda en formato HH:MM o vacío.
document.addEventListener('change', (e) => { if (e.target.matches?.('.campo-hora')) e.target.value = normHora(e.target.value); }, true);
document.addEventListener('submit', (e) => { e.target.querySelectorAll?.('.campo-hora').forEach((i) => { i.value = normHora(i.value); }); }, true);

