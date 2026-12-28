    // --- preferences (Stremio Enhanced's settings page, or the panel without it)
    const PREFS = [
        { key: "pauseWhen", type: "select", label: "Room: Pause if someone drops", def: "anyone",
            options: [{ label: "Anyone", value: "anyone" }, { label: "Only the host", value: "host" }, { label: "Off", value: "off" }],
            description: "Pauses everyone if someone watching leaves or disconnects." },
        { key: "waitFor", type: "select", label: "Room: Wait for loading", def: "off",
            options: [{ label: "Everyone", value: "everyone" }, { label: "Only the host", value: "host" }, { label: "Off", value: "off" }],
            description: "Holds playback until these players have loaded." },
        { key: "rememberHost", type: "toggle", label: "Room: Remember the host", def: false,
            description: "Nobody takes over if the host leaves; the room may pause, and stops its video after 5 minutes. WARNING: without your own server, turn this on before anyone joins and leave it on, or an earlier member could pose as the host to newcomers." },
        { key: "maxDiff", type: "select", label: "Room: Max time difference", def: "0",
            options: [{ label: "Off", value: "0" }, { label: "2 seconds", value: "2" }, { label: "5 seconds", value: "5" }, { label: "10 seconds", value: "10" }, { label: "30 seconds", value: "30" }],
            description: "Pauses the others while someone this far behind catches up." },
        { key: "catchupAt", type: "select", label: "Room: Speed up when behind by", def: "0.75",
            options: [{ label: "0.5 seconds", value: "0.5" }, { label: "0.75 seconds", value: "0.75" }, { label: "1 second", value: "1" }, { label: "2 seconds", value: "2" }, { label: "3 seconds", value: "3" }, { label: "5 seconds", value: "5" }],
            description: "Further behind than this, a player speeds up slightly." },
        { key: "aheadAt", type: "select", label: "Room: Slow down when ahead by", def: "0.25",
            options: [{ label: "0.1 seconds", value: "0.1" }, { label: "0.25 seconds", value: "0.25" }, { label: "0.5 seconds", value: "0.5" }, { label: "1 second", value: "1" }, { label: "2 seconds", value: "2" }],
            description: "Further ahead than this, a player slows down slightly." },
        { key: "server", type: "input", label: "Server", def: "",
            description: "Empty: public relays, end-to-end encrypted. Or your own server or relays." },
        { key: "autoFollow", type: "toggle", label: "Open what the room plays", def: true,
            description: "Opens the title picked in the room." },
        { key: "autoSource", type: "toggle", label: "Play the room's file automatically", def: true,
            description: "Finds the same file in your sources and plays it." },
        { key: "leaveOnClose", type: "toggle", label: "Leave the room when Stremio closes", def: true,
            description: "Off: rejoins your last room within 6 hours." },
        { key: "jumpBehind", type: "select", label: "Jump ahead when behind by more than", def: "0",
            options: [{ label: "Off (always catch up)", value: "0" }, { label: "10 seconds", value: "10" }, { label: "15 seconds", value: "15" }, { label: "30 seconds", value: "30" }, { label: "60 seconds", value: "60" }],
            description: "Jumps instead of speeding up when you're this far behind." },
        { key: "showGap", type: "select", label: "Show your gap to the room", def: "always",
            options: [{ label: "Always", value: "always" }, { label: "While catching up", value: "catchup" }, { label: "Never", value: "never" }],
            description: "Shows in the player how far you are from the room." },
        { key: "toasts", type: "toggle", label: "Notifications", def: true,
            description: "Pop-ups when others play, pause or seek." },
        { key: "hideCode", type: "toggle", label: "Hide the room code", def: false,
            description: "Masks the code on screen, for streaming or recording." },
        { key: "dock", type: "select", label: "Watch together button", def: "bars",
            options: [{ label: "In Stremio's bars", value: "bars" }, { label: "Floating (drag to move)", value: "floating" }] },
        { key: "idleLook", type: "select", label: "Floating button while Stremio hides its controls", def: "transparent",
            options: [{ label: "Fade out", value: "transparent" }, { label: "Hide", value: "invisible" }] },
        { key: "logLevel", type: "select", label: "Console log", def: "warn",
            options: [{ label: "Problems only", value: "warn" }, { label: "What it does", value: "info" }, { label: "Everything (for troubleshooting)", value: "debug" }],
            description: "Never includes codes or passwords." },
        // advanced: details most people never need
        { key: "roomSize", type: "select", label: "Advanced room: Room size", def: "max",
            options: [{ label: "Largest allowed", value: "max" }, { label: "2 people", value: "2" }, { label: "4 people", value: "4" }, { label: "6 people", value: "6" }, { label: "8 people", value: "8" }, { label: "12 people", value: "12" }, { label: "16 people", value: "16" }],
            description: "Most people let in (24 at most without a server)." },
        { key: "floodGuard", type: "toggle", label: "Advanced room: Limits against floods", def: true,
            description: "Slows down anyone flooding the room." },
    ];
    // OCRemio: built in, so there is no plugin settings page. Settings are in the watch party menu
    const seAPI = null;
    let prefsInPanel = !seAPI;
    function prefValue(p, v) {
        if (v === undefined || v === null) return undefined;
        if (p.type === "toggle") return v === true || v === "true";
        if (p.type === "input") return String(v).trim();
        return p.options.some((o) => o.value === v) ? v : undefined;
    }
    function applyPrefs(values) {
        let changed = false;
        const ruleBefore = roomRules();
        for (const p of PREFS) {
            const v = prefValue(p, values[p.key]);
            if (v !== undefined && settings[p.key] !== v) { settings[p.key] = v; changed = true; }
        }
        if (!changed) return;
        applyLogLevel();
        if (settings.server) addServer(settings.server);
        save();
        redrawServers();
        if (roomRules() !== ruleBefore) applyRoomRule();
        if (uiBuilt) { syncDock(); lastView = ""; render(); }
    }
    // room rules for rooms you host; changes apply right away
    const myMaxDiff = () => { const n = Number(settings.maxDiff); return isFinite(n) && n > 0 ? n : 0; };
    const myCatchupAt = () => { const n = Number(settings.catchupAt); return isFinite(n) && n > 0 ? n : 0.75; };
    const myAheadAt = () => { const n = Number(settings.aheadAt); return isFinite(n) && n > 0 ? n : 0.25; };
    const myWait = () => (/^(everyone|host|off)$/.test(settings.waitFor) ? settings.waitFor : "off");
    // "max": the largest a server takes; rooms without one stop at their own limit
    const mySize = () => { const n = Number(settings.roomSize); return Number.isInteger(n) && n >= 2 ? n : 10000; };
    // a new room's rules, all of them
    const newRoomRules = () => ({ pauseWhen: settings.pauseWhen, wait: myWait(), maxDiff: myMaxDiff(), catchupAt: myCatchupAt(), aheadAt: myAheadAt(), rememberHost: !!settings.rememberHost, size: mySize(), guard: settings.floodGuard !== false });
    const roomRules = () => JSON.stringify(newRoomRules());
    function applyRoomRule() {
        if (!isHost() || !inRoom() || !S.room) return;
        for (const [k, v] of Object.entries(newRoomRules())) if (S.room[k] !== v) send({ t: k, [k]: v });
    }

    async function initPrefs() {
        if (!seAPI) return;
        try {
            await seAPI.registerSettings(PREFS.map((p) => {
                const o = { key: p.key, type: p.type, label: p.label, defaultValue: p.def };
                if (p.description) o.description = p.description;
                if (p.options) o.options = p.options;
                return o;
            }));
        } catch (e) {
            // already registered after a reload
            if (!/already/i.test(String((e && e.message) || e))) { log.warn("Stremio Enhanced's settings page is unavailable, settings are in the menu instead:", e); prefsInPanel = true; lastView = ""; render(); return; }
        }
        try {
            const values = {};
            for (const p of PREFS) {
                const v = await seAPI.getSetting(p.key);
                // the settings page only shows stored values, so store the defaults
                if (v === null || v === undefined || (p.key in movedPrefs && v === movedPrefs[p.key])) await seAPI.saveSetting(p.key, settings[p.key]);
                else values[p.key] = v;
            }
            applyPrefs(values);
            if (typeof seAPI.onSettingsSaved === "function") seAPI.onSettingsSaved((all) => applyPrefs(all || {}));
        } catch (e) { log.warn("couldn't read the plugin settings:", e); }
    }

