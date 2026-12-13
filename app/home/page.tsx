import { redirect } from "next/navigation";

/** /home is a natural thing to type; the dashboard lives at /. */
export default function HomeAlias() {
  redirect("/");
}
