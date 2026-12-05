import { getApp, getApps, initializeApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import { initializeAuth, getAuth } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { configurerApi, configurerCache, definirAppareil, jetonSessionSms, setTokenProvider } from '@nkala/noyau';
import config from './firebaseConfig';

// Même projet Firebase que le web (authentification seulement ; les données sont sur le VPS).
const app = getApps().length ? getApp() : initializeApp(config);

// getReactNativePersistence n'existe que dans le paquet React Native de Firebase (absent des types).
const getReactNativePersistence = (FirebaseAuth as any).getReactNativePersistence as (s: typeof AsyncStorage) => FirebaseAuth.Persistence;

// Sur mobile la session est conservée dans AsyncStorage ; sur le web, persistance du navigateur.
export const auth = Platform.OS === 'web'
  ? getAuth(app)
  : (() => {
      try { return initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) }); }
      catch { return getAuth(app); }
    })();

configurerApi(process.env.EXPO_PUBLIC_API_URL || 'https://api-ompangano.essaka.engineering');
// Identifiant de l'appareil pour le nombre d'écrans des formules (29 nov. 2026) : tiré au hasard une fois, gardé sur l'appareil, sans lien avec le matériel.
AsyncStorage.getItem('nkala_appareil').then(async id => {
  if (!id) { id = Array.from({ length: 24 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join(''); await AsyncStorage.setItem('nkala_appareil', id); }
  definirAppareil(id);
}).catch(() => {});

setTokenProvider(async (forceRefresh) => {
  // Session ouverte par SMS (Twilio) : jeton de l'API ; sinon jeton Firebase (Google, e-mail)
  const sms = jetonSessionSms();
  if (sms) return sms;
  try {
    await auth.authStateReady();
    return (await auth.currentUser?.getIdToken(forceRefresh)) ?? null;
  } catch {
    return null;
  }
});

// Copie locale des lectures (clans, villages, thèmes, défis, badges, classement…) pour l'usage hors-ligne.
configurerCache({
  lire: (cle) => AsyncStorage.getItem(`nkala_${cle}_${auth.currentUser?.uid || (jetonSessionSms() ? 'sms' : 'anon')}`),
  ecrire: (cle, valeur) => AsyncStorage.setItem(`nkala_${cle}_${auth.currentUser?.uid || (jetonSessionSms() ? 'sms' : 'anon')}`, valeur),
});
