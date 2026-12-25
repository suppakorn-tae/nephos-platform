// Exercises G2 recovery through the exported sign-in route.
import { expect, test } from "@playwright/test";
import { authConfigFixture, loginFixture } from "../contract.ts";

function controls(page) {
  const main = page.getByRole("main");
  return {
    alert: main.getByRole("alert"),
    username: main.getByRole("textbox", { name: "Username" }),
    password: main.getByLabel("Password", { exact: true }),
    reveal: main.getByRole("button", { name: "Show password" }),
    signIn: main.getByRole("button", { name: "Sign in", exact: true }),
  };
}

for (const width of [1440, 320]) {
  for (const theme of ["light", "dark"]) {
    test(`G2 rejects both credentials cases at ${width}px in ${theme}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 700 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });

      const cluster = width === 1440 ? "West Lab" : "LongRegionalOperationsCluster";
      const ssoLabel = "Continue with the regional operations identity provider";
      let config = { ...authConfigFixture, cluster_name: cluster, sso: { enabled: true, button_label: ssoLabel } };
      const attempts = [];
      await page.route("**/api/v1/auth/config", route => route.fulfill({ json: config }));
      await page.route("**/api/v1/auth/login", route => {
        const { username } = route.request().postDataJSON();
        attempts.push(username);
        return route.fulfill({
          status: 401,
          json: { detail: username === loginFixture.input.username ? "Incorrect password" : "No such account" },
        });
      });
      await page.goto("/sign-in/");

      const { alert, username, password, reveal, signIn } = controls(page);
      const sso = page.getByRole("button", { name: ssoLabel });
      await expect(page.getByRole("heading", { name: "Sign in to Nephos" })).toBeVisible();
      await expect(page.getByText(`cluster ${cluster}`)).toBeVisible();
      await expect(alert).toHaveCount(0);
      await expect(sso).toBeVisible();
      const names = [loginFixture.input.username, "unknown-operator"];
      for (const name of names) {
        await username.fill(name);
        await expect(alert).toHaveCount(0);
        await expect(password).not.toHaveAccessibleDescription("Try again, or ask an admin to reset it.");
        await password.fill(loginFixture.input.password);
        await password.press("Enter");

        await expect(alert).toHaveText("Wrong username or password.");
        await expect(alert.locator("..")).toHaveCSS("background-color",
          theme === "dark" ? "rgb(51, 32, 31)" : "rgb(253, 237, 236)");
        await expect(password).toHaveAccessibleDescription("Try again, or ask an admin to reset it.");
        await expect(password).toHaveAttribute("aria-invalid", "true");
        await expect(username).not.toHaveAttribute("aria-invalid", "true");
        await expect(username).toHaveValue(name);
        await expect(password).toHaveValue("");
        await expect(password).toBeFocused();
        await expect(password).toHaveCSS("outline-style", "solid");
        await expect(signIn).toBeEnabled();
        await expect(page).toHaveURL(/\/sign-in\/$/);
      }

      expect(await page.locator("html").evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
      for (const control of [username, password, reveal, signIn, sso]) {
        await expect(control).toBeVisible();
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
      await page.screenshot({ path: testInfo.outputPath("g2-rejected.png"), fullPage: true });
      for (const target of [reveal, signIn, sso]) {
        await page.keyboard.press("Tab");
        await expect(target).toBeFocused();
        await expect(target).toHaveCSS("outline-style", "solid");
      }
      expect(attempts).toEqual(names);

      config = { ...config, cluster_name: "South Lab", sso: { ...config.sso, enabled: false } };
      await page.reload();
      await expect(page.getByText("cluster South Lab")).toBeVisible();
      await expect(sso).toHaveCount(0);
      await expect(alert).toHaveCount(0);
      await expect(username).toHaveValue("");
      await expect(password).toHaveValue("");
      await expect(signIn).toBeEnabled();
      expect(attempts).toEqual(names);
    });
  }
}

test("G2 restores local submit after rate limiting and unavailability", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/v1/auth/config", route => route.fulfill({ json: authConfigFixture }));
  await page.route("**/api/v1/auth/login", route => route.fulfill({ status: ++attempts === 1 ? 429 : 503 }));
  await page.goto("/sign-in/");

  const { alert, username, password, signIn } = controls(page);
  await username.fill(loginFixture.input.username);
  const messages = [
    "Too many sign-in attempts. Wait a moment and try again.",
    "Sign-in is temporarily unavailable. Try again shortly.",
  ];
  for (const [index, message] of messages.entries()) {
    await password.fill(loginFixture.input.password);
    await signIn.click();
    await expect(alert).toHaveText(message);
    await expect(signIn).toBeEnabled();
    await expect(signIn).toBeFocused();
    await expect(username).toHaveValue(loginFixture.input.username);
    await expect(password).toHaveValue("");
    await expect(password).not.toHaveAttribute("aria-invalid", "true");
    expect(attempts).toBe(index + 1);
  }
});

test("G2 focuses the first invalid field and clears its error on correction", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/v1/auth/config", route => route.fulfill({ json: authConfigFixture }));
  await page.route("**/api/v1/auth/login", route => {
    attempts++;
    return route.fulfill({
      status: 422,
      contentType: "application/problem+json",
      json: { violations: [
        { field: "/username", code: "invalid", message: "Use a local account name." },
        { field: "/password", code: "invalid", message: "Use a valid password." },
        { code: "invalid", message: "Check the local sign-in fields." },
      ] },
    });
  });
  await page.goto("/sign-in/");

  const { alert, username, password, signIn } = controls(page);
  for (let attempt = 0; attempt < 2; attempt++) {
    await signIn.click();
    await expect(username).toBeFocused();
    await expect(username).toHaveAccessibleDescription("Enter a username.");
    await expect(password).toHaveAccessibleDescription("Enter a password.");
  }
  expect(attempts).toBe(0);

  await username.fill("invalid-local-name");
  await password.fill(loginFixture.input.password);
  await signIn.click();
  await expect(alert).toHaveText("Check the local sign-in fields.");
  await expect(username).toBeFocused();
  await expect(username).toHaveAttribute("aria-invalid", "true");
  await expect(username).toHaveAccessibleDescription("Use a local account name.");
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAccessibleDescription("Use a valid password.");
  await expect(signIn).toBeEnabled();

  await username.fill(loginFixture.input.username);
  await expect(username).not.toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAccessibleDescription("Use a valid password.");
  await expect(alert).toHaveCount(0);
  expect(attempts).toBe(1);
});
