-- HTTP link with the Creatorz desktop app on this machine.
local HttpService = game:GetService("HttpService")

local Link = {}
Link.__index = Link

local PORTS = { 34877, 34878, 34879, 34880 }

local function request(method, url, body)
	local ok, res = pcall(function()
		return HttpService:RequestAsync({
			Url = url,
			Method = method,
			Headers = body and { ["Content-Type"] = "application/json" } or nil,
			Body = body and HttpService:JSONEncode(body) or nil,
		})
	end)
	if not ok then
		return nil, tostring(res)
	end
	local data = nil
	if res.Body and #res.Body > 0 then
		local decoded, value = pcall(function()
			return HttpService:JSONDecode(res.Body)
		end)
		if decoded then
			data = value
		end
	end
	return { status = res.StatusCode, data = data }, nil
end

function Link.new()
	return setmetatable({ base = nil, token = nil }, Link)
end

-- Finds the app among the ports it may have taken.
function Link:discover()
	for _, port in ipairs(PORTS) do
		local base = "http://127.0.0.1:" .. port
		local res = request("GET", base .. "/studio/info")
		if res and res.status == 200 and res.data and res.data.app == "creatorz" then
			self.base = base
			return true
		end
	end
	return false
end

function Link:pair(code, place)
	if not self:discover() then
		return false, "Creatorz is not running on this computer."
	end
	local res, err = request("POST", self.base .. "/studio/pair", { code = code, place = place })
	if not res then
		return false, err
	end
	if res.status == 200 and res.data and res.data.token then
		self.token = res.data.token
		return true
	end
	return false, (res.data and res.data.error) or "Could not connect."
end

function Link:resume(token)
	if not self:discover() then
		return false
	end
	self.token = token
	local res = request("GET", self.base .. "/studio/ping?token=" .. token)
	return res ~= nil and res.status == 200
end

-- Waits for the next job. Returns job, nil on success (job may be nil), or nil, "gone" / error.
function Link:poll(place)
	local url = self.base .. "/studio/poll?token=" .. self.token
	if place then
		url ..= "&place=" .. HttpService:UrlEncode(place)
	end
	local res, err = request("GET", url)
	if not res then
		return nil, err
	end
	if res.status == 401 then
		return nil, "gone"
	end
	if res.status ~= 200 or not res.data then
		return nil, "bad response"
	end
	return res.data.job, nil
end

-- Reads a job's payload: inline when small, in chunks otherwise.
function Link:fetch(job, onProgress)
	if job.payload then
		return HttpService:JSONDecode(job.payload)
	end
	local parts = table.create(job.chunks)
	for i = 0, job.chunks - 1 do
		local url = self.base .. "/studio/chunk?token=" .. self.token .. "&id=" .. job.id .. "&i=" .. i
		local res, err = request("GET", url)
		if not res or res.status ~= 200 or not res.data then
			error("Could not download the data: " .. tostring(err or (res and res.status)))
		end
		parts[i + 1] = res.data.data
		if onProgress then
			onProgress((i + 1) / job.chunks)
		end
	end
	return HttpService:JSONDecode(table.concat(parts))
end

function Link:report(id, ok, message, data)
	request("POST", self.base .. "/studio/result", { token = self.token, id = id, ok = ok, message = message, data = data })
end

function Link:log(entries)
	if self.base and self.token then
		request("POST", self.base .. "/studio/log", { token = self.token, entries = entries })
	end
end

function Link:event(events)
	if self.base and self.token then
		request("POST", self.base .. "/studio/event", { token = self.token, events = events })
	end
end

-- Asks a running play test to end now instead of at its planned duration. The app sets a flag the server copy of this plugin polls.
function Link:stopTest()
	if self.base and self.token then
		request("POST", self.base .. "/studio/stop-test", { token = self.token })
	end
end

-- Has the app asked the running play test to stop? (GET /studio/stop-flag)
function Link:stopFlag()
	if not self.base or not self.token then
		return false
	end
	local res = request("GET", self.base .. "/studio/stop-flag?token=" .. self.token)
	return res ~= nil and res.status == 200 and res.data ~= nil and res.data.stop == true
end

function Link:bye()
	if self.base and self.token then
		request("POST", self.base .. "/studio/bye", { token = self.token })
	end
	self.token = nil
end

return Link
