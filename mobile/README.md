# LiteHubs — application mobile (employés)

Application Expo (iPhone + Android) pour le travail quotidien des employés.
L’administration reste sur litehubs.com.

- **Ma ronde** (natif) : scan NFC sur iPhone et Android (numéro de puce =
  « NFC vérifié »), QR code, GPS, signalements, **hors connexion** (gardé sur
  le téléphone, envoyé au retour du réseau).
- **Programmer une étiquette** (responsables) : associe la puce au point et y
  écrit le lien, en un seul contact — aussi sur iPhone.
- **Mon travail** : tâches, travail du jour, planning, présences, congés,
  formations, aviculture/porcs/agriculture, fiches de paie, contrats, chat,
  notifications — les pages de litehubs.com dans l’app, déjà connectées.

## Première installation (sur le PC)

```
cd C:\litehubs\mobile
npm install
npx expo install --fix
npx tsc --noEmit
npx eas login            # compte Expo « okapiapp » (le même que LiteEvent)
npx eas init             # crée le projet EAS « litehubs » → note l’ID
```

Mettre l’ID dans `EAS_PROJECT_ID` (variable d’environnement EAS ou `.env`).

## Tester sur un téléphone

Le NFC demande une vraie application (pas Expo Go) :

```
npx eas build --profile development --platform android   # APK à installer
npx eas build --profile development --platform ios       # iPhone enregistré
npx expo start --dev-client
```

## Publier

```
npx eas build --profile production --platform all
npx eas submit --platform android --profile production
npx eas submit --platform ios --profile production
```

Apple : activer la capacité **NFC Tag Reading** sur l’App ID `com.litehubs.app`
(EAS le fait en général tout seul à la première construction).

## Liens des étiquettes et QR codes → ouvrir l’app

Dans Railway (service web), ajouter :

- `APPLE_TEAM_ID` = l’identifiant d’équipe Apple (developer.apple.com → Membership)
- `ANDROID_CERT_SHA256` = l’empreinte SHA-256 du certificat
  (`npx eas credentials` → Android → Keystore, ou Play Console → Intégrité de l’app)

Sans ces variables, les liens s’ouvrent dans le navigateur (ça marche aussi,
mais pas hors connexion).

## Sécurité

L’app garde ses jetons dans le stockage sécurisé du téléphone et s’annonce
avec `X-LiteHubs-Client: app` : le serveur ne lui envoie jamais de cookies.
Les pages web s’ouvrent avec un code à usage unique (60 s) qui crée une
session séparée pour le navigateur intégré.
