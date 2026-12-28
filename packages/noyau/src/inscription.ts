import { api } from './api';
import { enregistrerElement, nouvelId } from './contenu';
import type { ClanRegistry, TribeName, UserProfile, VillageRegistry } from './types';
import { estMineur, VERSION_ACCORD_PARENTAL } from './accordVoix';
import { VERSION_ACCORDS, type ParentSignataire } from './accords';

/** Réponse valide quand on ignore un clan, une tribu de parent ou un village (ex. un seul parent myènè). Identique au site web. */
export const JE_NE_SAIS_PAS = 'Je ne sais pas';

/** Mêmes noms de tribus que le web (clans.tribe et profil.tribe). */
export const TRIBUS: TribeName[] = ['Orungu', 'Mpongwè', 'Galoa', 'Nkomi', 'Enenga', 'Adyumba'];

/** Version des conditions acceptées (identique à TermsConsentModal.tsx). */
export const VERSION_CONDITIONS = '2.2-apdpvp-2026-12-23';

/** Inscription (23 déc. 2026) : plus aucune question sur l'ethnie, les clans ou le village (demandés au premier cours, accords.ts). */
export interface FormInscription {
  nomComplet: string;
  contact: string;
  dateNaissance: string; // AAAA-MM-JJ
  conditions: boolean;
  /** Entraînement de l'IA avec les contributions écrites : obligatoire pour créer un compte. */
  ia: boolean;
  /** Voix et image : demandées au premier enregistrement (accords.ts, FormAccordVoix). Absentes : les accords déjà donnés ne changent pas. */
  voix?: boolean;
  image?: boolean;
  /** Nom écrit par la personne ou, pour un mineur, par son parent. */
  signature: string;
  /** Mineur : parent ou représentant légal, et son accord pour tout le compte. */
  parent?: ParentSignataire;
  accordCompte?: boolean;
}

const dateValide = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

/** Date de naissance absente, incomplète, future ou impossible (null = valide). */
export const erreurNaissance = (d: string, maintenant = Date.now()): string | null =>
  (!dateValide(d) || Date.parse(d) > maintenant || Date.parse(d) < Date.parse('1900-01-01') ? 'Écris la date de naissance complète : jour, mois et année (JJ/MM/AAAA).' : null);

/** Premier message d'erreur (null = valide). Même règle dans l'app et sur le serveur. */
export function validerInscription(f: FormInscription, maintenant = Date.now()): string | null {
  if (!f.nomComplet.trim()) return 'Le nom complet est obligatoire.';
  if (!f.contact.trim()) return 'Un contact (téléphone, WhatsApp ou e-mail) est obligatoire.';
  const naissance = erreurNaissance(f.dateNaissance, maintenant);
  if (naissance) return naissance;
  if ([f.nomComplet, f.contact, f.signature, f.parent?.nom ?? '', f.parent?.lien ?? '', f.parent?.contact ?? ''].some(x => x.length > 200)) return 'Réponse trop longue (200 caractères au plus).';
  if (estMineur(f.dateNaissance, maintenant)) {
    if (!f.parent?.nom.trim() || !f.parent.lien.trim() || !f.parent.contact.trim()) return "Avant 18 ans, un parent ou représentant légal donne son nom, son lien avec l'enfant et son contact.";
    if (!f.accordCompte) return "Avant 18 ans, l'accord du parent est nécessaire pour créer le compte.";
  }
  if (!f.conditions) return "Les conditions d'utilisation doivent être acceptées pour créer un compte.";
  if (!f.ia) return "L'accord pour l'intelligence artificielle est nécessaire pour créer un compte. Sans lui, Nkala reste utilisable comme invité.";
  if (f.signature.trim().length < 2) return 'Écris le nom du signataire pour signer.';
  return null;
}

/** Profil écrit par le serveur à partir du formulaire validé (jamais par PATCH /v1/me). */
export function profilDepuisInscription(f: FormInscription, maintenant = new Date()): Partial<UserProfile> {
  const nom = f.nomComplet.trim(), le = maintenant.toISOString(), mineur = estMineur(f.dateNaissance, maintenant.getTime());
  return {
    fullName: nom, displayName: nom, contact: f.contact.trim(), birthDate: f.dateNaissance,
    registrationCompleted: true, termsAccepted: true, dataUsageAccepted: true, consentVoiceUsage: f.voix === true, consentImageUsage: f.image === true,
    partnerAssociation: 'Contributeur Individuel', electronicSignature: `Lu et approuvé - ${f.signature.trim()}`,
    legalGuardianName: mineur ? f.parent!.nom.trim() : '', legalGuardianLink: mineur ? f.parent!.lien.trim() : '', legalGuardianContact: mineur ? f.parent!.contact.trim() : '',
    accordCompteParent: mineur, parentalVoiceConsent: mineur && f.voix === true,
    ...(mineur && f.voix ? { parentalConsentAt: le, parentalConsentVersion: VERSION_ACCORD_PARENTAL } : {}),
    termsAcceptedAt: le, termsVersion: VERSION_CONDITIONS, accordsVersion: VERSION_ACCORDS,
  };
}

export const enregistrerInscription = (f: FormInscription) => api<UserProfile>('POST', '/v1/me/inscription', f);

/** Un contributeur peut AJOUTER son clan ou son village (jamais modifier : règle du serveur). */
export async function ajouterClan(nom: string, tribu: TribeName): Promise<ClanRegistry> {
  const clan: ClanRegistry = { id: nouvelId('clan'), name: nom.trim(), tribe: tribu, createdAt: new Date().toISOString() };
  await enregistrerElement('clans', clan.id, clan);
  return clan;
}

export async function ajouterVillage(nom: string, clan: string, tribu: string): Promise<VillageRegistry> {
  const village: VillageRegistry = { id: nouvelId('village'), name: nom.trim(), clan, tribe: tribu, createdAt: new Date().toISOString() };
  await enregistrerElement('villages', village.id, village);
  return village;
}
