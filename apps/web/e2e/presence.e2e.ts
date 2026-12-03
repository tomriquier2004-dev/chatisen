import { expect, test } from "@playwright/test";
import { createPrivate, newUser, openBrowser, openConversation, register, sendMessage } from "./helpers";

/** Frappe, présence et accusé « Vu » entre deux personnes (FR-05, FR-06). */
test("indicateur de frappe, présence en ligne et accusé « Vu »", async ({ browser }) => {
  const [pageA, pageB] = await Promise.all([openBrowser(browser), openBrowser(browser)]);
  const alice = newUser("alice");
  const bob = newUser("bob");
  await register(pageA, alice);
  await register(pageB, bob);
  await createPrivate(pageA, bob);
  await openConversation(pageB, alice.displayName);

  // Présence : chacun voit l'autre en ligne dans l'en-tête de la conversation.
  await expect(pageA.getByText("En ligne", { exact: true })).toBeVisible();
  await expect(pageB.getByText("En ligne", { exact: true })).toBeVisible();

  // Frappe : Bob voit qu'Alice écrit, puis plus rien une fois le message envoyé.
  const typing = pageB.getByText(`${alice.displayName} est en train d'écrire…`);
  await pageA.getByLabel("Votre message").fill("Tu es dispo à 14h");
  await expect(typing).toBeVisible();
  await pageA.getByLabel("Votre message").press("Enter");
  await expect(typing).toHaveCount(0);
  await expect(pageB.locator("ol li p").filter({ hasText: "Tu es dispo à 14h" })).toBeVisible();

  // « Vu » : Bob a la conversation ouverte, le message d'Alice est donc lu.
  await expect(pageA.getByText("Vu", { exact: true })).toBeVisible();
  // Un nouveau message non lu fait disparaître le « Vu » jusqu'à sa lecture.
  await pageB.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(pageA.getByText("Conversation privée")).toBeVisible();
  await sendMessage(pageA, "Tu es parti ?");
  await expect(pageA.locator("ol li p").filter({ hasText: "Tu es parti ?" })).toBeVisible();
  await expect(pageA.getByText("Vu", { exact: true })).toHaveCount(0);
});
