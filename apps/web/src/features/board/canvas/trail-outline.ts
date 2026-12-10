// r is the distance from the point to each edge of the line.
export type OutlinePoint = { x: number; y: number; r: number };

type Vertex = readonly [number, number];

const CAP_STEPS = 8;

const SAME_POINT_DISTANCE = 1e-6;

const normalize = (x: number, y: number): { x: number; y: number } | null => {
  const length = Math.hypot(x, y);
  return length < SAME_POINT_DISTANCE ? null : { x: x / length, y: y / length };
};

const halfTurn = (centre: OutlinePoint, angle: number, steps: number): Vertex[] =>
  Array.from({ length: steps - 1 }, (_, index) => {
    const vertexAngle = angle - ((index + 1) * Math.PI) / steps;
    return [
      centre.x + centre.r * Math.cos(vertexAngle),
      centre.y + centre.r * Math.sin(vertexAngle),
    ] as const;
  });

// The points run from tail to head.
export const outlineOf = (line: readonly OutlinePoint[]): Vertex[] => {
  const points: OutlinePoint[] = [];
  for (const point of line) {
    const last = points.at(-1);
    if (last !== undefined && normalize(point.x - last.x, point.y - last.y) === null) {
      points[points.length - 1] = { ...point, r: Math.max(point.r, last.r) };
    } else {
      points.push(point);
    }
  }
  let start = 0;
  while (start + 1 < points.length && (points[start + 1]?.r ?? 0) <= 0) start += 1;
  const visiblePoints = points.slice(start);
  const head = visiblePoints.at(-1);
  if (head === undefined || head.r <= 0) return [];

  if (visiblePoints.length === 1) {
    return [
      [head.x + head.r, head.y],
      ...halfTurn(head, 0, CAP_STEPS),
      [head.x - head.r, head.y],
      ...halfTurn(head, Math.PI, CAP_STEPS),
    ];
  }

  const normals = visiblePoints.map((point, index) => {
    const before = visiblePoints[index - 1];
    const after = visiblePoints[index + 1];
    const incoming =
      before === undefined ? null : normalize(point.x - before.x, point.y - before.y);
    const outgoing = after === undefined ? null : normalize(after.x - point.x, after.y - point.y);
    const tangent =
      incoming !== null && outgoing !== null
        ? (normalize(incoming.x + outgoing.x, incoming.y + outgoing.y) ?? incoming)
        : (incoming ?? outgoing);
    return tangent === null ? { x: 0, y: 1 } : { x: -tangent.y, y: tangent.x };
  });

  const side = (sign: 1 | -1): Vertex[] =>
    visiblePoints.map((point, index) => {
      const normal = normals[index] ?? { x: 0, y: 1 };
      return [point.x + sign * normal.x * point.r, point.y + sign * normal.y * point.r] as const;
    });

  const tail = visiblePoints[0] ?? head;
  const headNormal = normals.at(-1) ?? { x: 0, y: 1 };
  const tailNormal = normals[0] ?? { x: 0, y: 1 };
  return [
    ...side(1),
    ...halfTurn(head, Math.atan2(headNormal.y, headNormal.x), CAP_STEPS),
    ...side(-1).reverse(),
    ...(tail.r > 0 ? halfTurn(tail, Math.atan2(-tailNormal.y, -tailNormal.x), CAP_STEPS) : []),
  ];
};

const formatCoordinate = (value: number): string => String(Math.round(value * 100) / 100);

const formatMidpoint = (from: Vertex, to: Vertex): string =>
  `${formatCoordinate((from[0] + to[0]) / 2)} ${formatCoordinate((from[1] + to[1]) / 2)}`;

export const smoothPathOf = (outline: readonly Vertex[]): string => {
  const last = outline.at(-1);
  if (outline.length < 3 || last === undefined) return '';
  const [first] = outline;
  if (first === undefined) return '';

  let path = `M${formatMidpoint(last, first)}`;
  for (const [index, corner] of outline.entries()) {
    const next = outline[(index + 1) % outline.length] ?? first;
    path += `Q${formatCoordinate(corner[0])} ${formatCoordinate(corner[1])} ${formatMidpoint(corner, next)}`;
  }
  return `${path}Z`;
};
