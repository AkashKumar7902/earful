// The finished interface replaces this. Until then the bare data page answers here too, query and all
// (the iPhone Shortcut opens /?shared=<id>).
import { redirect } from "next/navigation";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const q = new URLSearchParams(await searchParams).toString();
  redirect("/lab" + (q ? "?" + q : ""));
}
