export function computeAuditVariance(expected: number, counted: number): number {
  return Math.round((counted - expected) * 1000) / 1000;
}
