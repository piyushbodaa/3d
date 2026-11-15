import type { DayDefinition } from "./engine/types";

// Each Indian spider scene is its own chunk, loaded on demand when opened.
export const dayLoaders: Record<string, () => Promise<{ default: DayDefinition }>> = {
  "01-metallica": () => import("../01-metallica"),
  "02-anasuja": () => import("../02-anasuja"),
  "03-chrysilla": () => import("../03-chrysilla"),
  "04-gryffindori": () => import("../04-gryffindori"),
  "05-hersilia": () => import("../05-hersilia"),
  "06-pilipes": () => import("../06-pilipes")
};
