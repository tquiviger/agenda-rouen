import { describe, expect, it } from "vitest";
import { detectFree } from "./free";

// Labels read live on 2026-12-07 from OpenAgenda `conditions` and JDS "Tarifs", unless marked otherwise.
describe("detectFree", () => {
  it.each([
    "Gratuit",
    "gratuit sur inscription",
    "Gratuit, sur inscription",
    "Gratuit, sur réservation",
    "Gratuit, sans inscription dans la limite des places disponibles",
    "Gratuit, inscription le jour même au Refuge Givré",
    "Entrée libre",
    "entrée libre, gratuite.",
    "Entrée gratuite, en extérieur",
    "Entrée libre et gratuite aux horaires d'ouverture de l'Espace Marc-Sangnier",
    "Aître Saint-Maclou - du 27 novembre 2026 au 12 janvier 2027 - Accès libre et gratuit",
    "Tarif : GRATUIT\nDurée : 45 mns",
    "Gratuit - Tout public – Sur réservation (galerie TELMAH) - 4 créneaux de concert : 17h, 18h, 19h et 20h",
    "Deux sessions : à 14h30 (dès 3 ans) et à 16h00 (petite enfance de 0 à 3 ans) - Durée : 25 à 30 min - Gratuit - Public familial - Sur réservation",
    "Gratuit, plateau",
    // Not seen live.
    "Gratuit pour tous",
    "Gratuit pour toute la famille",
    "Entrée libre, parking payant",
    "Gratuit. Catalogue en vente 15 €",
    "Entrée non payante",
    "Gratuit sur inscription uniquement",
    "Entrée libre du mardi au dimanche",
    "Gratuit - à partir de 6 ans",
    "Accès libre - dès 3 ans",
  ])("free: %j", (label) => {
    expect(detectFree(label)).toBe(true);
  });

  it.each([
    "Payant",
    "5€",
    "10 euros",
    "10/12 euros",
    "De 7€ à 38€",
    "A partir de 16,50 €",
    "Tarif jaune : 3€ - 6€",
    "Réservation obligatoire ; Tarif plein (5€), tarif réduit (2,50€)",
    "Pour les 3-5 ans, 4€30 par fabricant, inscription obligatoire",
    "15h | Durée : 1h | Tarif : 7.50€ – Gratuit moins de 12 ans",
    "Gratuit pour les adhérents de la Maison Pour Tous (avec un.e invité.e par adhérent.es et par séance)\n2€ pour les non adhérents",
    // Not seen live: a price next to an unrelated word is still about entry.
    "Gratuit le matin, 5 € l'après-midi",
    "Entrée 8 €, parking gratuit",
  ])("not free: %j", (label) => {
    expect(detectFree(label)).toBe(false);
  });

  it.each([
    "",
    "NC",
    "Sur inscription",
    "Sur réservation",
    "Tarif au chapeau",
    "prix libre",
    "Début à 15h30 (durée 30 minutes)",
    // Not seen live: free for some only, with no price given.
    "Gratuit pour les moins de 12 ans",
    "Gratuit pour les adhérents",
    "Entrée libre le premier dimanche du mois",
    "Gratuit (moins de 12 ans)",
    "Entrée libre (enfants)",
    "Gratuit - réservé aux adhérents",
    "Moins de 12 ans : gratuit",
    "Enfants : gratuit",
    "Gratuit le dimanche",
    "Gratuit sous conditions",
  ])("unknown: %j", (label) => {
    expect(detectFree(label)).toBeNull();
  });
});
