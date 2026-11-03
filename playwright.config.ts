import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir:"./e2e",fullyParallel:false,workers:1,timeout:30000,expect:{timeout:10000},
  reporter:[["list"],["html",{open:"never"}]],
  use:{baseURL:"http://127.0.0.1:3100",channel:"chrome",trace:"retain-on-failure",screenshot:"only-on-failure"},
  projects:[{name:"desktop",use:{...devices["Desktop Chrome"],viewport:{width:1440,height:1000}}}],
  webServer:{command:"./run.sh exec next dev --hostname 127.0.0.1 --port 3100",url:"http://127.0.0.1:3100",reuseExistingServer:false,timeout:60000,env:{PIPKEEP_DATA_DIR:`/tmp/pipkeep-e2e-${process.pid}`,PIPKEEP_BUILD_DIR:".next-e2e",OPENAI_API_KEY:"",NEXT_TELEMETRY_DISABLED:"1"}}
});
