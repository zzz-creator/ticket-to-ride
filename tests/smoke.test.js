// tests/smoke.test.js
// The whole game, end to end, on the default USA map: two AI players take
// turns through the real pipeline (startGame, dealInitialDestinations,
// startTurn, executeAITurn, endTurn), then the final round is forced and the
// game must end with a full score table. Nothing is scripted except the AI
// delays and the UI.
//
// Runs in the context tests/run.js builds, so every js/*.js global exists.

// ---- UI stubs: every modal answers itself, everything else is recorded ----
const calls = {
    toasts: [],
    gameOver: null
};

function stubUi() {
    ui.initialize = function () {};
    ui.render = function () {};
    ui.addLogEntry = function () {};
    ui.setActionMessage = function () {};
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
        cb(combinations[0]);
    };
    ui.showTunnelModal = function (route, drawn, required, counts, onConfirm, onAbandon) {
        onConfirm(required, 0);
    };
    ui.showStationModal = function (city, cost, payables, onConfirm) {
        onConfirm(payables[0]);
    };
}

// A two-AI game on the default USA map, started through the real setup path.
// The AI delays become instant; the endTurn delay is a raw timer the tests
// cannot stub, so each turn costs one __settle().
function aiGame() {
    stubUi();
    const g = new Game();

    document.getElementById('num-players').value = '2';
    document.getElementById('player-name-0').value = 'Ada';
    document.getElementById('player-name-1').value = 'Quinn';
    document.getElementById('player-type-0').value = 'ai';
    document.getElementById('player-type-1').value = 'ai';

    g.delay = async function () {};
    g.startGame();
    return g;
}

// Every train card is in exactly one place: the deck, the discard, face-up or
// a hand. Same for the destination tickets (deck or hands).
function trainCardsInPlay(g) {
    return g.cardDeck.trainDeck.length + g.cardDeck.trainDiscard.length +
        g.cardDeck.faceUpCards.length +
        g.playerManager.getAllPlayers().reduce((n, p) => n + p.trainCards.length, 0);
}

function destinationTicketsInPlay(g) {
    return g.cardDeck.destinationDeck.length +
        g.playerManager.getAllPlayers().reduce((n, p) => n + p.destinationTickets.length, 0);
}

function invariantsHold(g, baseline) {
    __eq(__errors.length, baseline, 'no AI turn fell into its error fallback');
    __eq(trainCardsInPlay(g), 110, 'every train card is in a deck, the discard, face-up or a hand');
    __eq(destinationTicketsInPlay(g), 30, 'every destination ticket is in the deck or a hand');

    for (const p of g.playerManager.getAllPlayers()) {
        __ok(p.trainsRemaining >= 0, p.name + ' never spends a wagon she does not have');
        __ok(p.destinationTickets.length >= 2, p.name + ' kept at least two tickets');
        const spent = p.claimedRoutes.reduce((n, c) => n + c.route.length, 0);
        __eq(p.trainsRemaining, 45 - spent, p.name + '\'s wagons match the routes she claimed');
        __eq(p.claimedRoutes.length,
            g.claimedRoutes.filter(cr => cr.playerId === p.id).length,
            p.name + '\'s claims match the game record');
    }

    __ok(['playing', 'lastRound', 'ended'].includes(g.phase), 'the game is in play, not stuck in setup');
}

__test('two AI players play turns on the USA map without throwing or losing cards', async () => {
    const baseline = __errors.length;
    const g = aiGame();

    // Six turns: three rounds for two players. Each endTurn costs the real
    // 500 ms, so settle that long between checks.
    for (let i = 0; i < 6; i++) {
        await __settle(700);
        invariantsHold(g, baseline);
    }

    // A game that has ended must have ended by claims; here it cannot have,
    // but the implication must hold either way.
    __ok(g.phase !== 'ended' || g.claimedRoutes.length > 0,
        'an ended game claimed at least one route');
});

__test('the forced final round ends the game with a full score table', async () => {
    const baseline = __errors.length;
    calls.gameOver = null;
    const g = aiGame();
    await __settle(700); // let the first AI turn finish

    // Force the final round and let it run out.
    g.phase = 'lastRound';
    g.turnsRemainingAfterTrigger = 2;
    for (let i = 0; i < 8 && g.phase !== 'ended'; i++) {
        await __settle(700);
    }

    invariantsHold(g, baseline);
    __eq(g.phase, 'ended', 'the game ends once the final round runs out');

    const scores = calls.gameOver;
    __ok(Array.isArray(scores) && scores.length === 2, 'the game-over modal shows both players');

    const keys = ['player', 'routePoints', 'ticketPoints', 'stationPoints', 'stationsUsed',
        'stationsUnused', 'completedTickets', 'failedTickets', 'longestRouteLength',
        'hasLongestRoute', 'longestRouteBonus', 'totalScore'];
    for (const s of scores) {
        __eq(Object.keys(s), keys, 'every score has the full breakdown');
        __eq(s.totalScore, s.routePoints + s.ticketPoints + s.stationPoints + s.longestRouteBonus,
            'the total adds up');
        __ok(s.completedTickets.length + s.failedTickets.length >= 2,
            'the tickets are resolved, not dropped');
    }

    __ok(scores[0].totalScore >= scores[1].totalScore, 'the scores are sorted highest first');
});
