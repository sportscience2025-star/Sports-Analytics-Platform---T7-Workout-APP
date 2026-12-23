/**
 * Scopo: Funzioni matematiche speciali (frazione continua Beta, Lanczos logGamma, Beta incompleta) e filtro coppie finite.
 * Usato da: src/physics/pap/inferentialStats.ts.
 * Dipende da: src/physics/pap/constants.ts.
 */

import {
  BETACF_EPSILON,
  BETACF_FPMIN,
  BETACF_MAX_ITER
} from './constants';

const LANCZOS_COEFFICIENTS = [
  76.18009172947146,
  -86.50532032941677,
  24.01409824083091,
  -1.231739572450155,
  0.001208650973866179,
  -0.000005395239384953
] as const;

const LANCZOS_SHIFT = 5.5;
const LANCZOS_SQRT_2PI = 2.5066282746310005;
const LANCZOS_BASE_SERIES = 1.000000000190015;

/**
 * Frazione continua incompleta di Gauss/Lentz per il calcolo della funzione Beta.
 *
 * @param a - Parametro forma a.
 * @param b - Parametro forma b.
 * @param x - Argomento x in (0, 1).
 * @returns Valore della frazione continua.
 */
export function betaContinuedFraction(a: number, b: number, x: number): number {
  const qab = a + b;
  const qap = a + 1.0;
  const qam = a - 1.0;
  let c = 1.0;
  let d = 1.0 - (qab * x) / qap;
  if (Math.abs(d) < BETACF_FPMIN) d = BETACF_FPMIN;
  d = 1.0 / d;
  let h = d;

  for (let m = 1; m <= BETACF_MAX_ITER; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1.0 + aa * d;
    if (Math.abs(d) < BETACF_FPMIN) d = BETACF_FPMIN;
    c = 1.0 + aa / c;
    if (Math.abs(c) < BETACF_FPMIN) c = BETACF_FPMIN;
    d = 1.0 / d;
    h *= d * c;

    aa = -((a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1.0 + aa * d;
    if (Math.abs(d) < BETACF_FPMIN) d = BETACF_FPMIN;
    c = 1.0 + aa / c;
    if (Math.abs(c) < BETACF_FPMIN) c = BETACF_FPMIN;
    d = 1.0 / d;
    const del = d * c;
    h *= del;

    if (Math.abs(del - 1.0) <= BETACF_EPSILON) break;
  }
  return h;
}

/**
 * Approssimazione di Lanczos per il logaritmo naturale della funzione Gamma (lgamma).
 *
 * @param z - Argomento reale positivo.
 * @returns Valore ln(Gamma(z)).
 */
export function logGamma(z: number): number {
  const x = z;
  let tmp = x + LANCZOS_SHIFT;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = LANCZOS_BASE_SERIES;
  for (let j = 0; j < LANCZOS_COEFFICIENTS.length; j++) {
    ser += LANCZOS_COEFFICIENTS[j] / (x + 1.0 + j);
  }
  return -tmp + Math.log((LANCZOS_SQRT_2PI * ser) / x);
}

/**
 * Funzione Beta incompleta regolarizzata I_x(a, b).
 *
 * @param a - Parametro forma a.
 * @param b - Parametro forma b.
 * @param x - Argomento x in [0, 1].
 * @returns Valore cumulativo in [0, 1].
 */
export function incompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0.0) return 0.0;
  if (x >= 1.0) return 1.0;

  const logBeta = logGamma(a + b) - logGamma(a) - logGamma(b);
  const bt = Math.exp(logBeta + a * Math.log(x) + b * Math.log(1.0 - x));

  if (x < (a + 1.0) / (a + b + 2.0)) {
    return (bt * betaContinuedFraction(a, b, x)) / a;
  }
  return 1.0 - (bt * betaContinuedFraction(b, a, 1.0 - x)) / b;
}

/**
 * Estrae solo le coppie (x, y) in cui entrambi i valori sono numeri finiti.
 *
 * @param xValues - Vettore X.
 * @param yValues - Vettore Y (medesima lunghezza di X).
 * @returns Array di coppie [x, y] finite.
 */
export function filterFinitePairs(xValues: number[], yValues: number[]): Array<[number, number]> {
  if (!Array.isArray(xValues) || !Array.isArray(yValues) || xValues.length !== yValues.length) {
    return [];
  }
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < xValues.length; i++) {
    const x = xValues[i];
    const y = yValues[i];
    if (typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)) {
      pairs.push([x, y]);
    }
  }
  return pairs;
}
