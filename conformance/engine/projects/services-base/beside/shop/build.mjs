// shop's build: one line in built.txt each time it runs, so a reader can
// count how many builds a run made of this checkout.
import { appendFileSync } from "node:fs";

appendFileSync("built.txt", "built\n");
