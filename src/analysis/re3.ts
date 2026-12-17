// Corrected RE3 (2026) gross metabolic power per kg. Speed is in m/s
// and grade is signed rise/run, e.g. 0.10 for a 10% climb.
export function re3WattsPerKg(speed: number, grade: number) {
  const factor = 1 - 1.133 ** (1 - 1.056 ** (100 * grade + 43))
  return 4.43 + 1.51 * speed + 0.37 * speed ** 2 + 30.43 * speed * grade * factor
}
