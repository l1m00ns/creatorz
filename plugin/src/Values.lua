-- Paths and values as JSON: what the agent reads and writes.
local Values = {}

-- ------------------------------------------------------------------ paths
-- "Workspace.Model.Part", ["a.b"] for a name with a dot, Name#2 for the second sibling with that name.
local function parsePath(path)
	local segments = {}
	local i = 1
	local n = #path
	while i <= n do
		local c = path:sub(i, i)
		if c == "." then
			i += 1
		elseif c == "[" then
			local close = path:find('"]', i + 2, true)
			if not close then
				error("Bad path: " .. path)
			end
			table.insert(segments, path:sub(i + 2, close - 1))
			i = close + 2
		else
			local stop = i
			while stop <= n do
				local ch = path:sub(stop, stop)
				if ch == "." or ch == "[" then
					break
				end
				stop += 1
			end
			table.insert(segments, path:sub(i, stop - 1))
			i = stop
		end
	end
	return segments
end

local function childNamed(parent, segment)
	local name, index = segment:match("^(.*)#(%d+)$")
	if not name then
		return parent:FindFirstChild(segment)
	end
	index = tonumber(index)
	local seen = 0
	for _, c in ipairs(parent:GetChildren()) do
		if c.Name == name then
			seen += 1
			if seen == index then
				return c
			end
		end
	end
	return nil
end

function Values.find(path)
	if path == nil or path == "" or path == "game" then
		return game
	end
	local segments = parsePath(path)
	local cur = game
	for i, segment in ipairs(segments) do
		if not (i == 1 and segment == "game") then
			local nextInst = childNamed(cur, segment)
			if not nextInst and cur == game then
				local ok, service = pcall(function()
					return game:GetService(segment)
				end)
				nextInst = ok and service or nil
			end
			if not nextInst then
				return nil, segment
			end
			cur = nextInst
		end
	end
	return cur
end

function Values.resolve(path)
	local inst, missing = Values.find(path)
	if not inst then
		error(("Nothing at %s (no %q)"):format(tostring(path), tostring(missing)))
	end
	return inst
end

function Values.pathOf(inst)
	if inst == game then
		return "game"
	end
	local parts = {}
	local cur = inst
	while cur and cur ~= game do
		local name = cur.Name
		local parent = cur.Parent
		if parent then
			local seen, mine = 0, 1
			for _, c in ipairs(parent:GetChildren()) do
				if c.Name == name then
					seen += 1
					if c == cur then
						mine = seen
					end
				end
			end
			if mine > 1 then
				name ..= "#" .. mine
			end
		end
		if name:find(".", 1, true) or name:find("[", 1, true) then
			table.insert(parts, 1, '["' .. name .. '"]')
		else
			table.insert(parts, 1, name)
		end
		cur = parent
	end
	local out = ""
	for i, p in ipairs(parts) do
		if i > 1 and p:sub(1, 1) ~= "[" then
			out ..= "."
		end
		out ..= p
	end
	return out
end

-- ------------------------------------------------------------------ encoding
local function round(n, places)
	local k = 10 ^ (places or 4)
	return math.round(n * k) / k
end

function Values.encode(v, depth)
	depth = depth or 0
	local kind = typeof(v)
	if kind == "nil" or kind == "boolean" or kind == "string" then
		return v
	elseif kind == "number" then
		if v ~= v or v == math.huge or v == -math.huge then
			return tostring(v)
		end
		return round(v, 5)
	elseif kind == "Vector3" then
		return { t = "Vector3", v = { round(v.X), round(v.Y), round(v.Z) } }
	elseif kind == "Vector2" then
		return { t = "Vector2", v = { round(v.X), round(v.Y) } }
	elseif kind == "CFrame" then
		local c = { v:GetComponents() }
		for i, n in ipairs(c) do
			c[i] = round(n)
		end
		return { t = "CFrame", v = c }
	elseif kind == "Color3" then
		return { t = "Color3", v = { math.round(v.R * 255), math.round(v.G * 255), math.round(v.B * 255) } }
	elseif kind == "BrickColor" then
		return { t = "BrickColor", v = v.Name }
	elseif kind == "UDim" then
		return { t = "UDim", v = { round(v.Scale), v.Offset } }
	elseif kind == "UDim2" then
		return { t = "UDim2", v = { round(v.X.Scale), v.X.Offset, round(v.Y.Scale), v.Y.Offset } }
	elseif kind == "EnumItem" then
		return { t = "Enum", enum = tostring(v.EnumType), name = v.Name }
	elseif kind == "NumberRange" then
		return { t = "NumberRange", v = { round(v.Min), round(v.Max) } }
	elseif kind == "NumberSequence" then
		local out = {}
		for i, k in ipairs(v.Keypoints) do
			out[i] = { round(k.Time), round(k.Value), round(k.Envelope) }
		end
		return { t = "NumberSequence", v = out }
	elseif kind == "ColorSequence" then
		local out = {}
		for i, k in ipairs(v.Keypoints) do
			out[i] = { round(k.Time), math.round(k.Value.R * 255), math.round(k.Value.G * 255), math.round(k.Value.B * 255) }
		end
		return { t = "ColorSequence", v = out }
	elseif kind == "Instance" then
		return { t = "Ref", path = Values.pathOf(v), class = v.ClassName }
	elseif kind == "table" then
		if depth > 6 then
			return "<table>"
		end
		local out = {}
		local isArray = #v > 0
		for key, item in pairs(v) do
			if isArray and type(key) == "number" then
				out[key] = Values.encode(item, depth + 1)
			else
				out[tostring(key)] = Values.encode(item, depth + 1)
			end
		end
		return out
	end
	return { t = kind, text = tostring(v) }
end

-- ------------------------------------------------------------------ decoding
local function toColor(v)
	if typeof(v) == "Color3" then
		return v
	end
	if type(v) == "string" then
		return Color3.fromHex(v)
	end
	if type(v) == "table" then
		return Color3.fromRGB(v[1], v[2], v[3])
	end
	error("Not a color: " .. tostring(v))
end

local function numberSequence(v)
	if type(v) == "number" then
		return NumberSequence.new(v)
	end
	local keys = table.create(#v)
	for i, k in ipairs(v) do
		keys[i] = NumberSequenceKeypoint.new(k[1], k[2], k[3] or 0)
	end
	return NumberSequence.new(keys)
end

local function colorSequence(v)
	if type(v) == "string" then
		return ColorSequence.new(Color3.fromHex(v))
	end
	local keys = table.create(#v)
	for i, k in ipairs(v) do
		if type(k[2]) == "string" then
			keys[i] = ColorSequenceKeypoint.new(k[1], Color3.fromHex(k[2]))
		else
			keys[i] = ColorSequenceKeypoint.new(k[1], Color3.fromRGB(k[2], k[3], k[4]))
		end
	end
	return ColorSequence.new(keys)
end

local function cframe(v)
	if #v == 3 then
		return CFrame.new(v[1], v[2], v[3])
	end
	return CFrame.new(table.unpack(v))
end

local TYPED = {
	Vector3 = function(v)
		return Vector3.new(v[1], v[2], v[3])
	end,
	Vector2 = function(v)
		return Vector2.new(v[1], v[2])
	end,
	CFrame = cframe,
	Color3 = toColor,
	BrickColor = function(v)
		return BrickColor.new(v)
	end,
	UDim = function(v)
		return UDim.new(v[1], v[2])
	end,
	UDim2 = function(v)
		return UDim2.new(v[1], v[2], v[3], v[4])
	end,
	NumberRange = function(v)
		return NumberRange.new(v[1], v[2])
	end,
	NumberSequence = numberSequence,
	ColorSequence = colorSequence,
}

-- `current` is the value the property holds now: its type says how to read plain JSON.
function Values.decode(v, current)
	if type(v) == "table" and v.t then
		if v.t == "Enum" then
			return Enum[v.enum][v.name]
		elseif v.t == "Ref" then
			return Values.resolve(v.path)
		end
		local make = TYPED[v.t]
		if make then
			return make(v.v)
		end
		error("Unknown value type " .. tostring(v.t))
	end
	local kind = typeof(current)
	if kind == "EnumItem" and type(v) == "string" then
		return current.EnumType[v]
	elseif kind == "EnumItem" and type(v) == "number" then
		return v
	elseif kind == "Instance" and type(v) == "string" then
		return Values.resolve(v)
	end
	if type(v) == "table" or (type(v) == "string" and (kind == "Color3" or kind == "BrickColor" or kind == "ColorSequence")) or (type(v) == "number" and kind == "NumberSequence") then
		local make = TYPED[kind]
		if make then
			return make(v)
		end
	end
	return v
end

-- Sets one property, trying the plain value and then a path for references that are nil today.
function Values.setProperty(inst, key, value)
	if key == "Parent" then
		inst.Parent = value == nil and nil or Values.resolve(value)
		return
	end
	local readable, current = pcall(function()
		return inst[key]
	end)
	local decoded = Values.decode(value, readable and current or nil)
	local ok, err = pcall(function()
		inst[key] = decoded
	end)
	if not ok then
		if type(value) == "string" then
			local target = Values.find(value)
			if target then
				inst[key] = target
				return
			end
		end
		error(err, 0)
	end
end

-- ------------------------------------------------------------------ base64
local B64 = {}
do
	local alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
	for i = 1, #alphabet do
		B64[string.byte(alphabet, i)] = i - 1
	end
end

function Values.base64ToBuffer(s)
	local len = #s
	local pad = 0
	if s:sub(-1) == "=" then
		pad += 1
	end
	if s:sub(-2, -2) == "=" then
		pad += 1
	end
	local out = buffer.create(math.floor(len / 4) * 3 - pad)
	local at = 0
	for i = 1, len, 4 do
		local a, b, c, d = string.byte(s, i, i + 3)
		local v = bit32.bor(bit32.lshift(B64[a], 18), bit32.lshift(B64[b], 12), bit32.lshift(B64[c] or 0, 6), B64[d] or 0)
		buffer.writeu8(out, at, bit32.rshift(v, 16))
		at += 1
		if c ~= 61 then
			buffer.writeu8(out, at, bit32.band(bit32.rshift(v, 8), 255))
			at += 1
		end
		if d ~= 61 then
			buffer.writeu8(out, at, bit32.band(v, 255))
			at += 1
		end
		if i % 400000 == 1 then
			task.wait()
		end
	end
	return out
end

return Values
