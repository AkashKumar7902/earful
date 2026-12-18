// The bare data page, for development only: it is not part of the product and nothing links to it.
import { notFound } from "next/navigation";
import { Lab } from "./lab.tsx";

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Lab />;
}
