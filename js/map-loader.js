// Ticket to Ride - Map Loader
// Reads a map file written by the map editor (file versions 1-5) and converts it
// into the game's internal format: cities, routes, tickets and setup config.
// The contract is the editor's docs/GAME-COMPATIBILITY.md; the parsing mirrors
// the editor's own readMapFile so both sides read a file the same way.

const MAP_FILE_FORMAT = 'ticket-to-ride-map';
const MAX_FILE_VERSION = 5;

// A version 1 file has no board of its own; it was made on the default lying board.
const DEFAULT_BOARD_WIDTH = 1100;
const DEFAULT_BOARD_HEIGHT = 731;

// What a file must hold at least one of to be one of ours (mirrors the editor).
const CONTENT_KEYS = ['stops', 'routes', 'tickets', 'ticketSets', 'background',
    'backgroundImage', 'notes', 'rules', 'lineStyles', 'routeTypeStyles',
    'wagonStyles', 'stopTypeStyles'];
const NOT_A_MAP = 'This is not a map file: it holds no map, network, background or tickets.';

// The standard route table, lengths 1-8: the game's table extended the way the
// editor's is, so a 7- or 8-wagon route still scores (1-6 are the same for both).
const ROUTE_POINTS_TABLE = { 1: 1, 2: 2, 3: 4, 4: 7, 5: 10, 6: 15, 7: 18, 8: 21 };

// The game's palette: the eight card colors, plus gray for neutral routes.
const STANDARD_COLORS = {
    'red': '#e74c3c',
    'orange': '#e67e22',
    'yellow': '#f1c40f',
    'green': '#27ae60',
    'blue': '#3498db',
    'purple': '#9b59b6',
    'black': '#2c3e50',
    'white': '#bdc3c7',
    'gray': '#7f8c8d'
};
const PLAYER_COLORS = ['red', 'blue', 'green', 'yellow', 'black'];
const CARD_COLOR_NAMES = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'black', 'white'];

function toNumber(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
}

// A route is a tunnel by its look when its type names one, or it carries the old
// wagon style (mirrors the editor's tunnelByLook).
function tunnelByLook(route) {
    const type = typeof route.type === 'string' ? route.type : '';
    return type === 'tunnel' || type.endsWith('-tunnel') || route.wagonStyle === 'tunnel';
}

// A route is a ferry by its look when its type names a boat (mirrors ferryByLook).
function ferryByLook(route) {
    const type = typeof route.type === 'string' ? route.type : '';
    return type === 'boat' || type.endsWith('-boat');
}

// The editor's nine route colors, and what the game takes for each. A color the
// game does not know is treated as neutral, so a map from a newer build still plays.
function normalizeRouteColor(color) {
    if (color === 'neutral') return 'gray';
    if (CARD_COLOR_NAMES.includes(color)) return color;
    return 'gray';
}

// The render block carries only what the file holds; a field the map never set
// stays absent and map-render takes its own default.
function copyString(target, source, key) {
    if (typeof source[key] === 'string' && source[key] !== '') target[key] = source[key];
}
function copyNumber(target, source, key) {
    const n = toNumber(source[key]);
    if (n !== undefined) target[key] = n;
}

// Parses a raw file value into { kind, version, payload, board }.
// Mirrors the editor's readMapFile: an enveloped file (version 2 and up) or one of
// the flat version 1 files. Throws the contract's messages when the file is not
// a map file this game can read.
function parseMapFile(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(NOT_A_MAP);
    const value = raw;
    if (value.format === MAP_FILE_FORMAT) {
        const version = Number(value.version);
        if (!Number.isFinite(version) || version < 1) {
            throw new Error('This file says it is a map file but does not say which version. It may be damaged.');
        }
        if (version > MAX_FILE_VERSION) {
            throw new Error(`This file was written by a newer version of the editor (file version ${version}). This one reads up to version ${MAX_FILE_VERSION}. Update the editor, or export the file again from the version that wrote it.`);
        }
        if (value.payload !== undefined && (!value.payload || typeof value.payload !== 'object' || Array.isArray(value.payload))) {
            throw new Error('This file says it is a map file, but what it holds is not a map. It may be damaged.');
        }
        const payload = value.payload || {};
        if (!CONTENT_KEYS.some(key => payload[key] !== undefined)) throw new Error(NOT_A_MAP);
        return { kind: value.kind, version: version, payload: payload, board: value.board };
    }
    // Version 1: the payload was the file, with `kind` mixed in beside the data.
    const { kind, ...payload } = value;
    if (!CONTENT_KEYS.some(key => payload[key] !== undefined)) throw new Error(NOT_A_MAP);
    return { kind: kind, version: 1, payload: payload, board: undefined };
}

function buildConfig(payload) {
    const num = (v, fallback) => {
        const n = toNumber(v);
        return n === undefined ? fallback : n;
    };

    // Setup fields and their defaults (contract: "When absent").
    const wagonsPerPlayer = Math.max(1, Math.round(num(payload.wagonsPerPlayer, 45)));
    const startingTickets = Math.max(1, Math.round(num(payload.startingTickets, 3)));
    // Never more kept than dealt.
    const keptTickets = Math.min(startingTickets, Math.max(1, Math.round(num(payload.keptTickets, 2))));
    // The station costs are defined for the first, second and third station only.
    const stationsPerPlayer = Math.min(3, Math.max(0, Math.round(num(payload.stationsPerPlayer, 0))));

    // The game supports two to five players (its five player colors).
    let min = 2;
    let max = 5;
    if (payload.players && typeof payload.players === 'object' && !Array.isArray(payload.players)) {
        const pmin = toNumber(payload.players.min);
        const pmax = toNumber(payload.players.max);
        if (pmin !== undefined) min = Math.min(5, Math.max(2, Math.round(pmin)));
        if (pmax !== undefined) max = Math.min(5, Math.max(2, Math.round(pmax)));
        if (max < min) max = min;
    }

    // Passed through as the map wrote it; lanesUsableAt below applies it.
    const laneRule = (payload.laneRule && typeof payload.laneRule === 'object' && !Array.isArray(payload.laneRule))
        ? payload.laneRule : null;

    const name = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : 'Unnamed map';

    return {
        name: name,
        wagonsPerPlayer: wagonsPerPlayer,
        startingTickets: startingTickets,
        keptTickets: keptTickets,
        stationsPerPlayer: stationsPerPlayer,
        players: { min: min, max: max },
        laneRule: laneRule
    };
}

// How many lanes of a route with `lanes` lanes are in play at `players` players
// under a lane rule. Mirrors the editor's lanesUsableAt exactly: an exact player
// count wins, then the largest "N+" rule with N at or below the player count,
// then the standard rule (one lane below four players, all lanes from four).
function lanesUsableAt(players, lanes, rule) {
    if (rule) {
        const exact = rule[String(players)];
        if (exact !== undefined) return exact === 'all' ? lanes : Math.max(1, Math.min(lanes, exact));
        let best;
        let from = -1;
        for (const [key, value] of Object.entries(rule)) {
            if (!key.endsWith('+')) continue;
            const at = Number(key.slice(0, -1));
            if (Number.isFinite(at) && at <= players && at > from) { from = at; best = value; }
        }
        if (best !== undefined) return best === 'all' ? lanes : Math.max(1, Math.min(lanes, best));
    }
    return players >= 4 ? lanes : 1;
}

// Converts a parsed file into the game's map plus its destination tickets.
// Stops become cities (percent coordinates in the board frame), routes become
// game routes with lanes linked by the shared stop pair (never by id), and the
// setup fields become the game's config.
function convertMap(parsed) {
    const payload = parsed.payload;

    // The board frame the payload was drawn in; a version 1 file has none and
    // used the default lying board.
    let width = toNumber(parsed.board && parsed.board.width);
    let height = toNumber(parsed.board && parsed.board.height);
    if (!width || width <= 0 || !height || height <= 0) {
        width = DEFAULT_BOARD_WIDTH;
        height = DEFAULT_BOARD_HEIGHT;
    }

    const stops = Array.isArray(payload.stops) ? payload.stops : [];
    const idToName = {};
    const cities = {};
    const renderStops = {};
    for (const stop of stops) {
        if (!stop || typeof stop !== 'object') continue;
        const name = typeof stop.name === 'string' ? stop.name.trim() : '';
        if (!name) continue;
        const key = stop.id === undefined || stop.id === null ? undefined : String(stop.id);
        if (key !== undefined && idToName[key] === undefined) idToName[key] = name;
        if (cities[name] === undefined) {
            const x = toNumber(stop.x);
            const y = toNumber(stop.y);
            if (x === undefined || y === undefined) continue; // unusable; routes naming it fail below
            cities[name] = { x: 100 * x / width, y: 100 * y / height, name: name };
        }
        // How the board draws this stop: its type, size, symbol and label. A
        // stop the file gives no draw details to is left to the defaults and
        // not listed at all, as a route without render fields is not.
        const rs = renderStops[name] || (renderStops[name] = {});
        copyString(rs, stop, 'type');
        copyString(rs, stop, 'size');
        copyString(rs, stop, 'symbol');
        copyString(rs, stop, 'letter');
        copyNumber(rs, stop, 'labelAngle');
        copyNumber(rs, stop, 'labelDistance');
        copyNumber(rs, stop, 'endGapMm');
        if (!Object.keys(rs).length) delete renderStops[name];
    }

    const nameOf = (id) => {
        const key = id === undefined || id === null ? undefined : String(id);
        return key === undefined ? undefined : idToName[key];
    };

    const rawRoutes = Array.isArray(payload.routes) ? payload.routes : [];
    const routes = [];
    const renderRoutes = {};
    for (let i = 0; i < rawRoutes.length; i++) {
        const r = rawRoutes[i];
        if (!r || typeof r !== 'object') {
            throw new Error('This file says it is a map file, but what it holds is not a map. It may be damaged.');
        }
        const city1 = nameOf(r.a);
        const city2 = nameOf(r.b);
        if (city1 === undefined || city2 === undefined || city1 === city2) {
            throw new Error('This map names a stop on a route that the map does not define. It may be damaged.');
        }
        const length = toNumber(r.length);
        if (length === undefined || length < 1 || !Number.isInteger(length)) {
            throw new Error('This map has a route without a usable length. It may be damaged.');
        }

        const route = {
            id: i + 1, // sequential; lanes are linked below by their shared stop pair
            cities: [city1, city2],
            length: length,
            color: normalizeRouteColor(typeof r.color === 'string' ? r.color : undefined),
            parallel: null
        };

        // The flags are authoritative when present (true or false); absent ones
        // fall back to the route's look (contract "Route flags").
        route.tunnel = r.tunnel !== undefined ? Boolean(r.tunnel) : tunnelByLook(r);
        route.ferry = r.ferry !== undefined ? Boolean(r.ferry) : ferryByLook(r);

        if (Array.isArray(r.locomotiveSlots)) {
            const slots = [];
            for (const s of r.locomotiveSlots) {
                const n = toNumber(s);
                if (n !== undefined && Number.isInteger(n) && n >= 0) slots.push(n);
            }
            if (slots.length) route.locomotiveSlots = slots;
        }

        // A route's own point value, when the map sets one; otherwise the length table.
        const points = toNumber(r.points);
        if (points !== undefined && points > 0) route.points = Math.round(points);

        // The line it runs and the style ids the board's tables resolve it with.
        // `r.points` is the editor's bend array; the game's `route.points` above
        // is its numeric score, and the two never meet.
        const rr = {};
        if (Array.isArray(r.points)) {
            const bends = [];
            for (const point of r.points) {
                const bx = toNumber(point && point.x);
                const by = toNumber(point && point.y);
                if (bx !== undefined && by !== undefined) bends.push({ x: 100 * bx / width, y: 100 * by / height });
            }
            if (bends.length) rr.bends = bends;
        }
        if (typeof r.curved === 'boolean') rr.curved = r.curved;
        copyString(rr, r, 'type');
        copyString(rr, r, 'wagonStyle');
        copyString(rr, r, 'lineStyle');
        if (Object.keys(rr).length) renderRoutes[route.id] = rr;

        routes.push(route);
    }

    // Lanes: routes naming the same two stops, in either order, are the lanes of
    // one multi-lane route. The first in file order is the base lane; the rest
    // point at it (the game's parallel field).
    const firstOfPair = {};
    for (const route of routes) {
        const key = [route.cities[0], route.cities[1]].sort().join('\u0001');
        if (firstOfPair[key] === undefined) firstOfPair[key] = route.id;
        route.parallel = firstOfPair[key] === route.id ? null : firstOfPair[key];
    }

    const rawTickets = Array.isArray(payload.tickets) ? payload.tickets : [];
    const tickets = [];
    for (let i = 0; i < rawTickets.length; i++) {
        const t = rawTickets[i];
        if (!t || typeof t !== 'object') {
            throw new Error('This file says it is a map file, but what it holds is not a map. It may be damaged.');
        }
        const city1 = nameOf(t.a);
        const city2 = nameOf(t.b);
        if (city1 === undefined || city2 === undefined) {
            throw new Error('This map names a stop on a ticket that the map does not define. It may be damaged.');
        }
        const points = toNumber(t.points);
        tickets.push({
            id: i + 1,
            city1: city1,
            city2: city2,
            points: points !== undefined ? Math.round(points) : 0
        });
    }

    if (!Object.keys(cities).length || !routes.length) {
        throw new Error('This map holds no cities and routes to play.');
    }

    // What the board draws with (map-render.js reads it). Only the fields the
    // file holds; everything the map never set stays at the editor's defaults.
    const render = {};
    copyString(render, payload, 'format');
    if (payload.panelMm && typeof payload.panelMm === 'object' && !Array.isArray(payload.panelMm)) render.panelMm = payload.panelMm;
    if (payload.wagonMm && typeof payload.wagonMm === 'object' && !Array.isArray(payload.wagonMm)) render.wagonMm = payload.wagonMm;
    copyNumber(render, payload, 'stopMm');
    copyNumber(render, payload, 'nameMm');
    copyNumber(render, payload, 'laneGapMm');
    copyNumber(render, payload, 'endGapMm');
    if (Array.isArray(payload.routeTypeStyles) && payload.routeTypeStyles.length) render.routeTypeStyles = payload.routeTypeStyles;
    if (Array.isArray(payload.wagonStyles) && payload.wagonStyles.length) render.wagonStyles = payload.wagonStyles;
    if (Array.isArray(payload.stopTypeStyles) && payload.stopTypeStyles.length) render.stopTypeStyles = payload.stopTypeStyles;
    if (Array.isArray(payload.lineStyles) && payload.lineStyles.length) render.lineStyles = payload.lineStyles;
    if (payload.backgroundImage && typeof payload.backgroundImage === 'object' && !Array.isArray(payload.backgroundImage)) {
        render.backgroundImage = payload.backgroundImage;
    }
    if (Object.keys(renderStops).length) render.stops = renderStops;
    if (Object.keys(renderRoutes).length) render.routes = renderRoutes;

    const map = {
        cities: cities,
        routes: routes,
        routeScoring: Object.assign({}, ROUTE_POINTS_TABLE),
        colors: Object.assign({}, STANDARD_COLORS),
        playerColors: PLAYER_COLORS.slice(),
        aspect: width / height,
        config: buildConfig(payload)
    };
    if (Object.keys(render).length) map.render = render;
    return { map: map, tickets: tickets };
}

// Puts a loaded map in play: the game's map bindings are reassigned, and the
// same values land on the global object for a Node test build.
function installMap(map, tickets) {
    MAP_DATA = map;
    DESTINATION_TICKETS = tickets;
    if (typeof globalThis !== 'undefined') {
        globalThis.MAP_DATA = map;
        globalThis.DESTINATION_TICKETS = tickets;
    }
}

// Reads a map file (JSON text) and installs it. Returns { map, tickets }.
// Throws an Error whose message is safe to show to the player.
function loadMap(text) {
    let raw;
    try {
        raw = JSON.parse(text);
    } catch (e) {
        throw new Error('This file is not valid JSON, so it may be damaged.');
    }
    const parsed = parseMapFile(raw);
    // The game takes map files; the editor's other kinds are not playable here.
    if (parsed.kind === 'background' || parsed.kind === 'network' || parsed.kind === 'tickets') {
        throw new Error(`This file is not a map: it is a ${parsed.kind} file.`);
    }
    const { map, tickets } = convertMap(parsed);
    installMap(map, tickets);
    return { map: map, tickets: tickets };
}

// --- Browser wiring ---

// A ?map= URL parameter loads a map file (a path or a URL) once the page is ready.
if (typeof window !== 'undefined' && typeof window.document !== 'undefined') {
    window.addEventListener('DOMContentLoaded', function () {
        const params = new URLSearchParams(window.location.search);
        const source = params.get('map');
        if (!source) return;
        fetch(source)
            .then(function (response) {
                if (!response.ok) throw new Error('The map file could not be fetched.');
                return response.text();
            })
            .then(function (text) {
                loadMap(text);
                if (typeof ui !== 'undefined' && ui && ui.canvas) {
                    if (typeof ui.resizeCanvas === 'function') ui.resizeCanvas();
                }
                if (typeof ui !== 'undefined' && ui && typeof ui.refreshSetupScreen === 'function') {
                    ui.refreshSetupScreen();
                }
            })
            .catch(function (err) {
                console.error('Could not load map:', err.message);
                if (typeof ui !== 'undefined' && ui && typeof ui.showToast === 'function') {
                    ui.showToast(err.message);
                }
            });
    });
}

// Export for use in other modules and in tests
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        MAP_FILE_FORMAT,
        MAX_FILE_VERSION,
        ROUTE_POINTS_TABLE,
        parseMapFile,
        convertMap,
        installMap,
        loadMap,
        lanesUsableAt,
        normalizeRouteColor,
        tunnelByLook,
        ferryByLook
    };
}
