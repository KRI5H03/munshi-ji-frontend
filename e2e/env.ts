// Where the UI tests point. Everything must be localhost: never Neon or production.
export const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
export const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/api";
export const EMAIL = process.env.E2E_EMAIL ?? "krish@example.com";
export const FIRM = process.env.E2E_FIRM; // firm name; default: the login's default firm

function assertLocal(name: string, url: string) {
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "[::1]", "::1"].includes(host)) {
    throw new Error(`Refusing to run UI tests: ${name} must be localhost, got ${host}`);
  }
}
assertLocal("E2E_BASE_URL", BASE_URL);
assertLocal("E2E_API_URL", API_URL);

export function password(): string {
  const p = process.env.E2E_PASSWORD;
  if (!p) throw new Error("Set E2E_PASSWORD to the local password of " + EMAIL);
  return p;
}
