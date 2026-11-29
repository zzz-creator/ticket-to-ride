// tests/mechanics.test.js
// The Europe rules and the editor-contract mechanics, on a small test map:
// locomotive slots and ferries, the shared lane quota, the tunnel flows
// (confirm and abandon) and the gray-tunnel exception, stations and their
// costs, and the endgame that resolves stations and tickets.
//
// Runs in the context tests/run.js builds, so every js/*.js global exists.

// ---- A small map that exercises every mechanic ----
function mechPayload() {
    return {
        stops: [
            { id: 'a', name: 'Alpha', x: 100, y: 100 },
            { id: 'b', name: 'Beta', x: 900, y: 100 },
            { id: 'c', name: 'Gamma', x: 100, y: 400 },
            { id: 'd', name: 'Delta', x: 900, y: 400 },
            { id: 'e', name: 'Epsilon', x: 500, y: 300 }
        ],
        routes: [
            { a: 'a', b: 'b', length: 4, color: 'red' },                                   // id 1
            { a: 'a', b: 'b', length: 4, color: 'red' },                                   // id 2, second Alpha-Beta lane
            { a: 'a', b: 'c', length: 3, color: 'yellow', ferry: true },                   // id 3, ferry
            { a: 'b', b: 'c', length: 3, color: 'green' },                                 // id 4
            { a: 'a', b: 'd', length: 3, color: 'blue', locomotiveSlots: [0, 'x', -1] },   // id 5, one usable slot
            { a: 'b', b: 'd', length: 3, color: 'purple', type: 'tunnel' },                // id 6, tunnel
            { a: 'a', b: 'b', length: 5, color: 'neutral' },                               // id 7, third Alpha-Beta lane
            { a: 'c', b: 'd', length: 3, color: 'orange' },                                // id 8
            { a: 'd', b: 'b', length: 3, color: 'white' },                                 // id 9
            { a: 'c', b: 'd', length: 3, color: 'neutral', type: 'tunnel' },               // id 10, gray tunnel
            { a: 'c', b: 'e', length: 3, color: 'red' }                                    // id 11, Gamma-Epsilon
        ],
        tickets: [
            { a: 'a', b: 'b', points: 10 },
            { a: 'a', b: 'c', points: 6 },
            { a: 'a', b: 'd', points: 8 },
            { a: 'a', b: 'e', points: 5 }
        ],
        stationsPerPlayer: 3,
        wagonsPerPlayer: 45
    };
}

function mechInstalled() {
    return loadMap(JSON.stringify({
        format: 'ticket-to-ride-map',
        version: 3,
        board: { width: 1000, height: 500 },
        payload: mechPayload()
    }));
}

// ---- UI stubs: capture everything the game would put on the screen ----
const calls = {
    message: null,
    toasts: [],
    routeClaim: null,
    tunnel: null,
    station: null,
    gameOver: null
};
let tunnelMode = 'confirm';
let stationConfirm = true;

function stubUi() {
    ui.initialize = function () {};
    ui.render = function () {};
    ui.addLogEntry = function () {};
    ui.setActionMessage = function (msg) { calls.message = msg; };
    ui.setActiveAction = function () {};
    ui.updateActionButtons = function () {};
    ui.refreshSetupScreen = function () {};
    ui.clearRouteSelection = function () {};
    ui.showToast = function (msg) { calls.toasts.push(msg); };
    ui.showGameOverModal = function (scores) { calls.gameOver = scores; };
    ui.showDestinationModal = function (tickets, minKeep, cb) {
        cb(tickets.slice(0, minKeep), tickets.slice(minKeep));
    };
    ui.showRouteClaimModal = function (route, combinations, cb) {
        calls.routeClaim = { route: route.id, combinations: combinations.slice() };
        cb(combinations[0]);
    };
    ui.showTunnelModal = function (route, drawn, required, allLoco, counts, onConfirm, onAbandon) {
        calls.tunnel = {
            route: route.id,
            drawn: drawn.slice(),
            required: required,
            allLoco: allLoco,
            counts: Object.assign({}, counts)
        };
        if (tunnelMode === 'confirm') onConfirm(allLoco ? 0 : required, allLoco ? required : 0);
        else onAbandon();
    };
    ui.showStationModal = function (city, cost, payables, onConfirm) {
        calls.station = { city: city, cost: cost, payables: payables.slice() };
        if (stationConfirm) onConfirm(payables[0]);
    };
}

// A game ready for play: the installed map's config, a fresh deck, and human
// players only, so the turn after an endTurn is a no-op.
function freshGame(nPlayers) {
    const g = new Game();
    for (let i = 0; i < nPlayers; i++) {
        g.playerManager.addPlayer('P' + (i + 1), 'red', false);
    }
    g.cardDeck = new CardDeck();
    g.cardDeck.initialize();
    g.phase = 'playing';
    return g;
}

__test('ferries and locomotive slots demand locomotives', () => {
    const { map } = mechInstalled();
    const ferry = map.routes[2];
    const slotRoute = map.routes[4];
    const plain = map.routes[3];

    __eq(requiredLocomotives(plain), 0, 'a plain route demands none');
    __eq(requiredLocomotives(ferry), 1, 'a ferry demands one');
    __eq(requiredLocomotives(slotRoute), 1, 'a single usable slot demands one');

    const p = new Player(0, 'Solo', 'red');

    p.trainCards = ['yellow', 'yellow', 'yellow'];
    __eq(p.getValidCombinations(ferry), [], 'three yellows are not enough without a locomotive');

    p.trainCards = ['yellow', 'yellow', 'yellow', 'locomotive'];
    __eq(p.getValidCombinations(ferry), [{ color: 'yellow', colorCount: 2, locomotiveCount: 1 }],
        'one locomotive covers one of the three wagons');

    p.trainCards = ['yellow', 'yellow', 'yellow', 'locomotive', 'locomotive'];
    __eq(p.getValidCombinations(ferry), [
        { color: 'yellow', colorCount: 2, locomotiveCount: 1 },
        { color: 'yellow', colorCount: 1, locomotiveCount: 2 }
    ], 'more locomotives give more options, in ascending order');

    p.trainCards = ['blue', 'blue', 'locomotive'];
    __eq(p.getValidCombinations(slotRoute), [{ color: 'blue', colorCount: 2, locomotiveCount: 1 }],
        'a slot route: the locomotive plus the rest in color');

    __eq(getValidCardCombinations({ blue: 3, locomotive: 0 }, 'blue', 3, 1), [],
        'the free function enforces the requirement too');
});

__test('the lane quota is shared across players, not per route', () => {
    const { map } = mechInstalled();
    const laneA = map.routes[0]; // Alpha-Beta, three lanes (ids 1, 2, 7)

    const g2 = freshGame(2);
    __eq(g2.laneInfo(laneA), { lanes: 3, allowed: 1, claimed: 0 }, 'two players: one of three lanes');
    __ok(g2.isRouteClaimable(laneA), 'the open lane is claimable');

    g2.claimedRoutes.push({ routeId: laneA.id, playerId: 0 });
    __ok(!g2.isRouteClaimable(laneA), 'after one claim, no Alpha-Beta lane is left');
    __ok(!g2.isRouteClaimable(map.routes[1]), 'the quota is per pair, not per route');
    __ok(!g2.isRouteClaimable(map.routes[6]), 'and it holds for another player too');

    const g4 = freshGame(4);
    __eq(g4.laneInfo(laneA).allowed, 3, 'four players: all lanes are in play');
    g4.claimedRoutes.push({ routeId: laneA.id, playerId: 0 });
    __ok(!g4.isRouteClaimable(map.routes[1]),
        'player zero already holds an Alpha-Beta lane, so it can never take a second');
    g4.playerManager.currentPlayerIndex = 1;
    __ok(g4.isRouteClaimable(map.routes[1]), 'another player may still take an open lane');
});

__test('a player is refused a second route between the same cities', async () => {
    stubUi();
    const { map } = mechInstalled();
    const g = freshGame(4); // four players: all three Alpha-Beta lanes are in play
    const p = g.playerManager.getPlayer(0);
    const p2 = g.playerManager.getPlayer(1);
    p.trainCards = ['red', 'red', 'red', 'red'];
    p2.trainCards = ['red', 'red', 'red', 'red'];

    calls.routeClaim = null;
    calls.message = null;
    await g.showRouteClaimModal(map.routes[0]);
    __eq(p.claimedRoutes.map(c => c.route.id), [map.routes[0].id], 'the first lane is claimed');

    // The claim ended the turn, so the index moved on; bring it back to
    // player one, who is asking for the second lane now.
    g.playerManager.currentPlayerIndex = 0;
    calls.routeClaim = null;
    calls.message = null;
    await g.showRouteClaimModal(map.routes[1]);
    __eq(calls.message, 'You already have a route between those two cities!',
        'a second lane of the same pair is refused');
    __ok(calls.routeClaim === null, 'no card selection is offered');
    __eq(p.claimedRoutes.length, 1, 'still one lane, nothing paid');

    g.playerManager.currentPlayerIndex = 1;
    calls.routeClaim = null;
    calls.message = null;
    await g.showRouteClaimModal(map.routes[1]);
    __eq(p2.claimedRoutes.map(c => c.route.id), [map.routes[1].id], 'another player may take the open lane');
});

__test('the AI tunnel pre-check covers the worst case, gray is exempt', () => {
    const { map } = mechInstalled();
    const tunnel = map.routes[5];     // Beta-Delta, purple, three wagons
    const grayTunnel = map.routes[9]; // Gamma-Delta, neutral
    const plain = map.routes[3];

    const g = freshGame(2);
    const p = g.playerManager.getPlayer(0);

    p.trainCards = ['purple', 'purple'];
    __ok(!g.playerCanCoverTunnel(tunnel, p), 'two purples cannot cover three drawn purples');

    p.trainCards = ['purple', 'purple', 'locomotive'];
    __ok(g.playerCanCoverTunnel(tunnel, p), 'two purples plus a locomotive cover the worst case');

    p.trainCards = [];
    __ok(g.playerCanCoverTunnel(plain, p), 'an ordinary route is always covered');
    __ok(g.playerCanCoverTunnel(grayTunnel, p), 'a gray tunnel has no color to match');
});

__test('a confirmed tunnel claim pays the route, the extra and the drawn cards', async () => {
    stubUi();
    const { map } = mechInstalled();
    const tunnel = map.routes[5];
    const g = freshGame(2);
    const p = g.playerManager.getPlayer(0);

    // Script the three draws: drawTrainCard pops from the end of the deck.
    g.cardDeck.trainDeck = ['red', 'orange', 'purple', 'green'];
    g.cardDeck.trainDiscard = [];
    p.trainCards = ['purple', 'purple', 'purple', 'locomotive'];

    tunnelMode = 'confirm';
    calls.tunnel = null;
    await g.beginTunnelCheck(tunnel, { color: 'purple', colorCount: 2, locomotiveCount: 1 });

    __eq(calls.tunnel, {
        route: tunnel.id,
        drawn: ['green', 'purple', 'orange'],
        required: 1,
        allLoco: false,
        counts: countCardsByColor(['purple'])
    }, 'the modal sees the drawn cards and the hand after paying the route');

    __eq(p.claimedRoutes.map(c => c.route.id), [tunnel.id], 'the tunnel is claimed');
    __eq(g.claimedRoutes, [{ routeId: tunnel.id, playerId: 0 }], 'the claim is recorded');
    __eq(p.trainsRemaining, 42, 'three wagons spent');
    __eq(p.routePoints, 4, 'standard table for three wagons');
    __eq(p.trainCards, [], 'the hand is empty: route cards, the extra, all');
    __eq(countCardsByColor(g.cardDeck.trainDiscard), {
        red: 0, orange: 1, yellow: 0, green: 1, blue: 0,
        purple: 4, black: 0, white: 0, locomotive: 1
    }, 'route cards, the extra and the drawn cards all end in the discard');
    __eq(g.phase, 'playing', 'the turn ends, the game goes on');
});

__test('an abandoned tunnel returns the route cards and discards the drawn', async () => {
    stubUi();
    const { map } = mechInstalled();
    const tunnel = map.routes[5];
    const g = freshGame(2);
    const p = g.playerManager.getPlayer(0);

    g.cardDeck.trainDeck = ['red', 'orange', 'purple', 'green'];
    g.cardDeck.trainDiscard = [];
    p.trainCards = ['purple', 'purple', 'purple', 'locomotive'];

    tunnelMode = 'abandon';
    await g.beginTunnelCheck(tunnel, { color: 'purple', colorCount: 2, locomotiveCount: 1 });

    __eq(p.trainCards.slice().sort(), ['locomotive', 'purple', 'purple', 'purple'],
        'the route cards are back in the hand');
    __eq(p.claimedRoutes, [], 'nothing is claimed');
    __eq(g.claimedRoutes, [], 'no claim is recorded');
    __eq(p.trainsRemaining, 45, 'no wagons spent');
    __eq(p.routePoints, 0, 'no points');
    __eq(countCardsByColor(g.cardDeck.trainDiscard), {
        red: 0, orange: 1, yellow: 0, green: 1, blue: 0,
        purple: 1, black: 0, white: 0, locomotive: 0
    }, 'only the drawn cards are discarded');
});

__test('a drawn locomotive forces an extra card even without a drawn match', async () => {
    stubUi();
    const { map } = mechInstalled();
    const tunnel = map.routes[5]; // Beta-Delta, purple, three wagons
    const g = freshGame(2);
    const p = g.playerManager.getPlayer(0);

    g.cardDeck.trainDeck = ['red', 'orange', 'locomotive'];
    g.cardDeck.trainDiscard = [];
    p.trainCards = ['purple', 'purple', 'purple', 'locomotive'];

    tunnelMode = 'confirm';
    calls.tunnel = null;
    await g.beginTunnelCheck(tunnel, { color: 'purple', colorCount: 2, locomotiveCount: 1 });

    __eq(calls.tunnel, {
        route: tunnel.id,
        drawn: ['locomotive', 'orange', 'red'],
        required: 1,
        allLoco: false,
        counts: countCardsByColor(['purple'])
    }, 'the drawn locomotive is a match even though no purple was drawn');
    __eq(p.claimedRoutes.map(c => c.route.id), [tunnel.id], 'the tunnel is claimed');
    __eq(p.trainCards, [], 'the last purple was paid as the extra card');
    __eq(countCardsByColor(g.cardDeck.trainDiscard), {
        red: 1, orange: 1, yellow: 0, green: 0, blue: 0,
        purple: 3, black: 0, white: 0, locomotive: 2
    }, 'route cards, the extra and the drawn cards all end in the discard');
    __eq(g.phase, 'playing', 'the turn ends, the game goes on');
});

__test('a Locomotive-only tunnel claim risks only drawn Locomotives, paid in Locomotives', async () => {
    stubUi();
    const { map } = mechInstalled();
    const tunnel = map.routes[5]; // purple
    const g = freshGame(2);
    const p = g.playerManager.getPlayer(0);

    // A drawn locomotive forces exactly one extra, and it must be a locomotive.
    g.cardDeck.trainDeck = ['red', 'orange', 'locomotive'];
    g.cardDeck.trainDiscard = [];
    p.trainCards = ['purple', 'locomotive', 'locomotive', 'locomotive', 'locomotive'];

    tunnelMode = 'confirm';
    calls.tunnel = null;
    await g.beginTunnelCheck(tunnel, { color: 'purple', colorCount: 0, locomotiveCount: 3 });

    __eq(calls.tunnel, {
        route: tunnel.id,
        drawn: ['locomotive', 'orange', 'red'],
        required: 1,
        allLoco: true,
        counts: countCardsByColor(['purple', 'locomotive'])
    }, 'only the drawn locomotive counts against a Locomotive-only claim');
    __eq(p.claimedRoutes.map(c => c.route.id), [tunnel.id], 'the tunnel is claimed');
    __eq(p.trainCards, ['purple'], 'the extra was a locomotive, not the purple');

    // No locomotive drawn: nothing extra is owed at all.
    const g2 = freshGame(2);
    const p2 = g2.playerManager.getPlayer(0);
    g2.cardDeck.trainDeck = ['red', 'orange', 'green'];
    g2.cardDeck.trainDiscard = [];
    p2.trainCards = ['purple', 'locomotive', 'locomotive', 'locomotive', 'locomotive'];

    calls.tunnel = null;
    await g2.beginTunnelCheck(tunnel, { color: 'purple', colorCount: 0, locomotiveCount: 3 });

    __eq(calls.tunnel.required, 0, 'no locomotive was drawn, so nothing is required');
    __eq(calls.tunnel.allLoco, true, 'the modal knows the claim was Locomotive-only');
    __eq(p2.claimedRoutes.map(c => c.route.id), [tunnel.id], 'the tunnel is claimed');
    __eq(p2.trainCards, ['purple', 'locomotive'], 'no extra card was taken from the hand');
});

__test('a gray tunnel is an ordinary claim', async () => {
    stubUi();
    const { map } = mechInstalled();
    const grayTunnel = map.routes[9]; // Gamma-Delta, neutral, three wagons
    const g = freshGame(2);
    const p = g.playerManager.getPlayer(0);
    p.trainCards = ['red', 'red', 'red'];

    calls.tunnel = null;
    calls.routeClaim = null;
    await g.showRouteClaimModal(grayTunnel);

    __ok(calls.tunnel === null, 'no tunnel draw happens for a gray tunnel');
    __eq(calls.routeClaim, {
        route: grayTunnel.id,
        combinations: [{ color: 'red', colorCount: 3, locomotiveCount: 0 }]
    }, 'the claim modal offers the three reds');
    __eq(p.claimedRoutes.map(c => c.route.id), [grayTunnel.id], 'the route is claimed');
    __eq(p.routePoints, 4, 'standard points for three wagons');
    __eq(p.trainCards, [], 'the reds are gone');
});

__test('stations cost one, two, three cards of one color and end the turn', async () => {
    stubUi();
    mechInstalled();
    const g = freshGame(2);
    const p = g.playerManager.getPlayer(0);

    __ok(g.canBuildStation(p), 'three stations are allowed on this map');

    p.trainCards = ['red'];
    g.startBuildStation();
    __eq(g.currentAction, 'build-station', 'the action is active');
    calls.station = null;
    g.selectStationCity('Alpha');
    __eq(calls.station, { city: 'Alpha', cost: 1, payables: ['red'] }, 'the first station costs one red');
    __eq(p.stations, [{ city: 'Alpha', cost: 1, used: false }], 'the station stands');
    __eq(p.trainCards, [], 'the red is paid');
    __eq(countCardsByColor(g.cardDeck.trainDiscard).red, 1, 'the paid card is discarded');

    // The build ended the turn, so the next one is back to player one.
    g.playerManager.currentPlayerIndex = 0;
    p.trainCards = ['blue', 'blue'];
    g.startBuildStation();
    calls.station = null;
    g.selectStationCity('Beta');
    __eq(calls.station, { city: 'Beta', cost: 2, payables: ['blue'] }, 'the second station costs two');
    __eq(p.stations.length, 2, 'two stations now');

    g.playerManager.currentPlayerIndex = 0;
    p.trainCards = ['green', 'green', 'green'];
    g.startBuildStation();
    calls.station = null;
    g.selectStationCity('Gamma');
    __eq(calls.station, { city: 'Gamma', cost: 3, payables: ['green'] }, 'the third station costs three');
    __eq(p.stations.length, 3, 'three stations now');
    __eq(p.trainCards, [], 'the greens are paid');

    g.playerManager.currentPlayerIndex = 0;
    p.trainCards = ['orange', 'orange', 'orange'];
    __ok(!g.canBuildStation(p), 'the per-player quota is spent');
    calls.message = null;
    g.startBuildStation();
    __eq(calls.message, 'You cannot build a station here!', 'building is refused once the quota is spent');
    __eq(p.stations.length, 3, 'nothing is built');
    __eq(p.trainCards.length, 3, 'and nothing is paid');
});

__test('stations accept Locomotives in place of color cards', async () => {
    stubUi();
    mechInstalled();
    const g = freshGame(2);
    const p = g.playerManager.getPlayer(0);

    // The first station costs one; a lone red or a lone Locomotive each covers it.
    p.trainCards = ['red', 'locomotive'];
    g.startBuildStation();
    calls.station = null;
    g.selectStationCity('Alpha');
    __eq(calls.station, { city: 'Alpha', cost: 1, payables: ['red', 'locomotive'] },
        'both the red and the all-Locomotive payment are on offer');
    __eq(p.trainCards, ['locomotive'], 'the red was paid, the Locomotive kept');

    // The second costs two: one blue alone is not enough, with a Locomotive it is.
    g.playerManager.currentPlayerIndex = 0;
    p.trainCards = ['blue', 'locomotive', 'locomotive'];
    g.startBuildStation();
    calls.station = null;
    g.selectStationCity('Beta');
    __eq(calls.station, { city: 'Beta', cost: 2, payables: ['blue', 'locomotive'] },
        'blue plus Locomotives, or Locomotives alone');
    __eq(p.trainCards, ['locomotive'], 'one blue and one Locomotive were paid');
    __eq(countCardsByColor(g.cardDeck.trainDiscard), {
        red: 1, orange: 0, yellow: 0, green: 0, blue: 1,
        purple: 0, black: 0, white: 0, locomotive: 1
    }, 'the mixed payment is discarded');

    // The third costs three: all Locomotives.
    g.playerManager.currentPlayerIndex = 0;
    p.trainCards = ['locomotive', 'locomotive', 'locomotive'];
    g.startBuildStation();
    calls.station = null;
    g.selectStationCity('Gamma');
    __eq(calls.station, { city: 'Gamma', cost: 3, payables: ['locomotive'] },
        'only the all-Locomotive payment is on offer');
    __eq(p.trainCards, [], 'three Locomotives were paid');
    __eq(p.stations.length, 3, 'three stations stand');
});

__test('a city holds one station, the cost must be payable, and the action must be started', async () => {
    stubUi();
    mechInstalled();
    const g = freshGame(2);
    const p = g.playerManager.getPlayer(0);
    const p2 = g.playerManager.getPlayer(1);

    p.trainCards = ['red'];
    g.startBuildStation();
    g.selectStationCity('Alpha');
    __eq(p.stations.length, 1, 'p1 has a station on Alpha');

    // The city is occupied for every player.
    g.playerManager.currentPlayerIndex = 1;
    p2.trainCards = ['red'];
    g.startBuildStation();
    calls.message = null;
    g.selectStationCity('Alpha');
    __eq(calls.message, 'A station already stands on that city!', 'an occupied city is refused');
    __eq(p2.stations, [], 'nothing is built');

    // The cost must be coverable by one color.
    g.playerManager.currentPlayerIndex = 0;
    p.trainCards = ['red', 'blue']; // two different colors; the cost is two now
    g.startBuildStation();
    calls.message = null;
    g.selectStationCity('Beta');
    __eq(calls.message, 'You need 2 cards of one color to build a station!', 'no single color covers the cost');
    __eq(p.stations.length, 1, 'still only one station');

    // Clicking a city without starting the action does nothing.
    g.currentAction = null;
    p.trainCards = ['red', 'red'];
    calls.station = null;
    g.selectStationCity('Gamma');
    __ok(calls.station === null, 'no modal without the action');
    __eq(p.stations.length, 1, 'still only one station');
});

__test('the station entry points refuse the AI', () => {
    stubUi();
    mechInstalled();
    const g = freshGame(2);
    const ai = g.playerManager.getPlayer(1);
    ai.isAI = true;
    ai.trainCards = ['red', 'red', 'red'];

    g.playerManager.currentPlayerIndex = 1;
    calls.message = null;
    g.startBuildStation();
    __ok(g.currentAction !== 'build-station', 'the AI cannot start the action');

    g.currentAction = 'build-station';
    calls.station = null;
    g.selectStationCity('Alpha');
    __ok(calls.station === null, 'the AI cannot pick a city either');
    __eq(ai.stations, [], 'no station is built');

    // Leave the turn on a human: a stray endTurn timer from an earlier test
    // would otherwise start a turn for the AI.
    g.playerManager.currentPlayerIndex = 0;
});

__test('the AI builds a station only when it completes a ticket', () => {
    const { map } = mechInstalled();
    const p = new Player(0, 'Ada', 'red');
    p.trainCards = ['red'];
    p.claimedRoutes.push({ route: map.routes[2], cardsUsed: [] }); // Alpha-Gamma
    p.claimedRoutes.push({ route: map.routes[8], cardsUsed: [] }); // Delta-Beta
    p.addDestinationTickets([
        { id: 1, city1: 'Alpha', city2: 'Beta', points: 10 }
    ]);

    const gs = {
        canBuildStation: () => true,
        allStationCities: () => new Set(),
        claimedRoutes: [{ routeId: map.routes[7].id, playerId: 1 }] // an opponent's Gamma-Delta
    };

    __eq(new AIPlayer(p, gs).findStationToBuild(), { city: 'Gamma', color: 'red' },
        'Gamma bridges Alpha-Beta through the opponent route');

    __eq(new AIPlayer(p, Object.assign({}, gs, { claimedRoutes: [] })).findStationToBuild(), null,
        'without an opponent route there is nothing to borrow');

    p.trainCards = [];
    __eq(new AIPlayer(p, gs).findStationToBuild(), null, 'without a payable color there is no station');
});

__test('one station completes every ticket that borrows the same route', () => {
    const { map, tickets } = mechInstalled();
    const p = new Player(0, 'Solo', 'red');

    p.claimedRoutes.push({ route: map.routes[2], cardsUsed: [] }); // Alpha-Gamma
    p.claimedRoutes.push({ route: map.routes[8], cardsUsed: [] }); // Delta-Beta
    p.buildStationInCity('Gamma');
    p.addDestinationTickets([tickets[0], tickets[2]]); // Alpha-Beta (10) and Alpha-Delta (8)

    const plan = p.planTicketStations([map.routes[7]]); // the opponent's Gamma-Delta
    __eq(plan.map(e => ({ id: e.ticket.id, completed: e.completed, via: e.station ? e.station.city : null })), [
        { id: 1, completed: true, via: 'Gamma' },
        { id: 3, completed: true, via: 'Gamma' }
    ], 'both tickets borrow the same opponent route, so the one station completes both');

    __ok(p.stations[0].used === false, 'planTicketStations does not consume the station');
    __eq(p.stationPoints(), 4, 'while unused, the station is worth four');

    // getTicketStatus judges one ticket in isolation: the same station could
    // complete either ticket on its own.
    const s1 = p.getTicketStatus(tickets[0], [map.routes[7]]);
    __eq({ completed: s1.completed, points: s1.points, via: s1.viaStation.city },
        { completed: true, points: 10, via: 'Gamma' }, 'Alpha-Beta is completed through the station');
    const s2 = p.getTicketStatus(tickets[2], [map.routes[7]]);
    __eq({ completed: s2.completed, points: s2.points, via: s2.viaStation.city },
        { completed: true, points: 8, via: 'Gamma' }, 'Alpha-Delta would be too, on its own');
});

__test('one station cannot complete two tickets through different routes', () => {
    const { map, tickets } = mechInstalled();
    const p = new Player(0, 'Solo', 'red');

    p.claimedRoutes.push({ route: map.routes[2], cardsUsed: [] }); // Alpha-Gamma
    p.claimedRoutes.push({ route: map.routes[8], cardsUsed: [] }); // Delta-Beta
    p.buildStationInCity('Gamma');
    p.addDestinationTickets([tickets[0], tickets[3]]); // Alpha-Beta (10) and Alpha-Epsilon (5)

    // The first ticket borrows Gamma-Delta, the second needs Gamma-Epsilon.
    const plan = p.planTicketStations([map.routes[7], map.routes[10]]);
    __eq(plan.map(e => ({ id: e.ticket.id, completed: e.completed, via: e.station ? e.station.city : null })), [
        { id: 1, completed: true, via: 'Gamma' },
        { id: 4, completed: false, via: null }
    ], 'the station is committed to one route, so the ticket needing another stays open');
});

__test('the endgame pays stations, tickets and the longest route', () => {
    const { map, tickets } = mechInstalled();
    const p = new Player(0, 'Ada', 'red');
    const q = new Player(1, 'Quinn', 'blue');

    // Ada: two three-wagon routes, a station on Gamma, two open tickets.
    p.claimRoute(map.routes[2], []); // Alpha-Gamma, four points
    p.claimRoute(map.routes[8], []); // Delta-Beta, four points
    p.buildStationInCity('Gamma');
    p.addDestinationTickets([tickets[0], tickets[2]]);

    // Quinn: the Gamma-Delta route Ada's station borrows, plus one station.
    q.claimRoute(map.routes[7], []); // Gamma-Delta, four points
    q.buildStationInCity('Delta');

    const scores = calculateFinalScores([p, q]);

    __eq(scores.map(s => s.player.id), [0, 1], 'Ada scores higher');
    const ada = scores[0];
    __eq(ada.routePoints, 8, 'two three-wagon routes');
    __eq(ada.ticketPoints, 18, 'the station completes both tickets (10 + 8): both borrow Gamma-Delta');
    __eq(ada.stationPoints, 0, 'Ada\'s station is consumed by her tickets');
    __eq(ada.stationsUsed, 1, '');
    __eq(ada.stationsUnused, 0, '');
    __eq(ada.completedTickets.length, 2, 'both tickets completed');
    __eq(ada.failedTickets.length, 0, 'none failed');
    __eq(ada.longestRouteLength, 3, 'her longest chain is three wagons');
    __eq(ada.hasLongestRoute, true, 'tied for longest...');
    __eq(ada.longestRouteBonus, 10, '...so she gets the bonus');
    __eq(ada.totalScore, 36, 'the total adds up');

    const quinn = scores[1];
    __eq(quinn.routePoints, 4, 'one three-wagon route');
    __eq(quinn.ticketPoints, 0, 'no tickets');
    __eq(quinn.stationPoints, 4, 'an unused station is worth four');
    __eq(quinn.stationsUsed, 0, '');
    __eq(quinn.stationsUnused, 1, '');
    __eq(quinn.longestRouteLength, 3, 'his only route');
    __eq(quinn.hasLongestRoute, true, 'tied for longest...');
    __eq(quinn.longestRouteBonus, 10, '...so he gets the bonus too');
    __eq(quinn.totalScore, 18, 'the total adds up');

    __ok(p.stations[0].used === true, 'the station is marked used, once');
    __ok(q.stations[0].used === false, 'Quinn\'s station stays unused');
});

__test('a turn draws exactly two cards, in either order', async () => {
    stubUi();
    mechInstalled();

    // Two draws from the deck.
    {
        const g = freshGame(2);
        const p = g.playerManager.getPlayer(0);
        g.cardDeck.faceUpCards = ['red', 'orange', 'blue', 'green', 'purple'];
        g.cardDeck.trainDeck = ['yellow', 'black', 'white'];
        g.cardDeck.trainDiscard = [];

        g.startDrawCards();
        g.handleDeckClick();
        __eq(p.trainCards, ['white'], 'the first card comes from the deck');
        g.handleDeckClick();
        __eq(p.trainCards.slice().sort(), ['black', 'white'], 'the second card ends the turn');
        __ok(g.currentAction === null, 'the draw action is closed');
    }

    // One from the deck, then one face-up.
    {
        const g = freshGame(2);
        const p = g.playerManager.getPlayer(0);
        g.cardDeck.faceUpCards = ['red', 'orange', 'blue', 'green', 'purple'];
        g.cardDeck.trainDeck = ['yellow', 'black', 'white'];
        g.cardDeck.trainDiscard = [];

        g.startDrawCards();
        g.handleDeckClick();
        __eq(p.trainCards, ['white'], 'first from the deck');
        g.handleFaceUpCardClick(1);
        __eq(p.trainCards.slice().sort(), ['orange', 'white'], 'the face-up card ends the turn');
    }

    // One face-up, then one from the deck.
    {
        const g = freshGame(2);
        const p = g.playerManager.getPlayer(0);
        g.cardDeck.faceUpCards = ['red', 'orange', 'blue', 'green', 'purple'];
        g.cardDeck.trainDeck = ['yellow', 'black', 'white'];
        g.cardDeck.trainDiscard = [];

        g.startDrawCards();
        g.handleFaceUpCardClick(0);
        __eq(p.trainCards, ['red'], 'first face-up');
        g.handleDeckClick();
        __eq(p.trainCards.slice().sort(), ['black', 'red'], 'the deck card ends the turn');
    }
});

__test('a face-up Locomotive counts as the whole draw, and is never the second', async () => {
    stubUi();
    mechInstalled();

    // Taken as the first draw it ends the turn at once.
    {
        const g = freshGame(2);
        const p = g.playerManager.getPlayer(0);
        g.cardDeck.faceUpCards = ['red', 'orange', 'locomotive', 'blue', 'green'];
        g.cardDeck.trainDeck = ['yellow', 'black', 'white'];
        g.cardDeck.trainDiscard = [];

        g.startDrawCards();
        g.handleFaceUpCardClick(2);
        __eq(p.trainCards, ['locomotive'], 'the Locomotive is taken');
        __ok(g.currentAction === null, 'it counts as both draws, so the turn ends');
    }

    // After a first draw it is refused as the second.
    {
        const g = freshGame(2);
        const p = g.playerManager.getPlayer(0);
        g.cardDeck.faceUpCards = ['red', 'orange', 'locomotive', 'blue', 'green'];
        g.cardDeck.trainDeck = ['yellow', 'black', 'white'];
        g.cardDeck.trainDiscard = [];

        g.startDrawCards();
        g.handleFaceUpCardClick(0);
        __eq(p.trainCards, ['red'], 'the first draw is a red');

        calls.message = null;
        g.handleFaceUpCardClick(2);
        __eq(p.trainCards, ['red'], 'the Locomotive is refused as a second draw');
        __eq(calls.message, "Can't take locomotive as second draw!", 'with a message');

        g.handleFaceUpCardClick(1);
        __eq(p.trainCards.slice().sort(), ['orange', 'red'], 'an ordinary card still ends the turn');
    }
});
