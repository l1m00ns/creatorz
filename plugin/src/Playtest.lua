-- Runs in the server and client DataModels of a play test: runs the agent's test code and ends the test.
local LogService = game:GetService("LogService")
local RunService = game:GetService("RunService")
local StudioTestService = game:GetService("StudioTestService")

local Output = require(script.Parent.Output)
local Runner = require(script.Parent.Runner)
local Link = require(script.Parent.Link)

local Playtest = {}

function Playtest.attach(plugin, tokenKey)
	Runner.setup(plugin)

	-- logs of the running game reach the app like those of the editor
	local token = plugin:GetSetting(tokenKey)
	if token then
		local link = Link.new()
		task.spawn(function()
			if link:discover() then
				link.token = token
				Output.start(function(entries)
					link:log(entries)
				end)
			end
		end)
	end

	local ok, args = pcall(function()
		return StudioTestService:GetTestArgs()
	end)
	if not ok or type(args) ~= "table" or not args.creatorz then
		return
	end

	if RunService:IsClient() and not RunService:IsServer() then
		if args.clientCode then
			task.spawn(function()
				local r = Runner.run(args.clientCode, args.duration)
				print("[Creatorz test client] " .. (r.ok and "finished" or tostring(r.error)))
			end)
		end
		return
	end

	task.spawn(function()
		local logs = {}
		local conn = LogService.MessageOut:Connect(function(message, messageType)
			if #logs < 400 then
				table.insert(logs, { messageType.Name, message:sub(1, 1000) })
			end
		end)
		local started = os.clock()
		local result = nil
		if args.code then
			result = Runner.run(args.code, args.duration)
		end
		while os.clock() - started < args.duration do
			task.wait(0.1)
		end
		conn:Disconnect()
		StudioTestService:EndTest({ logs = logs, code = result })
	end)
end

return Playtest
