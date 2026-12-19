/** Each flow runs this many times with different data (E2E_REPEAT to change). */
export const REPEAT = Number(process.env.E2E_REPEAT ?? 10);
export const runs = Array.from({ length: REPEAT }, (_, i) => i);
