-- Turns the instance tree sent by Creatorz into real instances.
local AssetService = game:GetService("AssetService")
local StudioService = game:GetService("StudioService")

local Values = require(script.Parent.Values)

local Builder = {}

local pluginRef = nil
local TEXTURE_CACHE = "CreatorzTextures"

function Builder.setup(plugin)
	pluginRef = plugin
end

-- Writes a mesh chunk into an EditableMesh: flat positions, normals, 0-255 colors and triangle indices.
local function fillMesh(em, chunk)
	local verts = table.create(chunk.count)
	local normals = table.create(chunk.count)
	local colors = table.create(chunk.count)
	local pos, nor, col = chunk.positions, chunk.normals, chunk.colors
	for i = 0, chunk.count - 1 do
		local p = i * 3
		verts[i + 1] = em:AddVertex(Vector3.new(pos[p + 1], pos[p + 2], pos[p + 3]))
		normals[i + 1] = em:AddNormal(Vector3.new(nor[p + 1], nor[p + 2], nor[p + 3]))
		colors[i + 1] = em:AddColor(Color3.fromRGB(col[p + 1], col[p + 2], col[p + 3]), 1)
	end
	local idx = chunk.indices
	for i = 1, #idx, 3 do
		local a, b, c = idx[i] + 1, idx[i + 1] + 1, idx[i + 2] + 1
		if a ~= b and b ~= c and a ~= c then
			local face = em:AddTriangle(verts[a], verts[b], verts[c])
			em:SetFaceNormals(face, { normals[a], normals[b], normals[c] })
			em:SetFaceColors(face, { colors[a], colors[b], colors[c] })
		end
		if i % 6000 == 1 then
			task.wait()
		end
	end
end

-- Builds a MeshPart. Uploading first gives a part that survives saving the place; if the upload is
-- refused the part still exists for this session and the caller is told.
local function buildMeshPart(spec, name, notes)
	local em = AssetService:CreateEditableMesh()
	fillMesh(em, spec)
	local content = Content.fromObject(em)
	local uploaded = false
	local ok, _, assetId = pcall(function()
		return AssetService:CreateAssetAsync(em, Enum.AssetType.Mesh, {
			Name = name,
			Description = "Created with Creatorz",
			CreatorId = StudioService:GetUserId(),
			CreatorType = Enum.AssetCreatorType.User,
		})
	end)
	if ok and assetId and assetId ~= 0 then
		content = Content.fromUri("rbxassetid://" .. tostring(assetId))
		uploaded = true
	else
		table.insert(notes, name .. " was not uploaded: it will not survive closing this place.")
	end
	local part = AssetService:CreateMeshPartAsync(content, {
		CollisionFidelity = Enum.CollisionFidelity.Box,
		RenderFidelity = Enum.RenderFidelity.Precise,
	})
	part.DoubleSided = spec.doubleSided == true
	return part, uploaded
end

-- Uploads a baked texture once: the same pixels come back with the same key.
local function uploadTexture(spec, name, notes)
	local cache = (pluginRef and pluginRef:GetSetting(TEXTURE_CACHE)) or {}
	if cache[spec.key] then
		return "rbxassetid://" .. cache[spec.key]
	end
	local image = AssetService:CreateEditableImage({ Size = Vector2.new(spec.w, spec.h) })
	if not image then
		table.insert(notes, name .. ": no memory left for its texture.")
		return nil
	end
	image:WritePixelsBuffer(Vector2.zero, image.Size, Values.base64ToBuffer(spec.rgba))
	local ok, _, assetId = pcall(function()
		return AssetService:CreateAssetAsync(image, Enum.AssetType.Image, {
			Name = name,
			Description = "Created with Creatorz",
			CreatorId = StudioService:GetUserId(),
			CreatorType = Enum.AssetCreatorType.User,
		})
	end)
	image:Destroy()
	if not (ok and assetId and assetId ~= 0) then
		table.insert(notes, name .. ": texture upload refused, it keeps a built-in texture.")
		return nil
	end
	cache[spec.key] = tostring(assetId)
	if pluginRef then
		pluginRef:SetSetting(TEXTURE_CACHE, cache)
	end
	return "rbxassetid://" .. tostring(assetId)
end

-- Creates one instance and its children, collects refs, defers links between instances.
local function create(node, refs, links, notes, stats)
	local inst
	if node.mesh then
		local uploaded
		inst, uploaded = buildMeshPart(node.mesh, node.Name or "Mesh", notes)
		stats.meshes += 1
		if uploaded then
			stats.uploaded += 1
		end
	else
		inst = Instance.new(node.ClassName)
	end
	if node.Name then
		inst.Name = node.Name
	end
	for key, value in pairs(node.Properties or {}) do
		if type(value) == "table" and value.t == "Ref" and value.id then
			table.insert(links, { inst = inst, key = key, id = value.id })
		else
			local ok, err = pcall(function()
				Values.setProperty(inst, key, value)
			end)
			if not ok then
				warn("[Creatorz] " .. node.ClassName .. "." .. key .. ": " .. tostring(err))
			end
		end
	end
	if node.texture then
		local id = uploadTexture(node.texture, node.Name or "Texture", notes)
		if id then
			inst[node.texture.property or "Texture"] = id
			stats.textures += 1
		end
	end
	for key, value in pairs(node.Attributes or {}) do
		inst:SetAttribute(key, value)
	end
	for _, tag in ipairs(node.Tags or {}) do
		inst:AddTag(tag)
	end
	if node.Source then
		inst.Source = node.Source
	end
	if node.id then
		refs[node.id] = inst
	end
	for _, child in ipairs(node.Children or {}) do
		create(child, refs, links, notes, stats).Parent = inst
	end
	stats.instances += 1
	return inst
end

function Builder.build(tree)
	local refs, links, notes = {}, {}, {}
	local stats = { instances = 0, meshes = 0, uploaded = 0, textures = 0 }
	local root = create(tree, refs, links, notes, stats)
	for _, link in ipairs(links) do
		local target = refs[link.id]
		if target then
			link.inst[link.key] = target
		end
	end
	return root, notes, stats
end

return Builder
