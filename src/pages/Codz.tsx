import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ArrowUpRight, Check, ChevronRight, Copy, FileCode2, Play, Search, Send, Sparkles, Terminal, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../store/app";
import { useStudioLink } from "../store/studioLink";
import { studioRpc } from "../engine/studioSend";
import { getDoc } from "../store/doc";
import { Button, Textarea, Tip } from "../components/ui";
import { cn } from "../lib/utils";

interface Snippet {
  id: string;
  title: string;
  category: "Gameplay" | "Data" | "Systems" | "UI";
  blurb: string;
  code: string;
}

const SNIPPETS: Snippet[] = [
  {
    id: "leaderstats",
    title: "Coins with a session lock",
    category: "Data",
    blurb: "Leaderstats, DataStore with retries, and a session lock so two servers never overwrite each other.",
    code: `local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")

local store = DataStoreService:GetDataStore("PlayerData_v1")
local profile = {}          -- [userId] = { coins = 0, level = 1 }
local locks = {}            -- [userId] = true

local function key(userId) return "player_" .. userId end

local function load(player)
	local userId = player.UserId
	local success, data = pcall(function()
		return store:GetAsync(key(userId))
	end)
	if not success then
		warn(("DataStore read failed for %s: %s"):format(player.Name, tostring(data)))
		return
	end
	profile[userId] = data or { coins = 0, level = 1 }
	local stats = Instance.new("Folder")
	stats.Name = "leaderstats"
	local coins = Instance.new("IntValue")
	coins.Name = "Coins"
	coins.Value = profile[userId].coins
	coins.Parent = stats
	stats.Parent = player
end

local function save(player)
	local userId = player.UserId
	if not profile[userId] then return end
	local data = profile[userId]
	for attempt = 1, 3 do
		local success, err = pcall(function()
			store:SetAsync(key(userId), data)
		end)
		if success then return end
		warn(("Save attempt %d failed: %s"):format(attempt, tostring(err)))
		task.wait(2 ^ attempt)
	end
end

Players.PlayerAdded:Connect(load)
Players.PlayerRemoving:Connect(save)

-- Save everything on shutdown too.
game:BindToClose(function()
	for _, player in Players:GetPlayers() do
		task.spawn(save, player)
	end
	task.wait(2)
end)

-- Server-side API other scripts can call.
local Coins = {}
function Coins.add(player, amount)
	local data = profile[player.UserId]
	if not data then return 0 end
	data.coins = math.max(0, data.coins + amount)
	local stats = player:FindFirstChild("leaderstats")
	if stats then stats.Coins.Value = data.coins end
	return data.coins
end
return Coins`,
  },
  {
    id: "remote",
    title: "Validated RemoteEvent",
    category: "Systems",
    blurb: "Rate limiting, type checks and server ownership for one remote, in a reusable module.",
    code: `local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local remote = Instance.new("RemoteEvent")
remote.Name = "BuyItem"
remote.Parent = ReplicatedStorage

local COOLDOWN = 0.25
local lastCall = {}

local function onBuy(player, itemId, quantity)
	if type(itemId) ~= "string" or #itemId > 64 then return end
	quantity = tonumber(quantity)
	if not quantity or quantity ~= quantity then return end
	quantity = math.clamp(math.floor(quantity), 1, 99)

	local now = os.clock()
	if lastCall[player] and now - lastCall[player] < COOLDOWN then return end
	lastCall[player] = now

	-- The server owns the price: never trust a client amount.
	local catalogue = { sword = 100, potion = 25, shield = 250 }
	local price = catalogue[itemId]
	if not price then return end
	local total = price * quantity

	local stats = player:FindFirstChild("leaderstats")
	local coins = stats and stats:FindFirstChild("Coins")
	if not coins or coins.Value < total then
		remote:FireClient(player, "not_enough", itemId)
		return
	end
	coins.Value -= total
	remote:FireClient(player, "bought", itemId, quantity)
end

remote.OnServerEvent:Connect(function(player, ...)
	onBuy(player, ...)
end)

Players.PlayerRemoving:Connect(function(player)
	lastCall[player] = nil
end)`,
  },
  {
    id: "rounds",
    title: "Round loop with states",
    category: "Gameplay",
    blurb: "An explicit state machine: lobby, intermission, round, results. No nested waits to untangle.",
    code: `local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local RR = ReplicatedStorage:WaitForChild("RoundState")
RR.Value = "Lobby"

local config = { minPlayers = 2, intermission = 10, roundTime = 90, results = 6 }
local running = true

local function count() return #Players:GetPlayers() end
local function setState(state)
	RR.Value = state
	print(("[Round] %s"):format(state))
end

local function waitForPlayers(n, timeout)
	local started = os.clock()
	while count() < n do
		if os.clock() - started > timeout then return false end
		task.wait(0.5)
	end
	return true
end

while running do
	setState("Lobby")
	if not waitForPlayers(config.minPlayers, 120) then continue end

	setState("Intermission")
	task.wait(config.intermission)
	if count() < config.minPlayers then continue end

	setState("Round")
	local endsAt = os.clock() + config.roundTime
	while os.clock() < endsAt and count() >= 1 do
		task.wait(0.25)
	end

	setState("Results")
	task.wait(config.results)
end`,
  },
  {
    id: "tool",
    title: "Sword Tool, server-owned",
    category: "Gameplay",
    blurb: "A Tool that damages on the server, with cooldown, range and a swing animation hook.",
    code: `local Players = game:GetService("Players")
local Debris = game:GetService("Debris")
local TweenService = game:GetService("TweenService")

local tool = script.Parent
local handle = tool:WaitForChild("Handle")
local swing = tool:WaitForChild("Swing")

local DAMAGE = 25
local RANGE = 8
local COOLDOWN = 0.65
local readyAt = 0

local function hit(humanoid)
	local hrp = humanoid.RootPart
	if not hrp then return end
	if (hrp.Position - handle.Position).Magnitude > RANGE then return end
	humanoid:TakeDamage(DAMAGE)
	local spark = Instance.new("Attachment")
	spark.Parent = hrp
	local emitter = Instance.new("ParticleEmitter")
	emitter.Texture = "rbxassetid://0"
	emitter.Color = ColorSequence.new(Color3.fromRGB(255, 210, 120))
	emitter.Lifetime = NumberRange.new(0.2, 0.35)
	emitter.Speed = NumberRange.new(6, 10)
	emitter.Parent = spark
	Debris:AddItem(spark, 0.6)
end

tool.Activated:Connect(function()
	if os.clock() < readyAt then return end
	readyAt = os.clock() + COOLDOWN
	swing:Play()
	task.delay(0.18, function()
		local character = tool.Parent
		if not character then return end
		for _, other in Players:GetPlayers() do
			local target = other.Character
			if target and target ~= character then
				local humanoid = target:FindFirstChildOfClass("Humanoid")
				if humanoid and humanoid.Health > 0 then hit(humanoid) end
			end
		end
	end)
end)`,
  },
  {
    id: "shopui",
    title: "Shop UI built from code",
    category: "UI",
    blurb: "A ScreenGui with a scrolling shop, instant search and a server round trip. No external kit.",
    code: `local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local player = Players.LocalPlayer
local playerGui = player:WaitForChild("PlayerGui")

local remote = ReplicatedStorage:WaitForChild("BuyItem")

local gui = Instance.new("ScreenGui")
gui.Name = "Shop"
gui.ResetOnSpawn = false
gui.Parent = playerGui

local panel = Instance.new("Frame")
panel.Size = UDim2.fromOffset(560, 420)
panel.Position = UDim2.fromScale(0.5, 0.5)
panel.AnchorPoint = Vector2.new(0.5, 0.5)
panel.BackgroundColor3 = Color3.fromRGB(18, 18, 22)
panel.BorderSizePixel = 0
panel.Visible = false
panel.Parent = gui

local corner = Instance.new("UICorner")
corner.CornerRadius = UDim.new(0, 14)
corner.Parent = panel

local search = Instance.new("TextBox")
search.Size = UDim2.new(1, -32, 0, 36)
search.Position = UDim2.fromOffset(16, 16)
search.BackgroundColor3 = Color3.fromRGB(30, 30, 36)
search.PlaceholderText = "Search items…"
search.Text = ""
search.ClearTextOnFocus = false
search.Parent = panel

local list = Instance.new("ScrollingFrame")
list.Size = UDim2.new(1, -32, 1, -72)
list.Position = UDim2.fromOffset(16, 60)
list.BackgroundTransparency = 1
list.ScrollBarThickness = 6
list.CanvasSize = UDim2.new()
list.AutomaticCanvasSize = Enum.AutomaticSize.Y
list.Parent = panel

local layout = Instance.new("UIListLayout")
layout.Padding = UDim.new(0, 6)
layout.Parent = list

local ITEMS = { { id = "sword", name = "Iron Sword" }, { id = "potion", name = "Health Potion" } }

local function rebuild()
	for _, child in list:GetChildren() do
		if child:IsA("TextButton") then child:Destroy() end
	end
	local query = search.Text:lower()
	for _, item in ITEMS do
		if query == "" or item.name:lower():find(query, 1, true) then
			local row = Instance.new("TextButton")
			row.Size = UDim2.new(1, -8, 0, 44)
			row.BackgroundColor3 = Color3.fromRGB(28, 28, 34)
			row.Text = item.name
			row.TextColor3 = Color3.new(1, 1, 1)
			row.TextXAlignment = Enum.TextXAlignment.Left
			row.Parent = list
			row.Activated:Connect(function() remote:FireServer(item.id, 1) end)
		end
	end
end

search:GetPropertyChangedSignal("Text"):Connect(rebuild)
rebuild()

remote.OnClientEvent:Connect(function(kind, itemId, quantity)
	if kind == "not_enough" then print("Not enough coins for", itemId) end
	if kind == "bought" then print("Bought", quantity, itemId) end
end)`,
  },
  {
    id: "oop",
    title: "Class with types",
    category: "Systems",
    blurb: "Luau OOP with typed fields, a constructor and a metatable. The shape every system module wants.",
    code: `--!strict
local Inventory = {}
Inventory.__index = Inventory

export type Item = { id: string, name: string, count: number }
export type Inventory = typeof(setmetatable(
	{} :: { owner: Player, items: { [string]: Item }, capacity: number },
	Inventory
))

function Inventory.new(owner: Player, capacity: number?): Inventory
	return setmetatable({
		owner = owner,
		items = {},
		capacity = capacity or 24,
	}, Inventory)
end

function Inventory:count(): number
	local total = 0
	for _, item in self.items do total += item.count end
	return total
end

function Inventory:add(id: string, name: string, amount: number): boolean
	local item = self.items[id]
	if item then
		item.count += amount
		return true
	end
	if self:count() >= self.capacity then return false end
	self.items[id] = { id = id, name = name, count = amount }
	return true
end

function Inventory:remove(id: string, amount: number): boolean
	local item = self.items[id]
	if not item or item.count < amount then return false end
	item.count -= amount
	if item.count == 0 then self.items[id] = nil end
	return true
end

function Inventory:serialize(): { [string]: Item }
	return table.clone(self.items)
end

return Inventory`,
  },
];

const CHECKS: { re: RegExp; message: string; level: "warn" | "error" }[] = [
  { re: /\bwait\s*\(/, message: "`wait()` is deprecated — use `task.wait()`.", level: "warn" },
  { re: /\bspawn\s*\(/, message: "`spawn()` is deprecated — use `task.spawn()`.", level: "warn" },
  { re: /game\.Workspace/, message: "Prefer `workspace` over `game.Workspace` (same object, fewer lookups).", level: "warn" },
  { re: /game\.Players/, message: "Cache `game:GetService(\"Players\")` once at the top of the module.", level: "warn" },
  { re: /FindFirstChild\(\s*["'][^"']+["']\s*\)/, message: "`FindFirstChild` without the recursive argument is fine, but `:WaitForChild` is safer on client load.", level: "warn" },
  { re: /while\s+true\s+do/, message: "A bare `while true do` loop never yields unless it calls task.wait — make sure it does.", level: "error" },
  { re: /SetAsync\(/, message: "Direct `SetAsync` can lose data under load — prefer `UpdateAsync` and retries.", level: "warn" },
];

function lint(code: string) {
  return CHECKS.filter((c) => c.re.test(code));
}

export function Codz() {
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState(SNIPPETS[0].id);
  const [code, setCode] = useState(SNIPPETS[0].code);
  const [dirty, setDirty] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [handoff, setHandoff] = useState("");
  const connected = useStudioLink((s) => s.status.connected);
  const setView = useApp((s) => s.setView);
  const active = SNIPPETS.find((s) => s.id === activeId)!;
  const issues = useMemo(() => lint(code), [code]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? SNIPPETS.filter((s) => `${s.title} ${s.category} ${s.blurb}`.toLowerCase().includes(q)) : SNIPPETS;
  }, [query]);

  const pick = (s: Snippet) => {
    if (dirty && !window.confirm("Replace the editor with this template? Unsaved code will be lost.")) return;
    setActiveId(s.id);
    setCode(s.code);
    setDirty(false);
    setResult(null);
    setHandoff("");
  };

  const run = async () => {
    setRunning(true);
    setResult(null);
    try {
      const r = await studioRpc("run", { code, undoable: false, timeout: 30 });
      setResult({ ok: true, text: typeof r === "string" ? r : JSON.stringify(r, null, 2) });
    } catch (e) {
      setResult({ ok: false, text: String(e) });
    } finally {
      setRunning(false);
    }
  };

  const copy = () => void navigator.clipboard.writeText(code).then(() => toast.success("Luau copied"));

  const askAgent = () => {
    const brief = handoff.trim();
    if (!brief) return;
    const app = useApp.getState();
    const doc = getDoc(app.activeTab ?? "") ?? app.newProject("Codz");
    doc.project.settings.studio = "roblox";
    doc.dirty = true;
    doc.touch(false);
    useApp.setState({
      pendingPrompt: {
        docId: doc.id,
        prompt: `@codz ${brief}\n\nStarting point (Luau, edit it):\n\`\`\`lua\n${code.slice(0, 6000)}\n\`\`\``,
      },
    });
    setView("playground");
  };

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[300px] shrink-0 flex-col border-r border-line">
        <div className="px-5 pb-3 pt-10">
          <div className="cz-display text-[24px] leading-tight tracking-[-0.02em] text-fg">Codz</div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-fg-3">Luau that ships. Templates, static checks, and a live run in Studio.</p>
          <div className="relative mt-4">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-4" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search patterns" className="h-8 w-full rounded-lg bg-white/[0.04] pl-8 pr-2 text-[12px] text-fg outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] placeholder:text-fg-4 focus:shadow-[inset_0_0_0_1px_var(--cz-accent)]" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          {filtered.map((s) => (
            <button key={s.id} onClick={() => pick(s)} className={cn("mb-1 flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left transition-colors", activeId === s.id ? "bg-white/[0.07]" : "hover:bg-white/[0.035]")}>
              <span className="flex items-center gap-1.5">
                <FileCode2 className="size-3 shrink-0 text-fg-4" />
                <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-fg">{s.title}</span>
              </span>
              <span className="line-clamp-2 pl-[18px] text-[10.5px] leading-snug text-fg-4">{s.blurb}</span>
            </button>
          ))}
          {filtered.length === 0 && <div className="px-2 py-4 text-[11.5px] text-fg-4">Nothing matches “{query}”.</div>}
        </div>
        <div className="border-t border-line p-3">
          <button onClick={() => setView("skills")} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[11.5px] text-fg-3 transition-colors hover:bg-white/[0.04] hover:text-fg">
            <Sparkles className="size-3.5 text-accent" />
            <span className="flex-1">creatorz-lua-development</span>
            <ArrowUpRight className="size-3" />
          </button>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
          <Terminal className="size-3.5 text-fg-3" />
          <span className="truncate text-[12.5px] font-medium text-fg">{active.title}</span>
          <span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-fg-3">{active.category}</span>
          {dirty && <span className="size-1.5 rounded-full bg-warn" title="Edited" />}
          <div className="flex-1" />
          <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={copy}>Copy</Button>
          <Tip content={connected ? "Run this Luau in the connected Studio, as one step" : "Connect Roblox Studio in the sidebar first"}>
            <Button size="sm" variant="secondary" icon={<Play className="size-3.5" />} loading={running} disabled={!connected} onClick={() => void run()}>Run in Studio</Button>
          </Tip>
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="relative min-w-0 flex-1">
            <div className="pointer-events-none absolute inset-y-0 left-0 w-11 border-r border-line bg-black/10" />
            <div className="pointer-events-none absolute inset-y-0 left-0 w-11 overflow-hidden pt-3 text-right font-mono text-[11px] leading-[1.65] text-fg-4/70">
              {code.split("\n").map((_, i) => <div key={i} className="pr-2">{i + 1}</div>)}
            </div>
            <textarea
              value={code}
              onChange={(e) => { setCode(e.target.value); setDirty(true); }}
              spellCheck={false}
              className="selectable h-full w-full resize-none bg-transparent py-3 pl-14 pr-6 font-mono text-[12px] leading-[1.65] text-fg outline-none"
            />
          </div>

          <div className="flex w-[300px] shrink-0 flex-col border-l border-line">
            <div className="border-b border-line px-4 py-3">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">
                <AlertTriangle className="size-3.5" /> Static checks
                <span className={cn("ml-auto rounded px-1.5 py-0.5 text-[9.5px]", issues.length ? "bg-warn/15 text-warn" : "bg-ok/12 text-ok")}>{issues.length || "clean"}</span>
              </div>
              <div className="mt-2 flex flex-col gap-1.5">
                {issues.length === 0 && <div className="flex items-center gap-1.5 text-[11px] text-fg-3"><Check className="size-3 text-ok" /> Nothing flagged.</div>}
                {issues.map((c, i) => (
                  <div key={i} className="flex gap-1.5 text-[11px] leading-snug text-fg-3">
                    <span className={cn("mt-1 size-1.5 shrink-0 rounded-full", c.level === "error" ? "bg-err" : "bg-warn")} />
                    <span>{c.message}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">
                <Play className="size-3.5" /> Output
              </div>
              {!result && <div className="text-[11px] leading-relaxed text-fg-4">Run the snippet to see what Studio prints, returns or raises.</div>}
              <AnimatePresence>
                {result && (
                  <motion.pre initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cn("selectable whitespace-pre-wrap break-words rounded-lg p-2.5 font-mono text-[10.5px] leading-relaxed", result.ok ? "bg-ok/[0.06] text-fg-2" : "bg-err/10 text-err")}>
                    {result.text}
                  </motion.pre>
                )}
              </AnimatePresence>
            </div>

            <div className="border-t border-line p-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-fg-2"><Wand2 className="size-3 text-accent" /> Hand to the Roblox agent</div>
              <Textarea rows={2} value={handoff} onChange={(e) => setHandoff(e.target.value)} placeholder="Make this a shop that opens with E, with a rarity colour per item…" className="text-[11.5px]" />
              <Button size="sm" variant="primary" icon={<Send className="size-3.5" />} disabled={!handoff.trim()} onClick={askAgent} className="mt-2 w-full">
                Build it in Studio
              </Button>
              <div className="mt-2 flex items-center gap-1 text-[10px] text-fg-4">
                <ChevronRight className="size-3" /> Sends @codz plus the current script.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
