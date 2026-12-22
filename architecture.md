# AudioNorm — Architecture

## Résumé
Application web française entièrement côté client pour sélectionner un dossier audio local, choisir une référence de nommage, prévisualiser les transformations, détecter les doublons et les lacunes dans une plage choisie, puis appliquer uniquement les renommages sûrs. Aucun fichier audio n’est envoyé à un serveur.

## Architecture technique
- Site statique sans backend, base de données, compte utilisateur ni dépendance externe.
- `index.html`, `styles.css` et `app.js` servis à l’aperçu local par Python HTTP server.
- Sélection directe de dossier via File System Access API (`showDirectoryPicker`) dans un navigateur compatible. Permission de lecture/écriture demandée par le navigateur; aucune autorisation n’est sollicitée avant le geste de l’utilisateur.
- Référence choisie dans les audios du dossier. Le format cible remplace le numéro de chapitre trouvé dans le nom de référence, en conservant préfixe, suffixe et extension.
- Analyse prudente du numéro : mot-clé Kacou/Kc/chapitre si présent; variantes Allemand/Deutsch numérotées au début prises en charge; timestamps reconnus et exclus. Les noms ambigus sont exclus des modifications.
- Détection de groupes en doublon, collisions avec n’importe quelle entrée du dossier et chapitres manquants dans l’intervalle défini par l’utilisateur.
- Application en deux phases : prévalidation des cibles, puis renommage natif `FileSystemHandle.move()` si disponible; repli par copie puis vérification de taille avant suppression de l’original. En cas d’échec du repli, conserver l’original et tenter de nettoyer les copies produites.
- Les fichiers des chapitres dupliqués ou ambigus sont signalés mais exclus de l’application; aucune suppression automatique.
- Fallback navigateur : expliquer l’absence de l’API d’écriture et permettre l’export du rapport CSV plutôt que de prétendre renommer.

## Structure
- `index.html` : interface et points d’entrée accessibles.
- `styles.css` : système visuel responsive.
- `app.js` : sélection de dossier, rendu d’aperçu, application locale et export CSV.
- `src/renaming.mjs` : parsing des chapitres, génération des noms et audit des risques.
- `tests/renaming.test.mjs` : tests automatisés des règles de renommage.
- `requirements.md` : exigences produit persistantes.
- `manus-routes.json` : manifeste de routes servi à la racine du site.

## Design
Trois directions écartées ou retenues : « atelier éditorial chaleureux » (0,07), « panneau utilitaire sombre » (0,06), « terminal rétro ludique » (0,04). Direction retenue : **atelier éditorial chaleureux**, interface de gestion de fichiers élégante et calme, fond crème, encre vert-noir, vert acide réservé aux actions sûres, orange doux pour les alertes, grands titres éditoriaux, tableaux lisibles et étapes progressives.

Principes : (1) l’utilisateur voit clairement le dossier ciblé et les opérations proposées; (2) aperçu avant toute écriture; (3) aucune suppression par défaut; (4) les alertes de doublon/collision sont visibles et explicites.

Voix : directe, claire, non technique autant que possible. Exemples : « Vérifie d’abord. Renomme ensuite. » et « Les doublons sont conservés et signalés. »

Marque : AudioNorm, atelier local de mise en ordre audio; précis, rassurant, efficace. Signature : étiquette typographique monospacée « AUDIO / NORM » et une coche/forme de fichier stylisée en CSS; vert anis sur crème.
