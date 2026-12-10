# Course automatique dans Pokémon Rouge Feu (FR) : étude de faisabilité

Étude menée le 1er décembre 2026, en lecture seule sur le serveur. Aucune touche n'a été envoyée, aucune écriture en RAM n'a été faite et aucun fichier n'a été modifié sur le serveur. La piste 1 est implémentée dans le dépôt. Le test sur une instance isolée est préparé mais n'a pas été exécuté : voir « Test : préparé, non exécuté ».

## Verdict

**C'est faisable sans toucher à la ROM ni écrire en RAM.** Le script Lua ajoute B au masque de touches pendant qu'une direction est maintenue. Il ne le fait que lorsque le jeu est en exploration libre, ce qu'il vérifie en lisant quatre octets de RAM (quatre lectures, aucune écriture). Les adresses de la version française ont été vérifiées sur la partie en cours. La course reste une décision du jeu lui-même : chaussures possédées, carte autorisant la course, tuile compatible. Le risque de corruption ou de désynchronisation est nul, puisque la seule action est l'équivalent d'un appui sur B.

Constat annexe : **aujourd'hui, les joueurs ne peuvent pas courir du tout.** Côté page, B n'est pas répétable : un appui envoie un seul tap de 15 images. De plus, `usePokemonInput` n'envoie qu'une requête à la fois (`inFlight`). B et une direction ne peuvent donc pas rester maintenus ensemble.

## ROM identifiée

| Élément | Valeur | Source |
|---|---|---|
| Code jeu | `AGB-BPRF` (Rouge Feu, français), version de l'en-tête (0xBC) = 0 | en-tête de `~/centraliz/game-runner/roms/game.gba` et `/core/getgamecode` |
| SHA1 | `fc663907256f06a3a09e2d6b967bc9af4919f111` | `sha1sum` sur le serveur |

La décompilation [pret/pokefirered](https://github.com/pret/pokefirered) ne produit que les versions anglaises. Les symboles de référence viennent de la branche `symbols` (`pokefirered.sym`, FireRed US 1.0, BPRE). **La version FR ne partage pas toutes les adresses de la version US** : chacune a été recoupée sur la RAM réelle.

## Mécanisme de la course (source primaire)

`src/field_player_avatar.c`, fonction `PlayerNotOnBikeMoving` :

```c
if ((heldKeys & B_BUTTON) && FlagGet(FLAG_SYS_B_DASH)
    && !IsRunningDisallowed(gObjectEvents[gPlayerAvatar.objectEventId].currentMetatileBehavior))
    { PlayerRun(direction); gPlayerAvatar.flags |= PLAYER_AVATAR_FLAG_DASH; }
```

- La course est décidée **à chaque pas, d'après les touches**. Le bit `PLAYER_AVATAR_FLAG_DASH` (0x80) est posé après coup : il ne sert pas d'interrupteur.
- `IsRunningDisallowed` (`src/bike.c`) renvoie vrai si `!gMapHeader.allowRunning` ou si la tuile interdit le vélo. Le jeu refuse donc déjà de lui-même la course là où elle est interdite.
- En surf, le déplacement est toujours rapide, que B soit maintenu ou non. Sur le vélo, ce code n'est pas utilisé.
- Hors course, B dans le terrain ne fait rien : `pressedBButton` est rempli dans `FieldGetPlayerInput`, mais aucun code ne l'utilise (`src/field_control_avatar.c`). En revanche, B annule dans les menus, fait avancer les dialogues et sert de retour en combat.
- `DoCB1_Overworld` (`src/overworld.c`) ne traite les entrées que si `gMain.callback2 == CB2_Overworld` et `!ArePlayerFieldControlsLocked()`. Le menu Start, les scripts, les dialogues et le début d'un combat sauvage (`DoStandardWildBattle` → `LockPlayerFieldControls`) posent ce verrou.

## Adresses RAM vérifiées (FR, BPRF rév. 0)

| Symbole | US (pokefirered.sym) | **FR vérifiée** | Vérification |
|---|---|---|---|
| `gMain` | 0x030030F0 | **0x03003040** (US −0xB0) | Structure trouvée dans un dump IWRAM : callbacks ROM puis `oamBuffer` à +0x38. À 0x030030F0, on lit des entrées OAM. |
| `gMain.callback2` | 0x030030F4 | **0x03003044** | Vaut 0x08056695 en extérieur (3 lectures) et 0x08011071 pendant un combat (dump). |
| `gMain.heldKeys` | 0x0300311C | **0x0300306C** | Vaut 0x0010 (Droite) dans le dump pendant un combat. |
| `CB1_Overworld` / `CB2_Overworld` | 0x08056535 / 0x080565B5 | **0x08056615 / 0x08056695** (US +0xE0) | Valeurs lues avec la capture native ci-dessous, qui montre le joueur en extérieur. Le décalage +0xE0 est le même pour les deux fonctions. |
| `BattleMainCB1` / `BattleMainCB2` / `VBlankCB_Battle` | 0x080123E5 / 0x08011101 / 0x080116F5 | 0x08012355 / 0x08011071 / 0x08011665 (US −0x90) | Les trois valeurs du dump pris en combat ont le même décalage, ce qui confirme l'identification de `gMain`. |
| `sGlobalScriptContextStatus` | 0x03000EA8 | **0x03000EA8** (identique) | Vaut 2 (`CONTEXT_SHUTDOWN`) en extérieur. `sGlobalScriptContext` est à 0x03000EB0 : `cmdTable` (+0x5C) et `cmdTableEnd` (+0x60) pointent vers `gScriptCmdTable` FR, avec 0x354 d'écart comme en US. |
| `sLockFieldControls` | 0x03000F9C | **0x03000F9C** (identique) | Vaut 1 pendant le combat (dump) et 0 en extérieur (3 lectures). |
| `gSaveBlock1Ptr` | 0x03005008 | **0x03004F58** (US −0xB0) | Pointe vers 0x02025564 : position (21,13) cohérente avec l'objet joueur. À 0x03005008, on lit un pointeur ROM. |
| `gObjectEvents` | 0x02036E38 | **0x02036E38** (identique) | Entrée 0 : `localId` 0xFF (joueur), `currentCoords` = position + 7. |
| `gPlayerAvatar` | 0x02037078 | **0x02037078** (identique) | `flags` = 0x21 (à pied + contrôlable) en extérieur, `objectEventId` = 0. |
| `FLAG_SYS_B_DASH` (0x82F) | saveblock1 + 0xEE0 + 0x105, bit 7 | idem | **Vaut 1** : les chaussures de course sont déjà obtenues dans la partie. |
| `gBattleTypeFlags` | 0x02022B4C | 0x02022B4C (non utilisé) | Cette valeur n'est pas remise à zéro après un combat et ne sert pas à savoir si un combat est en cours. Mieux vaut `callback2`. |

Règle observée : l'EWRAM et le début de l'IWRAM (`script.c`) sont aux mêmes adresses qu'en US. À partir de `gMain`, l'IWRAM est décalée de −0xB0. Le code ROM est décalé de façon variable selon la zone (+0xE0 pour l'exploration, −0x90 pour le combat). **Il ne faut donc reprendre aucune adresse US sans vérification.**

Méthode : lecture de toute l'IWRAM (32 Ko) et de toute l'EWRAM (256 Ko) avec `npm run pokemon:remote -- exec`, en lots de 4 Ko via `GET /core/readrange`. La sortie a été redirigée vers le poste local, sans aucun fichier écrit sur le serveur. Analyse ensuite en Python. Des lectures ponctuelles ont suivi (`/core/read8`, `/core/read32`) en même temps qu'une capture `native` montrant le joueur dans les hautes herbes. Le dump complet avait été pris pendant un combat, et les lectures ponctuelles en extérieur : les deux états ont ainsi été observés.

## Pistes évaluées

### 1. Lua : ajouter B pendant une direction, avec garde RAM (recommandée)

Les touches injectées passent par `emu:addKeys`, comme les taps actuels. La garde vérifie quatre conditions : `callback2 == CB2_Overworld`, verrou à 0, pas de script en cours, joueur à pied sans déplacement forcé. Avec elles, B n'est jamais ajouté dans un menu, un dialogue ou un combat.

Il faut aussi un **seuil de maintien**. En course, une case prend 8 images au lieu de 16. Un tap isolé (15 à 17 images) ferait donc avancer de 2 cases, et la précision serait perdue. Avec ce seuil, le premier tap marche (une case) et la course démarre quand la direction reste maintenue (taps répétés).

**Implémentée** dans `game-runner/scripts/mGBASocketServer.lua`. Ce fichier est une copie de la version du serveur (md5 `8cc6bce9ea3dcdeb96e9f3deae5fc1f9`, liée à 127.0.0.1, fins de ligne CRLF conservées), à laquelle seule la course automatique a été ajoutée (+111 lignes). Le fichier n'était pas encore suivi par Git : pour isoler la modification, comparer avec la copie du serveur (`git diff --no-index <copie serveur> game-runner/scripts/mGBASocketServer.lua`).

Contenu de l'ajout :
- `local AUTORUN_ENABLED = true` en tête de script : interrupteur au chargement ;
- une commande socket `custom.autoRun` : `custom.autoRun,on`, `custom.autoRun,off`, ou sans valeur pour lire l'état. Elle renvoie `on` ou `off` et passe par le port Lua (8888). mGBA-http n'a pas de route pour elle : il faut l'envoyer en TCP depuis le serveur, par exemple `printf 'custom.autoRun,off<|END|>' | nc -q1 127.0.0.1 8888` ;
- `updateAutorun()`, appelée à la fin de `updateKeys()`. Elle passe après les taps de l'image, ce qui rend l'ordre déterministe ;
- B est ajouté seulement si une direction est tenue depuis au moins 20 images en exploration (un trou de 40 images entre deux taps répétés est toléré) et si cinq conditions sont réunies : `callback2 == CB2_Overworld` FR, `sLockFieldControls == 0`, pas de script en cours, joueur à pied sans déplacement forcé, `FLAG_SYS_B_DASH` posé (lu via `gSaveBlock1Ptr`, pointeur EWRAM contrôlé) ;
- B est retiré dès qu'une condition tombe, mais jamais quand un tap B d'un joueur est actif dans `keyEventQueue` ;
- coût par image : aucune lecture RAM sans direction tenue, sept lectures au plus avec direction (`read32`/`read8`) ;
- garde sur le code jeu `AGB-BPRF` : avec une autre ROM, l'ajout ne fait rien.

Points de conception :
- La vérification du code jeu désactive tout si une autre ROM est chargée, car les adresses n'y seraient plus valides.
- Le callback `frame` s'exécute en fin d'image : la décision prise à l'image N s'applique à N+1. Quand un dialogue ou un menu s'ouvre, B reste donc maintenu une image de plus. C'est sans effet : les menus et le texte réagissent à `JOY_NEW(B)`, c'est-à-dire à un **nouvel** appui, et B était déjà maintenu. Maintenir B accélère seulement l'affichage du texte, et ce, pendant une seule image.
- Quand B est relâché à l'ouverture d'un menu, ce n'est pas un appui. Quand B est ajouté à la sortie d'un menu, il arrive en exploration, où B n'a pas d'effet.
- Coût : quatre lectures RAM par image, ce qui est négligeable.

### 2. Forcer la course en RAM (à écarter)

- Poser `PLAYER_AVATAR_FLAG_DASH` dans `gPlayerAvatar.flags` ne fait pas courir : le choix entre marche et course est refait à chaque pas à partir de `heldKeys`. Le bit change seulement certains détails (animations, sons) et risque de laisser le jeu dans un état incohérent.
- Écrire B dans `gMain.heldKeys` (0x0300306C) ne tient pas : `ReadKeys` réécrit la valeur à chaque image depuis `REG_KEYINPUT`. Il faudrait réécrire au bon moment de chaque image, ce qui revient à injecter la touche, en moins propre.
- Poser `FLAG_SYS_B_DASH` est inutile : le flag vaut déjà 1. Le faire modifierait en plus la sauvegarde.
- Toute écriture en RAM d'une partie partagée peut finir dans le `.sav` à la prochaine sauvegarde en jeu. L'injection de touches n'a pas ce risque.

### 3. Patchs ROM d'auto-course (non applicables ici)

Les hacks connus (course permanente, bascule avec R, course en intérieur) modifient `PlayerNotOnBikeMoving` et/ou `IsRunningDisallowed`. Par exemple, ils inversent le test `heldKeys & B_BUTTON` à l'aide d'une variable d'option : c'est l'approche des branches de fonctionnalités construites sur pokefirered. D'autres patchent directement l'instruction de test dans la ROM US. Ils ne conviennent pas ici pour quatre raisons :
- les offsets publiés visent BPRE (US). Le code FR est décalé (+0xE0 constaté dans cette zone), et il faudrait localiser et revérifier l'instruction dans BPRF ;
- modifier `game.gba` impose de redémarrer mGBA, ce qui fait perdre tout ce qui n'a pas été sauvegardé en jeu ;
- patcher la ROM en mémoire depuis Lua (domaine `cart0`) n'a pas été vérifié sur mGBA 0.10.5. Le patch serait perdu au redémarrage, et une erreur ferait planter la partie partagée ;
- le patch fait courir quelles que soient les touches. Cela marche en exploration, mais ne règle pas la question de la précision (deux cases par tap).

### 4. Backend : envoyer `tapMany` « Up;B » (limité)

`mGBASocketServer.lua` gère `mgba-http.button.tapMany`, et mGBA-http expose `/mgba-http/button/tapmany`. Le backend pourrait envoyer `Up;B` à la place de `Up`, par exemple seulement pour les répétitions, si la page indique qu'un envoi est une répétition. Limites :
- **sans garde, B part aussi dans les menus et les combats** : maintenir Bas pour parcourir le Sac ferait sortir du Sac, et en combat on reviendrait en arrière ;
- pour éviter cela, le backend devrait lire l'état du jeu par HTTP (`/core/read32`) avant chaque répétition. Cela ajoute une requête dans la file Lua, qui traite les connexions une par une et ralentit déjà quand des requêtes s'accumulent. L'état lu peut aussi avoir changé quand le tap arrive ;
- le résultat est le même que la piste 1, avec plus de latence et de cas de concurrence.

Si un contrôle depuis la page est souhaité (case « Courir » réservée à un admin), le bon découpage reste le suivant : la garde et l'ajout de B dans Lua, et un simple interrupteur côté backend. Il faudrait alors une commande Lua dédiée. Aujourd'hui, mGBA-http ne transmet que ses propres routes. À défaut, il faut changer la constante et recharger le script.

## Effets de bord et cas à exclure

| Cas | Comportement avec la piste 1 |
|---|---|
| Menu Start, Sac, Pokémon, Carte, PC | Verrou posé ou `callback2` différent : B n'est pas ajouté. |
| Dialogue, panneau, dresseur qui repère le joueur, choix Oui/Non | Script en cours ou verrou posé : B n'est pas ajouté. |
| Combat sauvage ou dresseur | Verrou posé dès la transition (`DoStandardWildBattle`), puis `callback2` de combat : B n'est pas ajouté. |
| Surf, vélo | Exclus par le contrôle « à pied » (bit 0x01). Le surf est déjà rapide. |
| Glace, tapis roulants, déplacement forcé | Exclus (bit `FORCED` 0x40). |
| Intérieur, tuiles interdites | Le jeu marche de lui-même (`IsRunningDisallowed`). |
| Corniches, escaliers de roche | Gérés par le jeu (saut, `PlayerRunSlow`). |
| Lecture du « Journal » (Quest Log) au chargement | Les entrées du joueur sont ignorées par le jeu. Sans effet. |
| Tap isolé | Marche d'une case (seuil de 20 images). Deux taps à moins de 40 images d'écart : le second court et peut avancer de 2 cases. |
| Écran titre, nouvelle partie, autre ROM | `callback2` différent ou code jeu différent : rien n'est fait. |

À signaler, même si cela dépasse la course : dans `updateKeys`, `table.remove` est appelé avec des index croissants, si bien qu'un événement sur deux peut être sauté quand plusieurs expirent à la même image. Par ailleurs, en ×2, un tap de 15 images toutes les 170 ms laisse un trou d'environ 5 images entre deux taps. Le personnage peut alors s'arrêter sur une case au centre de laquelle aucune direction n'est tenue, ce qui produit des à-coups. La course rend ces à-coups plus visibles. Deux pistes : une durée de tap plus longue pour les directions (`hold` avec `duration`, environ 24 images), ou un intervalle de répétition plus court.

## Test : préparé, non exécuté

**Le test n'a pas été lancé.** Pour l'instance isolée, il faut créer des fichiers sur le serveur (`/tmp/autorun-test` : copie de la ROM et du `.sav`, script, configuration dédiée) et y lancer un Xvfb `:99` et un second `mgba-qt`. Le classifieur de permissions a refusé ce dépôt de fichiers, conformément à la consigne initiale (« aucune modification de fichier sur le serveur »). Aucun fichier n'a été écrit sur le serveur. Le jeu partagé, le port 8888 et le display `:98` n'ont pas été touchés. Il n'y a pas non plus de mGBA ni d'interpréteur Lua sur le poste local : la syntaxe Lua n'a été relue qu'à la main.

Fichiers prêts, à n'utiliser qu'avec l'accord explicite de l'utilisateur pour écrire dans `/tmp/autorun-test` :
- `prototypes/pokemon-autorun/test-setup.sh` : copie `game.gba` et `game.sav` dans `/tmp/autorun-test/rom`. L'instance de test écrit donc dans sa copie du `.sav`, jamais dans celui du jeu. Le script crée aussi une configuration dédiée (`HOME` et `XDG_CONFIG_HOME` dans `/tmp/autorun-test/home`, `fpsTarget=120`, `audioSync=0`, `recentScripts` pointant vers la copie du script), lance `Xvfb :99` puis `mgba-qt` sur la copie ;
- `prototypes/pokemon-autorun/test-client.py` : client TCP de l'instance de test. Le port 8889 est codé en dur, et une assertion refuse le port 8888. Le client prend en charge `state` (callback2, verrou, script, flags avatar, position, touches), `mgba-http.button.tap,Up`, `mgba-http.button.hold,Up,60`, `custom.autoRun,off`, `shot:nom` (capture native dans `/tmp/autorun-test/shots`) et `sleep:s`.

Déroulé prévu :
1. `npm run pokemon:remote -- put` du script, de `test-setup.sh` et de `test-client.py` vers `/tmp/autorun-test/`, puis `exec "bash /tmp/autorun-test/setup.sh"`.
2. Charger le script dans l'instance `:99` : ouvrir « Tools → Scripting », puis « File → Load recent script » avec `xdotool`, en suivant `load-lua.sh` mais avec `DISPLAY=:99`. Comme 8888 est occupé par la vraie partie, le script se lie à **8889** : le vérifier avec `ss -ltnp`.
3. Écran titre → « Continuer », en envoyant les touches au port 8889 seulement. Passer le résumé (Journal).
4. Mesures à faire avec `state` et des captures :
   - **marche ou course** : `hold,Up,80` puis lecture de `gPlayerAvatar.flags`. Le bit 0x80 doit apparaître, et il faut environ 8 images par case au lieu de 16. Comparer avec `custom.autoRun,off` ;
   - **tap = 1 case** : un seul `tap,Up` doit déplacer d'exactement une case ;
   - **direction tenue comme sur la page** : taps toutes les 170 ms ; la course doit démarrer au deuxième tap ;
   - **menu** : Start, puis Bas tenu dans le menu : le menu reste ouvert. Même essai dans le Sac ;
   - **dialogue** : parler à un PNJ avec une direction tenue : le texte n'avance pas tout seul ;
   - **combat** : herbes hautes avec direction tenue, puis direction tenue dans les menus de combat : aucun retour arrière ;
   - **tap B d'un joueur pendant la course** : B ne reste pas bloqué après le relâchement ;
   - intérieur (marche imposée par le jeu), surf, vélo.
5. Nettoyage : `pkill -f "mgba-qt /tmp/autorun-test"`, `pkill -f "Xvfb :99"`, `rm -rf /tmp/autorun-test`.

## Déploiement proposé (plus tard, avec l'accord de l'utilisateur)

1. Faire le test ci-dessus et reporter les résultats ici.
2. Attendre une sauvegarde en jeu récente, car un redémarrage perd tout ce qui n'est pas sauvegardé.
3. Sauvegarder `~/centraliz/game-runner/scripts/mGBASocketServer.lua` en `.before-autorun-<date>`, puis faire un `put` de la version du dépôt.
4. Recharger le script. La méthode la plus sûre est `npm run pokemon:remote -- restart`, qui relance `load-lua.sh`, après la sauvegarde en jeu. Recharger à chaud depuis la fenêtre Scripting n'a pas été vérifié : sans réinitialisation préalable, l'ancien script garderait 8888 et le nouveau se lierait à 8889.
5. Vérifier avec `status`, puis observer une session réelle. En cas de souci : `printf 'custom.autoRun,off<|END|>' | nc -q1 127.0.0.1 8888` sur le serveur, sans redémarrage.

## Sources

- pret/pokefirered : `src/field_player_avatar.c` (`PlayerNotOnBikeMoving`), `src/bike.c` (`IsRunningDisallowed`), `src/overworld.c` (`CB1_Overworld`, `DoCB1_Overworld`), `src/field_control_avatar.c` (`FieldGetPlayerInput`), `src/script.c` (`sGlobalScriptContextStatus`, `sLockFieldControls`), `src/battle_setup.c` (`DoStandardWildBattle`), `include/main.h` (`struct Main`), `include/global.fieldmap.h` (`struct PlayerAvatar`, `PLAYER_AVATAR_FLAG_*`), `include/global.h` (`SaveBlock1.flags` à 0x0EE0), `include/constants/flags.h` (`FLAG_SYS_B_DASH = 0x82F`).
- Symboles US : `pokefirered.sym` de la branche `symbols` de pret/pokefirered.
- RAM réelle de la partie : lectures `core/readrange`, `core/read8`, `core/read32` via mGBA-http le 1er décembre 2026, et capture `native` `logs/pokemon/2026-12-01T09-51-01-native.png`.
- Code du dépôt : `backend/src/services/mgbaClient.js`, `backend/src/services/pokemonService.js`, `frontend/src/components/pokemon/usePokemonInput.js`, `frontend/src/components/pokemon/controls.js`, `~/centraliz/game-runner/scripts/mGBASocketServer.lua` (copie serveur, absente du dépôt local).
