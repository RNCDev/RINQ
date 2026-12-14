/** Has this visitor entered the demo password? Always true when the gate is off (local dev). */
import { cookies } from "next/headers";
import { DEMO_COOKIE, demoCredentials, demoGateOn, demoToken, sameText } from "./demo-gate";

export async function hasDemoPass() {
  if (!demoGateOn()) return true;
  const creds = demoCredentials();
  const cookie = (await cookies()).get(DEMO_COOKIE)?.value;
  return Boolean(creds && cookie && sameText(cookie, await demoToken(creds)));
}
