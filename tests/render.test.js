// tests/render.test.js
// The board's render math (map-render.js) and the loader's render block:
// the same wagon spacing, slot shapes, stop sizes, label bearings, lane
// offsets and background crop the editor draws with. Runs in the context
// built by tests/run.js; MapRender and loadMap are context globals.

// Round to a fixed number of decimals so floating point compares cleanly.
function r4(value) { return +Number(value).toFixed(4); }
function r3(value) { return +Number(value).toFixed(3); }

// A minimal map in the frame: two cities, one route, the standard aspect.
function plainMap() {
    return { cities: { A: { x: 10, y: 50 }, B: { x: 90, y: 50 } }, aspect: 1.6,
        routes: [{ id: 1, cities: ['A', 'B'], length: 3, color: 'gray' }] };
}

__test('board width falls back to the standard 790 mm', () => {
    __eq(MapRender.boardWidthMm({}), 790);
    __eq(MapRender.prepare({ cities: {} }).unitMm, 790 / 1100);
});

__test('board presets and panel boards set the width', () => {
    __eq(MapRender.boardWidthMm({ format: 'board-2x4' }), 1053);
    __eq(MapRender.boardWidthMm({ format: 'board-3x4' }), Math.round(4 * 263.3));
});

__test('an invalid board name or panel profile is refused', () => {
    __eq(MapRender.boardWidthMm({ format: 'board-4x3' }), 790);   // rows above columns
    __eq(MapRender.boardWidthMm({ format: 'board-1x1' }), 790);   // one column
    __eq(MapRender.boardWidthMm({ format: 'board-7x8' }), 790);   // more than six panels
    __eq(MapRender.boardWidthMm({ format: 'board-2x3', panelMm: { width: 50, height: 300 } }), 790); // panel too tall
    __eq(MapRender.boardWidthMm({ format: 'board-2x3', panelMm: { width: 30, height: 80 } }), 790);  // out of range
    __eq(MapRender.boardWidthMm({ format: 'board-2x2', panelMm: { width: 100, height: 80 } }), 200);
    __eq(MapRender.hasPanelProfile({ format: 'board-2x2', panelMm: { width: 100, height: 80 } }) + '/' +
        MapRender.hasPanelProfile({ format: 'board-2x3' }), 'true/false');
});

__test('a wagon keeps its standard proportion where a part is left out', () => {
    __eq(MapRender.wagonOf(undefined), { length: 20, width: 9, gap: 5.5, endMargin: 15 });
    __eq(MapRender.wagonOf({ length: 10 }), { length: 10, width: 4.5, gap: 2.75, endMargin: 7.5 });
    __eq(MapRender.wagonOf({ length: 70 }).length, 20);   // out of range: the real wagon
    __eq(MapRender.wagonOf({ length: 20, width: 99 }).width, 9);
});

__test('a stop without a profile draws at the default fixed sizes', () => {
    const plain = { cities: { A: { x: 50, y: 50 } }, aspect: 1.6 };
    __eq(MapRender.stopRadiusUnits(plain, 'medium'), 6.3);
    __eq(MapRender.stopRadiusUnits(plain, 'small'), 4.5);
});

__test('a stop with a profile is worked out from its millimetres', () => {
    const plain = { cities: { A: { x: 50, y: 50 } }, aspect: 1.6 };
    __eq(MapRender.stopRadiusUnits({ ...plain, render: { stopMm: 12 } }, 'medium'), 12 / 2 / (790 / 1100));
    __eq(MapRender.stopRadiusUnits({ ...plain, render: { format: 'board-2x2', panelMm: { width: 100, height: 80 } } }, 'medium'),
        9 / 2 / (200 / 1100));
    __eq(MapRender.stopRadiusUnits({ ...plain, render: { format: 'board-2x2', panelMm: { width: 100, height: 80 } } }, 'small'),
        9 * (4.5 / 6.3) / 2 / (200 / 1100));
});

__test('the name scale follows the profile', () => {
    const plain = { cities: { A: { x: 50, y: 50 } }, aspect: 1.6 };
    __eq(MapRender.nameScale(plain), 1);
    __eq(MapRender.nameScale({ ...plain, render: { format: 'board-2x2', panelMm: { width: 100, height: 80 } } }),
        6 / 0.7 / (200 / 1100) / 12);
    __eq(MapRender.nameScale({ ...plain, render: { nameMm: 8 } }), 8 / 0.7 / (790 / 1100) / 12);
});

__test('the built-in USA board carries its render block', () => {
    __eq(MAP_DATA.render, { format: 'board-2x3' });
});

__test('a plain route draws its wagons on the line in the standard shape and color', () => {
    const map = plainMap();
    const L = MapRender.layout(map, map.routes[0]);
    __eq(L.slots.length, 3);
    __eq(r4(L.slotW), r4(20 / (790 / 1100)));
    __eq(r4(L.slotH), r4(9 / (790 / 1100)));
    __eq(L.style.wagonShape, 'plain');
    __eq(L.style.routeColor, '#8c877d');
    __eq(L.style.glyph, undefined);
});

__test('lanes between the same stops sit apart, symmetric about the line', () => {
    const pm = { cities: { A: { x: 10, y: 50 }, B: { x: 90, y: 50 } }, aspect: 1.6, routes: [
        { id: 1, cities: ['A', 'B'], length: 2, color: 'red' },
        { id: 2, cities: ['A', 'B'], length: 2, color: 'blue' },
        { id: 3, cities: ['A', 'B'], length: 2, color: 'green' }
    ] };
    const spacing = (9 + 2.5) / (790 / 1100);
    __eq(pm.routes.map((r) => r3(MapRender.parallelOffset(pm, r))), [-spacing, 0, spacing].map(r3));
});

__test('a route runs through its bends, measured in the board frame', () => {
    const gm = { cities: { A: { x: 10, y: 50 }, B: { x: 90, y: 50 } }, aspect: 1.6,
        routes: [{ id: 1, cities: ['A', 'B'], length: 2, color: 'red' }],
        render: { routes: { 1: { bends: [{ x: 50, y: 64 }] } } } };   // percentages of the board
    const G = MapRender.routeGeometry(gm, gm.routes[0]);
    __eq(G.length, 3);
    __eq(G.map((p) => [r4(p.x), r4(p.y)]), [[r4(110), r4(343.75)], [r4(550), r4(440)], [r4(990), r4(343.75)]]);
});

__test('a background image is cropped the way the editor crops it', () => {
    const bg = MapRender.backgroundSource({ naturalWidth: 1000, naturalHeight: 500,
        x: 10, y: 20, width: 100, height: 50, crop: { left: 0.1, right: 0.2, top: 0.25, bottom: 0 } });
    __eq(bg, { sx: 100, sy: 125, sw: 700, sh: 375, dx: 10, dy: 20, dw: 100, dh: 50, rotation: 0, opacity: 1 });
});

__test('a wagon style gives a route its glyph, shape, dash and width', () => {
    const sm = { cities: { A: { x: 10, y: 50 }, B: { x: 90, y: 50 } }, aspect: 1.6,
        routes: [{ id: 1, cities: ['A', 'B'], length: 2, color: 'red' }],
        render: {
            wagonStyles: [{ id: 'tank', shape: 'oval', glyph: 'T' }],
            lineStyles: [{ id: 'dashy', dash: '8 4', strokeWidth: 4 }],
            routes: { 1: { wagonStyle: 'tank', lineStyle: 'dashy' } }
        } };
    const S = MapRender.routeStyle(sm, sm.routes[0]);
    __eq(S.glyph, 'T');
    __eq(S.wagonShape, 'oval');
    __eq(S.dash, '8 4');
    __eq(S.strokeWidth, 4);
});

__test('a route type style gives a tunnel its serrated shape and its own color', () => {
    const tm = { cities: { A: { x: 10, y: 50 }, B: { x: 90, y: 50 } }, aspect: 1.6,
        routes: [{ id: 1, cities: ['A', 'B'], length: 2, color: 'gray' }],
        render: { routeTypeStyles: [{ id: 'tunnel', label: 'Tunnel', stroke: '#736d64', dash: '', strokeWidth: 3, shape: 'serrated', infrastructure: true }],
            routes: { 1: { type: 'tunnel' } } } };
    const T = MapRender.routeStyle(tm, tm.routes[0]);
    __eq(T.wagonShape, 'serrated');
    __eq(T.routeColor, '#736d64');
    __ok(T.infrastructure, 'a tunnel is infrastructure');
});

// --- The loader's render block ---

// A version 3 envelope around a payload, like the editor writes.
function env(payload) {
    return JSON.stringify({
        format: 'ticket-to-ride-map',
        version: 3,
        board: { width: 1000, height: 500 },
        payload: payload
    });
}

function renderPayload() {
    return {
        stops: [
            { id: 'a', name: 'Alpha', x: 100, y: 100, type: 'city', size: 'large', symbol: 'dot', letter: 'A', labelAngle: 20, labelDistance: 30, endGapMm: 4 },
            { id: 'b', name: 'Beta', x: 300, y: 200 },
            { id: 'c', name: 'Gamma', x: 500, y: 350 }
        ],
        routes: [
            { a: 'a', b: 'b', length: 2, color: 'red', type: 'tunnel', wagonStyle: 'tank', lineStyle: 'dashy', curved: false, points: [{ x: 200, y: 150 }] },
            { a: 'b', b: 'c', length: 2, color: 'blue' }
        ],
        tickets: [{ a: 'a', b: 'c', points: 3 }],
        format: 'board-2x4',
        wagonMm: { length: 10 },
        stopMm: 12,
        nameMm: 8,
        laneGapMm: 3,
        endGapMm: 5,
        routeTypeStyles: [{ id: 'tunnel', label: 'Tunnel', stroke: '#736d64', dash: '', strokeWidth: 3, shape: 'serrated', infrastructure: true }],
        wagonStyles: [{ id: 'tank', shape: 'oval', glyph: 'T' }],
        stopTypeStyles: [{ id: 'city', label: 'City', fill: '#fffaf0', stroke: '#721c24' }],
        lineStyles: [{ id: 'dashy', dash: '8 4', strokeWidth: 4 }],
        backgroundImage: { naturalWidth: 1200, naturalHeight: 819, x: 0, y: 0, width: 100, height: 50, rotation: 0, opacity: 1, dataUrl: 'data:image/png;base64,AAAA' }
    };
}

__test('the loader lifts the render fields of a file into map.render', () => {
    const { map } = loadMap(env(renderPayload()));
    __ok(map.render, 'a map with render fields carries a render block');
    __eq(map.render.format, 'board-2x4');
    __eq(map.render.wagonMm, { length: 10 });
    __eq(map.render.stopMm, 12);
    __eq(map.render.nameMm, 8);
    __eq(map.render.laneGapMm, 3);
    __eq(map.render.endGapMm, 5);
    __eq(map.render.routeTypeStyles.length, 1);
    __eq(map.render.wagonStyles.length, 1);
    __eq(map.render.stopTypeStyles.length, 1);
    __eq(map.render.lineStyles.length, 1);
    __ok(map.render.backgroundImage, 'a background image is carried through');
    __eq(map.render.backgroundImage.naturalWidth, 1200);
});

__test('stop draw details land on map.render.stops by name', () => {
    const { map } = loadMap(env(renderPayload()));
    __eq(map.render.stops.Alpha, { type: 'city', size: 'large', symbol: 'dot', letter: 'A', labelAngle: 20, labelDistance: 30, endGapMm: 4 });
    __ok(!('Beta' in map.render.stops), 'a stop with no draw details is not listed');
});

__test('route bends and style ids land on map.render.routes by route id', () => {
    const { map } = loadMap(env(renderPayload()));
    const rr = map.render.routes[1];
    __eq(rr.bends, [{ x: 100 * 200 / 1000, y: 100 * 150 / 500 }]);
    __eq(rr.curved, false);
    __eq(rr.type, 'tunnel');
    __eq(rr.wagonStyle, 'tank');
    __eq(rr.lineStyle, 'dashy');
    __ok(!(2 in map.render.routes), 'a route with no render fields is not listed');
});

__test('a map with no render fields has no render block', () => {
    const { map } = loadMap(env({
        stops: [{ id: 'a', name: 'Alpha', x: 100, y: 100 }, { id: 'b', name: 'Beta', x: 300, y: 200 }],
        routes: [{ a: 'a', b: 'b', length: 2, color: 'red' }],
        tickets: []
    }));
    __ok(!('render' in map), 'the render block is omitted when the file sets nothing');
});
