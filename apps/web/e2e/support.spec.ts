import { expect, test } from "@playwright/test";
import { acceptEssentialOnly, expectNoHorizontalScroll } from "./helpers";

test.describe("support assistant (search-first, AI off)", () => {
  test("answers with verified guides and discloses that AI is not used", async ({ page }) => {
    await page.goto("/en/support");
    await acceptEssentialOnly(page);
    await expect(page.getByRole("note").filter({ hasText: "does not use AI right now" })).toBeVisible();
    await page.getByLabel(/Describe the problem/).fill("NB-AX3000 wifi slow upstairs");
    await page.getByTestId("support-send").click();
    await expect(page.getByRole("link", { name: /NB-AX3000: slow Wi-Fi/ })).toBeVisible();
    await expect(page.getByText("Your model:")).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("asks which model when ambiguous", async ({ page }) => {
    await page.goto("/en/support");
    await acceptEssentialOnly(page);
    await page.getByLabel(/Describe the problem/).fill("kestrel");
    await page.getByTestId("support-send").click();
    await expect(page.getByText("Which model do you have?")).toBeVisible();
    await page.getByTestId("clarify-option").filter({ hasText: "Kestrel Air 14" }).click();
    await expect(page.getByText("Kestrel Air 14 (Gen 3)").first()).toBeVisible();
  });

  test("Malay question gets Malay guidance", async ({ page }) => {
    await page.goto("/ms/support");
    await acceptEssentialOnly(page);
    await page.getByLabel(/Terangkan masalah/).fill("laptop sy xleh cas");
    await page.getByTestId("support-send").click();
    await expect(page.getByRole("link", { name: /Bateri laptop tidak mengecas/ })).toBeVisible();
  });

  test("talk to a person opens the human contact hub and an in-app conversation gets a reference", async ({ page }) => {
    await page.goto("/en/support");
    await acceptEssentialOnly(page);
    await page.getByLabel(/Describe the problem/).fill("router keeps rebooting every hour");
    await page.getByTestId("support-send").click();
    await expect(page.locator("ol[aria-live] li").nth(1)).toBeVisible();
    await page.getByTestId("escalate-open").click();
    const hub = page.getByTestId("chat-contact-hub");
    await expect(hub.getByTestId("contact-hub-title")).toHaveText("Talk to a person");
    // WhatsApp is first and marked as recommended; the in-app option is a separate, human channel.
    await expect(hub.getByTestId("contact-whatsapp")).toContainText("Recommended");
    await hub.getByTestId("contact-chat").click();
    await expect(hub.getByTestId("human-availability")).toHaveAttribute("data-available", "0");
    await page.getByLabel("Your name").fill("Test Customer");
    await expect(page.getByLabel("Your first message")).toHaveValue("router keeps rebooting every hour");
    await page.getByLabel(/agree that BBTech.shop/).check();
    await hub.getByTestId("human-thread-start").click();
    await expect(hub.getByTestId("human-thread-ref")).toContainText(/BBC-\d{4}-\d{6}/);
    await expect(hub.getByTestId("human-thread-log")).toContainText("router keeps rebooting every hour");
  });
});
