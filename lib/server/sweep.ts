// At most every ten minutes per running instance, anything parked at Monid for over an hour is removed.
import { sweep } from "./monid.ts";

let last = 0;
export async function sweepNow() {
  if (Date.now() - last < 600_000) return;
  last = Date.now();
  try {
    const n = await sweep();
    if (n) console.log(`[sweep] removed ${n}`);
  } catch (e) {
    console.error("[sweep]", (e as Error).message);
  }
}
