import { expect, test } from "@playwright/test";
import { createGroup, newUser, openBrowser, register, sendMessage } from "./helpers";

/**
 * Petit écran (design system § 4.1) : une seule colonne, la liste puis la conversation,
 * avec un bouton de retour. Largeur d'un téléphone courant (390 px).
 */
test("sur téléphone, la liste et la conversation s'affichent tour à tour", async ({ browser }) => {
  const bob = newUser("bob");
  await register(await openBrowser(browser), bob);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const alice = newUser("alice");
  await register(page, alice);

  // Arrivée sur l'accueil, seule à l'écran ; « Ouvrir la messagerie » affiche la liste.
  await expect(page.getByRole("button", { name: "+ Créer une conversation" })).toBeHidden();
  await page.getByRole("button", { name: "Ouvrir la messagerie" }).click();
  await createGroup(page, "Groupe mobile", [bob]);
  // La conversation ouverte occupe tout l'écran : la liste est masquée.
  await expect(page.getByRole("button", { name: "+ Créer une conversation" })).toBeHidden();
  await sendMessage(page, "Message depuis un téléphone");
  await expect(page.locator("ol li p", { hasText: "Message depuis un téléphone" })).toBeVisible();
  // Les actions d'en-tête gardent leur nom accessible malgré l'affichage en icônes.
  await expect(page.getByRole("button", { name: "Membres" })).toBeVisible();

  await page.getByRole("button", { name: "Retour aux conversations" }).click();
  await expect(page.getByRole("button", { name: "+ Créer une conversation" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Groupe mobile" })).toBeHidden();

  // Après rechargement, on arrive sur l'accueil, pas dans une conversation ; il ouvre la conversation récente.
  await page.reload();
  await expect(page.getByLabel("Votre message")).toHaveCount(0);
  await expect(page.getByRole("navigation").getByRole("button").filter({ hasText: "Groupe mobile" })).toBeHidden();
  await page.getByRole("region", { name: "Reprendre" }).getByRole("button").filter({ hasText: "Groupe mobile" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Groupe mobile" })).toBeVisible();

  // Retour à la liste, puis l'entrée « Accueil » y ramène.
  await page.getByRole("button", { name: "Retour aux conversations" }).click();
  await page.getByRole("button", { name: "Accueil", exact: true }).click();
  await expect(page.getByRole("button", { name: "Ouvrir la messagerie" })).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Créer une conversation" })).toBeHidden();
  await context.close();
});
