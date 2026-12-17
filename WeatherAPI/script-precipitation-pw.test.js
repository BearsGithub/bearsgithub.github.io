const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, 'script-precipitation-pw.js'), 'utf8');

async function loadForecast(code, precipitation = 0.12, chance = 45, failFirst = false) {
    const elements = Object.fromEntries(
        ['precipitation', 'precipitation-chance', 'weather-icon', 'weather-precipitation']
            .map(id => [id, { style: {} }])
    );
    const errors = [];
    const data = [
        { precipitation: { value: 0.99 }, precipitationChance: { value: 99 }, weatherCode: { value: '0017' } },
        { precipitation: { value: precipitation }, precipitationChance: { value: chance }, weatherCode: { value: code } }
    ];
    let attempts = 0;
    vm.runInNewContext(script, {
        document: { getElementById: id => elements[id] },
        fetch: async () => {
            attempts++;
            return failFirst && attempts === 1
                ? { ok: false, status: 503 }
                : { ok: true, json: async () => ({ data }) };
        },
        console: { log() {}, error: (...args) => errors.push(args) },
        setTimeout: resolve => resolve()
    });
    await new Promise(resolve => setImmediate(resolve));
    return { elements, errors, attempts };
}

test('uses next-hour values and tries the exact Perry icon first', async () => {
    const { elements } = await loadForecast('2017');
    assert.equal(elements.precipitation.textContent, 0.12);
    assert.equal(elements['precipitation-chance'].textContent, 45);
    assert.equal(elements['weather-icon'].src, 'https://widget.perryweather.com/icons/weather/dark/2017.svg');
});

test('uses the Perry snow icon when the 2017 icon fails', async () => {
    const { elements } = await loadForecast('2017');
    const icon = elements['weather-icon'];
    assert.equal(typeof icon.onerror, 'function');
    icon.onerror();
    assert.equal(icon.src, 'https://widget.perryweather.com/icons/weather/dark/0017.svg');
});

test('reports and hides a failed fallback without retrying it', async () => {
    const { elements, errors } = await loadForecast('2017');
    const icon = elements['weather-icon'];
    assert.equal(typeof icon.onerror, 'function');
    icon.onerror();
    icon.onerror();
    assert.equal(icon.style.display, 'none');
    assert.ok(errors.length > 0);
});

test('reports and hides other missing icons without substituting snow', async () => {
    const { elements, errors } = await loadForecast('9005');
    const icon = elements['weather-icon'];
    assert.equal(typeof icon.onerror, 'function');
    icon.onerror();
    assert.equal(icon.style.display, 'none');
    assert.notEqual(icon.src, 'https://widget.perryweather.com/icons/weather/dark/0017.svg');
    assert.ok(errors.length > 0);
});

test('hides precipitation when next-hour amount and chance are zero', async () => {
    const { elements } = await loadForecast('2017', 0, 0);
    assert.equal(elements['weather-precipitation'].style.display, 'none');
});

test('still retries a failed forecast request', async () => {
    const { elements, attempts } = await loadForecast('2017', 0.12, 45, true);
    assert.equal(attempts, 2);
    assert.equal(elements.precipitation.textContent, 0.12);
});
