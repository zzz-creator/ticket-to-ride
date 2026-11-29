// Ticket to Ride - Player Management System

const STARTING_TRAINS = 45;
const INITIAL_CARDS = 4;

// Stations are worth four points each while unused at the end.
const STATION_POINTS = 4;

// The wagons a player starts with: the map's setup says, and the USA default
// is the fallback.
function startingTrains() {
    const map = (typeof globalThis !== 'undefined' && globalThis.MAP_DATA) || (typeof MAP_DATA !== 'undefined' ? MAP_DATA : null);
    const wagons = map && map.config ? Number(map.config.wagonsPerPlayer) : undefined;
    return Number.isFinite(wagons) && wagons > 0 ? wagons : STARTING_TRAINS;
}

// How many locomotive cards a route demands: its slots, or one for a plain ferry.
function requiredLocomotives(route) {
    if (route.locomotiveSlots && route.locomotiveSlots.length) return route.locomotiveSlots.length;
    return route.ferry ? 1 : 0;
}

class Player {
    constructor(id, name, color, isAI = false) {
        this.id = id;
        this.name = name;
        this.color = color;
        this.isAI = isAI;

        // Resources
        this.trainCards = [];
        this.destinationTickets = [];
        this.trainsRemaining = startingTrains();

        // Stations (Europe rule): built during play on a city.
        // Each is { city: name, cost: n, used: false }; a station may complete
        // several tickets, but only when they all borrow the same opponent
        // route out of its city.
        this.stations = [];

        // Claimed routes
        this.claimedRoutes = [];

        // Scoring
        this.routePoints = 0;

        // For AI: planned routes
        this.plannedRoutes = [];
    }

    // Add train cards to hand
    addTrainCards(cards) {
        this.trainCards.push(...cards);
    }

    // Remove specific cards from hand (returns the removed cards)
    removeTrainCards(color, count) {
        const removed = [];
        let remaining = count;

        for (let i = this.trainCards.length - 1; i >= 0 && remaining > 0; i--) {
            if (this.trainCards[i] === color) {
                removed.push(this.trainCards.splice(i, 1)[0]);
                remaining--;
            }
        }

        return removed;
    }

    // Get count of cards by color
    getCardCounts() {
        const counts = {};
        CARD_COLORS.forEach(c => counts[c] = 0);
        counts[LOCOMOTIVE] = 0;

        this.trainCards.forEach(card => {
            counts[card] = (counts[card] || 0) + 1;
        });

        return counts;
    }

    // Get total card count
    getTotalCards() {
        return this.trainCards.length;
    }

    // Add destination tickets
    addDestinationTickets(tickets) {
        this.destinationTickets.push(...tickets);
    }

    // Claim a route
    claimRoute(route, cardsUsed) {
        this.claimedRoutes.push({
            route: route,
            cardsUsed: cardsUsed
        });

        // Reduce trains
        this.trainsRemaining -= route.length;

        // Add route points: the route's own value if the map sets one,
        // otherwise the standard table for its length.
        const scoring = activeMap().routeScoring || {};
        this.routePoints += route.points !== undefined ? route.points : (scoring[route.length] || 0);

        return true;
    }

    // Check if player can claim a specific route
    canClaimRoute(route) {
        // Check if has enough trains
        if (this.trainsRemaining < route.length) {
            return false;
        }

        // Check if has the cards (ferries and locomotive slots demand locomotives)
        const counts = this.getCardCounts();
        return canClaimRoute(this.trainCards, route.color, route.length, requiredLocomotives(route));
    }

    // Get valid card combinations for a route
    getValidCombinations(route) {
        const counts = this.getCardCounts();
        return getValidCardCombinations(counts, route.color, route.length, requiredLocomotives(route));
    }

    // Check if player has connected two cities
    hasConnectedCities(city1, city2) {
        if (city1 === city2) return true;

        // BFS to find path using only claimed routes
        const visited = new Set();
        const queue = [city1];

        while (queue.length > 0) {
            const current = queue.shift();
            if (current === city2) return true;

            if (visited.has(current)) continue;
            visited.add(current);

            // Find connected cities through claimed routes
            for (const claimed of this.claimedRoutes) {
                const route = claimed.route;
                if (route.cities[0] === current && !visited.has(route.cities[1])) {
                    queue.push(route.cities[1]);
                }
                if (route.cities[1] === current && !visited.has(route.cities[0])) {
                    queue.push(route.cities[0]);
                }
            }
        }

        return false;
    }

    // --- Train stations (Europe rule) ---

    // Stations this player may still build.
    stationsRemaining(maxStations) {
        return Math.max(0, maxStations - this.stations.length);
    }

    // The cost of the next station: one, two or three cards of one color.
    nextStationCost() {
        return Math.min(3, this.stations.length + 1);
    }

    // A station may not sit on a city where another station already does
    // (this player's or another player's).
    canBuildStationInCity(city, citiesTaken) {
        return !citiesTaken.has(city) && !this.stations.some(s => s.city === city);
    }

    buildStationInCity(city) {
        const cost = this.nextStationCost();
        this.stations.push({ city: city, cost: cost, used: false });
        return this.stations[this.stations.length - 1];
    }

    // The opponent route a station at city C borrows to complete a ticket:
    // the owner's connection reaches C, and an opponent route out of C runs to
    // the other ticket city (or to a city connected to it). Returns that route,
    // or null when no opponent route bridges the ticket.
    stationBridgeRoute(ticket, station, opponentRoutes) {
        const a = ticket.city1;
        const b = ticket.city2;
        const c = station.city;

        const bridgeFrom = (side, other) => {
            if (!this.hasConnectedCities(side, c)) return null;
            for (const route of opponentRoutes) {
                let next = null;
                if (route.cities[0] === c) next = route.cities[1];
                else if (route.cities[1] === c) next = route.cities[0];
                else continue;
                // An opponent route that runs straight from the station city to
                // the other ticket city completes the ticket (hasConnectedCities
                // is true for a city against itself).
                if (next !== side && this.hasConnectedCities(next, other)) return route;
            }
            return null;
        };

        return bridgeFrom(a, b) || bridgeFrom(b, a);
    }

    // Whether a station at city C lets the owner use one opponent route out of
    // C to complete a ticket.
    stationBridgesTicket(ticket, station, opponentRoutes) {
        return this.stationBridgeRoute(ticket, station, opponentRoutes) !== null;
    }

    // Which ticket each station completes. A single station may complete
    // several tickets, but only when they all borrow the same opponent route
    // out of its city (the Europe rule). Pure: it does not mark stations used;
    // the endgame does, once.
    planTicketStations(opponentRoutes) {
        const plan = [];
        // The opponent route each station borrows, shared by every ticket that
        // station completes.
        const stationRoute = new Map();
        for (const ticket of this.destinationTickets) {
            const direct = this.hasConnectedCities(ticket.city1, ticket.city2);
            let station = null;
            if (!direct) {
                for (const candidate of this.stations) {
                    if (candidate.used) continue;
                    const bridge = this.stationBridgeRoute(ticket, candidate, opponentRoutes);
                    if (!bridge) continue;
                    const shared = stationRoute.get(candidate);
                    // A station already borrowed for a different route cannot
                    // complete both tickets.
                    if (shared !== undefined && shared !== bridge) continue;
                    stationRoute.set(candidate, bridge);
                    station = candidate;
                    break;
                }
            }
            plan.push({ ticket: ticket, completed: direct || station !== null, station: station });
        }
        return plan;
    }

    // Check destination ticket completion status. A station can complete the
    // ticket when opponent routes are given; this does not consume the station.
    getTicketStatus(ticket, opponentRoutes) {
        const connected = this.hasConnectedCities(ticket.city1, ticket.city2);
        let viaStation = null;
        if (!connected && opponentRoutes) {
            for (const candidate of this.stations) {
                if (candidate.used) continue;
                if (this.stationBridgesTicket(ticket, candidate, opponentRoutes)) {
                    viaStation = candidate;
                    break;
                }
            }
        }
        const completed = connected || viaStation !== null;
        return {
            ticket: ticket,
            completed: completed,
            viaStation: viaStation,
            points: completed ? ticket.points : -ticket.points
        };
    }

    // Get all destination ticket statuses
    getAllTicketStatuses() {
        return this.destinationTickets.map(t => this.getTicketStatus(t));
    }

    // Points from stations: four each while unused at the end.
    stationPoints() {
        return this.stations.filter(s => !s.used).length * STATION_POINTS;
    }

    // Calculate total score including destination tickets. Stations are not
    // counted until the endgame resolves them (planTicketStations + stationPoints).
    calculateTotalScore(opponentRoutes) {
        let total = this.routePoints;

        // Add/subtract destination ticket points
        for (const entry of this.planTicketStations(opponentRoutes || [])) {
            total += entry.completed ? entry.ticket.points : -entry.ticket.points;
        }

        return total;
    }

    // Get claimed cities (for longest route calculation)
    getClaimedCities() {
        const cities = new Set();
        for (const claimed of this.claimedRoutes) {
            cities.add(claimed.route.cities[0]);
            cities.add(claimed.route.cities[1]);
        }
        return Array.from(cities);
    }

    // Build adjacency list from claimed routes (for longest route)
    getRouteGraph() {
        const graph = {};

        for (const claimed of this.claimedRoutes) {
            const [city1, city2] = claimed.route.cities;
            const length = claimed.route.length;

            if (!graph[city1]) graph[city1] = [];
            if (!graph[city2]) graph[city2] = [];

            graph[city1].push({ city: city2, length: length, routeId: claimed.route.id });
            graph[city2].push({ city: city1, length: length, routeId: claimed.route.id });
        }

        return graph;
    }

    // Get player state for serialization
    getState() {
        return {
            id: this.id,
            name: this.name,
            color: this.color,
            isAI: this.isAI,
            trainCards: [...this.trainCards],
            destinationTickets: this.destinationTickets.map(t => ({ ...t })),
            trainsRemaining: this.trainsRemaining,
            claimedRoutes: this.claimedRoutes.map(c => ({
                routeId: c.route.id,
                cardsUsed: [...c.cardsUsed]
            })),
            routePoints: this.routePoints,
            stations: this.stations.map(s => ({ city: s.city, cost: s.cost, used: s.used }))
        };
    }

    // Restore player state
    loadState(state) {
        this.id = state.id;
        this.name = state.name;
        this.color = state.color;
        this.isAI = state.isAI;
        this.trainCards = [...state.trainCards];
        this.destinationTickets = state.destinationTickets.map(t => ({ ...t }));
        this.trainsRemaining = state.trainsRemaining;
        this.routePoints = state.routePoints;
        this.stations = (state.stations || []).map(s => ({ city: s.city, cost: s.cost, used: s.used }));
        // Note: claimedRoutes need route objects, should be restored with full route data
    }
}

// Player manager class
class PlayerManager {
    constructor() {
        this.players = [];
        this.currentPlayerIndex = 0;
    }

    // Add a player
    addPlayer(name, color, isAI = false) {
        const player = new Player(this.players.length, name, color, isAI);
        this.players.push(player);
        return player;
    }

    // Get current player
    getCurrentPlayer() {
        return this.players[this.currentPlayerIndex];
    }

    // Move to next player
    nextPlayer() {
        this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.players.length;
        return this.getCurrentPlayer();
    }

    // Get player by ID
    getPlayer(id) {
        return this.players.find(p => p.id === id);
    }

    // Get all players
    getAllPlayers() {
        return this.players;
    }

    // Get player count
    getPlayerCount() {
        return this.players.length;
    }

    // Check if it's a specific player's turn
    isPlayerTurn(playerId) {
        return this.getCurrentPlayer().id === playerId;
    }

    // Get human player (for UI focus)
    getHumanPlayers() {
        return this.players.filter(p => !p.isAI);
    }

    // Get AI players
    getAIPlayers() {
        return this.players.filter(p => p.isAI);
    }

    // Reset for new game
    reset() {
        this.players = [];
        this.currentPlayerIndex = 0;
    }

    // Get scores sorted
    getSortedScores() {
        return this.players
            .map(p => ({
                player: p,
                score: p.calculateTotalScore()
            }))
            .sort((a, b) => b.score - a.score);
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        Player, PlayerManager, STARTING_TRAINS, INITIAL_CARDS, STATION_POINTS,
        startingTrains, requiredLocomotives
    };
}
