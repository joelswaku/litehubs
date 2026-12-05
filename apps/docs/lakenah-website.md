# Site web Lakenah (lakenah.com) — hébergé par LiteHubs

Le site de Lakenah est un **site du constructeur de sites LiteHubs**, comme congoomega.com.
Lakenah est une organisation (un espace) dans LiteHubs ; son site est servi par le même
service web `litehubs-web` sur Railway, reconnu par son nom de domaine. Aucun nouveau
serveur à créer.

## Contenu préparé

`scripts/seed-lakenah-website.ts` crée ou met à jour les pages (FR + EN) :

| Page | Adresse | Contenu |
|---|---|---|
| Accueil | `/` | Accroche, les 4 marques, Lakenah en bref, notre façon de faire, FAQ, appel à l'action |
| Lakenah (À propos) | `/notre-entreprise` | Mission, valeurs |
| Nos marques | `/activites` | LiteHubs, LiteEvent, GoBrendy (bientôt), Congo Omega — fonctions + lien vers chaque site |
| Contact | `/contact` | Formulaire de contact |
| Confidentialité | `/confidentialite` | Politique générée par LiteHubs, au nom de Lakenah LLC |

Thème « cobalt », bleu `#1E3A8A` et ambre `#F59E0B`. Tout reste modifiable ensuite dans
**Espace Lakenah › Site web** (textes, images, couleurs, logo).

## Étapes (dans l'ordre)

### 1. Créer l'espace Lakenah (une seule fois)

Depuis `C:\litehubs\apps`, avec la base de production dans `.env` (ou `railway run`) :

```
npm run create:organization -- --slug lakenah --name "Lakenah LLC" ^
  --owner-email <votre e-mail LiteHubs> --owner-name "Joel Makila" --country US
```

### 2. Remplir le site

```
npx tsx scripts/seed-lakenah-website.ts --owner-email <votre e-mail LiteHubs> ^
  --domain lakenah.com --email contact@lakenah.com
```

Les pages restent en **brouillon** : vérifiez-les dans le constructeur, puis publiez
(bouton Publier, ou relancez la commande avec `--publish`).

### 3. Ajouter le domaine sur Railway (service `litehubs-web`)

Railway › projet LiteHubs › service **litehubs-web** › Settings › Networking ›
**Custom Domain** : ajoutez `lakenah.com` puis `www.lakenah.com`.
Railway affiche pour chacun une **cible CNAME** (`xxxx.up.railway.app`) et parfois un
enregistrement **TXT** de vérification. Notez-les.

### 4. DNS chez le registrar de lakenah.com (exemple Cloudflare)

| Type | Nom | Valeur | Proxy |
|---|---|---|---|
| CNAME | `@` | cible Railway de `lakenah.com` | DNS only (gris) |
| CNAME | `www` | cible Railway de `www.lakenah.com` | DNS only (gris) |
| TXT | `_railway-verify` (si demandé) | valeur donnée par Railway | — |

- Cloudflare accepte un CNAME sur `@` (aplatissement automatique). Chez un autre
  registrar, utilisez un enregistrement **ALIAS/ANAME** pour `@`, ou redirigez `@` vers `www`.
- Laissez le proxy **gris** jusqu'à ce que Railway affiche le certificat SSL valide
  (quelques minutes à 1 h). Ensuite vous pouvez le passer en orange si vous le souhaitez.
- Supprimez tout ancien enregistrement A/AAAA/CNAME sur `@` et `www`.

### 5. Boîte e-mail de contact

Le formulaire du site envoie les messages à l'adresse `--email`. Pour `contact@lakenah.com`
sans hébergeur mail : Cloudflare › Email › **Email Routing** › créer `contact@` → votre
Gmail. Cloudflare ajoute lui-même les enregistrements MX et SPF.

### 6. Vérifier

- `https://lakenah.com` et `https://www.lakenah.com` affichent le site.
- Le formulaire de contact arrive bien dans la boîte.
- `https://lakenah.com/confidentialite` indique « Lakenah LLC ».
