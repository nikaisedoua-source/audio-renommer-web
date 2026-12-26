# AudioNorm

AudioNorm harmonise les noms d’un dossier audio à partir d’un exemple. Le traitement se fait localement sur le Mac ou le PC Windows.

La vue **Doublons repérés** regroupe les fichiers portant le même numéro de chapitre. Elle affiche chaque version, ses dates et la version proposée à conserver. Les groupes aux dates insuffisantes restent à vérifier. Les filtres permettent de n’afficher que les doublons, les renommages ou les alertes. La liste complète est présentée par lots de 60 fichiers pour garder l’interface réactive.

## Démarrage sur Mac

L’application installée se lance depuis le dossier **Applications**, comme les autres apps du Mac. Elle affiche les fichiers audio du dossier sélectionné, leurs dates, les doublons et les nouveaux noms proposés. Elle permet de renommer les fichiers et de déplacer les versions anciennes dans la Corbeille après confirmation.

Pour reconstruire l’application depuis les sources, lancer `npm run build:mac`. La construction demande Node.js et les outils Swift de macOS. Le résultat est `dist/AudioNorm.app` ; Node.js est inclus dans ce paquet. On peut aussi lancer `npm run serve` pour utiliser l’interface dans un navigateur à l’adresse [AudioNorm](http://127.0.0.1:4173/).

1. Cliquer sur **Sélectionner un dossier** et choisir le dossier qui contient les fichiers audio.
2. Saisir un exemple tel que `Kacou 007 - Deutsch.mp3`, ou reprendre un nom du dossier.
3. Vérifier l’aperçu trié par chapitre, puis confirmer **Appliquer les changements**.

L’exemple ci-dessus transforme `Kacou 8 - ancien.WAV` en `Kacou 008 - Deutsch.WAV`. Chaque fichier garde son numéro et son extension. Les bornes du contrôle des chapitres manquants et l’export CSV sont facultatifs.

## Doublons et dates

- Deux fichiers reconnus avec le même numéro de chapitre sont traités comme des doublons, même si leurs extensions diffèrent.
- La date de modification départage les versions. En cas d’égalité, AudioNorm utilise la date d’ajout au dossier si elle est disponible. Une égalité persistante ou une date de modification manquante demande une vérification manuelle.
- Après confirmation, les versions anciennes passent dans la Corbeille macOS. Le journal indique les fichiers déplacés, renommés et en échec.
- La date d’ajout est celle fournie par le système de fichiers. Un tiret indique une date indisponible. macOS peut actualiser cette date lors d’un renommage.

L’outil traite les fichiers MP3, WAV, M4A, AAC, FLAC, OGG, OPUS et WMA à la racine du dossier. Sur une copie statique du site, l’aperçu et l’export sont disponibles en lecture seule. Chrome et Edge peuvent également renommer les fichiers via leur accès local, tandis que les dates d’ajout et la Corbeille nécessitent le serveur local macOS.

## Tests

```sh
npm test
```

## Version Windows

Le paquet Windows utilise la même interface et le même moteur de prévisualisation. Il choisit un dossier avec la boîte de dialogue Windows, lit uniquement les fichiers audio à sa racine, utilise la date de création à la place de la date d’ajout et déplace les versions anciennes dans la Corbeille Windows après confirmation. Les renommages utilisent l’API Windows qui refuse une destination déjà présente.

Depuis les sources, `npm ci` puis `npm run build:windows` produisent un exécutable portable et un installateur dans `release/`. `npm run build:windows:dir` produit aussi le dossier non compressé `release/win-unpacked`. Les paquets construits sur Mac doivent encore être vérifiés sur un ordinateur Windows avant une diffusion générale.

## Télécharger AudioNorm

La page [Télécharger](https://nikaisedoua-source.github.io/audio-renommer-web/download.html) propose la version Mac Apple Silicon et l’installateur Windows x64. Tous les paquets sont disponibles dans les [versions GitHub](https://github.com/nikaisedoua-source/audio-renommer-web/releases).

La version 1.1.2 adopte l’apparence Aurore de DEC Studio : fond sombre, accents ambre, navigation latérale et panneaux organisés autour du dossier, des règles et des fichiers. Les sources du thème DEC Studio ont servi de référence de palette et de disposition.

Le workflow `release.yml` construit et teste les paquets Windows sur un serveur Windows lors de la publication d’une étiquette `v*`. Le ZIP Mac Apple Silicon est construit sur Mac puis joint à la version. Les paquets ne possèdent pas de notarisation Apple ou de certificat Windows. Les notes de version précisent les vérifications réalisées et les limites connues.

## Reconnaissance et disques externes — 1.2.0

Un nom traduit peut contenir un numéro sans le mot « Kacou », par exemple `Somo 37 - Kiswahili.mp3` ou `رسالة ٣٧ - العربية.m4a`. Un numéro unique est reconnu ; les noms avec plusieurs candidats restent à vérifier. Les dates, horodatages et suffixes `version 2` ne déterminent pas le chapitre.

Les formats reconnus comprennent également AIFF/AIF/AIFC, M4B/M4P/M4R, MP4, WebM, CAF, AMR, 3GP, OGA, MKA, AC3, APE, WV et MP2. Le résumé indique les sous-dossiers qui ne sont pas parcourus. Le moteur de renommage ne modifie que la racine du dossier choisi.

Le renommage macOS propose une méthode compatible avec les volumes qui refusent `RENAME_EXCL`, notamment le Samsung T7 testé. Une destination existante est conservée. La mise à la Corbeille utilise le service Finder si `FileManager` échoue.

Après `npm run build:mac`, `AUDIONORM_NATIVE_TESTS=1 node --test tests/mac-native.test.mjs` vérifie les opérations avec des fichiers temporaires. Pour vérifier un disque externe, définir `AUDIONORM_TEST_ROOT` sur sa racine. Le test déplace uniquement son propre fichier de test dans la Corbeille et vérifie que les collisions préservent la source et la destination.
