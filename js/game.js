// Ticket to Ride - Core Game Logic

class Game {
    constructor() {
        this.playerManager = new PlayerManager();
        this.cardDeck = new CardDeck();
        this.claimedRoutes = [];

        this.phase = 'setup'; // setup, playing, lastRound, ended
        this.currentAction = null; // null, 'draw', 'claim', 'destinations'
        this.cardsDrawnThisTurn = 0;
        this.lastRoundTriggeredBy = null;
        this.turnsRemainingAfterTrigger = 0;

        this.setupEventListeners();
    }

    // Setup event listeners
    setupEventListeners() {
        // Setup screen
        document.getElementById('num-players').addEventListener('change', () => this.updatePlayerConfig());
        document.getElementById('start-game').addEventListener('click', () => this.startGame());

        // Load a map file written by the editor
        const loadMapBtn = document.getElementById('btn-load-map');
        const mapFileInput = document.getElementById('map-file-input');
        if (loadMapBtn && mapFileInput) {
            loadMapBtn.addEventListener('click', () => mapFileInput.click());
            mapFileInput.addEventListener('change', () => {
                const file = mapFileInput.files && mapFileInput.files[0];
                if (file) this.loadMapFile(file);
                mapFileInput.value = ''; // allow reading the same file twice
            });
        }

        // Action buttons
        document.getElementById('btn-draw-cards').addEventListener('click', () => this.startDrawCards());
        document.getElementById('btn-claim-route').addEventListener('click', () => this.startClaimRoute());
        document.getElementById('btn-draw-destinations').addEventListener('click', () => this.startDrawDestinations());
        const stationBtn = document.getElementById('btn-build-station');
        if (stationBtn) stationBtn.addEventListener('click', () => this.startBuildStation());
    }

    // Read a map file picked by the player and put it in play
    loadMapFile(file) {
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const { map, tickets } = loadMap(String(reader.result));
                // The canvas only exists once a game has started; on the setup
                // screen there is nothing to resize (initialize() will size it
                // from the new map's aspect ratio when the game begins).
                if (ui && ui.canvas && typeof ui.resizeCanvas === 'function') ui.resizeCanvas();
                ui.refreshSetupScreen();
                ui.showToast(`Loaded ${map.config.name} (${tickets.length} tickets)`, 'success', 4000);
            } catch (err) {
                console.error('Could not load map:', err.message);
                ui.showToast(err.message, 'warning', 6000);
            }
        };
        reader.onerror = () => ui.showToast('The file could not be read.', 'warning', 6000);
        reader.readAsText(file);
    }

    // Initialize setup screen
    initializeSetup() {
        this.updatePlayerConfig();
    }

    // Update player configuration UI
    updatePlayerConfig() {
        const numPlayers = parseInt(document.getElementById('num-players').value);
        const container = document.getElementById('player-config');
        container.innerHTML = '';

        const colors = ['red', 'blue', 'green', 'yellow', 'black'];
        const defaultNames = ['You', 'AI Player 2', 'AI Player 3', 'AI Player 4', 'AI Player 5'];

        for (let i = 0; i < numPlayers; i++) {
            const div = document.createElement('div');
            div.className = 'player-config-item';
            div.innerHTML = `
                <div class="player-color" style="background: ${this.getPlayerColorHex(colors[i])}"></div>
                <input type="text" id="player-name-${i}" value="${defaultNames[i]}" placeholder="Player ${i + 1}">
                <select id="player-type-${i}">
                    <option value="human" ${i === 0 ? 'selected' : ''}>Human</option>
                    <option value="ai" ${i > 0 ? 'selected' : ''}>AI</option>
                </select>
            `;
            container.appendChild(div);
        }
    }

    // Get player color hex value
    getPlayerColorHex(color) {
        const colors = {
            'red': '#c0392b',
            'blue': '#2980b9',
            'green': '#27ae60',
            'yellow': '#f39c12',
            'black': '#2c3e50'
        };
        return colors[color] || '#666';
    }

    // Start the game
    startGame() {
        const config = activeMap().config;
        let numPlayers = parseInt(document.getElementById('num-players').value, 10) || 2;
        const min = (config && config.players && config.players.min) || 2;
        const max = (config && config.players && config.players.max) || 5;
        numPlayers = Math.max(min, Math.min(max, numPlayers));

        const colors = ['red', 'blue', 'green', 'yellow', 'black'];

        // Create players
        for (let i = 0; i < numPlayers; i++) {
            const name = document.getElementById(`player-name-${i}`).value || `Player ${i + 1}`;
            const isAI = document.getElementById(`player-type-${i}`).value === 'ai';
            this.playerManager.addPlayer(name, colors[i], isAI);
        }

        // Initialize decks
        this.cardDeck.initialize();

        // Deal initial cards
        for (const player of this.playerManager.getAllPlayers()) {
            const cards = [];
            for (let i = 0; i < INITIAL_CARDS; i++) {
                cards.push(this.cardDeck.drawTrainCard());
            }
            player.addTrainCards(cards);
        }

        // Switch to game screen
        document.getElementById('setup-screen').classList.add('hidden');
        document.getElementById('game-screen').classList.remove('hidden');

        // Initialize UI
        ui.initialize();

        // Start initial destination ticket phase
        this.phase = 'initial-destinations';
        this.dealInitialDestinations();
    }

    // Deal initial destination tickets to all players
    async dealInitialDestinations() {
        const config = activeMap().config;
        const dealCount = (config && config.startingTickets) || 3;
        const minKeep = (config && config.keptTickets) || 2;

        for (const player of this.playerManager.getAllPlayers()) {
            const tickets = this.cardDeck.drawDestinationTickets(dealCount);

            if (player.isAI) {
                // AI chooses tickets
                const aiDifficulty = (document.getElementById('ai-difficulty') && document.getElementById('ai-difficulty').value) || 'medium';
const ai = new AIPlayer(player, this, aiDifficulty);
                const kept = ai.chooseDestinationsToKeep(tickets, minKeep);
                const returned = tickets.filter(t => !kept.includes(t));
                player.addDestinationTickets(kept);
                this.cardDeck.returnDestinationTickets(returned);
                ui.addLogEntry(`${player.name} kept ${kept.length} destination tickets`, 'destination');
            } else {
                // Human chooses tickets
                await new Promise(resolve => {
                    ui.showDestinationModal(tickets, minKeep, (kept, returned) => {
                        player.addDestinationTickets(kept);
                        this.cardDeck.returnDestinationTickets(returned);
                        ui.addLogEntry(`${player.name} kept ${kept.length} destination tickets`, 'destination');
                        resolve();
                    });
                });
            }
        }

        // Start playing phase
        this.phase = 'playing';
        ui.render();
        this.startTurn();
    }

    // Start a player's turn
    async startTurn() {
        const player = this.playerManager.getCurrentPlayer();
        this.currentAction = null;
        this.cardsDrawnThisTurn = 0;

        ui.render();
        ui.updateActionButtons(true, true, this.cardDeck.getDestinationDeckCount() > 0, this.canBuildStation(player));
        ui.setActionMessage(`${player.name}'s turn - choose an action`);
        ui.setActiveAction(null);

        if (player.isAI) {
            await this.executeAITurn(player);
        } else {
            // Notify human player it's their turn
            ui.showToast(`Your turn, ${player.name}!`, 'info', 2000);
        }
    }

    // Execute AI turn - simplified and reliable
    async executeAITurn(player) {
        ui.setActionMessage(`${player.name} is thinking...`);

        // Small delay before AI acts
        await this.delay(800);

        const aiDifficulty = (document.getElementById('ai-difficulty') && document.getElementById('ai-difficulty').value) || 'medium';
const ai = new AIPlayer(player, this, aiDifficulty);
        const action = ai.decideAction();

        try {
            switch (action.type) {
                case 'claim':
                    await this.aiClaimRoute(player, action.route, action.cards);
                    break;

                case 'draw':
                    await this.aiDrawCards(player, ai, action);
                    break;

                case 'destinations':
                    await this.aiDrawDestinations(player, ai);
                    break;

                case 'station':
                    await this.aiBuildStation(player, action.city, action.color);
                    break;

                default:
                    // Fallback: just draw from deck
                    await this.aiDrawCards(player, ai, { source: 'deck' });
            }
        } catch (error) {
            console.error('AI turn error:', error);
            // Fallback: end turn to prevent getting stuck
            this.endTurn();
        }
    }

    // AI claims a route
    async aiClaimRoute(player, route, cards) {
        // The lane may have stopped being in play since the AI decided (another
        // lane was claimed); drawing is the safe fallback.
        if (!this.isRouteClaimable(route)) {
            const aiDifficulty = (document.getElementById('ai-difficulty') && document.getElementById('ai-difficulty').value) || 'medium';
const ai = new AIPlayer(player, this, aiDifficulty);
            await this.aiDrawCards(player, ai, { source: 'deck' });
            return;
        }

        // A tunnel: pay the route's cards, draw three, then cover each drawn
        // card of the route's color. The AI only claims a tunnel when its hand
        // covers the worst case (playerCanCoverTunnel), so it always can.
        if (route.tunnel && route.color !== 'gray') {
            await this.aiClaimTunnel(player, route, cards);
            return;
        }

        // Remove cards from hand
        const removed = [];
        removed.push(...player.removeTrainCards(cards.color, cards.colorCount));
        removed.push(...player.removeTrainCards(LOCOMOTIVE, cards.locomotiveCount));

        // Claim the route
        player.claimRoute(route, removed);
        this.claimedRoutes.push({ routeId: route.id, playerId: player.id });

        // Discard used cards
        this.cardDeck.discardCards(removed);

        const points = route.points !== undefined ? route.points : activeMap().routeScoring[route.length];
        ui.addLogEntry(`${player.name} claimed ${route.cities[0]} → ${route.cities[1]} for ${points} points`, 'claim');
        ui.render();

        this.checkEndGame(player);
        this.endTurn();
    }

    // AI claims a tunnel: the pre-check guarantees the hand covers the worst
    // case of three drawn cards that match the claim, so the AI pays the
    // extras and claims. A Locomotive-only claim is padded with Locomotives
    // only, as the rule requires.
    async aiClaimTunnel(player, route, cards) {
        const removed = [];
        removed.push(...player.removeTrainCards(cards.color, cards.colorCount));
        removed.push(...player.removeTrainCards(LOCOMOTIVE, cards.locomotiveCount));

        const drawn = this.cardDeck.drawTrainCards(3);
        const allLoco = cards.colorCount === 0;
        const required = allLoco
            ? drawn.filter(c => c === LOCOMOTIVE).length
            : drawn.filter(c => c === LOCOMOTIVE || c === route.color).length;
        const counts = player.getCardCounts();
        const colorUsed = allLoco ? 0 : Math.min(counts[route.color] || 0, required);
        const locoUsed = required - colorUsed;

        const extra = [];
        extra.push(...player.removeTrainCards(route.color, colorUsed));
        extra.push(...player.removeTrainCards(LOCOMOTIVE, locoUsed));

        player.claimRoute(route, removed.concat(extra));
        this.claimedRoutes.push({ routeId: route.id, playerId: player.id });
        this.cardDeck.discardCards(removed.concat(extra, drawn));

        const points = route.points !== undefined ? route.points : activeMap().routeScoring[route.length];
        ui.addLogEntry(`${player.name} claimed the tunnel ${route.cities[0]} → ${route.cities[1]} for ${points} points`, 'claim');
        ui.render();

        this.checkEndGame(player);
        this.endTurn();
    }

    // AI draws cards (handles both face-up and deck draws)
    async aiDrawCards(player, ai, firstAction) {
        let cardsDrawn = 0;

        // First draw
        if (firstAction.source === 'faceUp') {
            const isLocomotive = this.cardDeck.isFaceUpLocomotive(firstAction.index);
            const card = this.cardDeck.drawFaceUpCard(firstAction.index);
            if (card) {
                player.addTrainCards([card]);
                ui.addLogEntry(`${player.name} drew a ${card} card`, 'draw');
                ui.render();
                cardsDrawn++;

                // Locomotive counts as 2 draws
                if (isLocomotive) {
                    cardsDrawn = 2;
                }
            }
        } else {
            const card = this.cardDeck.drawTrainCard();
            if (card) {
                player.addTrainCards([card]);
                ui.addLogEntry(`${player.name} drew from deck`, 'draw');
                ui.render();
                cardsDrawn++;
            }
        }

        // Second draw if needed
        if (cardsDrawn < 2) {
            await this.delay(400);

            const secondAction = ai.decideCardDraw();
            if (secondAction.source === 'faceUp') {
                // Can't take locomotive as second draw
                if (!this.cardDeck.isFaceUpLocomotive(secondAction.index)) {
                    const card = this.cardDeck.drawFaceUpCard(secondAction.index);
                    if (card) {
                        player.addTrainCards([card]);
                        ui.addLogEntry(`${player.name} drew a ${card} card`, 'draw');
                        ui.render();
                    }
                } else {
                    // Take from deck instead
                    const card = this.cardDeck.drawTrainCard();
                    if (card) {
                        player.addTrainCards([card]);
                        ui.addLogEntry(`${player.name} drew from deck`, 'draw');
                        ui.render();
                    }
                }
            } else {
                const card = this.cardDeck.drawTrainCard();
                if (card) {
                    player.addTrainCards([card]);
                    ui.addLogEntry(`${player.name} drew from deck`, 'draw');
                    ui.render();
                }
            }
        }

        // End turn after drawing
        this.endTurn();
    }

    // AI draws destinations
    async aiDrawDestinations(player, ai) {
        const tickets = this.cardDeck.drawDestinationTickets(3);

        if (tickets.length === 0) {
            // No tickets left, draw cards instead
            await this.aiDrawCards(player, ai, { source: 'deck' });
            return;
        }

        const kept = ai.chooseDestinationsToKeep(tickets, 1);
        const returned = tickets.filter(t => !kept.includes(t));

        player.addDestinationTickets(kept);
        this.cardDeck.returnDestinationTickets(returned);

        ui.addLogEntry(`${player.name} drew ${kept.length} destination tickets`, 'destination');
        ui.render();

        this.endTurn();
    }

    // Helper delay function
    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // Start draw cards action
    startDrawCards() {
        const player = this.playerManager.getCurrentPlayer();
        if (player.isAI) return;

        this.currentAction = 'draw';
        ui.setActiveAction('draw-cards');
        ui.setActionMessage('Click a face-up card or the deck to draw');
        ui.updateActionButtons(false, false, false);
    }

    // Handle face-up card click
    handleFaceUpCardClick(index) {
        const player = this.playerManager.getCurrentPlayer();
        if (player.isAI) return;

        if (this.currentAction !== 'draw' && this.cardsDrawnThisTurn === 0) {
            this.startDrawCards();
        }

        if (this.currentAction === 'draw') {
            const isLocomotive = this.cardDeck.isFaceUpLocomotive(index);

            // Can't take locomotive as second draw
            if (this.cardsDrawnThisTurn === 1 && isLocomotive) {
                ui.setActionMessage("Can't take locomotive as second draw!");
                return;
            }

            const card = this.cardDeck.drawFaceUpCard(index);
            if (card) {
                player.addTrainCards([card]);
                this.cardsDrawnThisTurn++;

                ui.addLogEntry(`${player.name} drew a ${card} card`, 'draw');
                ui.render();

                // Locomotive counts as 2 draws
                if (isLocomotive || this.cardsDrawnThisTurn >= 2) {
                    this.endTurn();
                } else {
                    ui.setActionMessage('Draw one more card (no locomotives from face-up)');
                }
            }
        }
    }

    // Handle deck click
    handleDeckClick() {
        const player = this.playerManager.getCurrentPlayer();
        if (player.isAI) return;

        if (this.currentAction !== 'draw' && this.cardsDrawnThisTurn === 0) {
            this.startDrawCards();
        }

        if (this.currentAction === 'draw') {
            const card = this.cardDeck.drawTrainCard();
            if (card) {
                player.addTrainCards([card]);
                this.cardsDrawnThisTurn++;

                ui.addLogEntry(`${player.name} drew from deck`, 'draw');
                ui.render();

                if (this.cardsDrawnThisTurn >= 2) {
                    this.endTurn();
                } else {
                    ui.setActionMessage('Draw one more card');
                }
            }
        }
    }

    // Start claim route action
    startClaimRoute() {
        const player = this.playerManager.getCurrentPlayer();
        if (player.isAI) return;

        this.currentAction = 'claim';
        ui.setActiveAction('claim-route');
        ui.setActionMessage('Click on a route to claim it');
        ui.updateActionButtons(false, false, false);
    }

    // Show route claim modal (called from UI)
    showRouteClaimModal(route) {
        const player = this.playerManager.getCurrentPlayer();

        // Check if route is already claimed
        if (this.claimedRoutes.some(cr => cr.routeId === route.id)) {
            ui.setActionMessage('This route is already claimed!');
            ui.clearRouteSelection();
            return;
        }

        // Check the lane rule: only so many of the pair's lanes are in play
        // at this number of players
        const laneInfo = this.laneInfo(route);
        if (laneInfo.claimed >= laneInfo.allowed) {
            ui.setActionMessage(`Only ${laneInfo.allowed} of this route's ${laneInfo.lanes} lane${laneInfo.lanes > 1 ? 's' : ''} are in play at ${this.playerManager.getPlayerCount()} players!`);
            ui.clearRouteSelection();
            return;
        }

        // Check the per-player rule: one player cannot claim both routes to
        // the same cities.
        if (this.playerClaimedPair(player.id, route)) {
            ui.setActionMessage('You already have a route between those two cities!');
            ui.clearRouteSelection();
            return;
        }

        // Check if player has enough trains
        if (player.trainsRemaining < route.length) {
            ui.setActionMessage('Not enough trains!');
            ui.clearRouteSelection();
            return;
        }

        // Get valid card combinations
        const combinations = player.getValidCombinations(route);

        if (combinations.length === 0) {
            ui.setActionMessage('Not enough cards to claim this route!');
            ui.clearRouteSelection();
            return;
        }

        // Show modal for card selection. A tunnel is paid first; the extra
        // draw happens only after the player confirms the cards.
        ui.showRouteClaimModal(route, combinations, (selectedCards) => {
            if (route.tunnel && route.color !== 'gray') {
                this.beginTunnelCheck(route, selectedCards);
            } else {
                this.claimRoute(route, selectedCards);
            }
        });
    }

    // Claim a route
    claimRoute(route, cards) {
        const player = this.playerManager.getCurrentPlayer();

        // Remove cards from hand
        const removed = [];
        removed.push(...player.removeTrainCards(cards.color, cards.colorCount));
        removed.push(...player.removeTrainCards(LOCOMOTIVE, cards.locomotiveCount));

        // Claim the route
        player.claimRoute(route, removed);
        this.claimedRoutes.push({ routeId: route.id, playerId: player.id });

        // Discard used cards
        this.cardDeck.discardCards(removed);

        const points = route.points !== undefined ? route.points : activeMap().routeScoring[route.length];
        ui.addLogEntry(`${player.name} claimed ${route.cities[0]} → ${route.cities[1]} for ${points} points`, 'claim');
        ui.render();

        this.checkEndGame(player);
        this.endTurn();
    }

    // --- Lane rule (parallel routes) ---

    // The lanes of a route: every route naming the same two cities, in either
    // order. Lanes are found by the stop pair, never by id.
    lanesOfPair(route) {
        const key = [route.cities[0], route.cities[1]].sort().join('\u0001');
        return activeMap().routes.filter(r => [r.cities[0], r.cities[1]].sort().join('\u0001') === key);
    }

    // How many of the pair's lanes are in play at this number of players, and
    // how many are already claimed.
    laneInfo(route) {
        const lanes = this.lanesOfPair(route);
        const laneIds = new Set(lanes.map(r => r.id));
        const laneRule = (activeMap().config && activeMap().config.laneRule) || null;
        const allowed = lanesUsableAt(this.playerManager.getPlayerCount(), lanes.length, laneRule);
        const claimed = this.claimedRoutes.filter(cr => laneIds.has(cr.routeId)).length;
        return { lanes: lanes.length, allowed: allowed, claimed: claimed };
    }

    // True if this player has already claimed any lane of the pair (the rule:
    // one player cannot claim both routes to the same cities).
    playerClaimedPair(playerId, route) {
        const laneIds = new Set(this.lanesOfPair(route).map(r => r.id));
        return this.claimedRoutes.some(cr => cr.playerId === playerId && laneIds.has(cr.routeId));
    }

    // A route is claimable while its pair still has an open lane, and the
    // current player does not already hold one of the pair's lanes.
    isRouteClaimable(route) {
        const info = this.laneInfo(route);
        if (info.claimed >= info.allowed) return false;
        const player = this.playerManager.getCurrentPlayer();
        if (player && this.playerClaimedPair(player.id, route)) return false;
        return true;
    }

    // --- Tunnels (Europe rule) ---

    // The AI's conservative check: its hand covers the worst case, all three
    // drawn cards of the route's color.
    playerCanCoverTunnel(route, player) {
        if (!route.tunnel) return true;
        if (route.color === 'gray') return true; // a neutral tunnel has no color to match
        const counts = player.getCardCounts();
        return (counts[route.color] || 0) + (counts[LOCOMOTIVE] || 0) >= 3;
    }

    // The human's tunnel flow: the route's cards are paid, three cards are
    // drawn, and each revealed card that matches the claim demands one more
    // card from the hand. A Locomotive drawn always matches; a drawn card of
    // the route's color matches itself. A claim made with Locomotives
    // exclusively risks only the drawn Locomotives, and then the extra cards
    // must be Locomotives too. Abandoning returns the route's cards to the
    // hand and discards the drawn cards.
    beginTunnelCheck(route, combo) {
        const player = this.playerManager.getCurrentPlayer();

        // Pay the route's cards (returned to the hand if the claim is abandoned)
        const removed = [];
        removed.push(...player.removeTrainCards(combo.color, combo.colorCount));
        removed.push(...player.removeTrainCards(LOCOMOTIVE, combo.locomotiveCount));

        const drawn = this.cardDeck.drawTrainCards(3);
        // A Locomotive-only claim (no route-color card played) risks only the
        // drawn Locomotives; otherwise every drawn Locomotive or matching card
        // forces one extra.
        const allLoco = combo.colorCount === 0;
        const required = allLoco
            ? drawn.filter(c => c === LOCOMOTIVE).length
            : drawn.filter(c => c === LOCOMOTIVE || c === route.color).length;
        const counts = player.getCardCounts();

        return new Promise(resolve => {
            ui.showTunnelModal(route, drawn, required, allLoco, counts,
                (colorUsed, locoUsed) => {
                    // A Locomotive-only claim may not be padded with the
                    // route's color: the extra must be a Locomotive.
                    const safeColor = allLoco ? 0 : colorUsed;
                    const extra = [];
                    extra.push(...player.removeTrainCards(route.color, safeColor));
                    extra.push(...player.removeTrainCards(LOCOMOTIVE, locoUsed));
                    this.finishClaim(route, removed.concat(extra), drawn);
                    resolve();
                },
                () => {
                    this.abandonTunnel(removed, drawn);
                    resolve();
                });
        });
    }

    // Finish a tunnel claim: the route's cards, the extra cards and the drawn
    // cards all go to the discard.
    finishClaim(route, cardsUsed, drawn) {
        const player = this.playerManager.getCurrentPlayer();

        player.claimRoute(route, cardsUsed);
        this.claimedRoutes.push({ routeId: route.id, playerId: player.id });
        this.cardDeck.discardCards(cardsUsed.concat(drawn));

        const points = route.points !== undefined ? route.points : activeMap().routeScoring[route.length];
        ui.addLogEntry(`${player.name} claimed the tunnel ${route.cities[0]} → ${route.cities[1]} for ${points} points`, 'claim');
        ui.render();

        this.checkEndGame(player);
        this.endTurn();
    }

    // Abandon a tunnel claim: the route's cards go back to the hand, the drawn
    // cards are discarded, and the turn ends.
    abandonTunnel(removed, drawn) {
        const player = this.playerManager.getCurrentPlayer();
        player.addTrainCards(removed);
        this.cardDeck.discardCards(drawn);
        ui.addLogEntry(`${player.name} abandoned the tunnel claim`, 'info');
        ui.render();
        this.endTurn();
    }

    // --- Stations (Europe rule) ---

    // A player may still build a station on this map.
    canBuildStation(player) {
        const config = activeMap().config;
        if (!config || config.stationsPerPlayer === 0) return false;
        return player.stationsRemaining(config.stationsPerPlayer) > 0;
    }

    // The cities that already carry a station (of any player).
    allStationCities() {
        const cities = new Set();
        for (const p of this.playerManager.getAllPlayers()) {
            for (const s of p.stations) cities.add(s.city);
        }
        return cities;
    }

    // Start the build-station action: the human then clicks a city on the map.
    startBuildStation() {
        const player = this.playerManager.getCurrentPlayer();
        if (player.isAI) return;

        if (!this.canBuildStation(player)) {
            ui.setActionMessage('You cannot build a station here!');
            return;
        }

        this.currentAction = 'build-station';
        ui.setActiveAction('build-station');
        ui.setActionMessage('Click a city on the map to build a station there');
        ui.updateActionButtons(false, false, false, false);
    }

    // A city was clicked while building a station.
    selectStationCity(city) {
        const player = this.playerManager.getCurrentPlayer();
        if (player.isAI || this.currentAction !== 'build-station') return;

        if (!player.canBuildStationInCity(city, this.allStationCities())) {
            ui.setActionMessage('A station already stands on that city!');
            return;
        }

        const cost = player.nextStationCost();
        const counts = player.getCardCounts();
        const loco = counts[LOCOMOTIVE] || 0;
        // A station costs cost cards of one color; Locomotives may replace any
        // number of them. A base color is payable if we hold some of it and it
        // plus our Locomotives reaches the cost; all-Locomotive when we hold
        // enough Locomotives.
        const payables = CARD_COLORS.filter(c => (counts[c] || 0) >= 1 && (counts[c] + loco) >= cost);
        if (loco >= cost) payables.push(LOCOMOTIVE);
        if (payables.length === 0) {
            ui.setActionMessage(`You need ${cost} cards of one color to build a station!`);
            return;
        }

        ui.showStationModal(city, cost, payables, (color) => {
            this.buildStation(player, city, color);
        });
    }

    // Build a station: pay the cost (the cards are discarded) and place it.
    // Locomotives may replace any number of the cost cards: use as many of
    // the chosen color as the hand holds, and fill the rest with Locomotives.
    buildStation(player, city, color) {
        const cost = player.nextStationCost();
        const removed = [];
        const colorUsed = color === LOCOMOTIVE ? 0 : Math.min(player.getCardCounts()[color] || 0, cost);
        if (colorUsed > 0) removed.push(...player.removeTrainCards(color, colorUsed));
        removed.push(...player.removeTrainCards(LOCOMOTIVE, cost - colorUsed));
        this.cardDeck.discardCards(removed);
        player.buildStationInCity(city);

        ui.addLogEntry(`${player.name} built a station on ${city}`, 'info');
        ui.render();
        this.endTurn();
    }

    // The AI builds a station: it pays the cost (base color first, the rest in
    // Locomotives) and places it.
    async aiBuildStation(player, city, color) {
        const cost = player.nextStationCost();
        const removed = [];
        const colorUsed = color === LOCOMOTIVE ? 0 : Math.min(player.getCardCounts()[color] || 0, cost);
        if (colorUsed > 0) removed.push(...player.removeTrainCards(color, colorUsed));
        removed.push(...player.removeTrainCards(LOCOMOTIVE, cost - colorUsed));
        this.cardDeck.discardCards(removed);
        player.buildStationInCity(city);

        ui.addLogEntry(`${player.name} built a station on ${city}`, 'info');
        ui.render();
        this.endTurn();
    }

    // Start draw destinations action
    startDrawDestinations() {
        const player = this.playerManager.getCurrentPlayer();
        if (player.isAI) return;

        if (this.cardDeck.getDestinationDeckCount() === 0) {
            ui.setActionMessage('No destination tickets left!');
            return;
        }

        const tickets = this.cardDeck.drawDestinationTickets(3);

        ui.showDestinationModal(tickets, 1, (kept, returned) => {
            player.addDestinationTickets(kept);
            this.cardDeck.returnDestinationTickets(returned);

            ui.addLogEntry(`${player.name} drew ${kept.length} destination tickets`, 'destination');
            ui.render();

            this.endTurn();
        });
    }

    // Check if end game is triggered
    checkEndGame(player) {
        if (this.phase === 'lastRound') return;

        if (player.trainsRemaining <= 2) {
            this.phase = 'lastRound';
            this.lastRoundTriggeredBy = player.id;
            this.turnsRemainingAfterTrigger = this.playerManager.getPlayerCount();

            ui.addLogEntry(`${player.name} has 2 or fewer trains - Final round begins!`, 'info');
            ui.showToast(`FINAL ROUND! ${player.name} triggered the end game!`, 'warning', 4000);
        }
    }

    // End current turn
    async endTurn() {
        this.currentAction = null;
        this.cardsDrawnThisTurn = 0;

        // Check if game is over
        if (this.phase === 'lastRound') {
            this.turnsRemainingAfterTrigger--;
            if (this.turnsRemainingAfterTrigger <= 0) {
                this.endGame();
                return;
            }
        }

        // Move to next player
        this.playerManager.nextPlayer();

        // Small delay before next turn
        await new Promise(resolve => setTimeout(resolve, 500));

        this.startTurn();
    }

    // End the game and show results
    endGame() {
        this.phase = 'ended';

        const scores = calculateFinalScores(this.playerManager.getAllPlayers());

        ui.addLogEntry('Game Over!', 'info');
        ui.showGameOverModal(scores);
    }

    // Reset and start new game
    resetGame() {
        this.playerManager.reset();
        this.cardDeck = new CardDeck();
        this.claimedRoutes = [];
        this.phase = 'setup';
        this.currentAction = null;
        this.cardsDrawnThisTurn = 0;
        this.lastRoundTriggeredBy = null;
        this.turnsRemainingAfterTrigger = 0;

        document.getElementById('game-screen').classList.add('hidden');
        document.getElementById('setup-screen').classList.remove('hidden');

        this.initializeSetup();
    }
}

// Create global game instance
let game;

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    game = new Game();
    game.initializeSetup();
});

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Game };
}
