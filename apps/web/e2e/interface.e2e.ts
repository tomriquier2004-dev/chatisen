import { expect, test } from "@playwright/test";
import { conversationButton, createGroup, newUser, openBrowser, register, sendMessage } from "./helpers";

/** Recherche, barre latérale réduite et non-lus dans le titre de l'onglet (design system § 5.1, § 5.2). */
test("recherche, barre réduite mémorisée et non-lus dans le titre de l'onglet", async ({ browser }) => {
  const [pageA, pageB] = await Promise.all([openBrowser(browser), openBrowser(browser)]);
  const alice = newUser("alice");
  const bob = newUser("bob");
  await register(pageA, alice);
  await register(pageB, bob);
  await createGroup(pageA, "Réseau ISEN", [bob]);
  await createGroup(pageA, "Projet DevOps", [bob]);

  // Recherche sans accents ni majuscules.
  await pageA.getByRole("searchbox").fill("reseau");
  await expect(conversationButton(pageA, "Réseau ISEN")).toBeVisible();
  await expect(conversationButton(pageA, "Projet DevOps")).toHaveCount(0);
  await pageA.getByRole("searchbox").fill("");

  // Un message reçu dans une autre conversation apparaît dans le titre de l'onglet.
  await conversationButton(pageB, "Réseau ISEN").click();
  await sendMessage(pageB, "Ping !");
  await expect(pageA).toHaveTitle("(1) ChatISEN");

  // Barre réduite : le choix survit au rechargement, la conversation reste accessible par son nom.
  await pageA.getByRole("button", { name: "Réduire la barre latérale" }).click();
  await pageA.reload();
  await expect(pageA.getByRole("button", { name: "Déployer la barre latérale" })).toBeVisible();
  await conversationButton(pageA, "Réseau ISEN").click();
  await expect(pageA).toHaveTitle("ChatISEN");
  await pageA.getByRole("button", { name: "Déployer la barre latérale" }).click();
  await expect(pageA.getByRole("searchbox")).toBeVisible();
});
