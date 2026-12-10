---
name: creatorz-custom-chat
description: Build a complete custom chat system for Roblox: TextChatService channels (general/team/trade/system), custom bubble chat and chat window, commands with permissions, rich-text system messages, filtering compliance, moderation hooks (mute/ban words), and client-side UI. Use whenever the user asks for a custom chat, chat bubbles, team chat, commands in chat, chat ranks/tags, or a chat UI. Pairs with creatorz-roblox-chat (TextChatService fundamentals) and creatorz-roblox-ui (the window itself).
---

# Chat custom complet

Docs: https://create.roblox.com/docs/chat · https://create.roblox.com/docs/reference/engine/classes/TextChatService

## L'architecture (la seule voie légale et fiable)

Roblox **oblige** le filtrage (`TextService:FilterStringAsync`) pour tout texte joueur→joueur.
On ne contourne jamais : pas de `RemoteEvent` qui envoie du texte brut non filtré à un autre
client. La voie moderne est `TextChatService` : il filtre, gère les bulles, les canaux et les
commandes, et notre code ajoute canaux, commandes, tags et UI par-dessus.

## Canaux

```lua
local TextChatService = game:GetService("TextChatService")

local function makeChannel(name, tabColor)
    if TextChatService:FindFirstChild(name) then return end
    local ch = Instance.new("TextChannel")
    ch.Name = name
    ch.Parent = TextChatService
    return ch
end

makeChannel("TeamChat")
makeChannel("TradeChat")
```

- `RBXGeneral` existe toujours (canal par défaut). Ne le supprimez pas sans fournir un remplaçant.
- **Visibilité** : `TextChannel.ShouldDeliver` (callback serveur) décide qui reçoit quoi ;
  connectez-le pour le team chat (`source` et destinataires même équipe).
- **Envoi système** : `channel:DisplaySystemMessage(...)` — rich text autorisé ici uniquement.
- **Envoi joueur** : `TextChatService:SendAsync(source, text, targetChannel)` côté serveur —
  il filtre et distribue. Côté client, l'UI native ou la nôtre appelle la même voie.

## Bulles de chat (chat bubbles)

`TextChatService` affiche des bulles natives (`ChatWindowConfiguration`/`BubbleChatConfiguration`
dans `TextChatService`). Pour un rendu custom (fond, couleur par rang, icône) :

1. Garder les bulles natives pour la fiabilité ;
2. OU désactiver `BubbleChatConfiguration.Enabled` et dessiner notre `BillboardGui` dans
   `Head` — voir le skill **creatorz-nametags** (même mécanisme `BillboardGui`, tailles et
   distances identiques). Le texte affiché vient **toujours** d'un message filtré déjà livré
   par TextChatService (`OnIncomingMessage`), jamais du texte brut tapé.

## Commandes

```lua
local command = Instance.new("TextChatCommand")
command.PrimaryAlias = "/heal"
command.SecondaryAlias = "/h"
command.Parent = TextChatService

command.Triggered:Connect(function(source, unfiltered)
    local player = game.Players:GetPlayerByUserId(source.UserId)
    if not player then return end
    if not hasPermission(player, "heal") then
        systemSay(player, "You don't have permission.")  -- voir Permissions
        return
    end
    -- effet serveur, paramètres VALIDÉS serveur (jamais confiance à un montant client)
end)
```

- `unfiltered` est le texte brut : **ne jamais l'afficher à d'autres joueurs**. Les arguments
  utilisateur (joueur ciblé, montant) sont re-validés serveur (existence, plage, propriété).
- Commandes admin : vérifier la permission **serveur** à chaque exécution (le groupe/rank lu
  depuis `Players:GetNameAsync`/DataStore, pas depuis le client).

## Tags et rangs dans le chat

Le rendu `[VIP] [Admin] Pseudo` se fait dans le **client** au moment d'afficher un message
filtré : `TextChatService.OnIncomingMessage` (client) reçoit le `TextChatMessage` ; on préfixe
le `PrefixText`/`Text` affiché selon les attributs du joueur (`player:GetAttribute("Rank")`
posé par le serveur). Règles :

- Le rang lu côté client est **informatif** ; aucune décision de sécurité ne doit dépendre
  d'un attribut client (un exploiteur peut le falsifier localement — sans effet serveur).
- Couleurs/icônes : voir **nametags** pour les `ImageLabel` d'icônes par rang.

## Modération

- **Muet personnel** : un joueur peut masquer les messages d'un autre — pur client
  (`OnIncomingMessage` retourne `nil`/ignoré), aucune réplication.
- **Mute serveur** (party/game) : `ShouldDeliver` refuse la livraison + la commande
  `/mute` ; durée + preuve journalisée (voir anti-cheat).
- **Signalement** : bouton dans l'UI qui ouvre le flux natif Roblox (`Players` → rapporter) ;
  ne pas réinventer un système de signalement parallèle sans preuve.
- **Mots interdits maison** : autorisé en *plus* du filtre Roblox (liste serveur,
  comparaison normalisée), jamais *à la place*. Le filtre officiel reste la vérité légale.

## UI du chat (côté client)

Construire la fenêtre avec **creatorz-roblox-ui** / **Designz** (`designz_block` chat) puis
l'exporter ; le script client branche :

- l'historique : chaque `TextChatMessage` livré s'ajoute à la liste (canal, auteur, rang, texte filtré) ;
- l'envoi : `TextChatService:SendAsync(localPlayer, text)` ou le canal actif ;
- l'indicateur de canal actif, le compteur de non-lus par canal ;
- le respect de `TextChatService.ChatWindowConfiguration` (taille/max messages) si on réutilise
  la fenêtre native au lieu d'une custom.

Ne jamais utiliser `Player:Chat()` (legacy, ne déclenche pas les messages TextChatService).

## Checklist de livraison

- [ ] Canaux créés sous `TextChatService`, `ShouldDeliver` pour le team chat.
- [ ] Aucun envoi de texte brut entre clients ; tout passe par le filtrage officiel.
- [ ] Commandes validées serveur (permission + arguments), `unfiltered` jamais ré-affiché.
- [ ] Bulles natives OU `BillboardGui` alimenté par les messages filtrés uniquement.
- [ ] Tags de rang informatifs côté client, aucune décision de sécurité dessus.
- [ ] Mute/signalement branchés ; UI testée en playtest (2 clients : envoi + réception filtrés).
