import type { Presentation } from './catalog'

type Point = { x: number; y: number }
type Edge = { from: Point; to: Point; kind: 'rim' | 'spoke' | 'bridge' }

// Puntos de anclaje en sentido horario. El tablero admite hasta 15 negocios
// periféricos. La versión angosta reserva dos columnas laterales y un eje central.
const landscape = [
  [43, 11], [59, 15], [75, 10], [88, 21],
  [93, 39], [89, 58], [93, 76], [78, 84],
  [61, 90], [45, 83], [29, 89], [13, 79],
  [8, 61], [12, 43], [7, 25], [25, 16],
]
const portrait = [
  [49, 7], [82, 10], [86, 24], [81, 37],
  [86, 50], [82, 63], [86, 76], [81, 90],
  [49, 93], [16, 89], [14, 75], [19, 62],
  [14, 49], [18, 36], [14, 23], [17, 9],
]

export function networkGeometry(count: number, centers: number, mobile: boolean, layout: Presentation['layout']) {
  const anchors = mobile ? portrait : landscape
  const hubs = centers < 2 ? [{ x: 50, y: 50 }]
    : mobile ? [{ x: 50, y: 40 }, { x: 50, y: 60 }]
    : [{ x: 40, y: 46 }, { x: 60, y: 54 }]
  const points = Array.from({ length: count }, (_, i) => {
    // Con dos negocios el borde y los radios forman un triángulo.
    const index = count === 2 ? [14, 3][i] : Math.round(i * anchors.length / count)
    const [x, y] = anchors[index]
    const inset = layout === 'ORBIT' && i % 2 && !mobile ? .91 : 1
    return { x: 50 + (x - 50) * inset, y: 50 + (y - 50) * inset }
  })
  const edges: Edge[] = []
  if (hubs.length === 2) edges.push({ from: hubs[0], to: hubs[1], kind: 'bridge' })
  points.forEach((point, i) => {
    const side = mobile ? point.y : point.x
    const hub = hubs.length === 2 && side > 50 ? hubs[1] : hubs[0]
    edges.push({ from: hub, to: point, kind: 'spoke' })
    if (count > 2 || (count === 2 && i === 0)) {
      edges.push({ from: point, to: points[(i + 1) % count], kind: 'rim' })
    }
  })
  return { hubs, points, edges }
}
