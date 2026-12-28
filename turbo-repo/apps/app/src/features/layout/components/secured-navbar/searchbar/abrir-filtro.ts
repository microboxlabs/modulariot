// Pedir desde cualquier parte de la página que la barra de filtros abra uno de
// sus filtros, con un aviso al pie de su panel (p. ej. Histórico guía: primero
// patente, luego rango). `null` retira el pedido y cierra lo abierto por él.
const EVENTO = "miot:abrir-filtro";

/** Qué hacer en el filtro: el paso `n` de `total` y su texto. */
export type AvisoFiltro = { n: number; total: number; texto: string };

export type PedidoFiltro = { key: string; aviso?: AvisoFiltro } | null;

export function pedirAbrirFiltro(pedido: PedidoFiltro): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<PedidoFiltro>(EVENTO, { detail: pedido }));
}

export function escucharAbrirFiltro(
  cb: (pedido: PedidoFiltro) => void
): () => void {
  const h = (e: Event) => cb((e as CustomEvent<PedidoFiltro>).detail);
  window.addEventListener(EVENTO, h);
  return () => window.removeEventListener(EVENTO, h);
}
