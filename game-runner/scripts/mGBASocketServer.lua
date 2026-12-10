-- ***********************
-- mGBA-http
-- Version: 0.8.2
-- Lua interface for mGBA-http
-- https://github.com/nikouu/mGBA-http
-- https://github.com/nikouu/mGBA-http/blob/main/docs/FullGuide-lua.md
-- ***********************

-- logLevel values
-- 1 = Debug
-- 2 = Information
-- 3 = Warning
-- 4 = Error
-- 5 = None
local logLevel = 2
local truncateLogs = true
local TERMINATION_MARKER <const> = "<|END|>"
-- Course automatique (Pokémon Rouge Feu FR) : false pour la désactiver au chargement.
-- Bascule à chaud : message socket "custom.autoRun,on" / "custom.autoRun,off" (sans valeur : état courant).
local AUTORUN_ENABLED = true
local DEFAULT_RETURN <const> = "<|SUCCESS|>";
local ERROR_RETURN <const> = "<|ERROR|>";

-- ***********************
-- Sockets
-- ***********************

local server = nil
local socketList = {}
local nextID = 1
local port = 8888

function beginSocket()
	while not server do
		server, error = socket.bind("127.0.0.1", port)
		if error then
			if error == socket.ERRORS.ADDRESS_IN_USE then
				port = port + 1
			else
				logError(formatSocketMessage("Bind", error, true))
				break
			end
		else
			local ok
			ok, error = server:listen()
			if error then
				server:close()
				logError(formatSocketMessage("Listen", error, true))
			else
				logWithOverride("mGBA script server 0.8.2 ready. Listening on port " .. port, 4)
				server:add("received", socketAccept)
			end
		end
	end
end

function socketAccept()
	local sock, error = server:accept()
	if error then
		logError(formatSocketMessage("Accept", error, true))
		return
	end
	local id = nextID
	nextID = id + 1
	socketList[id] = sock
	sock:add("received", function() socketReceived(id) end)
	sock:add("error", function() socketError(id) end)
	logDebug(formatSocketMessage(id, "Connected"))
end

function socketReceived(id)
    local sock = socketList[id]
    if not sock then return end
    sock._buffer = sock._buffer or ""
    while true do
        local chunk, error = sock:receive(1024)
        if chunk then
            sock._buffer = sock._buffer .. chunk
            while true do
                local marker_start, marker_end = sock._buffer:find(TERMINATION_MARKER, 1, true)
                if not marker_start then break end
                local message = sock._buffer:sub(1, marker_start - 1)
                sock._buffer = sock._buffer:sub(marker_end + 1)
                logDebug(formatSocketMessage(id, message:match("^(.-)%s*$")))
                
                local success, returnValue = pcall(function()
                    return messageRouter(message:match("^(.-)%s*$"))
                end)
                
                if not success then
                    logError("Error executing command: " .. tostring(returnValue))
                    sock:send(ERROR_RETURN .. TERMINATION_MARKER)
                else
                    sock:send(returnValue .. TERMINATION_MARKER)
                end
            end
        elseif error then
            -- seems to go into this SOCKETERRORAGAIN state for each call, but it seems fine.
            if error ~= socket.ERRORS.AGAIN then
                if error == "disconnected" then
                    logDebug(formatSocketMessage(id, error, false))
                elseif error == socket.ERRORS.UNKNOWN_ERROR then
                    -- for some reason this error sometimes comes happens instead of disconnected
                    logDebug(formatSocketMessage(id, "disconnected*", false))
                else
                    logError(formatSocketMessage(id, error, true))
                end
                socketStop(id)
            end
            return
        end
    end
end

function socketStop(id)
	local sock = socketList[id]
	socketList[id] = nil
	sock:close()
end

function socketError(id, error)
	logError(formatSocketMessage(id, error, true))
	socketStop(id)
end

function formatSocketMessage(id, msg, isError)
	local prefix = "Socket " .. id
	if isError then
		prefix = prefix .. " Error: "
	else
		prefix = prefix .. " Received: "
	end
	return prefix .. (msg and tostring(msg) or "Probably exceeding limit")
end

-- ***********************
-- Message Router
-- ***********************

local keyValues = {
    ["A"] = 0,
    ["B"] = 1,
    ["Select"] = 2,
    ["Start"] = 3,
    ["Right"] = 4,
    ["Left"] = 5,
    ["Up"] = 6,
    ["Down"] = 7,
    ["R"] = 8,
    ["L"] = 9
}

function messageRouter(rawMessage)
    local messageType, rest = rawMessage:match("^([^,]+),(.*)$")
    
    local messageValue1, messageValue2, messageValue3
    
	-- Changes behaviour if the second arugment is an array
    if rest and rest:sub(1,1) == "[" then
        -- Find matching closing bracket
        local bracketCount = 1
        local endBracket
        for i = 2, #rest do
            if rest:sub(i,i) == "[" then
                bracketCount = bracketCount + 1
            elseif rest:sub(i,i) == "]" then
                bracketCount = bracketCount - 1
                if bracketCount == 0 then
                    endBracket = i
                    break
                end
            end
        end
        
        if endBracket then
            messageValue1 = rest:sub(1, endBracket)
            -- Parse remaining values after the bracketed content
            local remaining = rest:sub(endBracket + 2) -- +2 to skip the comma after closing bracket
            if remaining ~= "" then
                local remainingValues = splitStringToTable(remaining, ",")
                messageValue2 = remainingValues[1]
                messageValue3 = remainingValues[2]
            end
        end
    else
        -- Original comma-based parsing for non-bracketed content
        local parsedInput = splitStringToTable(rawMessage, ",")
        messageType = parsedInput[1]
        messageValue1 = parsedInput[2]
        messageValue2 = parsedInput[3]
        messageValue3 = parsedInput[4]
    end



	local returnValue = DEFAULT_RETURN;

	logInformation("messageRouter: \n\tRaw message: " .. rawMessage .. "\n\tmessageType: " .. (messageType or "") .. "\n\tmessageValue1: " .. (messageValue1 or "") .. "\n\tmessageValue2: " .. (messageValue2 or "") .. "\n\tmessageValue3: " .. (messageValue3 or ""))

	if rawMessage == "<|ACK|>" then logInformation("Connecting.")
	elseif messageType == "mgba-http.button.add" then addButton(messageValue1)
	elseif messageType == "mgba-http.button.addMany" then addButtons(messageValue1)
	elseif messageType == "mgba-http.button.clear" then clearButton(messageValue1)
	elseif messageType == "mgba-http.button.clearMany" then clearButtons(messageValue1)
	elseif messageType == "mgba-http.button.get" then returnValue = emu:getKey(keyValues[messageValue1])
	elseif messageType == "mgba-http.button.getAll" then returnValue = getAllActiveButtons()
	elseif messageType == "mgba-http.button.tap" then manageButton(messageValue1)
	elseif messageType == "mgba-http.button.tapMany" then manageButtons(messageValue1)
	elseif messageType == "mgba-http.button.hold" then manageButton(messageValue1, messageValue2)
	elseif messageType == "mgba-http.button.holdMany" then manageButtons(messageValue1, messageValue2)
	elseif messageType == "mgba-http.extension.loadFile" then returnValue = loadFile(messageValue1)
	elseif messageType == "custom.autoRun" then returnValue = setAutoRun(messageValue1)
	elseif messageType == "core.addKey" then emu:addKey(tonumber(messageValue1))
	elseif messageType == "core.addKeys" then emu:addKeys(tonumber(messageValue1))
	elseif messageType == "core.autoloadSave" then returnValue = emu:autoloadSave()
	elseif messageType == "core.checksum" then returnValue = computeChecksum()
	elseif messageType == "core.clearKey" then emu:clearKey(tonumber(messageValue1))
	elseif messageType == "core.clearKeys" then emu:clearKeys(tonumber(messageValue1))
	elseif messageType == "core.currentFrame" then returnValue = emu:currentFrame()
	elseif messageType == "core.frameCycles" then returnValue = emu:frameCycles()
	elseif messageType == "core.frequency" then returnValue = emu:frequency()
	elseif messageType == "core.getGameCode" then returnValue = emu:getGameCode()
	elseif messageType == "core.getGameTitle" then returnValue = emu:getGameTitle()
	elseif messageType == "core.getKey" then returnValue = emu:getKey(tonumber(messageValue1))
	elseif messageType == "core.getKeys" then returnValue = emu:getKeys()
	elseif messageType == "core.loadFile" then returnValue = emu:loadFile(messageValue1)
	elseif messageType == "core.loadSaveFile" then returnValue = emu:loadSaveFile(messageValue1, toBoolean(messageValue2))
	elseif messageType == "core.loadStateBuffer" then returnValue = emu:loadStateBuffer(convertByteStringToBinary(messageValue1), tonumber(messageValue2))
	elseif messageType == "core.loadStateFile" then returnValue = emu:loadStateFile(messageValue1, tonumber(messageValue2))
	elseif messageType == "core.loadStateSlot" then returnValue = emu:loadStateSlot(tonumber(messageValue1), tonumber(messageValue2))
	elseif messageType == "core.platform" then returnValue = emu:platform()
	elseif messageType == "core.read16" then returnValue = emu:read16(tonumber(messageValue1))
	elseif messageType == "core.read32" then returnValue = emu:read32(tonumber(messageValue1))
	elseif messageType == "core.read8" then returnValue = emu:read8(tonumber(messageValue1))
	elseif messageType == "core.readRange" then returnValue = convertBinaryToByteString(emu:readRange(tonumber(messageValue1), tonumber(messageValue2)))
	elseif messageType == "core.readRegister" then returnValue = tonumber(emu:readRegister(messageValue1))
	elseif messageType == "core.romSize" then returnValue = emu:romSize()
	elseif messageType == "core.saveStateBuffer" then returnValue = convertBinaryToByteString(emu:saveStateBuffer(tonumber(messageValue1)))
	elseif messageType == "core.saveStateFile" then returnValue = emu:saveStateFile(messageValue1, tonumber(messageValue2))
	elseif messageType == "core.saveStateSlot" then returnValue = emu:saveStateSlot(tonumber(messageValue1), tonumber(messageValue2))
	elseif messageType == "core.screenshot" then emu:screenshot(messageValue1)
	elseif messageType == "core.setKeys" then emu:setKeys(tonumber(messageValue1))
	elseif messageType == "core.step" then emu:step()
	elseif messageType == "core.write16" then returnValue = emu:write16(tonumber(messageValue1), tonumber(messageValue2))
	elseif messageType == "core.write32" then returnValue = emu:write32(tonumber(messageValue1), tonumber(messageValue2))
	elseif messageType == "core.write8" then returnValue = emu:write8(tonumber(messageValue1), tonumber(messageValue2))
	elseif messageType == "core.writeRegister" then returnValue = emu:writeRegister(messageValue1, tonumber(messageValue2))
	elseif messageType == "console.error" then console:error(messageValue1)
	elseif messageType == "console.log" then console:log(messageValue1)
	elseif messageType == "console.warn" then console:warn(messageValue1)
	elseif messageType == "coreAdapter.reset" then emu:reset()
	elseif messageType == "coreAdapter.memory" then returnValue = formatMemoryDomains(emu.memory)
	elseif messageType == "memoryDomain.base" then returnValue = emu.memory[messageValue1]:base()
	elseif messageType == "memoryDomain.bound" then returnValue = emu.memory[messageValue1]:bound()
	elseif messageType == "memoryDomain.name" then returnValue = emu.memory[messageValue1]:name()
	elseif messageType == "memoryDomain.read16" then returnValue = emu.memory[messageValue1]:read16(tonumber(messageValue2))
	elseif messageType == "memoryDomain.read32" then returnValue = emu.memory[messageValue1]:read32(tonumber(messageValue2))
	elseif messageType == "memoryDomain.read8" then returnValue = emu.memory[messageValue1]:read8(tonumber(messageValue2))
	elseif messageType == "memoryDomain.readRange" then returnValue = convertBinaryToByteString(emu.memory[messageValue1]:readRange(tonumber(messageValue2), tonumber(messageValue3)))
	elseif messageType == "memoryDomain.size" then returnValue = emu.memory[messageValue1]:size()
	elseif messageType == "memoryDomain.write16" then returnValue = emu.memory[messageValue1]:write16(tonumber(messageValue2), tonumber(messageValue3))
	elseif messageType == "memoryDomain.write32" then returnValue = emu.memory[messageValue1]:write32(tonumber(messageValue2), tonumber(messageValue3))
	elseif messageType == "memoryDomain.write8" then returnValue = emu.memory[messageValue1]:write8(tonumber(messageValue2), tonumber(messageValue3))
	elseif (rawMessage ~= nil or rawMessage ~= '') then logInformation("Unable to route raw message: " .. rawMessage)
	else logInformation(messageType)	
	end
	
	returnValue = tostring(returnValue or DEFAULT_RETURN);

	logInformation("Returning: " .. returnValue)
	return returnValue;
end

function loadFile(path)
	local success = emu:loadFile(path)
	if success then
		emu:reset()
	end
	return success
end

-- ***********************
-- Button (Convenience abstraction)
-- ***********************

function addButton(keyLetter)
	local key = keyValues[keyLetter];
	emu:addKey(key)
end

function clearButton(keyLetter)
	local key = keyValues[keyLetter];
	emu:clearKey(key)
end

function addButtons(keyLetters)
	local keyLettersArray = splitStringToTable(keyLetters, ";")	
	local keys = {}
	for i, keyLetter in ipairs(keyLettersArray) do
		keys[i] = keyValues[keyLetter]
	end
	local bitmask = toBitmask(keys)
	emu:addKeys(bitmask)
end

function clearButtons(keyLetters)
	local keyLettersArray = splitStringToTable(keyLetters, ";")	
	local keys = {}
	for i, keyLetter in ipairs(keyLettersArray) do
		keys[i] = keyValues[keyLetter]
	end
	local bitmask = toBitmask(keys)
	emu:clearKeys(bitmask)
end

function getAllActiveButtons()
    local currentKeys = emu:getKeys()
    local pressedKeys = {}
    
    for keyLetter, keyValue in pairs(keyValues) do
        if (currentKeys & (1 << keyValue)) ~= 0 then
            table.insert(pressedKeys, keyLetter)
        end
    end
    
    return table.concat(pressedKeys, ",")
end

local keyEventQueue = {}

function manageButton(keyLetter, duration)
	duration = duration or 15
	local key = keyValues[keyLetter]
	local bitmask = toBitmask({key})
	enqueueButtons(bitmask, duration)
end

function manageButtons(keyLetters, duration)
	duration = duration or 15
	local keyLettersArray = splitStringToTable(keyLetters, ";")	
	local keys = {}
	for i, keyLetter in ipairs(keyLettersArray) do
		keys[i] = keyValues[keyLetter]
	end
	local bitmask = toBitmask(keys);
	enqueueButtons(bitmask, duration);
end

function enqueueButtons(keyMask, duration)
	local startFrame = emu:currentFrame()
	local endFrame = startFrame + duration + 1

	table.insert(keyEventQueue, 
	{
		keyMask = keyMask,
		startFrame = startFrame, 
		endFrame = endFrame,
		pressed = false
	});
end

function updateKeys()
	local indexesToRemove = {}

	for index, keyEvent in ipairs(keyEventQueue) do

		if emu:currentFrame() >= keyEvent.startFrame and emu:currentFrame() <= keyEvent.endFrame and not keyEvent.pressed then
			emu:addKeys(keyEvent.keyMask)
			keyEvent.pressed = true
		elseif emu:currentFrame() > keyEvent.endFrame then
			emu:clearKeys(keyEvent.keyMask)
			table.insert(indexesToRemove, index)
		end
	end

	for _, i in ipairs(indexesToRemove) do
		table.remove(keyEventQueue, i)
	end

	updateAutorun()
end

callbacks:add("frame", updateKeys)

-- ***********************
-- Course automatique (Pokémon Rouge Feu FR, AGB-BPRF rév. 0)
-- ***********************
-- Ajoute B tant qu'une direction est maintenue, uniquement en exploration libre :
-- le jeu fait alors courir le personnage (FLAG_SYS_B_DASH, IsRunningDisallowed).
-- Lecture seule de la RAM. Adresses vérifiées sur la version FR, différentes de l'US
-- pour gMain, gSaveBlock1Ptr et CB2_Overworld (voir prototypes/pokemon-autorun/RAPPORT.md).

local AR_GAME_CODE <const> = "AGB-BPRF"
local AR_MAIN_CALLBACK2 <const> = 0x03003044  -- gMain.callback2 (US : 0x030030F4)
local AR_CB2_OVERWORLD <const> = 0x08056695   -- CB2_Overworld | 1 (US : 0x080565B5)
local AR_LOCK_FIELD_CTRL <const> = 0x03000F9C -- sLockFieldControls (0 = commandes libres)
local AR_SCRIPT_STATUS <const> = 0x03000EA8   -- sGlobalScriptContextStatus (0 = script en cours)
local AR_AVATAR_FLAGS <const> = 0x02037078    -- gPlayerAvatar.flags
local AR_SAVEBLOCK1_PTR <const> = 0x03004F58  -- gSaveBlock1Ptr (US : 0x03005008)
local AR_B_DASH_BYTE <const> = 0x0FE5         -- flags (0x0EE0) + FLAG_SYS_B_DASH (0x82F) / 8
local AR_B_DASH_BIT <const> = 0x80            -- FLAG_SYS_B_DASH % 8 = 7

local AR_KEY_B <const> = 0x002
local AR_DPAD <const> = 0x0F0
local AR_ON_FOOT <const> = 0x01
local AR_FORCED <const> = 0x40

-- Une direction doit être tenue ce nombre d'images (en exploration) avant d'ajouter B :
-- un tap isolé (environ 16 images) reste une marche d'une case.
local AR_RUN_AFTER_FRAMES <const> = 20
-- Trou toléré entre deux taps d'une direction maintenue sur la page
-- (premier repeat à 280 ms, soit environ 34 images en vitesse x2).
local AR_GAP_TOLERANCE <const> = 40

local arGameOk = nil
local arHeldFrames = 0
local arGapFrames = 0
local arAutoB = false

local function arFieldAllowsRun()
	if emu:read32(AR_MAIN_CALLBACK2) ~= AR_CB2_OVERWORLD then return false end
	if emu:read8(AR_LOCK_FIELD_CTRL) ~= 0 then return false end
	if emu:read8(AR_SCRIPT_STATUS) == 0 then return false end
	local flags = emu:read8(AR_AVATAR_FLAGS)
	if (flags & AR_ON_FOOT) == 0 or (flags & AR_FORCED) ~= 0 then return false end
	local saveBlock1 = emu:read32(AR_SAVEBLOCK1_PTR)
	if (saveBlock1 >> 24) ~= 0x02 then return false end
	return (emu:read8(saveBlock1 + AR_B_DASH_BYTE) & AR_B_DASH_BIT) ~= 0
end

local function arQueueHoldsB()
	for _, keyEvent in ipairs(keyEventQueue) do
		if keyEvent.pressed and (keyEvent.keyMask & AR_KEY_B) ~= 0 then return true end
	end
	return false
end

local function arReleaseB()
	if arAutoB then
		arAutoB = false
		-- Ne jamais effacer un B envoyé par un joueur.
		if not arQueueHoldsB() then emu:clearKeys(AR_KEY_B) end
	end
end

-- Appelée à la fin de updateKeys, donc après les taps de l'image.
function updateAutorun()
	if not AUTORUN_ENABLED then
		arReleaseB()
		return
	end
	if arGameOk == nil then arGameOk = (emu:getGameCode() == AR_GAME_CODE) end
	if not arGameOk then return end

	local dpad = (emu:getKeys() & AR_DPAD) ~= 0
	if not dpad then
		-- Aucune lecture RAM quand aucune direction n'est tenue.
		arGapFrames = arGapFrames + 1
		if arGapFrames > AR_GAP_TOLERANCE then arHeldFrames = 0 end
		arReleaseB()
		return
	end

	arGapFrames = 0
	if not arFieldAllowsRun() then
		arHeldFrames = 0
		arReleaseB()
		return
	end

	arHeldFrames = arHeldFrames + 1
	if arHeldFrames >= AR_RUN_AFTER_FRAMES then
		-- Réaffirmé à chaque image : survit à la fin d'un tap B d'un joueur.
		emu:addKeys(AR_KEY_B)
		arAutoB = true
	end
end

function setAutoRun(value)
	if value == "on" or value == "1" or value == "true" then
		AUTORUN_ENABLED = true
	elseif value == "off" or value == "0" or value == "false" then
		AUTORUN_ENABLED = false
		arHeldFrames = 0
		arReleaseB()
	end
	return AUTORUN_ENABLED and "on" or "off"
end

-- ***********************
-- Utility
-- ***********************

function splitStringToTable(inputstr, sep)
    if sep == nil then
        sep = "%s"
    end
    local t={}
    for str in string.gmatch(inputstr, "([^"..sep.."]+)") do
        table.insert(t, str)
    end
    return t
end

function numberStringToHex(string)
	return string.format('%x', tonumber(string, 16))
end

function toBoolean(str)
    local bool = false
    if string.lower(str) == "true" then
        bool = true
    end
    return bool
end

function computeChecksum()
	local checksum = 0
	for i, v in ipairs({emu:checksum(C.CHECKSUM.CRC32):byte(1, 4)}) do
		checksum = checksum * 256 + v
	end
	return checksum
end

function toBitmask(keys)
    local mask = 0
    for _, key in ipairs(keys) do	
        mask = mask | (1 << tonumber(key))
    end
    return mask
end

function convertBinaryToByteString(binaryString)
    local bytes = {}
    for i = 1, #binaryString do
        table.insert(bytes, string.format("%02x", binaryString:byte(i)))
    end
    return table.concat(bytes, ",")
end

function convertByteStringToBinary(bracketedBytes)
    local hexString = bracketedBytes:match("%[(.+)%]")
    if not hexString then
        logError("Failed to parse bracketed bytes: " .. tostring(bracketedBytes))
        return nil
    end
    
    local bytes = {}
    for hexByte in hexString:gmatch("([^,]+)") do
        local byte = tonumber(hexByte, 16)  -- Parse as hex (base 16)
        if byte then
            table.insert(bytes, string.char(byte))
        else
            logError("Invalid hex byte: " .. tostring(hexByte))
            return nil
        end
    end
    return table.concat(bytes)
end

function formatMemoryDomains(domains)
    local names = {}
    for name, _ in pairs(domains) do
        table.insert(names, name)
    end
    return table.concat(names, ",")
end

-- ***********************
-- Logging
-- ***********************

function formatLogMessage(message)
    if truncateLogs and #message > 500 then
        return string.sub(message, 1, 97) .. "..."
    end
    return message
end

function logDebug(message)
    if logLevel <= 1 then
        local timestamp = "[" .. os.date("%X", os.time()) .. "] "
        console:log(timestamp .. formatLogMessage(message))
    end
end

function logInformation(message)
    if logLevel <= 2 then
        local timestamp = "[" .. os.date("%X", os.time()) .. "] "
        console:log(timestamp .. formatLogMessage(message))
    end
end

function logWarning(message)
    if logLevel <= 3 then
        local timestamp = "[" .. os.date("%X", os.time()) .. "] "
        console:warn(timestamp .. formatLogMessage(message))
    end
end

function logError(message)
    if logLevel <= 4 then
        local timestamp = "[" .. os.date("%X", os.time()) .. "] "
        console:error(timestamp .. formatLogMessage(message))
    end
end

function logWithOverride(message, overrideLogLevel)
    if logLevel <= overrideLogLevel then
        local timestamp = "[" .. os.date("%X", os.time()) .. "] "
        console:log(timestamp .. formatLogMessage(message))
    end
end

-- ***********************
-- Start
-- ***********************

beginSocket()