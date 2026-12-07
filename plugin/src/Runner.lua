-- Runs Luau written by the agent with the plugin's own permissions.
local Values = require(script.Parent.Values)

local Runner = {}

local pluginRef = nil

function Runner.setup(plugin)
	pluginRef = plugin
end

local function stringify(...)
	local parts = table.pack(...)
	for i = 1, parts.n do
		parts[i] = tostring(parts[i])
	end
	return table.concat(parts, " ")
end

-- Returns what the code printed, returned or raised. It keeps running in the background if it outlives the timeout.
function Runner.run(code, timeout)
	local logs = {}
	local fn, compileError = loadstring(code, "=creatorz")
	if not fn then
		return { ok = false, error = compileError, compile = true, logs = logs }
	end
	local env = setmetatable({
		plugin = pluginRef,
		print = function(...)
			table.insert(logs, { "output", stringify(...) })
			print(...)
		end,
		warn = function(...)
			table.insert(logs, { "warning", stringify(...) })
			warn(...)
		end,
	}, { __index = getfenv(0) })
	setfenv(fn, env)

	local finished = false
	local outcome = nil
	task.spawn(function()
		local results = table.pack(xpcall(fn, function(err)
			return { message = tostring(err), trace = debug.traceback(nil, 2) }
		end))
		if results[1] then
			local returned = {}
			for i = 2, results.n do
				returned[i - 1] = Values.encode(results[i])
			end
			outcome = { ok = true, returned = returned }
		else
			outcome = { ok = false, error = results[2].message, trace = results[2].trace }
		end
		finished = true
	end)
	local started = os.clock()
	while not finished and os.clock() - started < timeout do
		task.wait(0.05)
	end
	if not finished then
		return { ok = true, stillRunning = true, logs = logs, note = ("Still running after %d s. It keeps going in the background."):format(timeout) }
	end
	outcome.logs = logs
	outcome.seconds = math.round((os.clock() - started) * 100) / 100
	return outcome
end

return Runner
