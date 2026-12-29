import { setDefaultTimeout } from "bun:test";

// Live-catalog acceptance, release-build, and CLI subprocess tests parse and validate
// the full registry corpus (6,400+ JSONC records and growing; some tests invoke the
// CLI or build-release multiple times). Give every test 120s headroom locally and in CI.
setDefaultTimeout(120_000);
