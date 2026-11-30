// Ticket to Ride - Map Render
//
// The pure geometry and style math the board is drawn with: a verbatim port of
// the map editor's render math (map-geometry.ts, map-data.ts, map-artwork.tsx),
// so the game draws the board exactly as the editor draws it — the same wagon
// spacing, slot shapes, stop sizes, label bearings and background. Nothing here
// touches the DOM or canvas; ui.js turns these numbers into canvas calls.
//
// Everything is measured in the editor's frame: a board 1100 units wide (W),
// its height set by the map's aspect, and a millimetre scale (unitMm) that
// keeps wagon, stop and lane sizes in true board millimetres.

const MapRender = (() => {
    'use strict';

    // --- The editor's constants (map-data.ts, map-artwork.tsx) ---

    const W = 1100;                       // the editor's board width in map units
    const REFERENCE_BOARD_MM = 790;       // the standard board's width in millimetres
    const PANEL_MM = { width: 263.3, height: 262.5 };
    const DEFAULT_LANE_GAP_MM = 2.5;      // room between the two lanes of a double route
    const STYLED_LANE_EXTRA_MM = 3;       // extra, for lanes of a wagon style of their own
    const DEFAULT_END_GAP_MM = 2;         // clear room before the first wagon of every route
    const STANDARD_STOP_MM = 9;           // across a medium stop, ring included
    const STANDARD_NAME_MM = 6;           // the height of a capital in a city's name
    const TOOTH_MM = 1.8;                 // a tunnel tooth, sized to survive print
    const NOTCH_MM = 2.4;
    const REAL_WAGON = { length: 20, width: 9, gap: 5.5, endMargin: 15 };

    // The editor's route palette (map-data.ts routeColors), keyed by the game's
    // color names: the loader takes the editor's "neutral" for its "gray".
    const ROUTE_COLORS = {
        gray: '#8c877d',
        red: '#cf3f3f',
        blue: '#3b72b9',
        green: '#4c8b58',
        yellow: '#e2b83b',
        black: '#1d1e21',
        white: '#fffdf5',
        orange: '#da7a31',
        purple: '#8a5aa5'
    };

    // Stop sizes in the units the editor always drew them (map-data.ts stopSizeMeta);
    // an unknown size is a medium one.
    const STOP_RADIUS = { small: 4.5, medium: 6.3, large: 9 };
    const FALLBACK_STOP_STYLE = { id: 'city', label: 'Stop', fill: '#fffaf0', stroke: '#721c24' };

    // --- Small helpers ---

    const inRange = (value, low, high) => typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;
    const normalizeMm = (value, low, high) => (inRange(value, low, high) ? value : undefined);

    // --- Board scale (map-data.ts formatOf / validPanelFor / boardDefinition, verbatim) ---

    const MAX_PANELS = 6;
    // The two boards the editor began with, by their measured sizes; every other
    // board is panels of about 263 mm.
    const PRESET_FORMATS = {
        'board-2x3': { rows: 2, columns: 3, widthMm: 790 },
        'board-2x4': { rows: 2, columns: 4, widthMm: 1053 }
    };

    // What a board name means, or null when it is not one: the two presets, or
    // board-RxC with R and C from 1 to MAX_PANELS, R not above C, C at least 2.
    function formatDefinition(format) {
        if (typeof format !== 'string') return null;
        if (Object.prototype.hasOwnProperty.call(PRESET_FORMATS, format)) return PRESET_FORMATS[format];
        const match = /^board-([1-9])x([1-9])$/.exec(format);
        if (!match) return null;
        const rows = Number(match[1]), columns = Number(match[2]);
        if (rows > MAX_PANELS || columns > MAX_PANELS || rows > columns || columns < 2) return null;
        return { rows: rows, columns: columns, widthMm: Math.round(columns * PANEL_MM.width) };
    }

    // A panel as the board lies, each side 40 to 1500 mm, or nothing.
    function normalizePanelMm(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
        if (inRange(value.width, 40, 1500) && inRange(value.height, 40, 1500)) return { width: value.width, height: value.height };
        return undefined;
    }

    // A panel profile that fits a board: a real format and a board that lies —
    // never taller than wide in panel units.
    function validPanelFor(format, panel) {
        const p = normalizePanelMm(panel);
        const base = formatDefinition(format);
        if (!p || !base) return undefined;
        if (base.rows * p.height > base.columns * p.width) return undefined;
        return p;
    }

    const hasPanelProfile = (render) => validPanelFor(render && render.format, render && render.panelMm) !== undefined;

    // The board's width in millimetres: its format's panels, of its profile's
    // size or the standard (map-data.ts boardDefinition).
    function boardWidthMm(render) {
        const base = formatDefinition(render && render.format) || PRESET_FORMATS['board-2x3'];
        const panel = validPanelFor(render && render.format, render && render.panelMm);
        return panel ? base.columns * panel.width : base.widthMm;
    }

    // A wagon: the length 5 to 60 mm is needed; a width (2-30), gap (0-30) or
    // end margin (0-60) out of range is left to the proportion (normalizeWagonMm).
    function normalizeWagonMm(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
        if (!inRange(value.length, 5, 60)) return undefined;
        const wagon = { length: value.length };
        const width = normalizeMm(value.width, 2, 30), gap = normalizeMm(value.gap, 0, 30), endMargin = normalizeMm(value.endMargin, 0, 60);
        if (width !== undefined) wagon.width = width;
        if (gap !== undefined) wagon.gap = gap;
        if (endMargin !== undefined) wagon.endMargin = endMargin;
        return wagon;
    }

    // The wagon a map is measured with: its own, with the standard proportions
    // where a part is left out, or the editor's own 20 x 9 mm (map-data.ts wagonOf).
    function wagonOf(wagonMm) {
        const w = normalizeWagonMm(wagonMm);
        if (!w) return { length: REAL_WAGON.length, width: REAL_WAGON.width, gap: REAL_WAGON.gap, endMargin: REAL_WAGON.endMargin };
        const k = w.length / REAL_WAGON.length;
        return {
            length: w.length,
            width: w.width !== undefined ? w.width : REAL_WAGON.width * k,
            gap: w.gap !== undefined ? w.gap : REAL_WAGON.gap * k,
            endMargin: w.endMargin !== undefined ? w.endMargin : REAL_WAGON.endMargin * k
        };
    }

    // The radius of a stop in frame units: with a profile it is worked out from
    // the millimetres; without one it is the size in units the editor has always
    // drawn, so the boards it has always had are drawn exactly as before.
    function stopRadiusUnits(ctx, size) {
        const ratio = size === 'small' ? 4.5 / 6.3 : size === 'large' ? 9 / 6.3 : 1;
        if (ctx.stopMm === undefined && !ctx.hasPanelProfile) {
            return (STOP_RADIUS[size] !== undefined ? STOP_RADIUS[size] : STOP_RADIUS.medium);
        }
        return (ctx.stopMm !== undefined ? ctx.stopMm : STANDARD_STOP_MM) * ratio / 2 / ctx.unitMm;
    }

    // How much bigger a city's name is drawn than the standard board's type:
    // 1 without a profile (map-data.ts nameScale).
    function nameScaleOf(ctx) {
        if (ctx.nameMm === undefined && !ctx.hasPanelProfile) return 1;
        return (ctx.nameMm !== undefined ? ctx.nameMm : STANDARD_NAME_MM) / 0.7 / ctx.unitMm / 12;
    }

    // How far apart parallel lanes sit, middle to middle (map-data.ts).
    function parallelSpacingMm(ctx, styled) {
        return ctx.wagonMm.width + ctx.laneGapMm + (styled ? STYLED_LANE_EXTRA_MM : 0);
    }

    // Where a name sits by default: off the edge of the board it would otherwise
    // spill past, tucked under it (map-data.ts defaultLabelAngle).
    function defaultLabelAngle(x) {
        return x > W - 200 ? 215 : 325;
    }

    // How far a name box is pushed out from the point at its bearing, as
    // fractions of half its width and half its height (map-data.ts labelPush).
    function labelPush(angleDegrees) {
        const rad = angleDegrees * Math.PI / 180;
        const cos = Math.cos(rad), sin = Math.sin(rad), m = Math.max(Math.abs(cos), Math.abs(sin));
        return { x: cos / m, y: sin / m };
    }

    // --- Geometry (map-geometry.ts, verbatim) ---

    const pathFromPoints = (points) => points.map((point, index) => `${index ? 'L' : 'M'}${point.x},${point.y}`).join(' ');

    // A Catmull-Rom spline through every point, written out as cubic Beziers.
    function curveControls(points, index) {
        const p0 = points[index - 1] !== undefined ? points[index - 1] : points[index];
        const p1 = points[index];
        const p2 = points[index + 1];
        const p3 = points[index + 2] !== undefined ? points[index + 2] : p2;
        return {
            p1: p1,
            p2: p2,
            c1: { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 },
            c2: { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
        };
    }

    function curvedPath(points) {
        if (points.length < 3) return pathFromPoints(points);
        let path = `M${points[0].x},${points[0].y}`;
        for (let index = 0; index < points.length - 1; index++) {
            const c = curveControls(points, index);
            path += ` C${c.c1.x},${c.c1.y} ${c.c2.x},${c.c2.y} ${c.p2.x},${c.p2.y}`;
        }
        return path;
    }

    // Flatten the same curve into a dense polyline, so wagon slots and their
    // angles follow the drawn line instead of the straight polyline underneath.
    function curvedSamples(points, perSegment = 12) {
        if (points.length < 3) return points;
        const samples = [points[0]];
        for (let index = 0; index < points.length - 1; index++) {
            const { p1, c1, c2, p2 } = curveControls(points, index);
            for (let step = 1; step <= perSegment; step++) {
                const t = step / perSegment, u = 1 - t;
                samples.push({
                    x: u * u * u * p1.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p2.x,
                    y: u * u * u * p1.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p2.y
                });
            }
        }
        return samples;
    }

    function polylineLength(points) {
        return points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0);
    }

    // The point at a fraction along a polyline, with the bearing it runs at.
    function pointAlong(points, fraction) {
        const lengths = points.slice(1).map((q, i) => Math.hypot(q.x - points[i].x, q.y - points[i].y));
        const total = lengths.reduce((a, b) => a + b, 0);
        let target = total * fraction;
        for (let i = 0; i < lengths.length; i++) {
            if (target <= lengths[i]) {
                const t = lengths[i] ? target / lengths[i] : 0;
                return {
                    x: points[i].x + (points[i + 1].x - points[i].x) * t,
                    y: points[i].y + (points[i + 1].y - points[i].y) * t,
                    angle: Math.atan2(points[i + 1].y - points[i].y, points[i + 1].x - points[i].x) * 180 / Math.PI
                };
            }
            target -= lengths[i];
        }
        const last = points.length ? points[points.length - 1] : { x: 0, y: 0 };
        return { x: last.x, y: last.y, angle: 0 };
    }

    function distanceToPolyline(points, x, y) {
        let best = Infinity;
        for (let i = 0; i + 1 < points.length; i++) {
            const a = points[i], b = points[i + 1];
            const dx = b.x - a.x, dy = b.y - a.y;
            const len2 = dx * dx + dy * dy;
            let t = len2 ? ((x - a.x) * dx + (y - a.y) * dy) / len2 : 0;
            t = Math.max(0, Math.min(1, t));
            const d = Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
            if (d < best) best = d;
        }
        return best;
    }

    // --- Lanes (map-geometry.ts parallelOffset / parallelPoints, on the game's routes) ---

    function samePair(one, other) {
        return (one.cities[0] === other.cities[0] && one.cities[1] === other.cities[1]) ||
            (one.cities[0] === other.cities[1] && one.cities[1] === other.cities[0]);
    }

    function routeRenderOf(ctx, route) {
        return ctx.routes[route.id] || {};
    }

    function wagonStyleOf(ctx, route) {
        const id = routeRenderOf(ctx, route).wagonStyle;
        return id ? ctx.wagonStyles.find((entry) => entry.id === id) : undefined;
    }

    // How far to the side of the centre line a route is drawn: zero unless it is
    // one of several routes between the same two stops.
    function parallelOffset(ctx, map, route) {
        const siblings = map.routes.filter((item) => samePair(item, route));
        if (siblings.length < 2) return 0;
        const styled = siblings.some((item) => {
            const style = wagonStyleOf(ctx, item);
            return style && style.shape !== 'plain';
        });
        const spacing = parallelSpacingMm(ctx, styled);
        const index = siblings.findIndex((item) => item.id === route.id);
        const direction = route.cities[0].localeCompare(route.cities[1]) <= 0 ? 1 : -1;
        return (index - (siblings.length - 1) / 2) * (spacing / ctx.unitMm) * direction;
    }

    // The line a route actually runs: its stops and bends, moved sideways when it
    // is one of a pair, converging on its stops over a short run-in at each end.
    function routeGeometry(ctx, map, route) {
        const a = ctx.cities[route.cities[0]];
        const b = ctx.cities[route.cities[1]];
        if (!a || !b) return [];
        // Bends are stored like cities: percentages of the board frame.
        const rawBends = Array.isArray(routeRenderOf(ctx, route).bends) ? routeRenderOf(ctx, route).bends : [];
        const bends = rawBends.map((point) => ({ x: point.x / 100 * ctx.W, y: point.y / 100 * ctx.H }));
        const points = [a].concat(bends, [b]);
        const offset = parallelOffset(ctx, map, route);
        if (!offset || points.length < 2) return points;
        const shifted = (point, from, to, distance) => {
            const dx = to.x - from.x;
            const dy = to.y - from.y;
            const length = Math.hypot(dx, dy) || 1;
            return { x: point.x - dy / length * distance, y: point.y + dx / length * distance };
        };
        const sideways = points.map((point, i) => shifted(point, points[i === 0 ? 0 : i - 1], points[i === points.length - 1 ? i : i + 1], offset));
        const runIn = (from, to) => {
            const distance = Math.hypot(to.x - from.x, to.y - from.y) || 1;
            const t = Math.min(.35, Math.abs(offset) * 1.4 / distance);
            return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
        };
        const last = points.length - 1;
        return [points[0], runIn(sideways[0], sideways[1])].concat(sideways.slice(1, last), [runIn(sideways[last], sideways[last - 1]), points[last]]);
    }

    // --- Styles (map-artwork.tsx route block, map-data.ts styles) ---

    // What a route draws with: its type style, its wagon shape and glyph, and
    // its color (map-artwork.tsx route block). An unclaimed route's rail takes
    // the editor's palette; a claimed one takes its owner's color.
    function routeStyle(ctx, route) {
        const rr = routeRenderOf(ctx, route);
        const typeStyle = ctx.routeTypeStyles.find((item) => item.id === rr.type) ||
            { id: rr.type, label: rr.type, stroke: '#736d64', dash: '', strokeWidth: 3, infrastructure: false };
        const style = rr.lineStyle ? ctx.lineStyles.find((item) => item.id === rr.lineStyle) : undefined;
        const wagon = wagonStyleOf(ctx, route);
        const shape = wagon && wagon.shape !== undefined ? wagon.shape : (typeStyle.shape !== undefined ? typeStyle.shape : 'plain');
        const glyphSource = wagon && wagon.glyph !== undefined ? wagon.glyph : typeStyle.glyph;
        const glyph = typeof glyphSource === 'string' && glyphSource.trim() !== '' ? glyphSource.trim() : undefined;
        const routeColor = typeStyle.infrastructure ? typeStyle.stroke : (ROUTE_COLORS[route.color] !== undefined ? ROUTE_COLORS[route.color] : ROUTE_COLORS.gray);
        return {
            typeStyle: typeStyle,
            wagonShape: shape,
            glyph: glyph,
            infrastructure: Boolean(typeStyle.infrastructure),
            routeColor: routeColor,
            dash: style !== undefined ? style.dash : (typeStyle.dash || ''),
            strokeWidth: style !== undefined && style.strokeWidth !== undefined ? style.strokeWidth : typeStyle.strokeWidth
        };
    }

    // What a stop draws with: its type style, or the city default.
    function stopStyle(ctx, city) {
        const stop = ctx.stops[city] || {};
        return ctx.stopTypeStyles.find((style) => style.id === (stop.type || 'city')) || FALLBACK_STOP_STYLE;
    }

    // The room a route keeps clear before its first wagon at a stop: the stop's
    // ring plus its own end gap, never more than a third of the line.
    function endGap(ctx, city, pathLength) {
        const stop = ctx.stops[city] || {};
        const mm = stop.endGapMm !== undefined ? stop.endGapMm : (ctx.endGapMm !== undefined ? ctx.endGapMm : DEFAULT_END_GAP_MM);
        return Math.min(stopRadiusUnits(ctx, stop.size) + Math.max(0, mm) / ctx.unitMm, pathLength * .3);
    }

    // --- The slot layout solver (map-artwork.tsx route block) ---

    // Where a route's wagons sit: the line it runs, the wagon spacing it needs,
    // and each slot's place and bearing along that line.
    function layoutIn(ctx, map, route) {
        const style = routeStyle(ctx, route);
        const unitMm = ctx.unitMm;
        const pitch = (ctx.wagonMm.length + ctx.wagonMm.gap) / unitMm;
        const slotW = ctx.wagonMm.length / unitMm;
        const slotH = ctx.wagonMm.width / unitMm;

        const geometry = routeGeometry(ctx, map, route);
        // A route curves unless it has been explicitly straightened; a line with
        // fewer than three points cannot curve at all.
        const curved = routeRenderOf(ctx, route).curved !== false && geometry.length > 2;
        const points = curved ? curvedSamples(geometry) : geometry;
        const pathLength = polylineLength(points) || 1;

        const span = route.length * pitch;
        const gapA = endGap(ctx, route.cities[0], pathLength);
        const gapB = endGap(ctx, route.cities[1], pathLength);
        const usable = Math.max(1, pathLength - gapA - gapB);
        const packed = span <= usable;
        const start = packed ? gapA + (usable - span) / 2 : gapA;

        const slots = [];
        for (let index = 0; index < route.length; index++) {
            const fraction = Math.min(1, Math.max(0, (packed ? start + pitch * (index + .5) : gapA + (index + .5) * usable / route.length) / pathLength));
            const position = pointAlong(points, fraction);
            const locomotive = Array.isArray(route.locomotiveSlots) && route.locomotiveSlots.indexOf(index) !== -1;
            slots.push({ x: position.x, y: position.y, angle: position.angle, locomotive: locomotive });
        }

        return {
            points: points,
            path: curved ? curvedPath(geometry) : pathFromPoints(geometry),
            pathLength: pathLength,
            pitch: pitch,
            slotW: slotW,
            slotH: slotH,
            slots: slots,
            style: style
        };
    }

    // The layout against a map read from scratch; ui.js passes its prepared
    // context through layoutIn so one map read serves every route it draws.
    function layout(map, route) {
        return layoutIn(prepare(map), map, route);
    }

    // --- Wagon-space outlines (map-artwork.tsx, verbatim) ---

    function ovalSlotPath(w, h) {
        const r = (w * w / 4 + h * h / 4) / h;
        return `M${-w / 2},0 A${r},${r} 0 0 1 ${w / 2},0 A${r},${r} 0 0 1 ${-w / 2},0 Z`;
    }

    function tunnelSlotPath(w, h, tooth, teeth = 3) {
        const x = -w / 2, edgeY = h / 2, baseY = edgeY - tooth;
        const edge = (from, to, sign) =>
            Array.from({ length: teeth }, (_, i) => {
                const a = from + (to - from) * (i + .5) / teeth;
                const b = from + (to - from) * (i + 1) / teeth;
                return `L${a},${edgeY * sign} L${b},${baseY * sign}`;
            }).join(' ');
        return `M${x},${-baseY} ${edge(x, x + w, -1)} L${x + w},${baseY} ${edge(x + w, x, 1)} Z`;
    }

    function notchedSlotPath(w, h, notch) {
        const x = -w / 2, y = -h / 2, r = Math.min(notch, w / 3, h / 3);
        return `M${x + r},${y} L${x + w - r},${y} L${x + w},${y + r} L${x + w},${y + h - r} `
            + `L${x + w - r},${y + h} L${x + r},${y + h} L${x},${y + h - r} L${x},${y + r} Z`;
    }

    // The space a wagon occupies, centred on the origin, in the shape its style asks for.
    function wagonSlotPath(shape, slotW, slotH, unitMm) {
        if (shape === 'notched') return notchedSlotPath(slotW, slotH, NOTCH_MM / unitMm);
        if (shape === 'serrated') return tunnelSlotPath(slotW, slotH, TOOTH_MM / unitMm);
        if (shape === 'oval') return ovalSlotPath(slotW, slotH);
        return `M${-slotW / 2},${-slotH / 2} h${slotW} v${slotH} h${-slotW} Z`;
    }

    // A rounded rectangle centred on the origin, as an SVG path.
    function roundedRectPath(w, h, r) {
        return rectPath(-w / 2, -h / 2, w, h, r);
    }

    // The same at its own x and y, as an SVG path: the locomotive's boxes are
    // not centred on the slot.
    function rectPath(x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        return `M${x + r},${y} H${x + w - r} A${r},${r} 0 0 1 ${x + w},${y + r} V${y + h - r} `
            + `A${r},${r} 0 0 1 ${x + w - r},${y + h} H${x + r} A${r},${r} 0 0 1 ${x},${y + h - r} `
            + `V${y + r} A${r},${r} 0 0 1 ${x + r},${y} Z`;
    }

    // The locomotive that fills a slot its route marks for one, in the 24-wide
    // space the editor draws it in (map-artwork.tsx): boiler, cab with a window,
    // chimney and three wheels.
    function locomotiveIcon() {
        return {
            rects: [
                { x: -9.5, y: -2.4, w: 12.5, h: 4.6, r: 2 },
                { x: 2, y: -4.4, w: 7.2, h: 6.6, r: 1 },
                { x: -7.6, y: -4.4, w: 2.4, h: 2.4, r: .4 },
                { x: 4.2, y: -3.2, w: 3, h: 2.2, r: .4, window: true }
            ],
            circles: [
                { x: -6.4, y: 3.1, r: 1.5 },
                { x: -1.8, y: 3.1, r: 1.5 },
                { x: 5.6, y: 3.1, r: 1.5 }
            ]
        };
    }

    // --- Stops and labels (map-artwork.tsx stop block) ---

    // A stop's drawn size and ring, in frame units.
    function stopMeta(map, city) {
        const ctx = prepare(map);
        const stop = ctx.stops[city] || {};
        return {
            fill: stopStyle(ctx, city).fill,
            stroke: stopStyle(ctx, city).stroke,
            radius: stopRadiusUnits(ctx, stop.size),
            symbol: stop.symbol,
            letter: stop.letter
        };
    }

    // Where a stop's name sits, in frame units. textWidth is the caller's
    // measured width of the name (the editor pushes the box out by a half of it).
    function labelLayout(map, city, textWidth) {
        const ctx = prepare(map);
        const stop = ctx.stops[city] || {};
        const frame = ctx.cities[city] || { x: 0, y: 0 };
        const radius = stopRadiusUnits(ctx, stop.size);
        const scale = nameScaleOf(ctx);
        const angle = stop.labelAngle !== undefined ? stop.labelAngle : defaultLabelAngle(frame.x);
        const rad = angle * Math.PI / 180;
        const distance = stop.labelDistance !== undefined ? stop.labelDistance : radius + 9 * scale;
        const push = labelPush(angle);
        const fontSize = scale === 1 ? 11 : 12 * scale;
        return {
            x: frame.x + Math.cos(rad) * distance + push.x * (textWidth / 2),
            y: frame.y + Math.sin(rad) * distance + push.y * (fontSize / 2),
            fontSize: fontSize,
            scale: scale
        };
    }

    // --- Background image (map-artwork.tsx BackgroundImageObject) ---

    // The crop of the image's own pixels a board frame takes, and where it lands.
    function backgroundSource(image) {
        const crop = (image && image.crop && typeof image.crop === 'object') ? image.crop : {};
        const left = inRange(crop.left, 0, 1) ? crop.left : 0;
        const right = inRange(crop.right, 0, 1) ? crop.right : 0;
        const top = inRange(crop.top, 0, 1) ? crop.top : 0;
        const bottom = inRange(crop.bottom, 0, 1) ? crop.bottom : 0;
        return {
            sx: left * image.naturalWidth,
            sy: top * image.naturalHeight,
            sw: Math.max(1, image.naturalWidth * (1 - left - right)),
            sh: Math.max(1, image.naturalHeight * (1 - top - bottom)),
            dx: image.x,
            dy: image.y,
            dw: image.width,
            dh: image.height,
            rotation: typeof image.rotation === 'number' ? image.rotation : 0,
            opacity: typeof image.opacity === 'number' ? image.opacity : 1
        };
    }

    // --- Context ---

    // Everything the math needs, read off one map once. The map's cities are
    // stored as percentages of the canvas they were drawn for; in the frame they
    // are percentages of 1100 x (1100 / aspect).
    function prepare(map) {
        const render = (map && map.render) || {};
        const aspect = (map && map.aspect) || W / 730;   // a board of the standard format's panels
        const cities = {};
        const height = W / aspect;
        for (const name of Object.keys(map.cities || {})) {
            const c = map.cities[name];
            cities[name] = { x: (c.x / 100) * W, y: (c.y / 100) * height };
        }
        return {
            W: W,
            H: height,
            aspect: aspect,
            unitMm: boardWidthMm(render) / W,
            hasPanelProfile: validPanelFor(render.format, render.panelMm) !== undefined,
            wagonMm: wagonOf(render.wagonMm),
            laneGapMm: normalizeMm(render.laneGapMm, 0, 30) !== undefined ? normalizeMm(render.laneGapMm, 0, 30) : DEFAULT_LANE_GAP_MM,
            endGapMm: render.endGapMm,
            stopMm: normalizeMm(render.stopMm, 3, 40),
            nameMm: normalizeMm(render.nameMm, 1.5, 20),
            routeTypeStyles: Array.isArray(render.routeTypeStyles) ? render.routeTypeStyles : [],
            wagonStyles: Array.isArray(render.wagonStyles) ? render.wagonStyles : [],
            stopTypeStyles: Array.isArray(render.stopTypeStyles) ? render.stopTypeStyles : [],
            lineStyles: Array.isArray(render.lineStyles) ? render.lineStyles : [],
            stops: (render.stops && typeof render.stops === 'object') ? render.stops : {},
            routes: (render.routes && typeof render.routes === 'object') ? render.routes : {},
            backgroundImage: (render.backgroundImage && typeof render.backgroundImage === 'object') ? render.backgroundImage : null,
            cities: cities
        };
    }

    // The frame the map is drawn in: 1100 wide, its aspect set by the map.
    function frame(map) {
        const ctx = prepare(map);
        return { width: ctx.W, height: ctx.H, aspect: ctx.aspect };
    }

    return {
        W: W,
        REFERENCE_BOARD_MM: REFERENCE_BOARD_MM,
        DEFAULT_LANE_GAP_MM: DEFAULT_LANE_GAP_MM,
        DEFAULT_END_GAP_MM: DEFAULT_END_GAP_MM,
        REAL_WAGON: REAL_WAGON,
        TOOTH_MM: TOOTH_MM,
        NOTCH_MM: NOTCH_MM,
        ROUTE_COLORS: ROUTE_COLORS,
        STOP_RADIUS: STOP_RADIUS,
        FALLBACK_STOP_STYLE: FALLBACK_STOP_STYLE,

        frame: frame,
        prepare: prepare,
        boardWidthMm: boardWidthMm,
        hasPanelProfile: hasPanelProfile,
        wagonOf: wagonOf,
        stopRadiusUnits: (map, size) => stopRadiusUnits(prepare(map), size),
        nameScale: (map) => nameScaleOf(prepare(map)),
        parallelSpacingMm: (map, styled) => parallelSpacingMm(prepare(map), styled),
        defaultLabelAngle: defaultLabelAngle,
        labelPush: labelPush,

        pathFromPoints: pathFromPoints,
        curveControls: curveControls,
        curvedPath: curvedPath,
        curvedSamples: curvedSamples,
        polylineLength: polylineLength,
        pointAlong: pointAlong,
        distanceToPolyline: distanceToPolyline,
        samePair: samePair,
        parallelOffset: (map, route) => parallelOffset(prepare(map), map, route),
        routeGeometry: (map, route) => routeGeometry(prepare(map), map, route),

        routeStyle: (map, route) => routeStyle(prepare(map), route),
        stopStyle: (map, city) => stopStyle(prepare(map), city),
        stopMeta: stopMeta,
        labelLayout: labelLayout,
        layout: layout,
        layoutIn: layoutIn,

        ovalSlotPath: ovalSlotPath,
        tunnelSlotPath: tunnelSlotPath,
        notchedSlotPath: notchedSlotPath,
        wagonSlotPath: wagonSlotPath,
        roundedRectPath: roundedRectPath,
        rectPath: rectPath,
        locomotiveIcon: locomotiveIcon,
        backgroundSource: backgroundSource
    };
})();
