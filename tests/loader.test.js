// tests/loader.test.js
// The map loader's contract: what the game reads from the editor's file
// versions 1-5. Runs in the context built by tests/run.js; loadMap, lanesUsableAt
// and friends are context globals.

function env(payload, opts) {
    opts = opts || {};
    const file = {
        format: 'ticket-to-ride-map',
        version: opts.version === undefined ? 3 : opts.version,
        board: opts.board || { width: 1000, height: 500 },
        payload: payload
    };
    if (opts.kind) file.kind = opts.kind;
    return JSON.stringify(file);
}

function basePayload() {
    return {
        stops: [
            { id: 'a', name: 'Alpha', x: 100, y: 100 },
            { id: 'b', name: 'Beta', x: 300, y: 200 },
            { id: 'c', name: 'Gamma', x: 500, y: 350 }
        ],
        routes: [
            { a: 'a', b: 'b', length: 2, color: 'red' },
            { a: 'b', b: 'a', length: 2, color: 'blue' }
        ],
        tickets: [
            { a: 'a', b: 'c', points: 3 }
        ]
    };
}

__test('a valid version 3 file loads with converted coordinates, lanes, tickets and config', () => {
    const payload = basePayload();
    payload.routes.push({ a: 'b', b: 'c', length: 3, color: 'green', type: 'tunnel' });
    payload.routes.push({ a: 'c', b: 'a', length: 4, color: 'neutral', ferry: true, points: 6.5 });
    payload.stationsPerPlayer = 2;
    payload.wagonsPerPlayer = 40;
    payload.players = { min: 2, max: 4 };
    const result = loadMap(env(payload));
    const map = result.map;

    __eq(Object.keys(map.cities).sort(), ['Alpha', 'Beta', 'Gamma'], 'cities');
    __eq(map.cities.Alpha, { x: 10, y: 20, name: 'Alpha' }, 'Alpha in percent coordinates (100/1000, 100/500)');
    __eq(map.routes.map(r => r.id), [1, 2, 3, 4], 'route ids are sequential');
    __eq(map.routes[0].parallel, null, 'first lane of a pair is the base');
    __eq(map.routes[1].parallel, 1, 'second lane links to the first');
    __eq(map.routes[2].tunnel, true, 'tunnel inferred from type');
    __eq(map.routes[3].ferry, true, 'ferry flag kept');
    __eq(map.routes[3].tunnel, false, 'no tunnel');
    __eq(map.routes[3].color, 'gray', 'neutral becomes gray');
    __eq(map.routes[3].points, 7, 'points rounded to an integer');
    __eq(result.tickets, [{ id: 1, city1: 'Alpha', city2: 'Gamma', points: 3 }], 'tickets');
    __eq(map.aspect, 2, 'aspect from the board');
    __eq(map.config, {
        name: 'Unnamed map',
        wagonsPerPlayer: 40,
        startingTickets: 3,
        keptTickets: 2,
        stationsPerPlayer: 2,
        players: { min: 2, max: 4 },
        laneRule: null
    }, 'config defaults and setup values');
    __eq([1, 2, 3, 4, 5, 6, 7, 8].map(n => map.routeScoring[n]), [1, 2, 4, 7, 10, 15, 18, 21], 'route table extended to 8 wagons');
});

__test('the loaded map is what activeMap and the destination deck see', () => {
    const result = loadMap(env(basePayload()));
    __ok(activeMap() === result.map, 'activeMap returns the installed map');
    __ok(DESTINATION_TICKETS === result.tickets, 'DESTINATION_TICKETS is the installed tickets');
    const deck = new CardDeck();
    deck.initialize();
    __eq(deck.destinationDeck.length, result.tickets.length, 'the destination deck is built from the new tickets');
});

__test('setup values clamp into the game-supported range', () => {
    const payload = basePayload();
    payload.stationsPerPlayer = 9;
    payload.wagonsPerPlayer = 0;
    payload.players = { min: 1, max: 9 };
    payload.keptTickets = 7;
    const map = loadMap(env(payload)).map;
    __eq(map.config.stationsPerPlayer, 3, 'stations capped at three');
    __eq(map.config.wagonsPerPlayer, 1, 'wagons floored at one');
    __eq(map.config.players, { min: 2, max: 5 }, 'players clamped to 2-5');
    __eq(map.config.keptTickets, 3, 'kept tickets never exceed the starting count');
});

__test('a version 1 flat file loads on the default board', () => {
    // Coordinates chosen so 100 * x / w and 100 * y / h are binary-exact on
    // the default 1100x731 board: 36550/731 = 50, 22000/1100 = 20, 73100/731 = 100.
    const file = {
        stops: [
            { id: 'a', name: 'Alpha', x: 110, y: 365.5 },
            { id: 'b', name: 'Beta', x: 220, y: 731 }
        ],
        routes: [{ a: 'a', b: 'b', length: 3, color: 'blue' }],
        tickets: [{ a: 'a', b: 'b', points: 4 }]
    };
    const result = loadMap(JSON.stringify(file));
    __eq(result.map.cities.Alpha, { x: 10, y: 50, name: 'Alpha' }, 'coordinates on the 1100x731 board');
    __eq(result.map.cities.Beta, { x: 20, y: 100, name: 'Beta' }, 'second stop in percent coordinates');
    __eq(result.map.aspect, 1100 / 731, 'default board aspect');
    __eq(result.tickets, [{ id: 1, city1: 'Alpha', city2: 'Beta', points: 4 }], 'tickets');
});

__test('a newer editor version is refused with the contract message', () => {
    const err = __throws(() => loadMap(env(basePayload(), { version: 6 })));
    __eq(err.message, 'This file was written by a newer version of the editor (file version 6). This one reads up to version 5. Update the editor, or export the file again from the version that wrote it.');
});

__test('an enveloped file without a version is refused', () => {
    const file = { format: 'ticket-to-ride-map', payload: basePayload() };
    const err = __throws(() => loadMap(JSON.stringify(file)));
    __eq(err.message, 'This file says it is a map file but does not say which version. It may be damaged.');
});

__test('files that are not maps are refused with their own messages', () => {
    __eq(__throws(() => loadMap('{"foo": 1}')).message,
        'This is not a map file: it holds no map, network, background or tickets.');
    __eq(__throws(() => loadMap('[1, 2, 3]')).message,
        'This is not a map file: it holds no map, network, background or tickets.');
    __eq(__throws(() => loadMap('not json')).message,
        'This file is not valid JSON, so it may be damaged.');
    __eq(__throws(() => loadMap('{"format": "ticket-to-ride-map", "version": 3, "kind": "network", "payload": {"routes": []}}')).message,
        'This file is not a map: it is a network file.');
    __eq(__throws(() => loadMap('{"kind": "background", "stops": []}')).message,
        'This file is not a map: it is a background file.');
});

__test('damaged maps are refused with their own messages', () => {
    let payload = basePayload();
    payload.routes.push({ a: 'a', b: 'zzz', length: 2, color: 'red' });
    __eq(__throws(() => loadMap(env(payload))).message,
        'This map names a stop on a route that the map does not define. It may be damaged.');

    payload = basePayload();
    payload.routes = [{ a: 'a', b: 'b', color: 'red' }];
    __eq(__throws(() => loadMap(env(payload))).message,
        'This map has a route without a usable length. It may be damaged.');

    payload = basePayload();
    payload.routes = [{ a: 'a', b: 'b', length: 2.5, color: 'red' }];
    __eq(__throws(() => loadMap(env(payload))).message,
        'This map has a route without a usable length. It may be damaged.');

    payload = basePayload();
    payload.tickets.push({ a: 'a', b: 'zzz', points: 1 });
    __eq(__throws(() => loadMap(env(payload))).message,
        'This map names a stop on a ticket that the map does not define. It may be damaged.');

    payload = basePayload();
    payload.routes = [42];
    __eq(__throws(() => loadMap(env(payload))).message,
        'This file says it is a map file, but what it holds is not a map. It may be damaged.');

    payload = { stops: [], routes: [], tickets: [] };
    __eq(__throws(() => loadMap(env(payload))).message,
        'This map holds no cities and routes to play.');
});

__test('route flags are authoritative when present, inferred from the look when absent', () => {
    const payload = basePayload();
    payload.routes = [
        { a: 'a', b: 'b', length: 2, color: 'red', tunnel: false, type: 'tunnel' },
        { a: 'a', b: 'b', length: 2, color: 'blue', ferry: false, type: 'boat' },
        { a: 'a', b: 'b', length: 2, color: 'green', type: 'tunnel' },
        { a: 'a', b: 'b', length: 2, color: 'black', type: 'boat' },
        { a: 'a', b: 'b', length: 2, color: 'white', wagonStyle: 'tunnel' }
    ];
    const map = loadMap(env(payload)).map;
    __eq(map.routes.map(r => r.tunnel), [false, false, true, false, true], 'tunnels');
    __eq(map.routes.map(r => r.ferry), [false, false, false, true, false], 'ferries');
});

__test('locomotive slots and per-route points survive conversion', () => {
    const payload = basePayload();
    payload.routes = [
        { a: 'a', b: 'b', length: 3, color: 'red', locomotiveSlots: [1, 2] },
        { a: 'a', b: 'b', length: 3, color: 'blue', locomotiveSlots: [0, 'x', -1] },
        { a: 'a', b: 'b', length: 3, color: 'green', locomotiveSlots: ['x', -1] },
        { a: 'a', b: 'b', length: 2, color: 'black', points: 0 },
        { a: 'a', b: 'b', length: 2, color: 'white', points: -4 }
    ];
    const map = loadMap(env(payload)).map;
    __eq(map.routes[0].locomotiveSlots, [1, 2], 'usable slots kept');
    __eq(requiredLocomotives(map.routes[0]), 2, 'two slots demand two locomotives');
    __eq(map.routes[1].locomotiveSlots, [0], 'a zero slot is usable and kept');
    __eq(requiredLocomotives(map.routes[1]), 1, 'a slot-0 route demands one locomotive');
    __ok(!('locomotiveSlots' in map.routes[2]), 'no usable slots are dropped');
    __eq(requiredLocomotives(map.routes[2]), 0, 'no slots and no ferry demand none');
    __ok(!('points' in map.routes[3]), 'zero points dropped');
    __ok(!('points' in map.routes[4]), 'negative points dropped');
});

__test('lanesUsableAt follows exact rules, then N+ rules, then the standard', () => {
    __eq(lanesUsableAt(2, 2, null), 1, 'two players: one lane');
    __eq(lanesUsableAt(4, 2, null), 2, 'four players: all lanes');
    __eq(lanesUsableAt(5, 3, null), 3, 'five players: all lanes');
    __eq(lanesUsableAt(3, 2, { '3': 'all' }), 2, 'an exact player count wins');
    __eq(lanesUsableAt(3, 2, { '3': 1 }), 1, 'an exact count can shrink the pair');
    __eq(lanesUsableAt(2, 2, { '2': 1, '1+': 'all' }), 1, 'exact beats N+');
    __eq(lanesUsableAt(5, 3, { '4+': 2 }), 2, 'the largest N+ at or below the count');
    __eq(lanesUsableAt(3, 3, { '4+': 2 }), 1, 'an N+ above the count falls through to the standard');
    __eq(lanesUsableAt(5, 3, { '2+': 'all', '4+': 1 }), 1, 'the largest N+ wins');
    __eq(lanesUsableAt(4, 2, { '4': 7 }), 2, 'values clamp to the lane count');
});

__test('a map lane rule is what the game consults at its player count', () => {
    const payload = basePayload();
    payload.laneRule = { '2': 'all' };
    const map = loadMap(env(payload)).map;
    const game = new Game();
    game.playerManager.addPlayer('A', 'red', false);
    game.playerManager.addPlayer('B', 'blue', false);
    __eq(game.laneInfo(map.routes[0]), { lanes: 2, allowed: 2, claimed: 0 }, 'the rule opens both lanes at two players');
    __eq(game.laneInfo(map.routes[0]).allowed, 2, 'allowed follows the rule');
});

__test('a zero-stations map turns the station action off', () => {
    const payload = basePayload();
    payload.stationsPerPlayer = 0;
    loadMap(env(payload));
    const game = new Game();
    game.playerManager.addPlayer('A', 'red', false);
    __ok(!game.canBuildStation(game.playerManager.getPlayer(0)), 'zero stations: building is refused');
});
