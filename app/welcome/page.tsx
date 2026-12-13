import { redirect } from "next/navigation";

/** Old address for the hero, which is now the front page at /. */
export default async function WelcomeAlias({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  redirect(next ? `/?next=${encodeURIComponent(next)}` : "/");
}
