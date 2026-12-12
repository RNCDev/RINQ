"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_COOKIE, demoCredentials, demoToken, safeNext, sameText } from "@/lib/demo-gate";

export type EnterState = { error?: string; user?: string };

export async function enterDemo(_prev: EnterState, formData: FormData): Promise<EnterState> {
  const user = String(formData.get("user") ?? "").trim();
  const pass = String(formData.get("password") ?? "");
  const creds = demoCredentials();
  if (!creds) return { error: "The demo sign-in isn't set up on this server.", user };

  const userOk = sameText(user, creds.user);
  const passOk = sameText(pass, creds.pass);
  if (!userOk || !passOk) return { error: "That username and password don't match. Check them and try again.", user };

  (await cookies()).set(DEMO_COOKIE, await demoToken(creds), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
  });
  redirect(safeNext(formData.get("next")));
}
