import { expect, test } from "@playwright/test";
import { conversationButton, createPrivate, login, newUser, openBrowser, register, sendMessage } from "./helpers";

/**
 * Page d'accueil (design system § 2.8) : à la connexion, aucune conversation n'est ouverte ;
 * l'accueil résume les non-lus, les conversations récentes et les contacts en ligne.
 */
test("à la connexion, l'accueil résume l'activité et mène à la messagerie", async ({ browser }) => {
  const [pageA, pageB] = await Promise.all([openBrowser(browser), openBrowser(browser)]);
  const alice = newUser("alice");
  const bob = newUser("bob");
  await register(pageA, alice);
  await register(pageB, bob);
  await expect(pageA.getByText("Bienvenue sur ChatISEN. Commencez par créer une conversation.")).toBeVisible();

  await createPrivate(pageB, alice);
  await sendMessage(pageB, "Salut Alice !");
  await sendMessage(pageB, "Tu es là ?");

  // Nouvelle connexion d'Alice : l'accueil, pas la conversation (qui n'est donc pas marquée lue).
  const fresh = await openBrowser(browser);
  await login(fresh, alice);
  await expect(fresh.getByLabel("Votre message")).toHaveCount(0);
  await expect(fresh.getByText("Vous avez 2 messages non lus dans 1 conversation.")).toBeVisible();
  const online = fresh.getByRole("region", { name: "En ligne maintenant" });
  await expect(online.getByRole("button").filter({ hasText: bob.displayName })).toBeVisible();

  // « Reprendre » ouvre la conversation ; l'entrée « Accueil » y ramène.
  await fresh.getByRole("region", { name: "Reprendre" }).getByRole("button").filter({ hasText: bob.displayName }).click();
  await expect(fresh.getByRole("heading", { level: 2, name: bob.displayName })).toBeVisible();
  await fresh.getByRole("button", { name: "Accueil", exact: true }).click();
  await expect(fresh.getByText("Vous êtes à jour : aucun message non lu.")).toBeVisible();

  // Le logo ramène aussi à l'accueil ; « Ouvrir la messagerie » ouvre la conversation la plus récente.
  await conversationButton(fresh, bob.displayName).click();
  await fresh.getByRole("button", { name: "ChatISEN, retour à l'accueil" }).click();
  await expect(fresh.getByRole("button", { name: "Ouvrir la messagerie" })).toBeVisible();
  await fresh.getByRole("button", { name: "Ouvrir la messagerie" }).click();
  await expect(fresh.getByRole("heading", { level: 2, name: bob.displayName })).toBeVisible();
});
