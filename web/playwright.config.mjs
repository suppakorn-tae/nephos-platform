// Serves the production export on loopback for the browser smoke test.

import { defineConfig } from "@playwright/test";

const address = "127.0.0.1:4173";
const baseURL = `http://${address}`;

export default defineConfig({
  testDir: "./tests/e2e",
  use: { baseURL },
  webServer: {
    command: `pnpm exec serve out --listen tcp://${address} --no-port-switching --no-clipboard`,
    url: baseURL,
    reuseExistingServer: false,
  },
});
