// web-design/08-frontend-architecture.md §3 — the feature registry.
//
// The one place the shell learns which screens exist. A feature is deletable in one `rm -r` plus
// one line here — which is the test 08 §9 item 10 actually asks ("can this be deleted with one
// rm -r?"), and the reason this file is a flat list rather than a build-time glob.
import type { Feature } from "./contract";

import { origin } from "./origin";
import { casting } from "./casting";
import { negotiation } from "./negotiation";
import { project } from "./project";
import { year } from "./year";
import { pull } from "./pull";
import { directing } from "./directing";
import { legacy } from "./legacy";

export const FEATURES: Feature[] = [
  origin,      // 03
  casting,     // 04
  negotiation, // 05
  project,     // 06 + 15
  year,        // 07
  pull,        // 07
  directing,   // 09
  legacy,      // 10
];
