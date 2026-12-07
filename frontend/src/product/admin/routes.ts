export const routes: Record<string, string> = { users: 'usuarios', providers: 'prestadores', benefits: 'beneficios', collaborators: 'colaboradores', consumptions: 'consumos', wallets: 'billeteras', adjustments: 'ajustes', products: 'productos', 'product-categories': 'categorias-tienda', orders: 'pedidos', cancellations: 'cancelaciones', 'credit-rules': 'reglas-creditos', 'stock-adjustments': 'movimientos-stock', 'payment-operations': 'operaciones-pago' }
export function routeFor(key: string) { return routes[key] }
export function keyForRoute(route: string) { return Object.entries(routes).find(([, value]) => value === route)?.[0] }

export type InventoryResource = 'products' | 'product-categories' | 'stock-adjustments'

export function isInventoryResource(key: string): key is InventoryResource {
  return key === 'products' || key === 'product-categories' || key === 'stock-adjustments'
}
