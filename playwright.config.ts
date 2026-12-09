import { defineConfig, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
// Workers reload this config with a different PID. Keep their direct store fixture
// on the same isolated database as the web server started by the parent runner.
const dataDirectory = process.env.PIPKEEP_E2E_DATA_DIR ??= join(tmpdir(), `pipkeep-e2e-${process.pid}`);
export default defineConfig({
  testDir:"./e2e",fullyParallel:false,workers:1,timeout:30000,expect:{timeout:10000},
  reporter:[["list"],["html",{open:"never"}]],
  use:{baseURL:"http://127.0.0.1:3100",channel:"chrome",trace:"retain-on-failure",screenshot:"only-on-failure"},
  projects:[{name:"desktop",use:{...devices["Desktop Chrome"],viewport:{width:1440,height:1000}}}],
  webServer:{command:"node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3100",url:"http://127.0.0.1:3100",reuseExistingServer:false,timeout:60000,env:{PIPKEEP_STORAGE:"local",VERCEL:"",PIPKEEP_DATA_DIR:dataDirectory,PIPKEEP_BUILD_DIR:".next-e2e",ANTHROPIC_API_KEY:"",VOYAGE_API_KEY:"",NEXT_TELEMETRY_DISABLED:"1"}}
});
