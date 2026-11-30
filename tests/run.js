// Ticket to Ride - test runner
//
// Runs the game's scripts in index.html load order inside a Node vm context,
// then runs each tests/*.test.js file in a fresh context. No framework: a test
// file registers tests with __test(name, fn) and asserts with __ok, __eq and
// __throws; __settle(ms) waits real time (the endTurn delay is a raw
// setTimeout the tests cannot stub). `node tests/run.js` exits non-zero on
// any failure.

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

// The load order from index.html.
const SCRIPTS = [
    'map-data.js', 'map-loader.js', 'cards.js', 'player.js',
    'scoring.js', 'ai.js', 'map-render.js', 'ui.js', 'game.js'
];

// A fake DOM element: just enough surface for the scripts to load and the game
// logic to run. The real UI methods are stubbed per test file.
function makeElement(id) {
    return {
        id: id,
        value: '',
        textContent: '',
        innerHTML: '',
        disabled: false,
        className: '',
        style: {},
        clientWidth: 800,
        clientHeight: 500,
        children: [],
        files: [],
        addEventListener() {},
        removeEventListener() {},
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        appendChild(child) { this.children.push(child); return child; },
        insertBefore(child) { this.children.unshift(child); return child; },
        querySelector() { return makeElement(id + '.child'); },
        querySelectorAll() { return []; },
        click() {},
        focus() {},
        getAttribute() { return null; },
        setAttribute() {},
        removeAttribute() {},
        remove() {},
        getContext() { return null; }
    };
}

function makeContext() {
    // console.error lands here so a test can assert the AI never fell into its
    // error fallback.
    const errors = [];
    const elements = new Map();
    const documentShim = {
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, makeElement(id));
            return elements.get(id);
        },
        createElement(tag) { return makeElement('created-' + tag); },
        querySelector() { return makeElement('q'); },
        querySelectorAll() { return []; },
        addEventListener() {},
        removeEventListener() {},
        body: makeElement('body'),
        head: makeElement('head')
    };
    // No `document` property on window: the map loader's ?map= wiring stays
    // off, as does the browser-only code it guards.
    const windowShim = {
        addEventListener() {},
        removeEventListener() {},
        location: { search: '', href: 'http://localhost/', origin: 'http://localhost' },
        setTimeout: setTimeout,
        clearTimeout: clearTimeout
    };
    windowShim.window = windowShim;

    const sandbox = {
        __errors: errors,
        __tests: [],
        console: {
            log: function () { console.log.apply(console, arguments); },
            warn: function () { console.warn.apply(console, arguments); },
            error: function () {
                errors.push(Array.prototype.map.call(arguments, String).join(' '));
                console.error.apply(console, arguments);
            }
        },
        setTimeout: setTimeout,
        clearTimeout: clearTimeout,
        setInterval: setInterval,
        clearInterval: clearInterval,
        document: documentShim,
        window: windowShim,
        navigator: { userAgent: 'node-test' }
    };
    vm.createContext(sandbox);

    for (const name of SCRIPTS) {
        const code = fs.readFileSync(path.join(ROOT, 'js', name), 'utf8');
        vm.runInContext(code, sandbox, { filename: name });
    }

    // Test-file helpers, exposed as context globals.
    sandbox.__test = (name, fn) => { sandbox.__tests.push({ name: name, fn: fn }); };

    sandbox.__ok = (cond, msg) => {
        if (!cond) throw new Error(msg || 'expected a truthy value');
    };
    sandbox.__eq = (actual, expected, msg) => {
        const a = JSON.stringify(actual);
        const e = JSON.stringify(expected);
        if (a !== e) throw new Error((msg || 'not equal') + ': expected ' + e + ', got ' + a);
    };
    sandbox.__throws = (fn, msg) => {
        let error = null;
        try { fn(); } catch (err) { error = err; }
        if (!error) throw new Error((msg || 'expected an error') + ': none was thrown');
        return error;
    };
    sandbox.__settle = (ms) => new Promise(resolve => setTimeout(resolve, ms === undefined ? 700 : ms));

    return sandbox;
}

(async () => {
    const testFiles = fs.readdirSync(__dirname)
        .filter(f => f.endsWith('.test.js'))
        .sort();

    let total = 0;
    let failures = 0;

    for (const file of testFiles) {
        const sandbox = makeContext();
        const tests = sandbox.__tests;
        console.log('');
        console.log('== ' + file);

        try {
            const code = fs.readFileSync(path.join(__dirname, file), 'utf8');
            vm.runInContext(code, sandbox, { filename: file });
        } catch (err) {
            total += 1;
            failures += 1;
            console.log('  FAIL (file setup) ' + err.message);
            continue;
        }

        for (const test of tests) {
            total += 1;
            try {
                await test.fn();
                console.log('  ok ' + test.name);
            } catch (err) {
                failures += 1;
                console.log('  FAIL ' + test.name);
                console.log('       ' + err.message);
            }
        }
    }

    console.log('');
    console.log((total - failures) + '/' + total + ' tests passed');
    process.exit(failures ? 1 : 0);
})();
