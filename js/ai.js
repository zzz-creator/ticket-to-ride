// Ticket to Ride - Smart AI Opponent
// Strategic AI that plans routes, collects cards, and blocks opponents

class AIPlayer {
    constructor(player, gameState, difficulty = 'medium') {
        this.player = player;
        this.gameState = gameState;
        this.difficulty = difficulty;
        this.mistakeRate = difficulty === 'easy' ? 0.25 : difficulty === 'hard' ? 0 : 0.05;
        this.planningDepth = difficulty === 'easy' ? 1 : difficulty === 'hard' ? 3 : 2;
        this.plannedPath = [];
        this.targetColors = {};
        this.urgentRoutes = [];
        this._pathCache = {};
        this._opponentTickets = null;
        this.endgame = false;
    }

    // Main decision function - returns the action to take
    decideAction() {
        this.updateStrategy();

        // Priority 1: Claim urgent routes (about to be blocked or completing a ticket)
        const urgentClaim = this.findUrgentRouteToClaim();
        if (urgentClaim) {
            return { type: 'claim', route: urgentClaim.route, cards: urgentClaim.cards };
        }

        // Priority 2: Claim routes on planned path if we have cards
        const plannedClaim = this.findPlannedRouteToClaim();
        if (plannedClaim) {
            return { type: 'claim', route: plannedClaim.route, cards: plannedClaim.cards };
        }

        // Priority 2.5: Block an opponent's high-value route (medium+ only)
        if (this.planningDepth >= 2 && Math.random() >= this.mistakeRate) {
            const blockClaim = this.findBlockingClaim();
            if (blockClaim) {
                return { type: 'claim', route: blockClaim.route, cards: blockClaim.cards };
            }
        }

        // Priority 3: build a station if it completes a ticket we can't reach
        const stationAction = this.findStationToBuild();
        if (stationAction) {
            return { type: 'station', city: stationAction.city, color: stationAction.color };
        }

        // Priority 4: Draw cards if we need more
        if (this.shouldDrawCards()) {
            return this.decideCardDraw();
        }

        // Priority 5: Claim any beneficial route
        const opportunisticClaim = this.findOpportunisticClaim();
        if (opportunisticClaim) {
            return { type: 'claim', route: opportunisticClaim.route, cards: opportunisticClaim.cards };
        }

        // Priority 6: Draw more destination tickets if doing well
        if (this.shouldDrawDestinations()) {
            return { type: 'destinations' };
        }

        // No dead turns: if we can't draw train cards (empty deck + empty face-up),
        // try drawing destinations anyway before stalling.
        const deck = this.gameState.cardDeck;
        const canDrawTrain = (deck.trainDeck.length > 0 || deck.trainDiscard.length > 0 ||
            (deck.faceUpCards || []).some(c => c));
        if (!canDrawTrain && deck.getDestinationDeckCount() > 0) {
            return { type: 'destinations' };
        }

        // Default: draw cards
        const action = this.decideCardDraw();
        if (!action) return { type: 'draw', source: 'deck' };
        return action;
    }

    // Update AI strategy based on current game state
    updateStrategy() {
        this._pathCache = {};
        this._opponentTickets = null;
        const gs = this.gameState;
        this.endgame = this.player.trainsRemaining <= 3 ||
            (gs && gs.playerManager && gs.playerManager.getAllPlayers().some(p => p !== this.player && p.trainsRemaining <= 2));
        this.analyzePlannedPath();
        this.identifyTargetColors();
        this.findUrgentRoutes();
    }

    // Cached opponent open tickets
    opponentOpenTickets() {
        if (this._opponentTickets) return this._opponentTickets;
        const gs = this.gameState;
        const result = [];
        if (gs && gs.playerManager) {
            for (const p of gs.playerManager.getAllPlayers()) {
                if (p === this.player) continue;
                const open = (p.destinationTickets || []).filter(t => !p.hasConnectedCities(t.city1, t.city2));
                result.push({ player: p, tickets: open });
            }
        }
        this._opponentTickets = result;
        return result;
    }

    // Analyze and plan the best path for destination tickets
    analyzePlannedPath() {
        this.plannedPath = [];

        // Score each open ticket by feasibility, points, and network overlap
        const scored = [];
        for (const ticket of this.player.destinationTickets) {
            if (this.player.hasConnectedCities(ticket.city1, ticket.city2)) continue;
            const path = this.findBestPath(ticket.city1, ticket.city2);
            if (!path) continue;
            const effort = path.reduce((s, r) => s + r.length, 0);
            const overlap = path.filter(r =>
                this.player.claimedRoutes.some(cr => cr.route.id === r.id) ||
                this.plannedPath.some(p => p.id === r.id)
            ).length;
            scored.push({ ticket, path, score: (ticket.points / Math.max(1, effort)) + overlap * 0.5 });
        }

        // Focus on top tickets based on planning depth
        scored.sort((a, b) => b.score - a.score);
        const focusCount = this.planningDepth;
        const focused = scored.slice(0, focusCount);

        for (const { path } of focused) {
            this.plannedPath.push(...path.filter(r =>
                !this.plannedPath.some(p => p.id === r.id)
            ));
        }
    }

    // Find best path between two cities using available/claimable routes
    findBestPath(city1, city2) {
        const cacheKey = city1 + '|' + city2;
        if (this._pathCache[cacheKey] !== undefined) return this._pathCache[cacheKey];

        const claimedByOthers = new Set(
            this.gameState.claimedRoutes
                .filter(cr => cr.playerId !== this.player.id)
                .map(cr => cr.routeId)
        );

        // Dijkstra's algorithm considering route availability
        const distances = {};
        const previous = {};
        const previousRoute = {};
        const unvisited = new Set(Object.keys(activeMap().cities));

        Object.keys(activeMap().cities).forEach(city => {
            distances[city] = Infinity;
        });
        distances[city1] = 0;

        while (unvisited.size > 0) {
            // Find unvisited city with minimum distance
            let current = null;
            let minDist = Infinity;
            for (const city of unvisited) {
                if (distances[city] < minDist) {
                    minDist = distances[city];
                    current = city;
                }
            }

            if (current === null || current === city2) break;
            unvisited.delete(current);

            // Check all routes from current city
            const routes = getRoutesFromCity(current);
            for (const route of routes) {
                // Skip if claimed by another player (unless there's a parallel)
                if (claimedByOthers.has(route.id)) {
                    // Check for parallel route
                    if (!route.parallel || claimedByOthers.has(route.parallel)) {
                        continue;
                    }
                }

                // Skip if already claimed by us
                if (this.player.claimedRoutes.some(cr => cr.route.id === route.id)) {
                    continue;
                }

                const neighbor = route.cities[0] === current ? route.cities[1] : route.cities[0];
                const newDist = distances[current] + route.length;

                if (newDist < distances[neighbor]) {
                    distances[neighbor] = newDist;
                    previous[neighbor] = current;
                    previousRoute[neighbor] = route;
                }
            }
        }

        // Reconstruct path
        if (distances[city2] === Infinity) { this._pathCache[cacheKey] = null; return null; }

        const path = [];
        let current = city2;
        while (previous[current]) {
            path.unshift(previousRoute[current]);
            current = previous[current];
        }

        this._pathCache[cacheKey] = path;
        return path;
    }

    // Identify which colors we need for planned routes
    identifyTargetColors() {
        this.targetColors = {};

        for (const route of this.plannedPath) {
            // Skip routes we already claimed
            if (this.player.claimedRoutes.some(cr => cr.route.id === route.id)) {
                continue;
            }

            const color = route.color;
            if (color === 'gray') {
                // For gray routes, determine best color based on hand + locomotives
                const counts = this.player.getCardCounts();
                const loco = counts[LOCOMOTIVE] || 0;
                let bestColor = 'red';
                let bestEffective = -1;
                for (const c of CARD_COLORS) {
                    const effective = (counts[c] || 0) + loco;
                    if (effective > bestEffective) {
                        bestEffective = effective;
                        bestColor = c;
                    }
                }
                this.targetColors[bestColor] = (this.targetColors[bestColor] || 0) + route.length;
            } else {
                this.targetColors[color] = (this.targetColors[color] || 0) + route.length;
            }
        }
    }

    // Find routes that might be blocked soon
    findUrgentRoutes() {
        this.urgentRoutes = [];

        for (const route of this.plannedPath) {
            // Skip if we already claimed it
            if (this.player.claimedRoutes.some(cr => cr.route.id === route.id)) {
                continue;
            }

            // Check if this is a bottleneck (only one route between cities)
            const routes = findRoute(route.cities[0], route.cities[1]);
            const availableRoutes = routes.filter(r =>
                !this.gameState.claimedRoutes.some(cr => cr.routeId === r.id)
            );

            if (availableRoutes.length === 1) {
                // This is a bottleneck - urgent!
                this.urgentRoutes.push(route);
            }
        }
    }

    // A route is playable for us now: its pair still has an open lane at this
    // player count (the game enforces the same check when we claim), and a
    // colored tunnel only when our hand covers the worst case of three drawn
    // cards of the route's color.
    routePlayable(route) {
        const gs = this.gameState;
        if (gs && typeof gs.isRouteClaimable === 'function' && !gs.isRouteClaimable(route)) {
            return false;
        }
        if (route.tunnel && route.color !== 'gray' &&
            gs && typeof gs.playerCanCoverTunnel === 'function' &&
            !gs.playerCanCoverTunnel(route, this.player)) {
            // Relaxed: allow if holding length+1 cards (one extra) instead of worst case
            const counts = this.player.getCardCounts();
            const loco = counts[LOCOMOTIVE] || 0;
            const colorCount = counts[route.color] || 0;
            if (colorCount + loco < route.length + 1) {
                return false;
            }
        }
        return true;
    }

    // Find urgent route we can claim
    findUrgentRouteToClaim() {
        for (const route of this.urgentRoutes) {
            if (!this.routePlayable(route)) continue;
            const combinations = this.player.getValidCombinations(route);
            if (combinations.length > 0) {
                return {
                    route: route,
                    cards: this.selectBestCombination(combinations)
                };
            }
        }
        return null;
    }

    // Find planned route we can claim
    findPlannedRouteToClaim() {
        for (const route of this.plannedPath) {
            // Skip if already claimed
            if (this.player.claimedRoutes.some(cr => cr.route.id === route.id)) {
                continue;
            }

            // Skip if claimed by others
            if (this.gameState.claimedRoutes.some(cr => cr.routeId === route.id)) {
                continue;
            }

            // Skip if the lane is closed or a tunnel we cannot cover
            if (!this.routePlayable(route)) {
                continue;
            }

            const combinations = this.player.getValidCombinations(route);
            if (combinations.length > 0) {
                return {
                    route: route,
                    cards: this.selectBestCombination(combinations)
                };
            }
        }
        return null;
    }

    // Find an opponent's high-value route to block (denial play)
    findBlockingClaim() {
        const threshold = this.difficulty === 'hard' ? 8 : 12;
        let bestRoute = null;
        let bestScore = 0;
        let bestCombos = null;

        for (const route of activeMap().routes) {
            // Skip if already claimed
            if (this.gameState.claimedRoutes.some(cr => cr.routeId === route.id)) continue;
            if (!this.routePlayable(route)) continue;
            if (this.player.trainsRemaining < route.length) continue;

            const combos = this.player.getValidCombinations(route);
            if (combos.length === 0) continue;

            // Don't block a route that completes our own open ticket
            const helpsUs = this.player.destinationTickets.some(t => {
                if (this.player.hasConnectedCities(t.city1, t.city2)) return false;
                const path = this.findBestPath(t.city1, t.city2);
                return path && path.some(r => r.id === route.id);
            });
            if (helpsUs) continue;

            // Score: how many opponent ticket points this route sits on
            let score = 0;
            for (const { player, tickets } of this.opponentOpenTickets()) {
                for (const ticket of tickets) {
                    const path = this.findBestPath(ticket.city1, ticket.city2);
                    if (path && path.some(r => r.id === route.id)) {
                        score += ticket.points;
                    }
                }
            }

            if (score >= threshold && score > bestScore) {
                bestScore = score;
                bestRoute = route;
                bestCombos = combos;
            }
        }

        if (!bestRoute) return null;
        return { route: bestRoute, cards: this.selectBestCombination(bestCombos) };
    }

    // Find a station worth building: one that completes a ticket we can't yet
    // reach directly, that we can still afford and have left, and that no
    // station already occupies.
    findStationToBuild() {
        const gs = this.gameState;
        if (!gs || typeof gs.canBuildStation !== 'function' || !gs.canBuildStation(this.player)) {
            return null;
        }

        const cost = this.player.nextStationCost();
        const counts = this.player.getCardCounts();
        const loco = counts[LOCOMOTIVE] || 0;
        const base = CARD_COLORS.filter(c => (counts[c] || 0) >= 1 && (counts[c] + loco) >= cost);
        if (base.length === 0 && loco < cost) return null;
        // Prefer the base color we hold most of (it spends the fewest
        // Locomotives); fall back to an all-Locomotive payment.
        const color = base.length > 0
            ? base.slice().sort((a, b) => (counts[b] || 0) - (counts[a] || 0))[0]
            : LOCOMOTIVE;

        // A station only helps a ticket we do not reach directly
        const openTickets = this.player.destinationTickets.filter(t =>
            !this.player.hasConnectedCities(t.city1, t.city2)
        );
        if (openTickets.length === 0) return null;

        // The opponent routes a station may borrow from
        const opponentRoutes = [];
        for (const cr of gs.claimedRoutes) {
            if (cr.playerId === this.player.id) continue;
            const route = activeMap().routes.find(r => r.id === cr.routeId);
            if (route) opponentRoutes.push(route);
        }
        if (opponentRoutes.length === 0) return null;

        const taken = new Set();
        if (typeof gs.allStationCities === 'function') {
            gs.allStationCities().forEach(c => taken.add(c));
        }

        // Score candidate cities by tickets bridged x points / cost
        let bestCity = null;
        let bestScore = 0;
        const threshold = this.difficulty === 'hard' ? 5 : this.difficulty === 'medium' ? 8 : 0;

        for (const cityName of Object.keys(activeMap().cities)) {
            if (taken.has(cityName)) continue;
            const candidate = { city: cityName, cost: cost, used: false };
            let bridgedPoints = 0;
            let bridgedCount = 0;
            for (const ticket of openTickets) {
                if (this.player.stationBridgesTicket(ticket, candidate, opponentRoutes)) {
                    bridgedPoints += ticket.points;
                    bridgedCount++;
                }
            }
            if (bridgedCount === 0) continue;
            const score = bridgedPoints / cost;
            if (score > bestScore && score >= threshold) {
                bestScore = score;
                bestCity = cityName;
            }
        }

        // Easy: first-fit fallback
        if (!bestCity && this.difficulty === 'easy') {
            const candidate = { city: null, cost: cost, used: false };
            for (const cityName of Object.keys(activeMap().cities)) {
                if (taken.has(cityName)) continue;
                candidate.city = cityName;
                for (const ticket of openTickets) {
                    if (this.player.stationBridgesTicket(ticket, candidate, opponentRoutes)) {
                        return { city: cityName, color: color };
                    }
                }
            }
        }

        if (bestCity) return { city: bestCity, color: color };
        return null;
    }

    // Find any beneficial route we can claim
    findOpportunisticClaim() {
        const counts = this.player.getCardCounts();

        // Collect all affordable, claimable routes
        const candidates = [];
        for (const route of activeMap().routes) {
            // Skip if claimed
            if (this.gameState.claimedRoutes.some(cr => cr.routeId === route.id)) {
                continue;
            }

            // Skip if the lane is closed or a tunnel we cannot cover
            if (!this.routePlayable(route)) {
                continue;
            }

            // Skip if we don't have enough trains
            if (this.player.trainsRemaining < route.length) {
                continue;
            }

            // Check if connects to our network
            const connectsToNetwork = this.player.claimedRoutes.length === 0 ||
                this.player.claimedRoutes.some(cr =>
                    cr.route.cities.includes(route.cities[0]) ||
                    cr.route.cities.includes(route.cities[1])
                );

            if (!connectsToNetwork && !this.endgame) continue;

            const combinations = this.player.getValidCombinations(route);
            if (combinations.length === 0) continue;

            // Hand balance: boost if this route consumes excess color
            let balanceBonus = 0;
            for (const color of CARD_COLORS) {
                if ((counts[color] || 0) >= 8) {
                    if (route.color === color || route.color === 'gray') {
                        balanceBonus += 1;
                    }
                }
            }

            candidates.push({ route, combinations, balanceBonus });
        }

        if (candidates.length === 0) return null;

        // Sort: endgame prefers longest; otherwise prefer length >= 3 with balance bonus
        candidates.sort((a, b) => {
            if (this.endgame) return b.route.length - a.route.length;
            const aScore = (a.route.length >= 3 ? a.route.length : 0) + a.balanceBonus;
            const bScore = (b.route.length >= 3 ? b.route.length : 0) + b.balanceBonus;
            return bScore - aScore;
        });

        const best = candidates[0];
        if (!this.endgame && best.route.length < 3 && best.balanceBonus === 0) {
            return null;
        }

        return {
            route: best.route,
            cards: this.selectBestCombination(best.combinations)
        };
    }

    // Select the best card combination (minimize locomotive usage)
    selectBestCombination(combinations) {
        // Sort by locomotive usage (prefer using fewer locomotives)
        combinations.sort((a, b) => a.locomotiveCount - b.locomotiveCount);
        return combinations[0];
    }

    // Decide whether to draw cards
    shouldDrawCards() {
        const totalCards = this.player.getTotalCards();

        // Always draw if we have no cards
        if (totalCards === 0) return true;

        // Always draw if we have very few cards
        if (totalCards < 3) return true;

        // Hoarding guard: stop drawing colored cards if hand is large
        if (totalCards > 18) return false;

        // Check if we have enough for any planned route
        let hasEnoughForSomething = false;
        for (const route of this.plannedPath) {
            if (this.player.claimedRoutes.some(cr => cr.route.id === route.id)) continue;
            if (this.gameState.claimedRoutes.some(cr => cr.routeId === route.id)) continue;

            if (this.player.getValidCombinations(route).length > 0) {
                hasEnoughForSomething = true;
                break;
            }
        }

        // In endgame, only draw if a planned route is one card short
        if (this.endgame) {
            for (const route of this.plannedPath) {
                if (this.player.claimedRoutes.some(cr => cr.route.id === route.id)) continue;
                if (this.gameState.claimedRoutes.some(cr => cr.routeId === route.id)) continue;
                const combos = this.player.getValidCombinations(route);
                // Check if any combo needs exactly 1 more card
                if (combos.length === 0) {
                    // Could be one card short
                    const counts = this.player.getCardCounts();
                    const loco = counts[LOCOMOTIVE] || 0;
                    const color = route.color === 'gray' ? null : route.color;
                    if (color) {
                        const have = (counts[color] || 0) + loco;
                        if (have === route.length - 1) return true;
                    }
                }
            }
            return false;
        }

        // Draw more if we can't claim anything planned
        return !hasEnoughForSomething;
    }

    // Decide which card to draw
    decideCardDraw() {
        const faceUp = this.gameState.cardDeck.faceUpCards;
        const counts = this.player.getCardCounts();
        const loco = counts[LOCOMOTIVE] || 0;

        // Compute deficit per color: how many more we need for planned routes
        const deficits = {};
        for (const color of CARD_COLORS) deficits[color] = 0;
        for (const [color, need] of Object.entries(this.targetColors)) {
            if (deficits[color] === undefined) deficits[color] = 0;
            const effective = (counts[color] || 0) + loco;
            deficits[color] = Math.max(0, need - effective);
        }

        // Locomotive reservation: if a tunnel or ferry is planned, keep 1 loco
        const hasTunnelOrFerry = this.plannedPath.some(r => r.tunnel || r.ferry);
        const reservedLoco = hasTunnelOrFerry ? 1 : 0;
        const spendableLoco = Math.max(0, loco - reservedLoco);

        // Score each face-up card
        let bestCard = null;
        let bestPriority = -1;
        for (let i = 0; i < faceUp.length; i++) {
            const card = faceUp[i];
            if (!card) continue;

            let priority = 0;
            if (card === LOCOMOTIVE) {
                // Only take if it unblocks something and we can spare it
                const totalDeficit = Object.values(deficits).reduce((a, b) => a + b, 0);
                if (totalDeficit > 0 && spendableLoco >= 0) {
                    priority = 2.5;
                } else {
                    priority = 0.5;
                }
            } else if (deficits[card] > 0) {
                priority = deficits[card] + 1;
            } else if (this.targetColors[card]) {
                priority = 0.5;
            } else {
                priority = 0.2;
            }

            if (priority > bestPriority) {
                bestPriority = priority;
                bestCard = { type: 'faceUp', index: i, card: card };
            }
        }

        // Take locomotive only if it's the best and worth a full turn
        if (bestCard && bestCard.card === LOCOMOTIVE && bestPriority >= 2.5) {
            return { type: 'draw', source: 'faceUp', index: bestCard.index };
        }

        // Prefer face-up colored cards with deficit
        if (bestCard && bestCard.card !== LOCOMOTIVE && bestPriority >= 1) {
            return { type: 'draw', source: 'faceUp', index: bestCard.index };
        }

        // Draw from deck (mystery is fine)
        return { type: 'draw', source: 'deck' };
    }

    // Decide whether to draw new destination tickets
    shouldDrawDestinations() {
        // Never draw destinations in endgame
        if (this.endgame) return false;

        // Only if we're doing well on current tickets
        const statuses = this.player.getAllTicketStatuses();
        const completed = statuses.filter(s => s.completed).length;
        const total = statuses.length;

        // Draw more if we've completed most tickets
        if (completed >= total - 1 && this.player.trainsRemaining > 20) {
            return true;
        }

        return false;
    }

    // Choose which destination tickets to keep (when drawing new ones)
    chooseDestinationsToKeep(tickets, minKeep = 1) {
        // Evaluate each ticket
        const evaluated = tickets.map(ticket => {
            const path = this.findBestPath(ticket.city1, ticket.city2);
            const feasible = path !== null;
            const effort = path ? path.reduce((sum, r) => sum + r.length, 0) : Infinity;
            const ratio = feasible ? ticket.points / effort : 0;

            return {
                ticket: ticket,
                feasible: feasible,
                effort: effort,
                ratio: ratio
            };
        });

        // Sort by feasibility and points-to-effort ratio
        evaluated.sort((a, b) => {
            if (a.feasible !== b.feasible) return b.feasible - a.feasible;
            return b.ratio - a.ratio;
        });

        // Keep the best ones (at least minKeep)
        const toKeep = [];
        for (let i = 0; i < evaluated.length && (i < minKeep || evaluated[i].ratio > 0.5); i++) {
            if (evaluated[i].feasible || toKeep.length < minKeep) {
                toKeep.push(evaluated[i].ticket);
            }
        }

        // Ensure we keep at least minKeep
        while (toKeep.length < minKeep && toKeep.length < tickets.length) {
            const next = evaluated.find(e => !toKeep.includes(e.ticket));
            if (next) toKeep.push(next.ticket);
        }

        return toKeep;
    }
}

// AI turn delay for better UX (milliseconds)
const AI_TURN_DELAY = 1000;
const AI_ACTION_DELAY = 500;

// Execute AI turn with delays for visual feedback
async function executeAITurn(player, gameState, callbacks) {
    const ai = new AIPlayer(player, gameState);

    // Add delay before AI acts
    await delay(AI_TURN_DELAY);

    const action = ai.decideAction();

    switch (action.type) {
        case 'claim':
            callbacks.onClaimRoute(action.route, action.cards);
            break;

        case 'draw':
            if (action.source === 'faceUp') {
                callbacks.onDrawFaceUp(action.index);
                await delay(AI_ACTION_DELAY);
                // Second draw if not locomotive
                if (gameState.cardDeck.faceUpCards[action.index] !== LOCOMOTIVE) {
                    const deck = gameState.cardDeck;
                    const canDraw = (deck.trainDeck.length > 0 || deck.trainDiscard.length > 0 ||
                        (deck.faceUpCards || []).some(c => c));
                    if (canDraw) {
                        const secondAction = ai.decideCardDraw();
                        if (secondAction.source === 'faceUp') {
                            callbacks.onDrawFaceUp(secondAction.index);
                        } else {
                            callbacks.onDrawDeck();
                        }
                    }
                }
            } else {
                callbacks.onDrawDeck();
                await delay(AI_ACTION_DELAY);
                callbacks.onDrawDeck();
            }
            break;

        case 'destinations':
            callbacks.onDrawDestinations();
            break;
    }
}

// Helper delay function
function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AIPlayer, executeAITurn, AI_TURN_DELAY, AI_ACTION_DELAY };
}
