import { defineConfig, devices } from "@playwright/test";
import { firstUserSession } from "./first-user";

export default defineConfig({
  testDir: "./tests",
  forbidOnly: !!process.env["CI"],
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    // The app's single entry point: the image (default) or, for example, the Aspire web endpoint.
    baseURL:
      process.env["BASE_URL"] ??
      `http://localhost:${process.env["KONTORFISH_PORT"] ?? 8080}`,
    trace: "retain-on-failure",
  },
  // Sign-up works once per database, so it runs first. Other tests start with its session, unless they need a
  // signed-out visitor.
  projects: [
    {
      name: "first-sign-up",
      testMatch: "first-sign-up.setup.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "chromium",
      testIgnore: [
        "transactions.spec.ts",
        "upcoming-transactions.spec.ts",
        "starting-balance.spec.ts",
        "transaction-accounts.spec.ts",
        "transfers.spec.ts",
        "recurring-transactions.spec.ts",
        "payees.spec.ts",
        "preferences.spec.ts",
        "worker.spec.ts",
        "container-restart.spec.ts",
      ],
      dependencies: ["first-sign-up"],
      use: { ...devices["Desktop Chrome"], storageState: firstUserSession },
    },
    // After those above, because it changes the total that the tests of Accounts check.
    {
      name: "transactions",
      testMatch: [
        "transactions.spec.ts",
        "upcoming-transactions.spec.ts",
        "starting-balance.spec.ts",
        "transaction-accounts.spec.ts",
        "transfers.spec.ts",
        "recurring-transactions.spec.ts",
        "payees.spec.ts",
      ],
      dependencies: ["chromium"],
      use: { ...devices["Desktop Chrome"], storageState: firstUserSession },
    },
    // On its own, because the tests above share its User and expect the Preferences to be automatic.
    {
      name: "preferences",
      testMatch: "preferences.spec.ts",
      dependencies: ["transactions"],
      use: { ...devices["Desktop Chrome"], storageState: firstUserSession },
    },
    // On its own, because the container is unhealthy while its worker is stopped.
    {
      name: "worker",
      testMatch: "worker.spec.ts",
      dependencies: ["preferences"],
      use: { ...devices["Desktop Chrome"], storageState: firstUserSession },
    },
    // Last and on its own, because the app is down while its container restarts.
    {
      name: "container-restart",
      testMatch: "container-restart.spec.ts",
      dependencies: ["worker"],
      use: { ...devices["Desktop Chrome"], storageState: firstUserSession },
    },
  ],
});
