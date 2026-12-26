# Architecture AudioNorm

Le navigateur présente le contenu d’un dossier audio, le modèle, l’aperçu trié et le journal des opérations. `src/renaming.mjs` construit le même plan dans le navigateur et sur le serveur local.

Sur macOS, `server.mjs` écoute sur l’adresse de boucle locale et sert les ressources de l’interface. Il compile `src/mac-files.swift` dans un dossier temporaire. L’outil natif ouvre le sélecteur macOS, relève les dates et applique le plan dans le dossier choisi. Le processus qui ouvre le sélecteur conserve l’accès au dossier choisi et traite les opérations au premier niveau. Le serveur lui transmet les demandes via un répertoire temporaire privé et vérifie l’origine des demandes d’écriture.

Après confirmation, le serveur recalcule le plan et le compare à l’aperçu. L’outil natif vérifie à son tour que le dossier est identique avant les opérations. Les doublons antérieurs partent dans la Corbeille, suivis des renommages sans écrasement. Chaque opération a son résultat. L’interface relit ensuite le dossier.

L’interface statique conserve la sélection en lecture seule et l’export CSV. Avec l’API File System Access, elle peut aussi renommer les fichiers avec les permissions du navigateur. Le repli par copie vérifie la taille avant de retirer l’ancien nom.

L’aperçu regroupe les fichiers de même numéro de chapitre dans une vue des doublons. Cette vue montre les dates et la version proposée à conserver, y compris avant la saisie du modèle. La table affiche au plus 60 lignes par lot pour garder une saisie fluide sur les grands dossiers ; les filtres réduisent la liste aux doublons, renommages ou alertes.

Sur Windows, Electron affiche la même interface sur un serveur local. `src/windows-files.mjs` sélectionne un dossier avec le dialogue système, lit les métadonnées à sa racine et applique les opérations avec les API Windows. Les versions plus anciennes passent dans la Corbeille Windows. Les chemins restent dans le processus local et ne sont pas envoyés à l’interface.
