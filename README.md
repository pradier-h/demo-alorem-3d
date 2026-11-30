# Démo vue 3D Alorem · distributeur P5000 LH

Visionneuse 3D produit (three.js) pour une fiche e-commerce : rendu studio, points clés, visite guidée, pistolet décrochable avec flexible physique et afficheur qui compte, configurateur, cotes, réalité augmentée.

Démo client, pas un livrable : les textes, prix et options sont indicatifs (voir « Contenus inventés »).

## Lancer

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # dossier dist/ statique, hébergeable n'importe où
```

| Page | Rôle |
|---|---|
| `index.html` | Viewer plein écran |
| `fiche-produit.html` | Maquette de fiche produit Alorem avec la 3D intégrée |
| `embed.html` | Page à mettre dans une iframe |

## Intégrer dans un site

**Composant web** (recommandé, aucun conflit CSS grâce au Shadow DOM) :

```html
<script type="module" src="https://…/alorem-viewer.js"></script>
<alorem-viewer config="https://…/config/p5000lh-3p.json" poster="https://…/img/poster.webp"></alorem-viewer>
```

Le script de départ pèse environ 6 Ko gzip. three.js (environ 190 Ko gzip) et le modèle (environ 760 Ko) ne se chargent que lorsque le viewer arrive à l'écran (`loading="eager"` pour charger tout de suite).

**Iframe** (WordPress, Elementor, ou tout CMS) :

```html
<iframe src="https://…/embed.html" allow="fullscreen; xr-spatial-tracking" style="width:100%;aspect-ratio:4/3;border:0"></iframe>
```

L'iframe relaie ses événements au parent par `postMessage` (`{ source: 'alorem-viewer', type, detail }`) et accepte des commandes `{ target: 'alorem-viewer', command: 'select' | 'tour' | 'configure' | 'dimensions' | 'panel', value }`. En production, filtrer l'origine des messages.

**Événements** émis par `<alorem-viewer>` : `alorem-ready`, `alorem-config` (configuration courante + récapitulatif texte), `alorem-nozzle` (pistolet décroché / raccroché), `alorem-quote` (annulable : `preventDefault()` pour gérer soi-même la demande de devis, comme dans `fiche-produit.html`).

**API** : `const app = await viewer.ready;` puis `app.select('afficheur')`, `app.startTour()`, `app.applyState({ nozzles: 2 })`, `app.toggleDims(true)`, `app.togglePanel(true)`, `app.summary()`.

**Thème** : variables CSS sur l'élément, par exemple `--av-accent`, `--av-font`, `--av-bg`.

## Contenus

Tout le contenu éditable est dans `public/config/p5000lh-3p.json` : produit, caméras, points clés (texte, caractéristiques, position 3D, vue caméra), carburants et prix, coloris, options, ordre de la visite guidée. Un nouveau produit = un nouveau JSON + un nouveau GLB.

## Préparer le modèle 3D

```bash
npm run model      # Blender (sans interface) puis compression meshopt
```

`pipeline/blender_prepare.py` part de l'export CAO (`pipeline/source/`) et produit `public/models/p5000lh-3p.glb` :

- soudure des faces CAO, lissage par angle, matériaux PBR par zone (tôle laquée, inox, bandeau, socle, joints) ;
- pistolets regroupés avec un pivot au raccord du flexible, supports de pistolet, points d'ancrage des flexibles ;
- flexibles CAO supprimés et recalculés en temps réel dans le viewer : forme de repos reprise du modèle CAO, tuyau rigide qui se dévide du pied de colonne quand on tire le pistolet ;
- habillage : écran LCD, étiquettes carburant, logo vectoriel, obturateurs, options (lecteur de badge, arrêt d'urgence) ;
- centrage sur l'emprise au sol ; un `.blend` de contrôle est écrit dans `pipeline/build/`.

Chemin de Blender modifiable via la variable `BLENDER` (par défaut Blender 5.3).

Résultat : 2,9 Mo → 760 Ko, environ 99 000 triangles, 44 appels de rendu.

## Contenus inventés pour la démo

Viennent du modèle CAO : la référence P5000LH-3P, les dimensions et les pistolets PIUSI (réf. F00603060).

Le reste est indicatif et à valider avec Alorem :

- tous les textes ;
- les prix au litre ;
- les débits ;
- les coloris ;
- les options ;
- les caractéristiques des points clés ;
- l'habillage visuel : bandeau, socle, écran, étiquettes, lecteur, arrêt d'urgence.

Une partie du vocabulaire reprend des fiches existantes du site Alorem, par exemple le mesureur 4 pistons et l'arrêt d'urgence coup de poing.

## Limites connues

- Réalité augmentée : export USDZ (iPhone) et WebXR (Android) codés et l'export testé sur ordinateur, mais pas essayé sur un vrai téléphone. Il faut un hébergement HTTPS.
- La carrosserie CAO est un volume simple (dos et côtés lisses) : un modèle plus détaillé rendrait mieux en gros plan.
