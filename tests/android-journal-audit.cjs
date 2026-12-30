const assert = require('node:assert/strict');

module.exports = async function (browser, origin, { seed, cacheKey }) {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
    try {
        await context.route('https://*.supabase.co/**', route => route.abort('internetdisconnected'));
        await context.addInitScript(seed => {
            window.androidBridge = { postMessage() {} };
            if (!localStorage.getItem(seed[0][0])) {
                for (const [key, value] of seed) localStorage.setItem(key, value);
            }
            const original = IDBDatabase.prototype.transaction;
            IDBDatabase.prototype.transaction = function (...args) {
                const tx = original.apply(this, args);
                if (this.name === 'todo-personal-android' && args[1] === 'readwrite') {
                    window.strictWrite = tx.durability === 'strict';
                    if (window.abortWrite) tx.abort();
                }
                return tx;
            };
        }, seed);
        const page = await context.newPage();
        page.setDefaultTimeout(6000);
        await page.goto(origin);
        const click = selector => page.locator(selector).first().click();
        await click('.mn-add');
        await page.fill('#mn-text', 'Android offline 日本語');
        await page.evaluate(() => { window.abortWrite = true; });
        await click('[data-save]');
        await page.locator('.mn-message[data-error="true"]').waitFor();
        assert.equal(await page.inputValue('#mn-text'), 'Android offline 日本語');
        await page.evaluate(() => { window.abortWrite = false; });
        await click('[data-save]');
        await page.locator('.mn-main:not(.mn-editing)').waitFor();
        assert.equal(await page.evaluate(() => window.strictWrite), true);

        // Roll Web Storage back to its pre-save contents as after a WebView kill.
        await page.evaluate(([key, old]) => {
            const owner = key.split(':').pop();
            localStorage.setItem(key, old);
            localStorage.removeItem('todo-personal:journal-version:' + owner);
            localStorage.setItem('todo-personal:entry-draft:' + owner, JSON.stringify({ type: 'task', text: 'Old draft', details: '' }));
            localStorage.setItem('todo-personal:entry-draft:other', 'untouched');
        }, seed.find(([key]) => key === cacheKey));
        await page.reload();
        await click('[data-view="all"]');
        assert.equal(await page.getByText('Android offline 日本語', { exact: true }).count(), 1);
        assert.equal(await page.locator('.mn-draft-panel').count(), 0);
        assert.equal(await page.evaluate(() => localStorage.getItem('todo-personal:entry-draft:other')), 'untouched');
        assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).dirty, cacheKey), true);
        await click('[data-open="task"]');
        assert.equal(await page.locator('[data-save]').isVisible(), false);
        await click('.mn-sync-notice summary');
        await click('.mn-sync-notice [data-sync-open]');
        await page.locator('[data-sync-now]').waitFor();
        assert.equal(await page.locator('.mn-sync-notice').isVisible(), false);
        console.log('Android journal: strict transaction, abort/retry, stale storage recovery, drafts and account isolation passed');
    } finally { await context.close(); }
};
