// Gesto "atrás" del celular: cierra lo último que se abrió, de a una cosa por vez, y en Hoy avisa antes de salir.
//
// capas(): lo que está abierto, de abajo hacia arriba; cada una es la función que la cierra.
// El historial acompaña a lo abierto: una entrada para Hoy y una por cada capa ({ capas: n }). Se ajusta solo cuando cambia
// la pantalla, así que abrir o cerrar algo no necesita saber de esto.
// El navegador saltea las entradas agregadas sin que se haya tocado la pantalla: por eso la de Hoy se pone con el primer toque.
export function manejarAtras(capas, avisarSalida) {
  const nivel = () => history.state?.capas || 0;
  let volviendo = false; // se pidió retroceder para emparejar: ese "popstate" no es del usuario

  const ajustar = () => {
    if (volviendo) return;
    const n = capas().length, van = nivel();
    if (!n && !van) return; // recién abierta o por salir: espera un toque
    for (let i = van + 1; i <= n + 1; i++) history.pushState({ capas: i }, '');
    if (van > n + 1) { volviendo = true; history.go(n + 1 - van); }
  };

  addEventListener('popstate', () => {
    if (volviendo) { volviendo = false; return ajustar(); }
    const abiertas = capas();
    if (!abiertas.length) { if (!nivel()) avisarSalida(); return; }
    if (nivel() <= abiertas.length) abiertas.at(-1)();
    ajustar();
  });
  const alTocar = () => { if (!volviendo && !nivel()) history.pushState({ capas: 1 }, ''); };
  for (const ev of ['pointerup', 'click', 'keydown']) addEventListener(ev, alTocar, true);
  new MutationObserver(ajustar).observe(document.body, { childList: true, subtree: true });
  ajustar();
}
