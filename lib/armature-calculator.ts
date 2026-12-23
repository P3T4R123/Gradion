export type RebarDiameter = 6 | 8 | 10 | 12 | 14 | 16 | 18 | 20 | 22 | 25 | 28 | 32 | 36 | 40;

export const REBAR_KG_PER_M: Record<RebarDiameter, number> = {
  6: 0.222,
  8: 0.405,
  10: 0.634,
  12: 0.911,
  14: 1.242,
  16: 1.621,
  18: 2.052,
  20: 2.536,
  22: 3.066,
  25: 3.958,
  28: 4.957,
  32: 6.488,
  36: 8.207,
  40: 10.134
};

export const Q_MESH_KG_PER_PIECE = {
  Q69: 14.2,
  Q84: 18.5,
  Q92: 19.4,
  Q131: 27.4,
  Q139: 28.8,
  Q166: 34.3,
  Q188: 39.5,
  Q196: 40.6,
  Q221: 46.2,
  Q257: 53.7,
  Q283: 58.5,
  Q335: 70.2,
  Q385: 79.6,
  Q424: 88.9,
  Q503: 104.2,
  Q524: 110.8,
  Q636: 131.8,
  Q785: 162.7
} as const;

export type QMeshType = keyof typeof Q_MESH_KG_PER_PIECE;

export function roundWeight(value: number) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}
