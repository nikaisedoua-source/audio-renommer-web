# AudioNorm — Renommage audio

AudioNorm est une application web locale pour harmoniser les noms de fichiers audio à partir d’un fichier de référence. Les fichiers restent sur l’ordinateur : aucun audio n’est téléversé et aucun contenu audio n’est lu ou modifié.

## Utilisation

1. Ouvrir un terminal dans ce dossier.
2. Lancer `npm run serve`.
3. Ouvrir [http://localhost:4173](http://localhost:4173) dans Chrome ou Edge sur ordinateur.
4. Sélectionner explicitement le dossier audio.
5. Choisir le nom de référence, vérifier la plage de chapitres et l’aperçu.
6. Exporter le rapport CSV si nécessaire, puis cliquer sur **Appliquer les renommages**.

L’application prend en charge `.mp3`, `.wav`, `.m4a`, `.aac`, `.flac`, `.ogg`, `.opus` et `.wma`.

## Garanties

- Aperçu obligatoire avant toute écriture.
- Les doublons, collisions et noms ambigus sont signalés et laissés inchangés.
- Aucun fichier n’est supprimé automatiquement.
- Le contenu audio et l’extension de chaque fichier sont préservés.
- Les chapitres manquants sont calculés uniquement dans la plage choisie.
- Le rapport CSV conserve les noms actuels, les noms proposés, les statuts et les détails.

## Tests

```bash
npm test
```

Le projet ne nécessite ni serveur backend, ni compte, ni dépendance npm externe.
