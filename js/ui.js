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

        // The board's render context (map-render.js), cached per map.
        this._boardMap = null;
        this._boardCtx = null;

        // The map's own artwork, once its image has loaded.
        this._bgImage = null;

        // Bind methods
        this.handleCanvasClick = this.handleCanvasClick.bind(this);
        this.handleCanvasMove = this.handleCanvasMove.bind(this);
    }

    // Initialize the UI
    initialize() {
        this.canvas = document.getElementById('game-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.resizeCanvas();

        // The map's own artwork, if it carries one (the Europe board does); the
        // parchment and grid below draw without it, so a slow image is no loss.
        const render = activeMap().render;
        if (render && render.backgroundImage && render.backgroundImage.dataUrl) {
            const image = new Image();
            image.onload = () => {
                this._bgImage = image;
                this.render();
            };
            image.src = render.backgroundImage.dataUrl;
        }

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
        if (!container || !this.canvas) return;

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

    // Draw background: the editor's parchment board with its 24px grid, and
    // the map's own artwork where it lies, cropped the way the editor crops it.
    drawBackground() {
        const ctx = this.ctx;
        ctx.fillStyle = '#f7f1e5';
        ctx.fillRect(0, 0, this.width, this.height);

        // The editor's grid: 24px squares, #6b675f at 11%.
        ctx.strokeStyle = 'rgba(107, 103, 95, 0.11)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0.5; x <= this.width; x += 24) { ctx.moveTo(x, 0); ctx.lineTo(x, this.height); }
        for (let y = 0.5; y <= this.height; y += 24) { ctx.moveTo(0, y); ctx.lineTo(this.width, y); }
        ctx.stroke();

        const image = this.boardContext().backgroundImage;
        if (image && this._bgImage) {
            const bg = MapRender.backgroundSource(image);
            const s = this.boardContext().scale;
            ctx.save();
            ctx.globalAlpha = bg.opacity;
            if (bg.rotation) {
                const cx = (bg.dx + bg.dw / 2) * s;
                const cy = (bg.dy + bg.dh / 2) * s;
                ctx.translate(cx, cy);
                ctx.rotate(bg.rotation * Math.PI / 180);
                ctx.translate(-cx, -cy);
            }
            ctx.drawImage(this._bgImage, bg.sx, bg.sy, bg.sw, bg.sh,
                bg.dx * s, bg.dy * s, bg.dw * s, bg.dh * s);
            ctx.restore();
        }
    }

    // Convert percentage coordinates to canvas pixels
    toCanvasCoords(x, y) {
        return {
            x: (x / 100) * this.width,
            y: (y / 100) * this.height
        };
    }

    // The board's render context (map-render.js), read off the map once and
    // cached; its scale is how many canvas pixels one frame unit is.
    boardContext() {
        const map = activeMap();
        if (this._boardMap !== map) {
            this._boardMap = map;
            this._boardCtx = MapRender.prepare(map);
        }
        this._boardCtx.scale = this.width / this._boardCtx.W;
        return this._boardCtx;
    }

    // Draw all routes
    drawRoutes() {
        for (const route of activeMap().routes) {
            this.drawRoute(route);
        }
    }

    // Draw a single route the way the editor's board draws it: its guide line,
    // and on it the wagon slots in the shape and color its style asks for.
    drawRoute(route) {
        const ctx = this.ctx;
        const board = this.boardContext();
        const scale = board.scale;
        const layout = MapRender.layoutIn(board, activeMap(), route);
        if (layout.points.length < 2) return;

        const claimed = game?.claimedRoutes ? game.claimedRoutes.find(cr => cr.routeId === route.id) : null;

        // The guide line under the slots, at the editor's own opacity.
        ctx.save();
        ctx.globalAlpha = layout.style.infrastructure ? 0.9 : 0.58;
        ctx.strokeStyle = layout.style.routeColor;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (layout.style.dash) {
            const dashes = layout.style.dash.split(/\s+/).map(Number);
            if (dashes.length && dashes.every(n => !isNaN(n))) ctx.setLineDash(dashes);
        }
        this.tracePolyline(layout.points, scale);
        ctx.stroke();
        ctx.restore();

        // A claimed route runs in its owner's color, under its slots.
        if (claimed) {
            const player = game.playerManager.getPlayer(claimed.playerId);
            ctx.save();
            ctx.globalAlpha = 0.9;
            ctx.strokeStyle = this.getPlayerColor(player.color);
            ctx.lineWidth = 10;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            this.tracePolyline(layout.points, scale);
            ctx.stroke();
            ctx.restore();
        }

        // The wagon slots, outlined the way the editor's board is.
        let emphasis = 0;
        if (this.hoveredRoute === route) emphasis = 1;
        if (this.selectedRoute === route) emphasis = 2;
        const claimedColor = claimed ? this.getPlayerColor(game.playerManager.getPlayer(claimed.playerId).color) : null;
        for (const slot of layout.slots) {
            this.drawWagonSlot(slot, layout, scale, emphasis, claimedColor);
        }
    }

    // Walk a frame-unit polyline out in canvas pixels.
    tracePolyline(points, scale) {
        this.ctx.beginPath();
        this.ctx.moveTo(points[0].x * scale, points[0].y * scale);
        for (let i = 1; i < points.length; i++) {
            this.ctx.lineTo(points[i].x * scale, points[i].y * scale);
        }
    }

    // One wagon slot: the editor's outlined space, with its glyph or the
    // locomotive its route marks for the slot. emphasis is 0, hover or select.
    drawWagonSlot(slot, layout, scale, emphasis, claimedColor) {
        const ctx = this.ctx;
        const board = this.boardContext();
        const shape = layout.style.wagonShape;
        const px = (value) => value / scale;   // css pixels into frame units

        // The editor's plain space is a 1-unit-larger rounded outline behind the
        // slot (its offset and corner radii are board units, like the slot itself);
        // every other shape is the same path, outlined and then filled.
        let outline, inner;
        if (shape !== 'oval' && shape !== 'serrated' && shape !== 'notched' && shape !== 'heavy') {
            outline = new Path2D(MapRender.roundedRectPath(layout.slotW + 2, layout.slotH + 2, 4));
            inner = new Path2D(MapRender.roundedRectPath(layout.slotW, layout.slotH, 3));
        } else {
            outline = new Path2D(MapRender.wagonSlotPath(shape, layout.slotW, layout.slotH, board.unitMm));
            inner = outline;
        }

        ctx.save();
        ctx.translate(slot.x * scale, slot.y * scale);
        ctx.scale(scale, scale);
        // The slot's long axis follows the line it sits on (the editor rotates
        // each slot by the path's bearing at its place).
        ctx.rotate((slot.angle || 0) * Math.PI / 180);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.strokeStyle = emphasis ? '#721c24' : '#4d4942';
        ctx.lineWidth = (emphasis === 2 ? 8 : emphasis === 1 ? 6 : 5) * px(1);
        ctx.stroke(outline);
        ctx.fillStyle = claimedColor || '#fffaf0';
        ctx.fill(outline);
        ctx.strokeStyle = layout.style.routeColor;
        ctx.lineWidth = (shape === 'heavy' ? 5 : 3) * px(1);
        ctx.stroke(inner);

        // A wagon style of its own carries a glyph; a marked slot a locomotive.
        if (layout.style.glyph && !slot.locomotive) {
            ctx.fillStyle = '#292622';
            ctx.font = `800 ${layout.slotH * 0.62}px "Avenir Next","Segoe UI",Arial,sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(layout.style.glyph, 0, 0);
        }
        if (slot.locomotive) {
            const icon = MapRender.locomotiveIcon();
            ctx.save();
            ctx.scale(layout.slotW / 24, layout.slotW / 24);
            for (const box of icon.rects) {
                if (box.window) continue;
                ctx.fillStyle = '#292622';
                ctx.fill(new Path2D(MapRender.rectPath(box.x, box.y, box.w, box.h, box.r)));
            }
            for (const box of icon.rects) {
                if (!box.window) continue;
                ctx.fillStyle = '#fffaf0';
                ctx.fill(new Path2D(MapRender.rectPath(box.x, box.y, box.w, box.h, box.r)));
            }
            ctx.fillStyle = '#292622';
            for (const wheel of icon.circles) {
                ctx.beginPath();
                ctx.arc(wheel.x, wheel.y, wheel.r, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
        ctx.restore();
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

    // Draw a single city the way the editor draws a stop: its fill and ring in
    // its type style's colors, its symbol, and its name on the parchment halo.
    drawCity(name, city) {
        const map = activeMap();
        const ctx = this.ctx;
        const scale = this.boardContext().scale;
        const meta = MapRender.stopMeta(map, name);
        const style = MapRender.stopStyle(map, name);
        const pos = this.toCanvasCoords(city.x, city.y);
        const r = meta.radius * scale;

        ctx.save();
        if (style.square) {
            // A square stop stands in its ring color (the editor's meta.square).
            const side = meta.radius * 0.45 * scale;
            ctx.fillStyle = style.stroke;
            ctx.fillRect(pos.x - side, pos.y - side, side * 2, side * 2);
        } else {
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
            ctx.fillStyle = style.fill;
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = style.stroke;
            ctx.stroke();
        }
        ctx.restore();

        // Its symbol, when the map asks for one; "none" (and no entry) draws no
        // glyph, as the Europe board sets it on every one of its cities.
        if (meta.symbol && meta.symbol !== 'none') {
            ctx.save();
            ctx.translate(pos.x, pos.y);
            ctx.scale(scale, scale);
            ctx.strokeStyle = style.stroke;
            ctx.fillStyle = style.stroke;
            if (meta.symbol === 'dot') {
                ctx.beginPath();
                ctx.arc(0, 0, meta.radius * 0.38, 0, Math.PI * 2);
                ctx.fill();
            } else if (meta.symbol === 'dash') {
                ctx.fill(new Path2D(MapRender.rectPath(-meta.radius * 0.62, -1.4, meta.radius * 1.24, 2.8, 1.4)));
            } else if (meta.symbol === 'cross') {
                ctx.lineWidth = 2.2 / scale;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(-meta.radius * 0.55, 0);
                ctx.lineTo(meta.radius * 0.55, 0);
                ctx.moveTo(0, -meta.radius * 0.55);
                ctx.lineTo(0, meta.radius * 0.55);
                ctx.stroke();
            } else if (meta.symbol === 'letter') {
                ctx.font = `700 ${meta.radius * 1.15}px "Avenir Next","Segoe UI",Arial,sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText((meta.letter || 'A').slice(0, 2).toUpperCase(), 0, 0);
            }
            ctx.restore();
        }

        // A station stands on this city: a ring in its owner's color
        const stationOwner = this.stationOwnerOf(name);
        if (stationOwner) {
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, r + 4, 0, Math.PI * 2);
            ctx.strokeStyle = this.getPlayerColor(stationOwner);
            ctx.lineWidth = 3;
            ctx.stroke();
        }

        // Its name, where the editor puts it; a junction keeps its name for the
        // tooltip alone, so the board leaves it off.
        if (style.id !== 'junction') {
            const nameScale = MapRender.nameScale(map);
            const fontSize = (nameScale === 1 ? 11 : 12 * nameScale) * scale;
            ctx.font = `700 ${fontSize}px "Avenir Next","Segoe UI",Arial,sans-serif`;
            const textWidth = ctx.measureText(name).width / scale;   // frame units
            const label = MapRender.labelLayout(map, name, textWidth);
            const tx = label.x * scale;
            const ty = label.y * scale;
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = '#f7f1e5';
            ctx.lineWidth = 4 * scale;
            ctx.strokeText(name, tx, ty);
            ctx.fillStyle = '#302d29';
            ctx.fillText(name, tx, ty);
            ctx.restore();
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

    // Find the unclaimed route nearest a point, on the line it actually runs —
    // its bends, its lane offset, its curve — as the editor's hit band does.
    findRouteAtPosition(x, y) {
        const map = activeMap();
        const board = this.boardContext();
        const scale = board.scale;
        const boardX = x / scale;
        const boardY = y / scale;
        const threshold = 11 / scale;   // the editor's 22px hit band, half of it

        let closestRoute = null;
        let closestDist = threshold;
        for (const route of map.routes) {
            // Skip claimed routes
            if (game?.claimedRoutes && game.claimedRoutes.some(cr => cr.routeId === route.id)) {
                continue;
            }
            const layout = MapRender.layoutIn(board, map, route);
            if (layout.points.length < 2) continue;
            const dist = MapRender.distanceToPolyline(layout.points, boardX, boardY);
            if (dist < closestDist) {
                closestDist = dist;
                closestRoute = route;
            }
        }
        return closestRoute;
    }

    // Find the city under (or near) a point, in the editor's hit circle:
    // the stop's ring plus 6px, at least 12px, as the editor measures it.
    findCityAtPosition(x, y) {
        const map = activeMap();
        const board = this.boardContext();
        const scale = board.scale;

        let closest = null;
        let closestDist = Infinity;
        for (const [name, city] of Object.entries(map.cities)) {
            const stop = board.stops[name] || {};
            const radius = MapRender.stopRadiusUnits(map, stop.size);
            const threshold = Math.max(radius + 6, 12) / scale;
            const pos = this.toCanvasCoords(city.x, city.y);
            const dist = Math.hypot(pos.x - x, pos.y - y);
            if (dist <= threshold && dist < closestDist) {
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
        document.getElementById('deck-count').textContent = `Deck: ${game.cardDeck.getTotalRemainingTrainCards()}`;
        if (game.cardDeck._reshuffled) {
            game.cardDeck._reshuffled = false;
            this.showToast('Discard pile reshuffled into deck', 'info', 2500);
        }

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
        const minKeepEl = document.getElementById('min-keep');
        if (!modal || !choices || !confirmBtn) {
            console.error('Destination modal is missing required elements');
            return;
        }
        if (minKeepEl) minKeepEl.textContent = minKeep;

        choices.innerHTML = '';
        const selected = new Set();

        const safeTickets = Array.isArray(tickets) ? tickets : [];
        if (safeTickets.length === 0) {
            choices.innerHTML = '<div class="helper">No destination tickets available for this map.</div>';
            modal.classList.remove('hidden');
            return;
        }
        safeTickets.forEach((ticket, index) => {
            const choice = document.createElement('div');
            choice.className = 'destination-choice';
            choice.innerHTML = `
                <input type="checkbox" id="dest-${index}" value="${index}">
                <div class="destination-choice-info">
                    <div class="destination-choice-cities">${ticket.city1 || '?'} → ${ticket.city2 || '?'}</div>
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
        if (typeof document !== 'undefined') document.title = `${config.name || 'Ticket to Ride'} - Ticket to Ride`;

        // Show how many tickets the loaded map carries, and keep the list reachable.
        let ticketInfo = document.getElementById('setup-tickets');
        if (!ticketInfo) {
            ticketInfo = document.createElement('div');
            ticketInfo.id = 'setup-tickets';
            ticketInfo.className = 'helper';
            const mapLoad = document.querySelector('.map-load');
            if (mapLoad && mapLoad.parentNode) {
                mapLoad.parentNode.insertBefore(ticketInfo, mapLoad.nextSibling);
            } else {
                const container = document.querySelector('.setup-container');
                if (container) container.appendChild(ticketInfo);
            }
        }
        const ticketCount = (typeof DESTINATION_TICKETS !== 'undefined' && Array.isArray(DESTINATION_TICKETS))
            ? DESTINATION_TICKETS.length
            : 0;
        ticketInfo.textContent = `${ticketCount} destination tickets`
            + (ticketCount ? ` (deal ${config.startingTickets || 3}, keep ${config.keptTickets || 2})` : '');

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
