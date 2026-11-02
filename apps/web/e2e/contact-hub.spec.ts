import { expect, test } from "@playwright/test";
import { acceptEssentialOnly, expectNoHorizontalScroll, staffLogin } from "./helpers";

test.describe("human support contact hub", () => {
  test("channels, WhatsApp pre-filled message with router context, Shopee link, hours", async ({ page }) => {
    await page.goto("/en/contact?model=kaon-ar2140&scenario=mesh_pairing&q=second%20unit%20will%20not%20pair");
    await acceptEssentialOnly(page);
    await expect(page.getByTestId("contact-hub-title")).toHaveText("Talk to a person");
    await expect(page.getByTestId("contact-hub-context")).toContainText("Kaon AR2140");
    await expect(page.getByTestId("contact-hub-context")).toContainText("ECR KAO");
    await expect(page.getByTestId("contact-hub-context")).toContainText("Mesh pairing does not work");
    // Every configured channel is listed; WhatsApp first and recommended.
    const cards = page.locator("[data-testid^=contact-]").filter({ has: page.locator("span") });
    await expect(page.getByTestId("contact-whatsapp")).toContainText("Recommended");
    await expect(page.getByTestId("contact-chat")).toBeVisible();
    await expect(page.getByTestId("contact-callback")).toBeVisible();
    await expect(page.getByTestId("contact-shopee")).toHaveAttribute("href", /^https:\/\/shopee\.com\.my\//);
    await expect(page.getByTestId("contact-store")).toHaveAttribute("href", /^https:\/\/www\.bbtech\.shop\//);
    expect(await cards.count()).toBeGreaterThanOrEqual(4);
    await expectNoHorizontalScroll(page);

    await page.getByTestId("contact-whatsapp").click();
    const open = page.getByTestId("whatsapp-open");
    const href = await open.getAttribute("href");
    expect(href).toMatch(/^https:\/\/wa\.me\/601128882250\?text=/);
    const text = decodeURIComponent(href!.split("text=")[1]!);
    expect(text).toContain("Router: Kaon AR2140 (ECR KAO)");
    expect(text).toContain("Problem: Mesh pairing does not work");
    expect(text).toContain("My question: second unit will not pair");
    expect(text).not.toMatch(/@|\+?\d{9,}/); // never contact details
    await expect(page.getByTestId("whatsapp-preview")).toContainText("Hello BBTech support");
    await expect(open).toHaveAttribute("target", "_blank");
    await page.getByTestId("contact-hub-back").click();
    await expect(page.getByTestId("contact-hub")).toBeVisible();
  });

  test("Malay hub with Malay labels and pre-filled WhatsApp text", async ({ page }) => {
    await page.goto("/ms/contact?model=tp-link-ex510&scenario=mesh_weak_signal");
    await acceptEssentialOnly(page);
    await expect(page.getByTestId("contact-hub-title")).toHaveText("Bercakap dengan staf");
    await expect(page.getByTestId("contact-whatsapp")).toContainText("Disyorkan");
    await expect(page.getByTestId("contact-callback")).toContainText("Minta panggilan balik");
    await page.getByTestId("contact-whatsapp").click();
    const href = await page.getByTestId("whatsapp-open").getAttribute("href");
    const text = decodeURIComponent(href!.split("text=")[1]!);
    expect(text).toContain("Hai sokongan BBTech");
    expect(text).toContain("Penghala: TP-Link EX510 (ECR EX5)");
    expect(text).toContain("Masalah: Isyarat mesh lemah");
  });

  test("callback request is saved and handled in the admin queue", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-chrome" && info.project.name !== "android-phone", "once per form factor");
    const run = Date.now().toString(36);
    await page.goto("/en/contact?model=huawei-lg-8245-x6&scenario=mesh_node_offline");
    await acceptEssentialOnly(page);
    await page.getByTestId("contact-callback").click();
    await page.getByLabel("Your name").fill(`Callback Tester ${run}`);
    await page.getByLabel("Phone number").fill("012-345 6789");
    await page.getByLabel("Preferred time").selectOption("evening");
    await page.getByLabel(/Short description/).fill(`Second unit shows offline since yesterday ${run}. My wifi password is hunter2`);
    await page.getByLabel(/agree that BBTech.shop may call/).check();
    await page.getByTestId("callback-submit").click();
    const success = page.getByTestId("callback-success");
    await expect(success).toContainText(/CB-\d{4}-\d{6}/);
    await expect(success).toContainText("A representative will contact you soon.");
    // No specific response time is promised because none is configured.
    await expect(success).not.toContainText("Expected response time");
    const reference = (await success.innerText()).match(/CB-\d{4}-\d{6}/)![0];

    if (info.project.name !== "desktop-chrome") return;
    await staffLogin(page, "admin@bbcare.test");
    await page.goto("/admin/callbacks");
    const row = page.getByTestId("callback-row").filter({ hasText: reference });
    await expect(row).toContainText("Huawei LG-8245-X6");
    await expect(row).toContainText("mesh node offline");
    await expect(row).toContainText("Evening");
    await row.getByRole("link", { name: reference }).click();
    await expect(page.getByTestId("callback-detail")).toContainText(`Second unit shows offline since yesterday ${run}`);
    await expect(page.getByTestId("callback-detail")).not.toContainText("hunter2");
    // Contact details are hidden until revealed, and the reveal is logged.
    await expect(page.getByText(`Callback Tester ${run}`)).toHaveCount(0);
    await page.getByTestId("callback-reveal").click();
    await expect(page.getByTestId("callback-contact")).toContainText(`Callback Tester ${run}`);
    await expect(page.getByTestId("callback-contact")).toContainText("0123456789");
    await expect(page.getByText("contact revealed by")).toBeVisible();
    // Assign, note, resolve.
    await page.getByLabel("Assign to me").check();
    await page.getByLabel("Internal note").fill("Called, left a voicemail.");
    await page.getByTestId("callback-save").click();
    await expect(page.getByText("assigned by")).toBeVisible();
    await expect(page.getByText("Called, left a voicemail.")).toBeVisible();
    await page.getByLabel("Status").selectOption("resolved");
    await page.getByTestId("callback-save").click();
    await expect(page.getByTestId("callback-detail").getByText("resolved")).toBeVisible();
    await page.goto("/admin/audit");
    await expect(page.getByText("callbacks.contact_revealed").first()).toBeVisible();
  });

  test("in-app human conversation: customer starts it, staff reply appears in the thread, history persists", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop-chrome", "once");
    const run = Date.now().toString(36);
    await page.goto("/en/contact?model=tp-link-ex230v&scenario=mesh_drops");
    await acceptEssentialOnly(page);
    await page.getByTestId("contact-chat").click();
    await expect(page.getByTestId("human-availability")).toContainText("No representative is online right now");
    await page.getByLabel("Your name").fill("Thread Tester");
    await expect(page.getByLabel("What do you need help with?")).toHaveValue("Mesh connection keeps dropping");
    await page.getByLabel("Your first message").fill(`Drops every evening around 9pm ${run}`);
    await page.getByLabel(/agree that BBTech.shop may use this conversation/).check();
    await page.getByTestId("human-thread-start").click();
    await expect(page.getByTestId("human-thread-started")).toBeVisible();
    const reference = (await page.getByTestId("human-thread-ref").innerText()).trim();
    await expect(page.getByTestId("human-thread-log")).toContainText(`Drops every evening around 9pm ${run}`);
    await page.getByTestId("human-thread-input").fill("Also the light turns orange");
    await page.getByTestId("human-thread-send").click();
    await expect(page.getByTestId("human-thread-log")).toContainText("Also the light turns orange");

    // Staff see it in the human support queue and reply from the case page.
    const staff = await context.browser()!.newContext();
    const admin = await staff.newPage();
    await staffLogin(admin, "agent@bbcare.test");
    await admin.goto("/admin/callbacks");
    const row = admin.getByTestId("inapp-row").filter({ hasText: reference });
    await expect(row).toContainText("TP-Link EX230V");
    await row.getByRole("link", { name: reference }).click();
    await expect(admin.getByTestId("case-inapp-badge")).toBeVisible();
    await expect(admin.getByText(`Drops every evening around 9pm ${run}`, { exact: true })).toBeVisible();
    await admin.getByLabel("Assign to me").check();
    await admin.getByRole("button", { name: "Save", exact: true }).click();
    await expect(admin.getByText("assigned by")).toBeVisible();
    await admin.locator("textarea[name=reply]").fill("Hello, this is BBTech. Please tell me the model of your second unit.");
    await admin.getByRole("button", { name: "Send to customer" }).click();
    await expect(admin.getByText("Current: Hello, this is BBTech.")).toBeVisible();
    await staff.close();

    // The customer sees the human reply in the same thread, and the thread is still there after a reload.
    await expect(page.getByTestId("human-thread-log")).toContainText("Hello, this is BBTech.", { timeout: 30_000 });
    await page.reload();
    await acceptEssentialOnly(page);
    await page.getByTestId("contact-chat").click();
    await page.getByTestId("human-thread-resume").first().click();
    await expect(page.getByTestId("human-thread-ref")).toHaveText(reference);
    await expect(page.getByTestId("human-thread-log")).toContainText("Hello, this is BBTech.");
  });

  test("admin contact settings control what customers see; availability is a manual switch", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop-chrome", "once");
    await staffLogin(page, "admin@bbcare.test");
    await page.goto("/admin/support-settings");
    // Hide Shopee, set hours, add one official channel, mark a representative available.
    await page.getByLabel("Show Shopee support").uncheck();
    await page.getByLabel("Support hours (English)").fill("Monday to Saturday, 10am to 7pm");
    await page.getByLabel("Channel 1 label English").fill("Facebook page");
    await page.getByLabel("Channel 1 label Malay").fill("Halaman Facebook");
    await page.getByLabel("Channel 1 value").fill("https://www.facebook.com/example-bbtech");
    await page.getByTestId("setting-human-available").check();
    await page.getByTestId("contact-settings-save").click();
    await expect(page.getByRole("status")).toContainText("Saved.");

    const customer = await context.browser()!.newContext();
    const cp = await customer.newPage();
    await cp.goto("/en/contact");
    await acceptEssentialOnly(cp);
    await expect(cp.getByTestId("contact-shopee")).toHaveCount(0);
    await expect(cp.getByTestId("contact-hours")).toContainText("Monday to Saturday, 10am to 7pm");
    await expect(cp.getByTestId("contact-other-channels").getByRole("link", { name: "Facebook page" })).toHaveAttribute("href", "https://www.facebook.com/example-bbtech");
    await expect(cp.getByTestId("contact-chat-status")).toHaveAttribute("data-available", "1");
    await cp.goto("/ms/contact");
    await expect(cp.getByTestId("contact-other-channels").getByRole("link", { name: "Halaman Facebook" })).toBeVisible();

    // Switch availability off from the queue page; the customer immediately sees "not available".
    await page.goto("/admin/callbacks");
    await page.getByTestId("availability-toggle").click();
    await expect(page.getByTestId("availability-state")).toContainText("not available");
    await cp.goto("/en/contact");
    await expect(cp.getByTestId("contact-chat-status")).toHaveAttribute("data-available", "0");
    await customer.close();

    // Restore the defaults for the other tests.
    await page.goto("/admin/support-settings");
    await page.getByLabel("Show Shopee support").check();
    await page.getByLabel("Support hours (English)").fill("");
    await page.getByLabel("Channel 1 label English").fill("");
    await page.getByLabel("Channel 1 value").fill("");
    await page.getByTestId("contact-settings-save").click();
    await expect(page.getByRole("status")).toContainText("Saved.");
  });

  test("unauthorised roles cannot open contact settings; callbacks API rejects missing consent and cross-site posts", async ({ page, request }, info) => {
    test.skip(info.project.name !== "desktop-chrome", "once");
    const res = await request.post("/api/public/callbacks", { data: { locale: "en", name: "X", phone: "0123456789", preferredTime: "anytime", consent: false } });
    expect(res.status()).toBe(400);
    const cross = await request.post("/api/public/callbacks", { headers: { origin: "https://evil.example" }, data: { locale: "en", name: "X", phone: "0123456789", preferredTime: "anytime", consent: true } });
    expect(cross.status()).toBe(403);
    await staffLogin(page, "analyst@bbcare.test");
    await page.goto("/admin/support-settings");
    await expect(page).toHaveURL(/denied=1/);
    await page.goto("/admin/callbacks");
    await expect(page).toHaveURL(/denied=1/);
  });
});
