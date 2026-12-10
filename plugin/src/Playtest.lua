-- Runs in the server and client DataModels of a play test: runs the agent's test code and ends the test.
-- The test can be stopped early from outside: the app sets a flag on its side (POST /studio/stop-test), and this copy polls GET /studio/stop-flag every couple of seconds. The server loop checks stop every 0.1 s, so a stopped test ends promptly instead of running out its full duration.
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

	-- Early-stop flag: the app (agent tool / UI button) sets it server-side; this copy polls it.
	local stopLink = Link.new()
	local appStop = false
	local function stopped()
		return appStop or game:GetAttribute("creatorz_stop_test") == true
	end
	if token then
		task.spawn(function()
			if stopLink:discover() then
				stopLink.token = token
				while true do
					local stop = stopLink:stopFlag()
					if stop then
						appStop = true
						break
					end
					task.wait(2)
				end
			end
		end)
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
		local probeDone = false
		if args.code then
			-- Run the probe in the background so a stopped test is not held hostage by probe code
			-- still waiting on an event that will never fire.
			task.spawn(function()
				result = Runner.run(args.code, math.max(1, args.duration))
				probeDone = true
			end)
		end
		-- Duration is a maximum: when a server-only probe has answered, the test is done and ends
		-- now. With client_code the client copy needs its time, so the test runs to duration
		-- (or until the app stops it).
		while os.clock() - started < args.duration and not stopped() do
			if probeDone and not args.clientCode then
				break
			end
			task.wait(0.1)
		end
		if stopped() then
			print("[Creatorz test] stopped by the app")
		end
		conn:Disconnect()
		StudioTestService:EndTest({ logs = logs, code = result })
	end)
end

return Playtest
