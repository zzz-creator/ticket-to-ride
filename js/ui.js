// Ticket to Ride - UI Rendering System

class GameUI {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.selectedRoute = null;
        this.hoveredRoute = null;
        this.selectedCards = [];
        this.gameLog = [];

        // Highlighted destination for hover effect
        this.highlightedDestination = null;

        // Canvas dimensions
        this.width = 0;
        this.height = 0;

        // Bind methods
        this.handleCanvasClick = this.handleCanvasClick.bind(this);
        this.handleCanvasMove = this.handleCanvasMove.bind(this);
    }

    // Initialize the UI
    initialize() {
        this.canvas = document.getElementById('game-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.resizeCanvas();

        // Event listeners
        window.addEventListener('resize', () => this.resizeCanvas());
        this.canvas.addEventListener('click', this.handleCanvasClick);
        this.canvas.addEventListener('mousemove', this.handleCanvasMove);

        // UI button listeners
        document.getElementById('game-log-toggle').addEventListener('click', () => this.toggleGameLog());
        document.getElementById('close-log').addEventListener('click', () => this.toggleGameLog());
    }

    // Resize canvas to fit container
    resizeCanvas() {
        const container = document.getElementById('board-area');

        // Get container dimensions
        const containerWidth = container.clientWidth - 16;
        const containerHeight = container.clientHeight - 16;

        // The map's own aspect (its coordinates were drawn for it); 1.6 is the
        // USA default, the fallback.
        const targetAspect = (typeof activeMap === 'function' && activeMap().aspect) || 1.6;

        let canvasWidth, canvasHeight;

        // Fit canvas while maintaining aspect ratio
        if (containerWidth / containerHeight > targetAspect) {
            // Container is wider than target - fit to height
            canvasHeight = containerHeight;
            canvasWidth = canvasHeight * targetAspect;
        } else {
            // Container is taller than target - fit to width
            canvasWidth = containerWidth;
            canvasHeight = canvasWidth / targetAspect;
        }

        this.width = Math.floor(canvasWidth);
        this.height = Math.floor(canvasHeight);
        this.canvas.width = this.width;
        this.canvas.height = this.height;

        // Center canvas in container
        this.canvas.style.maxWidth = this.width + 'px';
        this.canvas.style.maxHeight = this.height + 'px';

        if (typeof game !== 'undefined') {
            this.render();
        }
    }

    // Main render function
    render() {
        this.clearCanvas();
        this.drawBackground();
        this.drawRoutes();
        this.drawCities();
        this.drawHighlightedDestination();
        this.updateScoreboard();
        this.updatePlayerHand();
        this.updateFaceUpCards();
        this.updateGameInfo();
    }

    // Clear the canvas
    clearCanvas() {
        this.ctx.clearRect(0, 0, this.width, this.height);
    }

    // Draw background
    drawBackground() {
        // Gradient background for map
        const gradient = this.ctx.createRadialGradient(
            this.width / 2, this.height / 2, 0,
            this.width / 2, this.height / 2, this.width
        );
        gradient.addColorStop(0, '#3d5a4a');
        gradient.addColorStop(1, '#2d4a3e');
        this.ctx.fillStyle = gradient;
        this.ctx.fillRect(0, 0, this.width, this.height);
    }

    // Convert percentage coordinates to canvas pixels
    toCanvasCoords(x, y) {
        return {
            x: (x / 100) * this.width,
            y: (y / 100) * this.height
        };
    }

    // Draw all routes
    drawRoutes() {
        for (const route of activeMap().routes) {
            this.drawRoute(route);
        }
    }

    // Draw a single route
    drawRoute(route) {
        const city1 = activeMap().cities[route.cities[0]];
        const city2 = activeMap().cities[route.cities[1]];

        const start = this.toCanvasCoords(city1.x, city1.y);
        const end = this.toCanvasCoords(city2.x, city2.y);

        // Check if route is claimed
        const claimed = game?.claimedRoutes.find(cr => cr.routeId === route.id);

        // Offset for parallel routes
        let offset = { x: 0, y: 0 };
        if (route.parallel) {
            const dx = end.x - start.x;
            const dy = end.y - start.y;
            const len = Math.sqrt(dx * dx + dy * dy);
            const nx = -dy / len * 6;
            const ny = dx / len * 6;
            offset = { x: nx, y: ny };
        }

        // Draw route line
        this.ctx.beginPath();
        this.ctx.moveTo(start.x + offset.x, start.y + offset.y);
        this.ctx.lineTo(end.x + offset.x, end.y + offset.y);

        if (claimed) {
            // Claimed route - use player color
            const player = game.playerManager.getPlayer(claimed.playerId);
            this.ctx.strokeStyle = this.getPlayerColor(player.color);
            this.ctx.lineWidth = 8;
        } else {
            // Unclaimed route - use route color
            this.ctx.strokeStyle = activeMap().colors[route.color] || '#666';
            this.ctx.lineWidth = 4;

            // Highlight if hovered
            if (this.hoveredRoute && this.hoveredRoute.id === route.id) {
                this.ctx.lineWidth = 6;
                this.ctx.shadowColor = '#fff';
                this.ctx.shadowBlur = 10;
            }

            // Highlight if selected
            if (this.selectedRoute && this.selectedRoute.id === route.id) {
                this.ctx.strokeStyle = '#e94560';
                this.ctx.lineWidth = 8;
            }
        }

        this.ctx.stroke();
        this.ctx.shadowBlur = 0;

        // Draw route segments (train cars)
        this.drawRouteSegments(route, start, end, offset, claimed);
    }

    // Draw the train car segments on a route
    drawRouteSegments(route, start, end, offset, claimed) {
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        const segmentLen = len / route.length;

        for (let i = 0; i < route.length; i++) {
            const t1 = (i + 0.1) / route.length;
            const t2 = (i + 0.9) / route.length;

            const x1 = start.x + dx * t1 + offset.x;
            const y1 = start.y + dy * t1 + offset.y;
            const x2 = start.x + dx * t2 + offset.x;
            const y2 = start.y + dy * t2 + offset.y;

            this.ctx.beginPath();
            this.ctx.moveTo(x1, y1);
            this.ctx.lineTo(x2, y2);

            if (claimed) {
                const player = game.playerManager.getPlayer(claimed.playerId);
                this.ctx.strokeStyle = this.getPlayerColor(player.color);
                this.ctx.lineWidth = 10;
            } else {
                this.ctx.strokeStyle = 'rgba(255,255,255,0.3)';
                this.ctx.lineWidth = 3;
            }
            this.ctx.lineCap = 'round';
            this.ctx.stroke();
        }

        // Draw route length indicator
        if (!claimed) {
            const midX = (start.x + end.x) / 2 + offset.x;
            const midY = (start.y + end.y) / 2 + offset.y;

            this.ctx.fillStyle = 'rgba(0,0,0,0.7)';
            this.ctx.beginPath();
            this.ctx.arc(midX, midY, 10, 0, Math.PI * 2);
            this.ctx.fill();

            this.ctx.fillStyle = '#fff';
            this.ctx.font = 'bold 10px Arial';
            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';
            this.ctx.fillText(route.length, midX, midY);
        }
    }

    // Draw highlighted destination (cities and connecting line)
    drawHighlightedDestination() {
        if (!this.highlightedDestination) return;

        const { city1, city2 } = this.highlightedDestination;
        const cityData1 = activeMap().cities[city1];
        const cityData2 = activeMap().cities[city2];

        if (!cityData1 || !cityData2) return;

        const pos1 = this.toCanvasCoords(cityData1.x, cityData1.y);
        const pos2 = this.toCanvasCoords(cityData2.x, cityData2.y);

        // Draw dashed line connecting the two cities
        this.ctx.beginPath();
        this.ctx.setLineDash([8, 6]);
        this.ctx.moveTo(pos1.x, pos1.y);
        this.ctx.lineTo(pos2.x, pos2.y);
        this.ctx.strokeStyle = '#ffeb3b';
        this.ctx.lineWidth = 3;
        this.ctx.stroke();
        this.ctx.setLineDash([]);

        // Draw highlighted city markers
        this.drawHighlightedCity(city1, cityData1);
        this.drawHighlightedCity(city2, cityData2);
    }

    // Draw a highlighted city marker
    drawHighlightedCity(name, city) {
        const pos = this.toCanvasCoords(city.x, city.y);

        // Outer glow
        this.ctx.beginPath();
        this.ctx.arc(pos.x, pos.y, 18, 0, Math.PI * 2);
        this.ctx.fillStyle = 'rgba(255, 235, 59, 0.4)';
        this.ctx.fill();

        // Bright ring
        this.ctx.beginPath();
        this.ctx.arc(pos.x, pos.y, 12, 0, Math.PI * 2);
        this.ctx.strokeStyle = '#ffeb3b';
        this.ctx.lineWidth = 3;
        this.ctx.stroke();

        // City dot
        this.ctx.beginPath();
        this.ctx.arc(pos.x, pos.y, 8, 0, Math.PI * 2);
        this.ctx.fillStyle = '#ffeb3b';
        this.ctx.fill();
        this.ctx.strokeStyle = '#fff';
        this.ctx.lineWidth = 2;
        this.ctx.stroke();

        // City name with background
        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        const textWidth = this.ctx.measureText(name).width;
        this.ctx.fillRect(pos.x - textWidth / 2 - 4, pos.y - 28, textWidth + 8, 16);

        this.ctx.fillStyle = '#ffeb3b';
        this.ctx.font = 'bold 11px Arial';
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'bottom';
        this.ctx.fillText(name, pos.x, pos.y - 14);
    }

    // Draw all cities
    drawCities() {
        for (const [name, city] of Object.entries(activeMap().cities)) {
            this.drawCity(name, city);
        }
    }

    // Draw a single city
    drawCity(name, city) {
        const pos = this.toCanvasCoords(city.x, city.y);

        // City dot
        this.ctx.beginPath();
        this.ctx.arc(pos.x, pos.y, 8, 0, Math.PI * 2);
        this.ctx.fillStyle = '#1a1a2e';
        this.ctx.fill();
        this.ctx.strokeStyle = '#fff';
        this.ctx.lineWidth = 2;
        this.ctx.stroke();

        // City name
        this.ctx.fillStyle = '#fff';
        this.ctx.font = 'bold 10px Arial';
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'bottom';
        this.ctx.fillText(name, pos.x, pos.y - 10);

        // A station stands on this city: a ring in its owner's color
        const stationOwner = this.stationOwnerOf(name);
        if (stationOwner) {
            this.ctx.beginPath();
            this.ctx.arc(pos.x, pos.y, 13, 0, Math.PI * 2);
            this.ctx.strokeStyle = this.getPlayerColor(stationOwner);
            this.ctx.lineWidth = 3;
            this.ctx.stroke();
        }
    }

    // Get player color for rendering
    getPlayerColor(color) {
        const colors = {
            'red': '#c0392b',
            'blue': '#2980b9',
            'green': '#27ae60',
            'yellow': '#f39c12',
            'black': '#2c3e50'
        };
        return colors[color] || '#666';
    }

    // Handle canvas click
    handleCanvasClick(event) {
        const rect = this.canvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        // Building a station: the click picks a city
        if (game && game.currentAction === 'build-station') {
            const city = this.findCityAtPosition(x, y);
            if (city) {
                game.selectStationCity(city);
            }
            return;
        }

        // Check if clicked on a route
        const route = this.findRouteAtPosition(x, y);
        if (route && game.currentAction === 'claim') {
            this.selectRoute(route);
        }
    }

    // Handle canvas mouse move
    handleCanvasMove(event) {
        const rect = this.canvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        const route = this.findRouteAtPosition(x, y);
        if (route !== this.hoveredRoute) {
            this.hoveredRoute = route;
            this.render();
        }

        // Change cursor
        this.canvas.style.cursor = route ? 'pointer' : 'default';
    }

    // Find route at mouse position
    findRouteAtPosition(x, y) {
        let closestRoute = null;
        let closestDist = Infinity;

        for (const route of activeMap().routes) {
            // Skip claimed routes
            if (game?.claimedRoutes.some(cr => cr.routeId === route.id)) {
                continue;
            }

            const city1 = activeMap().cities[route.cities[0]];
            const city2 = activeMap().cities[route.cities[1]];

            const start = this.toCanvasCoords(city1.x, city1.y);
            const end = this.toCanvasCoords(city2.x, city2.y);

            // Calculate offset for parallel routes (same as in drawRoute)
            let offsetX = 0, offsetY = 0;
            if (route.parallel) {
                const dx = end.x - start.x;
                const dy = end.y - start.y;
                const len = Math.sqrt(dx * dx + dy * dy);
                offsetX = -dy / len * 6;
                offsetY = dx / len * 6;
            }

            // Calculate distance from point to the offset line
            const dist = this.pointToLineDistance(
                x, y,
                start.x + offsetX, start.y + offsetY,
                end.x + offsetX, end.y + offsetY
            );

            // Track closest route within threshold
            if (dist < 12 && dist < closestDist) {
                closestDist = dist;
                closestRoute = route;
            }
        }
        return closestRoute;
    }

    // Find the city under (or near) a point; returns the city name or null.
    findCityAtPosition(x, y) {
        let closest = null;
        let closestDist = 24; // generous hit radius, in pixels

        for (const [name, city] of Object.entries(activeMap().cities)) {
            const pos = this.toCanvasCoords(city.x, city.y);
            const dist = Math.sqrt((pos.x - x) ** 2 + (pos.y - y) ** 2);
            if (dist < closestDist) {
                closestDist = dist;
                closest = name;
            }
        }
        return closest;
    }

    // The owner's color of the station on a city, if any
    stationOwnerOf(name) {
        if (!game || !game.playerManager) return null;
        for (const p of game.playerManager.getAllPlayers()) {
            for (const s of p.stations) {
                if (s.city === name) return p.color;
            }
        }
        return null;
    }

    // Calculate distance from point to line segment
    pointToLineDistance(px, py, x1, y1, x2, y2) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len2 = dx * dx + dy * dy;

        if (len2 === 0) return Math.sqrt((px - x1) ** 2 + (py - y1) ** 2);

        let t = ((px - x1) * dx + (py - y1) * dy) / len2;
        t = Math.max(0, Math.min(1, t));

        const nearestX = x1 + t * dx;
        const nearestY = y1 + t * dy;

        return Math.sqrt((px - nearestX) ** 2 + (py - nearestY) ** 2);
    }

    // Select a route for claiming
    selectRoute(route) {
        this.selectedRoute = route;
        this.render();
        game.showRouteClaimModal(route);
    }

    // Clear route selection
    clearRouteSelection() {
        this.selectedRoute = null;
        this.render();
    }

    // Update scoreboard
    updateScoreboard() {
        const container = document.getElementById('player-scores');
        container.innerHTML = '';

        if (!game?.playerManager) return;

        for (const player of game.playerManager.getAllPlayers()) {
            const isCurrentTurn = game.playerManager.getCurrentPlayer().id === player.id;

            const item = document.createElement('div');
            item.className = `player-score-item player-color-${player.color}${isCurrentTurn ? ' current-turn' : ''}`;

            const score = player.routePoints;
            const cardCount = player.getTotalCards();

            const stationConfig = (activeMap().config && activeMap().config.stationsPerPlayer) || 0;
            const stationSpan = stationConfig > 0
                ? `<span title="Stations on: ${player.stations.map(s => s.city).join(', ') || 'none'}">Stations: ${player.stations.length}/${stationConfig}</span>`
                : '';

            item.innerHTML = `
                <div class="player-name">${player.name}${player.isAI ? ' (AI)' : ''}</div>
                <div class="player-stats">
                    <span>Score: ${score}</span>
                    <span>Trains: ${player.trainsRemaining}</span>
                    <span>Cards: ${cardCount}</span>
                    <span>Tickets: ${player.destinationTickets.length}</span>
                    ${stationSpan}
                </div>
            `;

            container.appendChild(item);
        }
    }

    // Update player's hand display
    updatePlayerHand() {
        const container = document.getElementById('hand-cards');
        container.innerHTML = '';

        if (!game?.playerManager) return;

        const player = game.playerManager.getCurrentPlayer();
        if (player.isAI) {
            container.innerHTML = '<p style="color: var(--text-secondary)">AI is thinking...</p>';
            return;
        }

        const counts = player.getCardCounts();

        for (const color of [...CARD_COLORS, LOCOMOTIVE]) {
            if (counts[color] > 0) {
                const group = document.createElement('div');
                group.className = 'hand-card-group';

                const card = document.createElement('div');
                card.className = `hand-card card-${color}`;
                card.textContent = color === LOCOMOTIVE ? 'WILD' : color.charAt(0).toUpperCase();
                card.dataset.color = color;

                const count = document.createElement('span');
                count.className = 'hand-card-count';
                count.textContent = `x${counts[color]}`;

                group.appendChild(card);
                group.appendChild(count);
                container.appendChild(group);
            }
        }

        // Update destination tickets
        this.updateDestinationTickets(player);

        // Update trains remaining
        document.getElementById('trains-remaining').textContent = `Trains: ${player.trainsRemaining}`;
        document.getElementById('player-name-display').textContent = `${player.name}'s Hand`;
    }

    // Update destination tickets display
    updateDestinationTickets(player) {
        const container = document.getElementById('ticket-list');
        container.innerHTML = '';

        for (const ticket of player.destinationTickets) {
            const completed = player.hasConnectedCities(ticket.city1, ticket.city2);

            const ticketEl = document.createElement('div');
            ticketEl.className = `ticket-card${completed ? ' completed' : ''}`;

            ticketEl.innerHTML = `
                <div class="ticket-cities">${ticket.city1} → ${ticket.city2}</div>
                <div class="ticket-points">${completed ? '+' : ''}${ticket.points} pts</div>
            `;

            container.appendChild(ticketEl);
        }
    }

    // Update face-up cards display
    updateFaceUpCards() {
        const container = document.getElementById('face-up-card-slots');
        container.innerHTML = '';

        if (!game?.cardDeck) return;

        for (let i = 0; i < 5; i++) {
            const card = game.cardDeck.faceUpCards[i];
            const cardEl = document.createElement('div');
            cardEl.className = `face-up-card${card ? ` card-${card}` : ''}`;
            cardEl.dataset.index = i;

            if (card) {
                cardEl.textContent = card === LOCOMOTIVE ? 'WILD' : card.toUpperCase();
                cardEl.addEventListener('click', () => game.handleFaceUpCardClick(i));
            }

            container.appendChild(cardEl);
        }

        // Update deck count
        document.getElementById('deck-count').textContent = `Deck: ${game.cardDeck.getTrainDeckCount()}`;

        // Deck click handler
        document.getElementById('train-deck').onclick = () => game.handleDeckClick();
    }

    // Update game info display
    updateGameInfo() {
        if (!game?.playerManager) return;

        const currentPlayer = game.playerManager.getCurrentPlayer();
        document.getElementById('current-player-display').textContent =
            `Current: ${currentPlayer.name}${currentPlayer.isAI ? ' (AI)' : ''}`;

        let phaseText = game.phase;
        if (game.phase === 'lastRound') {
            phaseText = `FINAL ROUND (${game.turnsRemainingAfterTrigger} turns left)`;
        }
        document.getElementById('game-phase-display').textContent =
            `Phase: ${phaseText}`;
    }

    // Show toast notification
    showToast(message, type = 'info', duration = 3000) {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        document.body.appendChild(toast);

        setTimeout(() => {
            toast.style.animation = 'slideDown 0.3s ease reverse';
            setTimeout(() => toast.remove(), 300);
        }, duration);
    }

    // Toggle game log panel
    toggleGameLog() {
        const panel = document.getElementById('game-log-panel');
        panel.classList.toggle('hidden');
    }

    // Add entry to game log
    addLogEntry(message, type = 'info') {
        const time = new Date().toLocaleTimeString();
        this.gameLog.push({ message, type, time });

        const container = document.getElementById('log-content');
        const entry = document.createElement('div');
        entry.className = `log-entry action-${type}`;
        entry.innerHTML = `${message} <span class="log-time">${time}</span>`;
        container.insertBefore(entry, container.firstChild);
    }

    // Show destination ticket selection modal
    showDestinationModal(tickets, minKeep, callback) {
        const modal = document.getElementById('destination-modal');
        const choices = document.getElementById('destination-choices');
        const confirmBtn = document.getElementById('confirm-destinations');
        document.getElementById('min-keep').textContent = minKeep;

        choices.innerHTML = '';
        const selected = new Set();

        tickets.forEach((ticket, index) => {
            const choice = document.createElement('div');
            choice.className = 'destination-choice';
            choice.innerHTML = `
                <input type="checkbox" id="dest-${index}" value="${index}">
                <div class="destination-choice-info">
                    <div class="destination-choice-cities">${ticket.city1} → ${ticket.city2}</div>
                    <div class="destination-choice-points">${ticket.points} points</div>
                </div>
            `;

            // Hover to highlight cities on map
            choice.addEventListener('mouseenter', () => {
                this.highlightedDestination = { city1: ticket.city1, city2: ticket.city2 };
                this.render();
            });

            choice.addEventListener('mouseleave', () => {
                this.highlightedDestination = null;
                this.render();
            });

            choice.addEventListener('click', (e) => {
                if (e.target.type !== 'checkbox') {
                    const checkbox = choice.querySelector('input');
                    checkbox.checked = !checkbox.checked;
                }

                const checkbox = choice.querySelector('input');
                if (checkbox.checked) {
                    selected.add(index);
                    choice.classList.add('selected');
                } else {
                    selected.delete(index);
                    choice.classList.remove('selected');
                }

                confirmBtn.disabled = selected.size < minKeep;
            });

            choices.appendChild(choice);
        });

        confirmBtn.disabled = true;
        confirmBtn.onclick = () => {
            const kept = tickets.filter((_, i) => selected.has(i));
            const returned = tickets.filter((_, i) => !selected.has(i));
            this.highlightedDestination = null;
            this.render();
            modal.classList.add('hidden');
            callback(kept, returned);
        };

        modal.classList.remove('hidden');
    }

    // Show route claim modal
    showRouteClaimModal(route, combinations, callback) {
        const modal = document.getElementById('route-modal');
        const details = document.getElementById('route-details');
        const cardSelection = document.getElementById('card-selection');
        const confirmBtn = document.getElementById('confirm-route');
        const cancelBtn = document.getElementById('cancel-route');

        details.innerHTML = `
            <div class="route-info-line"><strong>Route:</strong> ${route.cities[0]} → ${route.cities[1]}</div>
            <div class="route-info-line"><strong>Length:</strong> ${route.length} trains</div>
            <div class="route-info-line"><strong>Color:</strong> ${route.color}</div>
            <div class="route-info-line"><strong>Points:</strong> ${route.points !== undefined ? route.points : activeMap().routeScoring[route.length]}</div>
            ${route.tunnel && route.color !== 'gray' ? '<div class="route-info-line"><strong>Tunnel:</strong> after you lay your cards, three are drawn face-up; each drawn Locomotive or card of this color forces one extra card of this color or a Locomotive. Claim with Locomotives only and only drawn Locomotives force extras — and those must be Locomotives</div>' : ''}
            ${route.ferry ? '<div class="route-info-line"><strong>Ferry:</strong> at least one locomotive card is required</div>' : ''}
        `;

        cardSelection.innerHTML = '<h4>Select cards to use:</h4>';

        let selectedCombination = null;

        combinations.forEach((combo, index) => {
            const option = document.createElement('div');
            option.className = 'card-select-group';
            option.innerHTML = `
                <input type="radio" name="card-combo" value="${index}" id="combo-${index}">
                <div class="card-select-color card-${combo.color}" style="width:40px;height:40px;border-radius:6px;"></div>
                <div class="card-select-count">
                    ${combo.colorCount} ${combo.color}${combo.locomotiveCount > 0 ? ` + ${combo.locomotiveCount} wild` : ''}
                </div>
            `;

            option.addEventListener('click', () => {
                document.querySelectorAll('.card-select-group').forEach(g => g.classList.remove('selected'));
                option.classList.add('selected');
                option.querySelector('input').checked = true;
                selectedCombination = combo;
                confirmBtn.disabled = false;
            });

            cardSelection.appendChild(option);
        });

        confirmBtn.disabled = true;
        confirmBtn.onclick = () => {
            if (selectedCombination) {
                modal.classList.add('hidden');
                this.clearRouteSelection();
                callback(selectedCombination);
            }
        };

        cancelBtn.onclick = () => {
            modal.classList.add('hidden');
            this.clearRouteSelection();
        };

        modal.classList.remove('hidden');
    }

    // Refresh the setup screen after a map has been loaded: the map's name,
    // the player count it allows, and the player configuration.
    refreshSetupScreen() {
        const config = (typeof activeMap === 'function' && activeMap().config) || {};

        const subtitle = document.getElementById('setup-subtitle');
        if (subtitle) subtitle.textContent = config.name || 'Custom Map';

        const select = document.getElementById('num-players');
        if (select && config.players) {
            const min = config.players.min;
            const max = config.players.max;
            const current = parseInt(select.value, 10) || min;

            select.innerHTML = '';
            for (let n = min; n <= max; n++) {
                const option = document.createElement('option');
                option.value = String(n);
                option.textContent = `${n} Player${n > 1 ? 's' : ''}`;
                select.appendChild(option);
            }
            select.value = String(Math.min(Math.max(current, min), max));
        }

        if (game) game.updatePlayerConfig();
    }

    // Show the tunnel modal: three cards have been drawn, and each revealed
    // card that matches the claim costs one more card from the hand. A
    // Locomotive drawn always matches. A claim made with Locomotives only
    // risks only the drawn Locomotives, and then the extra cards must be
    // Locomotives.
    showTunnelModal(route, drawn, required, allLoco, counts, onConfirm, onAbandon) {
        const modal = document.getElementById('tunnel-modal');
        const details = document.getElementById('tunnel-details');
        const confirmBtn = document.getElementById('confirm-tunnel');
        const abandonBtn = document.getElementById('abandon-tunnel');

        const color = route.color;
        const colorHave = counts[color] || 0;
        const locoHave = counts[LOCOMOTIVE] || 0;
        const chips = drawn.map(c =>
            `<span class="tunnel-chip card-${c}">${c === LOCOMOTIVE ? 'WILD' : c.charAt(0).toUpperCase()}</span>`
        ).join(' ');
        const head = `
            <div class="route-info-line"><strong>Route:</strong> ${route.cities[0]} → ${route.cities[1]}</div>
            <div class="route-info-line"><strong>You drew:</strong> ${chips}</div>`;

        if (allLoco) {
            // The extra cards are fixed: one Locomotive per Locomotive drawn.
            details.innerHTML = head + `
                <div class="route-info-line">You claimed with Locomotives only, so only drawn Locomotives cost extra — and the extra must be a Locomotive</div>
                <div class="route-info-line"><strong>${required} more Locomotive${required === 1 ? '' : 's'} needed</strong> (you have ${locoHave})</div>
            `;
            confirmBtn.disabled = locoHave < required;
            confirmBtn.onclick = () => {
                if (locoHave < required) return;
                modal.classList.add('hidden');
                onConfirm(0, required);
            };
        } else {
            const colorMax = Math.min(required, colorHave);
            const locoMax = Math.min(required, locoHave);
            details.innerHTML = head + `
                <div class="route-info-line">Each drawn Locomotive or ${color} card costs one more ${color} card or a Locomotive</div>
                <div class="route-info-line"><strong>${required} more card${required === 1 ? '' : 's'} needed</strong> (you have ${colorHave} ${color}, ${locoHave} Locomotive${locoHave === 1 ? '' : 's'})</div>
                <div class="tunnel-pay-row">
                    <label for="tunnel-color-count">${color} cards:
                        <input id="tunnel-color-count" type="number" min="0" max="${colorMax}" value="0"></label>
                    <label for="tunnel-loco-count">Locomotives:
                        <input id="tunnel-loco-count" type="number" min="0" max="${locoMax}" value="0"></label>
                </div>
            `;
            const colorInput = details.querySelector('#tunnel-color-count');
            const locoInput = details.querySelector('#tunnel-loco-count');
            const read = () => [
                Math.max(0, Math.min(parseInt(colorInput.value, 10) || 0, colorMax)),
                Math.max(0, Math.min(parseInt(locoInput.value, 10) || 0, locoMax))
            ];
            const update = () => {
                const [cv, lv] = read();
                confirmBtn.disabled = (cv + lv) < required;
            };
            colorInput.addEventListener('input', update);
            locoInput.addEventListener('input', update);
            update();
            confirmBtn.onclick = () => {
                const [cv, lv] = read();
                modal.classList.add('hidden');
                onConfirm(cv, lv);
            };
        }

        abandonBtn.onclick = () => {
            modal.classList.add('hidden');
            onAbandon();
        };

        modal.classList.remove('hidden');
    }

    // Show the station modal: pay the cost in cards of one color, Locomotives
    // may replace any of them (all discarded).
    showStationModal(city, cost, payables, onConfirm) {
        const modal = document.getElementById('station-modal');
        const details = document.getElementById('station-details');
        const choices = document.getElementById('station-color-choices');
        const confirmBtn = document.getElementById('confirm-station');
        const cancelBtn = document.getElementById('cancel-station');

        details.innerHTML = `
            <div class="route-info-line"><strong>City:</strong> ${city}</div>
            <div class="route-info-line"><strong>Cost:</strong> ${cost} card${cost === 1 ? '' : 's'} of one color (Locomotives may replace any of them), discarded</div>
            <div class="route-info-line">Pick a color to pay with (or all Locomotives):</div>
        `;

        choices.innerHTML = '';
        let selected = null;

        for (const color of payables) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = `station-color-chip card-${color}`;
            chip.textContent = color === LOCOMOTIVE ? 'WILD' : color.charAt(0).toUpperCase();
            chip.addEventListener('click', () => {
                selected = color;
                choices.querySelectorAll('.station-color-chip').forEach(c => c.classList.remove('selected'));
                chip.classList.add('selected');
                confirmBtn.disabled = false;
            });
            choices.appendChild(chip);
        }

        confirmBtn.disabled = true;
        confirmBtn.onclick = () => {
            if (!selected) return;
            modal.classList.add('hidden');
            onConfirm(selected);
        };

        cancelBtn.onclick = () => modal.classList.add('hidden');

        modal.classList.remove('hidden');
    }

    // Show game over modal
    showGameOverModal(scores) {
        const modal = document.getElementById('gameover-modal');
        const scoresContainer = document.getElementById('final-scores');
        const winnerAnnouncement = document.getElementById('winner-announcement');

        scoresContainer.innerHTML = '';

        scores.forEach((score, index) => {
            const item = document.createElement('div');
            item.className = `final-score-item player-color-${score.player.color}${index === 0 ? ' winner' : ''}`;

            item.innerHTML = `
                <div>
                    <div class="final-score-name">${index + 1}. ${score.player.name}</div>
                    <div class="final-score-breakdown">
                        Routes: ${score.routePoints} |
                        Tickets: ${score.ticketPoints > 0 ? '+' : ''}${score.ticketPoints} |
                        ${score.stationPoints ? `Stations: +${score.stationPoints} |` : ''}
                        ${score.hasLongestRoute ? `Longest Route: +${score.longestRouteBonus}` : ''}
                    </div>
                </div>
                <div class="final-score-total">${score.totalScore}</div>
            `;

            scoresContainer.appendChild(item);
        });

        const winner = scores[0];
        winnerAnnouncement.innerHTML = `<strong>${winner.player.name}</strong> wins!`;

        document.getElementById('play-again').onclick = () => {
            modal.classList.add('hidden');
            game.resetGame();
        };

        modal.classList.remove('hidden');
    }

    // Update action buttons state
    updateActionButtons(canDraw, canClaim, canDestinations, canStation) {
        document.getElementById('btn-draw-cards').disabled = !canDraw;
        document.getElementById('btn-claim-route').disabled = !canClaim;
        document.getElementById('btn-draw-destinations').disabled = !canDestinations;
        const stationBtn = document.getElementById('btn-build-station');
        if (stationBtn) stationBtn.disabled = !canStation;
    }

    // Set action message
    setActionMessage(message) {
        document.getElementById('action-message').textContent = message;
    }

    // Highlight active action
    setActiveAction(action) {
        document.querySelectorAll('.action-btn').forEach(btn => btn.classList.remove('active'));
        if (action) {
            const btn = document.getElementById(`btn-${action}`);
            if (btn) btn.classList.add('active');
        }
    }
}

// Create global UI instance
const ui = new GameUI();

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { GameUI, ui };
}
