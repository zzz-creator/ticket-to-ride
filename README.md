# Ticket to Ride - USA Edition (and any editor map)

A browser-based implementation of the classic Ticket to Ride board game. Play solo against smart AI opponents or with up to 5 players — on the built-in USA map or on any map you design in the companion [map editor](https://hagstrom.nu/ttr/). Maps that use the Europe rules bring tunnels, ferries, stations and shared lane quotas with them.

![Ticket to Ride](https://img.shields.io/badge/Game-Ticket%20to%20Ride-red)
![Platform](https://img.shields.io/badge/Platform-Web-blue)
![Players](https://img.shields.io/badge/Players-1--5-green)

## Screenshot

![Ticket to Ride Gameplay](screenshots/Ticket_to_ride_game.png)

## Features

- **Full USA Map** - 36 cities and ~100 routes across America
- **Editor Maps** - Load any map exported from the companion map editor (file versions 1–5)
- **1-5 Players** - Mix of human and AI opponents
- **Smart AI** - Strategic opponents that plan routes, collect cards, and block when beneficial
- **Complete Rules** - All official rules including longest route bonus (+10 points)
- **Europe Rules** - Tunnels, ferries, stations and shared lane quotas, active whenever the map has them
- **Interactive Map** - Click to claim routes, hover to see details
- **Real-time Scoring** - Track all players' progress on the scoreboard
- **Game Log** - Review all actions taken during the game

## How to Play

### Starting the Game

1. Clone this repository:
   ```bash
   git clone https://github.com/baofeng-dong/ticket-to-ride.git
   cd ticket-to-ride
   ```

2. Start a local web server:
   ```bash
   python3 -m http.server 8080
   ```

3. Open your browser to: **http://localhost:8080**

### Game Setup

1. Select the number of players (2-5)
2. Configure each player as Human or AI
3. Enter player names
4. (Optional) Click **"Load map file (from the editor)"** and pick a map exported from the companion map editor. The built-in USA map is used otherwise.
5. Click "Start Game"
6. Each player receives 4 train cards and chooses destination tickets

### Turn Actions

On your turn, choose ONE action:

| Action | Description |
|--------|-------------|
| **Draw Train Cards** | Take 2 cards from face-up cards or deck. Taking a locomotive (wild) from face-up counts as both draws. |
| **Claim Route** | Play matching colored cards to claim a route between two cities. Gray routes accept any single color. |
| **Draw Destinations** | Draw 3 destination tickets and keep at least 1. |
| **Build Station** | *(Map-dependent — off on the USA map.)* Build a station on a city with 1, then 2, then 3 cards of one color; any of them may be locomotives (wilds). A station lets one of your tickets use a route touching that city as if it were yours. |

### Scoring

| Route Length | Points |
|--------------|--------|
| 1 car | 1 point |
| 2 cars | 2 points |
| 3 cars | 4 points |
| 4 cars | 7 points |
| 5 cars | 10 points |
| 6 cars | 15 points |
| 7 cars | 18 points |
| 8 cars | 21 points |

A route's own point value (as written in an editor map) overrides the table.

**Bonus Points:**
- Completed destination tickets: +points shown on ticket
- Incomplete destination tickets: -points (penalty!)
- Longest continuous route: +10 points

### End Game

The game ends when any player has 2 or fewer trains remaining. Each player gets one final turn, then scores are calculated.

## Maps from the editor

The **"Load map file (from the editor)"** button on the setup screen reads a map file exported from the companion [map editor](https://hagstrom.nu/ttr/). The file contract lives in the editor's `docs/GAME-COMPATIBILITY.md`; this game reads file versions **1 through 5** and refuses anything newer with the editor's own message rather than guessing. Files that are not maps, or that are damaged, are refused with a specific reason.

A loaded map brings its cities, routes (length, color, per-route points), tickets, wagons per player, starting/kept ticket counts, the station allowance, and any lane rule. Tunnel and ferry flags are taken as written when the file has them and inferred from a route's look (tunnel wagon, boat) when it does not.

## Europe rules (when the map has them)

These mechanics are driven by the map, so they are off on the default USA map and active on any map that uses them:

- **Ferries and locomotive slots** — routes that need them require a locomotive (wild) card in addition to the route's color cards.
- **Tunnels** — claiming a colored tunnel means paying the route's cards, drawing three cards, and then playing one extra card for each drawn card of the route's color; a drawn locomotive matches the tunnel's color automatically, so it forces an extra card too. If the route was paid with locomotives only, the extra cards must be locomotives. If you cannot cover them, you abandon the claim: the route's cards come back to your hand and the drawn cards are discarded. A gray tunnel is an ordinary route.
- **Stations** — build one on a city with 1–3 cards of a single color (any of them may be locomotives); at most one station per city across all players. A station lets a route touching that city count as yours for your tickets; the same station can complete several tickets, but only when they all borrow the same opponent route out of that city. Unused stations are worth +4 points at the end of the game.
- **Shared lane quota** — parallel routes between the same pair of cities are limited by the map's lane rule, shared across all players, so a lane taken by one player is gone for everyone. And a player can never hold both routes between the same cities, even if two lanes are open.

## Project Structure

```
ticket-to-ride/
├── index.html          # Main game page
├── css/
│   └── style.css       # Game styling
├── js/
│   ├── map-data.js     # USA map cities & routes (the default map)
│   ├── map-loader.js   # Reads editor map files (versions 1–5) into the game's map shape
│   ├── cards.js        # Train cards & destination tickets
│   ├── player.js       # Player management, stations
│   ├── ai.js           # Smart AI opponent
│   ├── scoring.js      # Scoring & longest route calculation
│   ├── ui.js           # UI rendering
│   └── game.js         # Core game logic (turns, tunnels, stations, endgame)
├── tests/
│   ├── run.js          # Test harness: loads the game in a browser-like sandbox
│   ├── loader.test.js  # The editor file contract, versions 1–5 and the refusal messages
│   ├── mechanics.test.js # Tunnels, ferries, lane quota, stations, endgame
│   └── smoke.test.js   # Two AI players through the real turn pipeline to a full score table
└── README.md
```

## Tests

The game has no build step; its tests are plain Node. `tests/run.js` loads the game scripts in browser order inside a browser-like sandbox, once per test file:

```bash
node tests/run.js
```

- **loader.test.js** — what the game accepts and refuses from editor map files: versions 1–5, the refusal messages, route flags, coordinates and config
- **mechanics.test.js** — the two-card draw (including the face-up Locomotive rule), tunnels (confirm, abandon, Locomotive-only claims, the gray-tunnel exception), ferries and locomotive slots, the lane quota and the per-player double-route limit, stations and their payments, and the endgame that resolves them
- **smoke.test.js** — two AI players through the real turn pipeline on the default USA map, with card-conservation checks, then a forced final round ending in a full score table

A failing check prints the reason and exits non-zero.

## Technologies

- **HTML5 Canvas** - Map rendering
- **Vanilla JavaScript** - Game logic (no frameworks)
- **CSS3** - Styling and animations

## AI Strengths

The AI opponent uses strategic decision-making with Dijkstra's pathfinding algorithm.

| Strength | How It Works |
|----------|--------------|
| **Path Optimization** | Dijkstra finds shortest routes between destination cities |
| **Blocking Awareness** | Detects bottleneck routes that might be taken by opponents |
| **Resource Management** | Saves locomotive (wild) cards for when they're needed most |
| **Adaptive Strategy** | Re-plans routes dynamically when paths get blocked |
| **Risk Assessment** | Evaluates destination ticket feasibility before committing |

## License

This is a fan-made implementation for educational purposes. Ticket to Ride is a trademark of Days of Wonder, Inc.

---

*Built with Claude Code*
