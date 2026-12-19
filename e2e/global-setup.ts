// Logs in once through the API and saves the browser session, so tests start logged in
// (login itself is tested in login.spec.ts). Local only: env.ts refuses anything else.
import { mkdirSync, writeFileSync } from "node:fs";
import { request, SESSION_FILE, type Login } from "./api";
import { BASE_URL, EMAIL, FIRM, password } from "./env";

export default async function globalSetup() {
  const login = await request<Login>("POST", "/auth/login", { email: EMAIL, password: password() });
  const firm = FIRM ? login.businesses.find((b) => b.name === FIRM) : (login.businesses.find((b) => b.isDefault) ?? login.businesses[0]);
  if (!firm) throw new Error(`Firm ${FIRM} not found for ${EMAIL}`);
  if (firm.role !== "owner") throw new Error(`${EMAIL} must be owner of ${firm.name} (cancel is owner-only)`);
  const session = { token: login.token, userId: login.userId, businesses: login.businesses, businessId: firm.id };
  mkdirSync("e2e/.auth", { recursive: true });
  writeFileSync(
    SESSION_FILE,
    JSON.stringify({
      cookies: [],
      origins: [{ origin: new URL(BASE_URL).origin, localStorage: [{ name: "munshi-ji.session", value: JSON.stringify(session) }] }],
    }),
  );
}
