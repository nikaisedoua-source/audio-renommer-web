# Exigences — AudioNorm

## But
Permettre à l’utilisateur de sélectionner un dossier local d’audios et un fichier de référence afin d’harmoniser les noms des fichiers selon le modèle de référence.

## Parcours principal
1. Sélectionner explicitement un dossier audio local.
2. Choisir un fichier audio de ce dossier comme référence.
3. Déduire le motif cible en substituant le numéro de chapitre au numéro trouvé dans la référence, en préservant le reste du nom et l’extension d’origine de chaque fichier.
4. Afficher un aperçu des noms proposés, les doublons, les collisions, les noms non interprétables et les chapitres manquants dans une plage définie.
5. Permettre à l’utilisateur de modifier la plage attendue pour l’audit.
6. Appliquer uniquement les renommages sans ambiguïté ni collision après action volontaire de l’utilisateur.
7. Afficher un résumé, avec journal ancien nom → nouveau nom.

## Règles de sécurité
- Ne jamais téléverser, lire le contenu audio pour analyse, convertir ou modifier les fichiers audio.
- Ne jamais supprimer automatiquement un doublon.
- Les chapitres en doublon et les noms ambigus restent inchangés et sont signalés.
- Ne jamais écraser un nom cible existant, même si la cible n’est pas un fichier audio.
- Avant l’application, afficher combien de fichiers seront renommés et combien seront ignorés.
- Utiliser la capacité de renommage native du navigateur si disponible. Tout repli doit vérifier la copie avant de supprimer l’original; si la vérification échoue, préserver la source.
- Si l’API d’écriture locale n’est pas disponible, expliquer la limite et proposer l’export du rapport CSV.
- Ne pas affirmer qu’un corpus est complet sans plage attendue explicite; présenter seulement les trous dans la plage choisie.

## Prise en charge et limites
- Formats audio reconnus par extension : MP3, WAV, M4A, AAC, FLAC, OGG, OPUS, WMA.
- Nommage de chapitre reconnu si un marqueur Kacou/Kc/Chapter/Chapitre/Chap ou une convention allemande numérotée en début de nom est identifiable sans ambiguïté.
- Exclure les timestamps de nommage du parsing de chapitre; mettre les cas incertains en « à vérifier ».
- Site responsive, accessible clavier, libellés visibles, état d’erreur non destructif.
- Aucun backend, compte, stockage audio distant ou base de données n’est nécessaire au parcours.
