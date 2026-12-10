---
name: creatorz-nametags
description: Build a complete nametag system for Roblox characters: BillboardGui over the head with display name, rank/level, health bar, team colour, and rank icons (ImageLabel), with distance culling, occlusion fade, and performance discipline (one gui per character, pooled, cleaned on death). Use whenever the user asks for nametags, nameplates, overhead names, rank icons over heads, health bars above players, or tags above NPCs/enemies. Pairs with creatorz-roblox-ui (the GuiObject layout) and creatorz-custom-chat (chat bubbles share the same anchor).
---

# Nametag system complet (avec icônes)

Docs: https://create.roblox.com/docs/ui/controls/billboard-gui · API: `BillboardGui`, `TextLabel`, `ImageLabel`, `UIStroke`, `UIGradient`

## Le principe

Un `BillboardGui` parenté à la `Head` (ou au `HumanoidRootPart` haut) du personnage, taille
fixe en *Offset* (pas en Scale : les nametags ne doivent pas grossir comme des boutons),
`AlwaysOnTop = false` par défaut (occlusion naturelle), `MaxDistance` pour ne payer le rendu
que de près. **Un seul gui par personnage**, créé une fois, nettoyé à la mort/respawn —
jamais recréé à chaque frame.

## Structure recommandée

```
BillboardGui "Nametag"  Size = (6, 0, 2.2, 0) studs · StudsOffset = (0, 2.6, 0)
├─ Frame "Row" (transparent, UIListLayout horizontal, ordre icône→nom→niveau)
│  ├─ ImageLabel "RankIcon"   (30×30 px, Visible = rank ~= nil)
│  ├─ TextLabel  "Name"       (DisplayName, UIStroke noir 2px, TextScaled faux, taille fixe)
│  └─ TextLabel  "Level"      ("Lv 42", couleur par palier)
├─ Frame "HealthBg" (barre fine 120×8 sous le nom)
│  └─ Frame "HealthFill" (largeur = vie%, couleur dégradée vert→rouge via UIGradient)
└─ TextLabel "Title" (optionnel : rang/titre de guilde, plus petit, au-dessus)
```

## Code serveur de référence

```lua
-- ServerScriptService/Nametags.server.lua : crée le gui sur chaque personnage.
local Players = game:GetService("Players")

local function makeNametag(character, player)
    local head = character:WaitForChild("Head")
    local old = head:FindFirstChild("Nametag")
    if old then old:Destroy() end

    local gui = Instance.new("BillboardGui")
    gui.Name = "Nametag"
    gui.Size = UDim2.fromOffset(220, 72)
    gui.StudsOffset = Vector3.new(0, 2.8, 0)
    gui.MaxDistance = 60
    gui.AlwaysOnTop = false
    gui.Parent = head

    -- icône de rang (ImageLabel) : l'id vient d'un catalogue SERVEUR, jamais du client
    local icon = Instance.new("ImageLabel")
    icon.Name = "RankIcon"
    icon.Size = UDim2.fromOffset(28, 28)
    icon.BackgroundTransparency = 1
    icon.Image = RANK_ICONS[player:GetAttribute("Rank") or ""] or ""
    icon.Visible = icon.Image ~= ""
    icon.Parent = gui

    local name = Instance.new("TextLabel")
    name.Name = "NameLabel"
    name.Text = player.DisplayName
    name.Font = Enum.Font.GothamBold
    name.TextSize = 18
    name.TextColor3 = teamColor(player)          -- couleur d'équipe ou blanche
    name.BackgroundTransparency = 1
    name.Parent = gui

    local stroke = Instance.new("UIStroke")
    stroke.Thickness = 2
    stroke.Color = Color3.new(0, 0, 0)
    stroke.Transparency = 0.25
    stroke.Parent = name

    -- barre de vie : mise à jour serveur via Humanoid.HealthChanged (throttlé)
    local humanoid = character:WaitForChild("Humanoid")
    local bg = Instance.new("Frame") ... -- voir structure ci-dessus
end

Players.PlayerAdded:Connect(function(player)
    player.CharacterAdded:Connect(function(char) makeNametag(char, player) end)
end)
```

## Rangs et icônes

- **`ImageLabel.Image`** : asset id `rbxassetid://…` d'une icône publiée par **vous** (ou un
  catalogue de rangs côté serveur). Le rang affiché est lu depuis un attribut posé par le
  serveur (`player:SetAttribute("Rank", "VIP")`) ; le client ne décide de rien.
- Mettre à jour l'icône quand le rang change : écouter `GetAttributeChangedSignal("Rank")`
  côté client OU recréer le gui côté serveur (le serveur est la source de vérité).
- Précharger les icônes (`ContentProvider:PreloadAsync`) au chargement pour éviter les
  carrés vides au premier affichage.
- Fallback propre : `Visible = false` si pas d'icône pour le rang (pas d'image cassée).

## Distance, occlusion, performance

- `MaxDistance` (ex. 50–80 studs) : au-delà, le moteur ne rend plus le gui — gratuit côté perf.
- `AlwaysOnTop = true` uniquement pour les PNJ importants (boss) : sinon les noms traversent
  les murs et le cache visuel devient illisible.
- **Un seul gui par personnage**, jamais de `RenderStepped` qui reconstruit des instances.
  La barre de vie se met à jour par `HealthChanged` (évènement), throttlé à ~10 Hz max.
- Nettoyer : à la mort le `CharacterRemoving`/respawn recrée proprement ; ne pas laisser de
  gui orphelin parenté à un ancien `Head` détruit.
- Pour des dizaines de PNJ : créer les guis en `CollectionService` taggé, ou n'activer le gui
  que lorsque le PNJ est à portée (même `MaxDistance` suffit dans la plupart des cas).

## Équipe et informations affichables

- **Couleur d'équipe** : `player.TeamColor` si le jeu utilise les équipes Roblox, sinon un
  attribut serveur `Team`.
- **Niveau / guilde / titre** : attributs serveur `Level`, `Guild`, `Title` — affichés en
  `TextLabel` séparés, mis à jour par signaux d'attributs.
- **Vie** : barre fine + nombre optionnel ; couleur par `UIGradient` dégradé ou interpolation
  `Color3:Lerp` rouge→vert selon le pourcentage.
- **État** : icône `AFK`, mode `Spectate`, ou marqueur d'objectif — même `ImageLabel`, toggle
  `Visible`, jamais d'image qui clignote (éviter les mises à jour à chaque frame).

## Bulles de chat par-dessus

Si le jeu a des bulles custom (skill **custom-chat**), placer le `BillboardGui` des bulles
**au-dessus** du nametag (`StudsOffset.y` plus grand) ou intégrer la bulle dans le même gui
avec un `Frame` temporaire qui s'affiche 3 s. Ne jamais avoir deux guis qui se disputent
le même espace visuel sans hiérarchie.

## Checklist de livraison

- [ ] Un `BillboardGui` par personnage, `MaxDistance` réglée, `AlwaysOnTop` seulement si boss.
- [ ] Icône de rang = `ImageLabel`, asset du catalogue serveur, invisible si rang sans icône.
- [ ] Nom en `TextLabel` + `UIStroke`, couleur d'équipe serveur.
- [ ] Barre de vie branchée sur `HealthChanged`, throttlée, dégradé vert→rouge.
- [ ] Nettoyage au respawn vérifié ; aucun gui orphelin après mort.
- [ ] Testé en playtest : lisibilité à distance, occlusion naturelle, pas de chute de FPS.
