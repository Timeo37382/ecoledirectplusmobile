# Déploiement — version mobile auto-hébergée

Cette version modifiée supprime la dépendance obligatoire à l'extension
EDP Unblock, pour pouvoir être utilisée sur iPhone comme sur Android, en
application installée (PWA). L'ancienne coquille Android (APK Tauri) a été
retirée : la PWA la remplace.

## Pourquoi deux modes

EcoleDirecte renvoie un cookie `GTK` sur `login.awp?gtk=1` et exige ensuite sa
valeur à la fois dans le cookie et dans l'en-tête `X-GTK`. Un navigateur
interdit à du JavaScript de relire un `Set-Cookie` en cross-origin : c'est la
seule et unique raison d'être de l'extension.

Le front choisit donc son transport à l'exécution (`src/utils/api.js`) :

| Mode | Quand | Sortie réseau |
|---|---|---|
| **direct** | ordinateur avec l'extension EDP Unblock | IP de l'utilisateur |
| **proxy** | PWA (iPhone, Android) et tout navigateur sans extension | IP du proxy |

La détection se fait sur la classe `edp-unblock` posée sur le document et sur
le message `EDP_UNBLOCK`.

**Conséquence pratique :** presque tous les utilisateurs passent par l'IP
commune du proxy. La limitation des tentatives de connexion (`api/_lib/
security.js`) protège cette IP et les comptes.

## 1. Le front

```bash
npm install
npm run build          # produit dist/
```

Servir `dist/` sur ton domaine. Le `_redirects` de `public/` gère déjà le
fallback SPA sur Netlify ; sur un autre hébergeur, rediriger toutes les routes
inconnues vers `index.html`.

## 2. Le proxy

Il doit être servi **sur le même domaine que le front**, sous `/edp-api/`.
Même origine = aucun CORS à configurer.

Trois implémentations équivalentes sont fournies, choisis selon l'hébergeur :

| Fichier | Pour |
|---|---|
| `api/proxy.js` + `vercel.json` | **Vercel** |
| `worker/edp-proxy.js` + `worker/wrangler.toml` | Cloudflare Workers |
| `server/proxy_server.js` | VPS (Node/Express) |

Dans les trois cas, la requête de login déclenche l'aller-retour GTK
**entièrement côté serveur**, en un seul appel client. Le proxy est donc sans
état — ni session, ni base, ni stockage.

### Vercel (configuré par défaut)

Rien à faire de particulier : `vercel.json` est déjà écrit. Tu importes le
dépôt, Vercel détecte Vite, construit `dist/` et déploie `api/proxy.js` comme
fonction.

Deux points que `vercel.json` règle déjà, et qui cassent sinon :

- **La région.** Par défaut Vercel exécute les fonctions à Washington (`iad1`).
  Tes requêtes vers EcoleDirecte partiraient donc des États-Unis — latence
  inutile, et une origine géographique incohérente pour un service scolaire
  français. Le fichier force `cdg1` (Paris). Une seule région est autorisée sur
  le plan gratuit, c'est suffisant.
- **Le fallback SPA.** `public/_redirects` est spécifique à Netlify et Vercel
  l'ignore : sans la règle de réécriture, un rechargement sur
  `/app/0/dashboard` renverrait un 404. `vercel.json` renvoie toute route
  inconnue vers `index.html`, en excluant les routes d'API.

Le front appelle `/edp-api/...` ; `vercel.json` réécrit vers
`/api/proxy?edpPath=...` en conservant les paramètres d'origine. Tu n'as donc
rien à changer côté front si tu migres d'hébergeur plus tard.

Le plan Hobby est réservé à un usage non commercial — ce qui est le cas ici.

### Cloudflare Workers

```bash
npm install -g wrangler
wrangler login
cd worker
# éditer wrangler.toml : remplacer TON-DOMAINE.fr
wrangler deploy
```

Le front va sur Cloudflare Pages, le worker prend la route `/edp-api/*` du même
domaine.

### VPS (Node/Express)

```bash
npm install express
node server/proxy_server.js     # écoute sur 127.0.0.1:3001
```

Puis router `/edp-api/` vers ce port depuis nginx/Caddy, sur le même domaine.

> ⚠️ Le proxy voit passer les identifiants EcoleDirecte en clair, le temps du
> relai. Aucun log n'y est monté volontairement (l'ancienne version utilisait
> `morgan`, qui journalisait les URLs de chaque utilisateur). **Ne pas ajouter
> de logger.** Préviens les gens à qui tu donnes l'accès : c'est leur compte
> scolaire qui transite par ta machine.

## 2 bis. Synchronisation des préférences (couleurs des matières)

Les couleurs choisies dans l'emploi du temps (menu « ⋯ » → *Couleurs des
matières*) sont synchronisées entre appareils par `api/prefs.js`, servi sous
`/edp-prefs`. Il lui faut une petite base Redis :

1. Vercel → ton projet → onglet **Storage** → **Create Database** →
   **Upstash for Redis** (offre gratuite) → région **Paris / eu-west** si
   proposée → **Connect** au projet.
2. Vercel ajoute seul les variables `UPSTASH_REDIS_REST_URL` et
   `UPSTASH_REDIS_REST_TOKEN` (ou `KV_REST_API_URL` / `KV_REST_API_TOKEN`,
   les deux sont acceptées).
3. Redéploie. Optionnel : une variable `PREFS_SALT` (texte aléatoire) pour
   le hachage des clés.

Sans base, l'app fonctionne quand même : les couleurs restent sur l'appareil
(« Enregistré sur cet appareil » dans le panneau).

Ce qui est stocké : `{ couleurs, date }` et, à part et chiffrés, les réglages
synchronisés, sous une clé qui est un hachage de l'identifiant du compte. Une
écriture n'est acceptée qu'après une
vérification auprès d'EcoleDirecte (lecture de la timeline avec le jeton de
session de l'utilisateur). Aucun log.

## 3. Installation côté utilisateurs

- **iPhone** : ouvrir le site dans Safari → Partager → « Sur l'écran d'accueil ».
  Safari uniquement, les autres navigateurs iOS ne savent pas installer de PWA.
- **Android** : ouvrir le site dans Chrome → « Installer l'application » (la
  pop-up d'installation le propose).

## À faire avant la mise en ligne

- Remplacer `TON-DOMAINE.fr` dans `worker/wrangler.toml` si tu pars sur
  Cloudflare. **Rien à remplacer pour
  Vercel** : la configuration ne code aucun domaine en dur.
- Les webhooks Discord dans `src/App.jsx` (`carpeConviviale`, `sardineInsolente`,
  `thonFrustre`) pointent vers des placeholders : les remplacer ou neutraliser
  les envois de feedback.
- `index.html` contient encore les métadonnées Open Graph d'`ecole-directe.plus`.
