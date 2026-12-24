// Cambiar la query de la URL sin pedir la página al servidor. Con
// router.push/replace cada cambio vuelve a renderizar la página en el
// servidor (2 a 4 s en /geographic-view); history.replaceState es al
// instante, y Next lo integra con useSearchParams (barra de filtros y mapa
// ven el cambio en el mismo render). Solo para páginas que no leen la query
// en el servidor.

/**
 * Pone `params` como la query de la URL actual, conservando la ruta (con su
 * basePath) y el hash. No hace nada si ya es esa. Devuelve si cambió algo.
 */
export function reemplazarQuery(params: URLSearchParams): boolean {
  const qs = params.toString();
  if (qs === new URLSearchParams(window.location.search).toString())
    return false;
  const { pathname, hash } = window.location;
  // data en null: Next le copia su estado interno. Con el suyo (__NA) no
  // actualizaría useSearchParams (evita su propio bucle).
  window.history.replaceState(
    null,
    "",
    `${pathname}${qs ? `?${qs}` : ""}${hash}`
  );
  return true;
}
