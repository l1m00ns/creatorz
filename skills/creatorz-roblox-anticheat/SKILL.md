---
name: creatorz-roblox-anticheat
description: Build a complete, false-positive-free anti-cheat for Roblox: server-authoritative validation, movement/integrity checks, remote rate-limiting, a strike/score system (never auto-ban on one signal), evidence logging, and a tested tuning workflow. Use whenever the user asks for an anti-cheat, anti-exploit, anti-speedhack, cheat detection, kick/ban on suspicious behaviour, or "stop exploiters". Pairs with creatorz-roblox-security (threat model) and creatorz-roblox-remote-events (validation helpers).
---

# Anti-cheat complet, zéro faux positif

Docs: https://create.roblox.com/docs/scripting/security · https://create.roblox.com/docs/scripting/game-security

## La règle d'or

**Ne bannis jamais sur un seul signal. Ne kick jamais sur un seul tick.** Un anti-cheat juste
accumule des *preuves* (strikes pondérés), n'agit que sur des seuils élevés, et tolère toujours
le lag, les téléports légitimes (téléports de jeu, respawn, knockback, véhicules) et Jes limites
du réseau. Tout le reste (ban auto à la première détection, kick sur `WalkSpeed` client, checks
de position à chaque frame) produit des faux positifs — ce skill existe pour ne pas les écrire.

## Architecture (3 couches, toutes serveur)

1. **Autorité serveur** — tout ce qui compte (vie, dégâts, monnaie, inventaire, position des
   objets compétitifs) est décidé côté serveur. Le client envoie des *intentions* (clics,
   positions demandées), le serveur valide et tranche. Voir `creatorz-roblox-security`.
2. **Validation des remotes** — type, plage, propriété, cooldown serveur, rate-limit par joueur.
   Un remote invalide = strike faible + ignore, jamais de kick direct.
3. **Checks d'intégrité** — mouvement, vitesse, saut, vol, noclip — toujours en *différentiel*
   (delta entre deux positions serveur) avec tolérance explicite, jamais en absolu.

## Le système de strikes (anti-faux-positif)

| Signal | Poids | Pourquoi ce poids |
|---|---|---|
| Remote mal typé / hors plage | +1 | erreur de code légitime possible |
| Rate-limit dépassé (burst) | +2 | spam scripté ou boucle cliente buggée |
| Vitesse > tolérance (1 tick isolé) | +2 | lag spike possible |
| Vitesse > tolérance (soutenue, N ticks) | +5 | pattern de speedhack |
| Dégât impossible (distance/arme) | +8 | un seul cas peut être un bug de réplication |
| Téléport client non autorisé | +10 | signal fort, mais knockback légitime existe |
| Modification mémoire détectée (valeur serveur impossible) | +15 | quasi-certain |

Seuils : **≥ 30 → log + avertissement en jeu** ; **≥ 60 → kick** (avec raison générique) ;
**≥ 100 → ban** (uniquement sur signaux répétés, jamais sur un seul événement). Les strikes
décroissent avec le temps en jeu (décroissance lente, ex. −1 / 30 s sans incident) : un joueur
honnête ne reste jamais marqué.

## Mouvement : le check qui ne ment pas

Mesure côté serveur, entre échantillons espacés (0.25–0.5 s), jamais frame par frame :

```lua
-- ServerScriptService/AntiCheat (extrait)
local MAX_SPEED = 32            -- studs/s de VOTRE jeu (16 = défaut Roblox)
local TOLERANCE = 1.35          -- 35% de marge : lag, knockback, pentes
local SAMPLE_DT = 0.35

local lastPos, lastTime = {}, {}
local strikes = {}

local function checkMovement(player, root, now)
    local prev, prevT = lastPos[player], lastTime[player]
    lastPos[player], lastTime[player] = root.Position, now
    if not prev or not prevT then return end
    local dt = now - prevT
    if dt <= 0 or dt > 2 then return end            -- long freeze : ne juger personne
    local dist = (root.Position - prev).Magnitude
    local speed = dist / dt
    local grace = GameGrace(player)                 -- respawn/téléport jeu/knockback récents
    if grace then return end
    if speed > MAX_SPEED * TOLERANCE then
        addStrike(player, 2, "speed:" .. math.floor(speed))  -- un tick = soupçon, pas preuve
    end
end
```

Points qui évitent les faux positifs :
- **`HumanoidRootPart.CFrame` ne se lit pas côté client** pour juger : on lit la position
  répliquée serveur, qui est la vérité physique du moteur.
- **Téléports du jeu** (spawn, zones, cinématiques, knockback) : marquer le joueur « en grâce »
  1–2 s via un module partagé (`AntiCheat.Grace(player, secondes)`) à chaque téléport légitime.
- **Véhicules** : pendant `seat.Occupant`, mesurer la vitesse du *véhicule*, pas du personnage.
- **Lag** : un `dt` anormal (client qui freeze puis rattrape) doit ignorer l'échantillon, pas le
  punir. La tolérance 1.35 absorbe les rattrapages normaux.
- **Saut / vol** : vérifier l'état `Humanoid` serveur (`Freefall`, `Landed`, `Jumping`) plutôt
  que la hauteur brute ; un saut légitime a une parabole, un vol non.

## Remotes : rate-limit + validation

```lua
local buckets = {}
local function rateOk(player, key, perSecond)
    local k = player.UserId .. ":" .. key
    local now = os.clock()
    local b = buckets[k]
    if not b or now - b.w > 1 then buckets[k] = { n = 1, w = now } return true end
    b.n += 1
    if b.n > perSecond then
        addStrike(player, 1, "rate:" .. key)   -- ignore l'appel au-delà
        return false
    end
    return true
end
```

Chaque handler fait ensuite : `typeof` strict → plage/clamp → propriété (l'item appartient au
joueur, est dans son inventaire serveur) → cooldown **serveur** (jamais confiance au cooldown
client) → effet. Un appel invalide ne fait **rien** d'autre que logguer un strike faible.

## Preuves et journal

- Logguer dans un DataStore d'audit (ou `MessagingService` vers un serveur de modération) :
  `UserId, horodatage, type de signal, valeurs mesurées, strikes totaux`. Jamais dans un
  `RemoteEvent` client, jamais visible par les joueurs.
- Conserver les preuves **avant** d'agir : kick/ban sans journal = impossible à contester.
- Prévoir un **appel** (appeal) : page/menu de modération qui montre la preuve au staff.
- Les bannis le sont par `Players:BanAsync` (API moderne, UserId) et non par une liste locale
  qu'un exploit peut contourner.

## Tuning (comment ne pas bannir des innocents en prod)

1. **Mode observation d'abord** : livrer le système en `mode = "log"` pendant 1–2 semaines.
   Lire les logs : les joueurs honnêtes y apparaissent-ils ? Ajuster tolérances avant d'activer.
2. **Tester les faux positifs soi-même** : simulez le lag (throttling réseau), les knockbacks,
   les téléports de jeu, les véhicules, les respawns rapides — en playtest connecté (`studio_playtest`
   avec `client_code` qui force ces situations). Si un honnête prend des strikes, la tolérance est fausse.
3. **Seuils par jeu** : un obby à 16 studs/s et un Mario-kart-like à 80 n'ont pas les mêmes seuils.
   Paramétrer, ne pas coder en dur.
4. **Revue mensuelle** : les signaux qui ne déclenchent jamais chez un humain légitime peuvent
   monter en poids ; ceux qui touchent des innocents doivent baisser.

## Ce qu'il ne faut jamais faire

- Kick/ban instantané sur un seul tick, un seul remote invalide, ou une seule mesure.
- Faire confiance aux valeurs client : `WalkSpeed`, `JumpPower`, position, `Health` lus côté client.
- Rechercher des noms de scripts/hacks côté client et punir sur présence (les cheats se renomment ;
  les innocents héritent de noms).
- Empêcher le jeu légitime : anti-fly qui casse les trampolines, anti-speed qui casse les boosts.
- Mettre la logique anti-cheat dans `ReplicatedStorage`/`StarterPlayerScripts` (le client la voit et la contourne).

## Checklist de livraison

- [ ] Serveur autoritaire sur vie/dégâts/monnaie/inventaire ; remotes validés (type, plage, cooldown, rate).
- [ ] Mouvement mesuré en différentiel serveur avec tolérance ≥ 1.3 et grâce sur téléports légitimes.
- [ ] Strikes pondérés, décroissants, seuils hauts (kick ≥ 60, ban ≥ 100 répétés).
- [ ] Journal de preuves consultable, mode `log`-only testé avant activation.
- [ ] Faux positifs testés (lag, knockback, véhicule, respawn) en playtest.
- [ ] Aucune punition sur signal client.
