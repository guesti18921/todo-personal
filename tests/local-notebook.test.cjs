const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const json = value => JSON.parse(JSON.stringify(value));
const empty = () => ({ todos: { home: [], today: [], week: [] }, notes: [] });
function fixture(existing = new Map()) {
    const disk = existing;
    const listeners = new Map();
    const timers = new Map();
    let sequence = 0, failWrites = false, online = true, requests = 0, heldUpload, heldRead, failure;
    const accounts = new Map();
    const selections = [];
    const storage = {
        get length() { return disk.size; }, key: index => [...disk.keys()][index] ?? null,
        getItem: key => disk.get(key) ?? null,
        setItem(key, value) { if (failWrites) throw new Error('Quota exceeded'); disk.set(key, value); },
        removeItem: key => disk.delete(key)
    };
    let owner = 'a';
    const cloud = {
        auth: {
            getSession: async () => ({ data: { session: { user: { id: owner }, access_token: 'fixture' } } }),
            refreshSession: async () => ({ error: { status: 400 } })
        },
        from() {
            const conditions = {};
            let update, inserted, selected, single = false;
            const request = () => {
                requests++;
                selections.push(selected);
                if (!online) return { data: null, error: new Error('Network unavailable') };
                if (failure) return failure.error ? { data: null, ...failure } : { data: null, error: failure };
                const row = accounts.get(conditions.user_id);
                if (update) {
                    if (!row || row.revision !== conditions.revision) return { data: [], error: null };
                    const next = { ...row, ...json(update) };
                    accounts.set(conditions.user_id, next);
                    return { data: [{ revision: next.revision }], error: null };
                }
                if (inserted) {
                    const next = { user_id: inserted.user_id, ...empty(), revision: 0 };
                    accounts.set(inserted.user_id, next);
                    return { data: next, error: null };
                }
                return { data: row ? json(row) : null, error: null };
            };
            const q = {
                setHeader(key, value) { assert.equal(key, 'Authorization'); assert.equal(value, 'Bearer fixture'); return this; },
                retry() { return this; },
                select(columns = '*') { selected = columns; return this; },
                eq(key, value) { conditions[key] = value; return this; },
                update(value) { update = value; return this; },
                insert(value) { inserted = value; return this; },
                maybeSingle() { return this; },
                single() { single = true; return this; },
                then(yes, no) {
                    if (single && heldRead) { const gate = heldRead; heldRead = null; return gate.then(request).then(yes, no); }
                    if (update && heldUpload) {
                        const gate = heldUpload;
                        heldUpload = null;
                        return gate.then(request).then(yes, no);
                    }
                    return Promise.resolve(request()).then(yes, no);
                }
            };
            return q;
        }
    };
    const context = vm.createContext({
        console, TextEncoder, crypto: webcrypto, localStorage: storage,
        setTimeout(fn, delay) { const id = ++sequence; timers.set(id, { fn, delay }); return id; },
        clearTimeout(id) { timers.delete(id); },
        window: { addEventListener(event, handler) { listeners.set(event, handler); } }
    });
    const modules = new Map();
    async function module(path) {
        if (modules.has(path)) return modules.get(path);
        const source = path.endsWith('supabaseClient.js') ? 'export const supabase = globalThis.testSupabase;' : readFileSync(path, 'utf8');
        const m = new vm.SourceTextModule(source, { context, identifier: path });
        modules.set(path, m);
        await m.link(specifier => module(resolve(path, '..', specifier)));
        return m;
    }
    context.testSupabase = cloud;
    return {
        disk, accounts, timers, listeners, auth: cloud.auth,
        set failure(value) { failure = value; },
        set online(value) { online = value; },
        set failWrites(value) { failWrites = value; },
        get requests() { return requests; },
        selections,
        holdNextRead() { let release; heldRead = new Promise(resolve => { release = resolve; }); return release; },
        holdNextUpload() {
            let release;
            heldUpload = new Promise(resolve => { release = resolve; });
            return release;
        },
        async load() {
            const store = await module(resolve(__dirname, '../src/notebookStore.js'));
            await store.evaluate();
            const local = modules.get(resolve(__dirname, '../src/localNotebook.js'));
            const mobile = await module(resolve(__dirname, '../src/mobileNotebook.js'));
            await mobile.evaluate();
            const api = { ...store.namespace, openNotebook(id, options) {
                owner = id;
                return store.namespace.openNotebook(id, options);
            } };
            return { store: api, local: local.namespace, mobile: mobile.namespace };
        }
    };
}

test('legacy migration preserves multilingual content, projects and completion', async () => {
    const f = fixture(), { local } = await f.load();
    const state = { todos: { home: [{ name: 'Купить продукты', checked: true }], Arbeit: [{ name: 'Morgen einkaufen' }] }, notes: [{ title: '日本語 中文', text: 'Español: mañana; Italiano: domani; English: tomorrow 😀' }] };
    const migrated = local.normalizeNotebook(state);
    assert.equal(migrated.todos.home[0].checked, true);
    assert.equal(migrated.notes[0].text, state.notes[0].text);
    assert.ok(migrated.todos.Arbeit[0].id);
    assert.deepEqual(json(local.normalizeNotebook(state)), json(migrated));
    assert.deepEqual(json(local.normalizeNotebook(migrated)), json(migrated));
    assert.equal(state.notes[0].id, undefined);
});

test('a lost upload acknowledgement is reconciled without a duplicate or false conflict', async () => {
    for (const editAgain of [false, true]) {
        const f = fixture(), { store } = await f.load();
        f.accounts.set('a', { ...empty(), revision: 4 });
        await store.openNotebook('a');
        store.savePart('notes', [{ id: 'one', title: 'First edit' }]);
        const sent = json(store.getDraft());
        f.online = false;
        assert.equal(await store.flushNotebook(), false);
        // Model the database committing the conditional PATCH just before disconnection.
        f.accounts.set('a', { ...sent, revision: 5 });
        if (editAgain) store.savePart('notes', [{ id: 'one', title: 'Second edit' }]);
        f.online = true;
        await f.listeners.get('online')();
        assert.equal(store.getSyncDetails().phase, 'synced');
        assert.equal(f.accounts.get('a').revision, editAgain ? 6 : 5);
        assert.equal(f.accounts.get('a').notes[0].title, editAgain ? 'Second edit' : 'First edit');
        assert.equal(f.accounts.get('a').notes.length, 1);
    }
});
test('rate limits survive more typing, periodic polling and network changes', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 0 });
    await store.openNotebook('a');
    f.failure = { status: 429, error: { message: 'slow down' } };
    store.savePart('notes', [{ id: 'one', title: 'First' }]);
    await store.flushNotebook();
    const before = f.requests;
    store.savePart('notes', [{ id: 'one', title: 'Changed' }]);
    await store.flushNotebook({ background: true });
    await f.listeners.get('online')();
    assert.equal(f.requests, before);
    const retry = [...f.timers.values()].find(timer => timer.delay >= 60000);
    assert.ok(retry);
    f.failure = null;
    retry.fn();
    await store.flushNotebook();
    assert.equal(f.accounts.get('a').notes[0].title, 'Changed');
});

test('new IDs are unique and duplicate legacy IDs are repaired', async () => {
    const { local } = await fixture().load();
    assert.notEqual(local.createEntryId(), local.createEntryId());
    const state = local.normalizeNotebook({ ...empty(), notes: [{ id: 'same', text: 'a' }, { id: 'same', text: 'a' }] });
    assert.notEqual(state.notes[0].id, state.notes[1].id);
});

test('cloud load and successful sync retain a full local snapshot', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 3, notes: [{ text: '日本語' }] });
    const state = await store.openNotebook('a');
    assert.ok(state.notes[0].id);
    assert.equal(await store.flushNotebook(), true);
    const cached = JSON.parse(f.disk.get('todo-personal:local:a'));
    assert.equal(cached.dirty, false);
    assert.equal(cached.revision, 4);
    assert.equal(cached.state.notes[0].text, '日本語');
    assert.equal(f.disk.has('todo-personal:draft:a'), false);
});

test('a new process opens a saved notebook offline without any cloud request', async () => {
    const first = fixture(), api = await first.load();
    first.accounts.set('a', { ...empty(), revision: 0 });
    await api.store.openNotebook('a');
    api.store.savePart('notes', [{ id: 'note-a', text: 'Deutsch 日本語 中文 Русский' }]);
    await api.store.flushNotebook();
    const second = fixture(first.disk), { store } = await second.load();
    second.online = false;
    const state = await store.openNotebook('a');
    assert.equal(state.notes[0].text, 'Deutsch 日本語 中文 Русский');
    assert.equal(second.requests, 0);
});

test('offline edits survive restart, retry automatically, and sync after reconnection', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 0 });
    await store.openNotebook('a');
    f.online = false;
    store.savePart('notes', [{ id: 'offline-note', text: 'mañana — завтра' }]);
    assert.equal(await store.flushNotebook(), false);
    assert.equal(JSON.parse(f.disk.get('todo-personal:local:a')).dirty, true);
    assert.ok([...f.timers.values()].some(timer => timer.delay >= 2000));
    const second = fixture(f.disk), api = await second.load();
    second.online = false;
    second.accounts.set('a', f.accounts.get('a'));
    assert.equal((await api.store.openNotebook('a')).notes[0].text, 'mañana — завтра');
    second.online = true;
    await api.store.flushNotebook();
    assert.equal(second.accounts.get('a').notes[0].text, 'mañana — завтра');
    assert.equal(api.store.hasPendingChanges(), false);
});

test('snapshots are isolated between accounts', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 0, notes: [{ id: 'a-note', text: 'private a' }] });
    f.accounts.set('b', { ...empty(), revision: 0, notes: [{ id: 'b-note', text: 'private b' }] });
    await store.openNotebook('a');
    assert.equal((await store.openNotebook('b')).notes[0].text, 'private b');
    f.online = false;
    assert.equal((await store.openNotebook('a')).notes[0].text, 'private a');
});

test('old unsaved drafts migrate before network access and are retained if storage fails', async () => {
    for (const failure of [false, true]) {
        const f = fixture(), { store } = await f.load();
        f.disk.set('todo-personal:draft:a', JSON.stringify({ state: { ...empty(), notes: [{ text: 'Entwurf' }] }, revision: 2 }));
        f.online = false;
        f.failWrites = failure;
        assert.equal((await store.openNotebook('a')).notes[0].text, 'Entwurf');
        assert.equal(f.requests, 0);
        assert.equal(f.disk.has('todo-personal:draft:a'), failure);
    }
});

test('a concurrent cloud edit stops upload without overwriting either version', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 1 });
    await store.openNotebook('a');
    store.savePart('notes', [{ id: 'local', text: 'local text' }]);
    f.accounts.set('a', { ...empty(), revision: 2, notes: [{ id: 'remote', text: 'remote text' }] });
    assert.equal(await store.flushNotebook(), false);
    assert.equal(store.getDraft().notes[0].text, 'local text');
    assert.equal(f.accounts.get('a').notes[0].text, 'remote text');
    assert.equal(JSON.parse(f.disk.get('todo-personal:local:a')).state.notes[0].text, 'local text');
});

test('storage failure never reports a local save as successful', async () => {
    const f = fixture(), { store } = await f.load(), messages = [];
    store.onSaveStatus(message => messages.push(message));
    f.accounts.set('a', { ...empty(), revision: 0 });
    await store.openNotebook('a');
    f.failWrites = true;
    f.online = false;
    store.savePart('notes', [{ id: 'n', text: 'keep me' }]);
    await store.flushNotebook();
    assert.match(messages.at(-1), /Not saved/);
    assert.equal(store.getDraft().notes[0].text, 'keep me');
});

test('corrupted and future-schema snapshots are retained, not overwritten', async () => {
    for (const raw of ['invalid json', JSON.stringify({ schemaVersion: 99, state: empty(), revision: 0, dirty: false })]) {
        const f = fixture(), { store } = await f.load();
        f.disk.set('todo-personal:local:a', raw);
        await assert.rejects(store.openNotebook('a'));
        assert.equal(f.disk.get('todo-personal:local:a'), raw);
        assert.equal(f.requests, 0);
    }
});

test('a refreshed cloud snapshot remains available after offline restart', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 0 });
    await store.openNotebook('a');
    f.accounts.set('a', { ...empty(), revision: 1, notes: [{ id: 'remote', text: '新しいメモ' }] });
    const state = await store.readCloudChanges();
    assert.equal(state.notes[0].text, '新しいメモ');
    const second = fixture(f.disk), api = await second.load();
    second.online = false;
    assert.equal((await api.store.openNotebook('a')).notes[0].text, '新しいメモ');
});

test('an in-flight upload from a closed notebook cannot overwrite newer local edits', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 0 });
    await store.openNotebook('a');
    store.savePart('notes', [{ id: 'n', text: 'first edit' }]);
    const release = f.holdNextUpload();
    const upload = store.flushNotebook();
    await Promise.resolve();
    await Promise.resolve();
    await store.openNotebook('a');
    store.savePart('notes', [{ id: 'n', text: 'newer edit' }]);
    release();
    assert.equal(await upload, false);
    assert.equal(JSON.parse(f.disk.get('todo-personal:local:a')).state.notes[0].text, 'newer edit');
    assert.equal(store.getDraft().notes[0].text, 'newer edit');
});

test('closing safely saved offline edits is allowed; failed local saves warn', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 0 });
    await store.openNotebook('a');
    store.savePart('notes', [{ id: 'n', text: 'safe offline edit' }]);
    let prevented = false;
    f.listeners.get('beforeunload')({ preventDefault() { prevented = true; } });
    assert.equal(prevented, false);
    f.failWrites = true;
    store.savePart('notes', [{ id: 'n', text: 'memory only edit' }]);
    f.listeners.get('beforeunload')({ preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
});

test('Today filters overdue, timed and manually pinned records without pulling in every note', async () => {
    const { mobile } = await fixture().load();
    const state = { todos: { home: [
        { id: 'late', name: 'late', date: '2026-10-05' },
        { id: 'today-late', name: 'later', date: '2026-10-06', time: '18:00' },
        { id: 'today-early', name: 'earlier', date: '2026-10-06', time: '09:00' },
        { id: 'finished', date: '2026-10-05', checked: true },
        { id: 'future', date: '2026-10-07' }
    ], today: [{ id: 'legacy-pin', name: 'old today folder' }], week: [] }, notes: [{ id: 'plain', text: 'plain note' }, { id: 'pinned', text: 'pinned note', today: true }] };
    const groups = mobile.todayGroups(mobile.listEntries(state.todos, state.notes), '2026-10-06');
    assert.deepEqual(json(groups.overdue.map(record => record.entry.id)), ['late']);
    assert.deepEqual(json(groups.today.map(record => record.entry.id)), ['today-early', 'today-late']);
    assert.deepEqual(json(groups.pinned.map(record => record.entry.id)), ['legacy-pin', 'pinned']);
});

test('editing and moving a record between note/task preserves its ID, text and project peers', async () => {
    const { mobile } = await fixture().load();
    const state = { ...empty(), notes: [{ id: 'note', title: '日本語', text: '中文' }] };
    const id = mobile.saveEntry(state.todos, state.notes, { type: 'task', text: '日本語', details: '中文', date: '', today: true }, mobile.listEntries(state.todos, state.notes)[0]);
    assert.equal(id, 'note');
    assert.equal(state.notes.length, 0);
    assert.equal(state.todos.home[0].details, '中文');
    assert.equal(state.todos.home[0].date, '');
    mobile.saveEntry(state.todos, state.notes, { type: 'note', text: 'Deutsch', details: 'Español', date: '' }, mobile.listEntries(state.todos, state.notes)[0]);
    assert.equal(state.todos.home.length, 0);
    assert.equal(state.notes[0].id, 'note');
    assert.equal(state.notes[0].text, 'Español');
});

test('completing and restoring tasks keeps the original deadline and disables reminders', async () => {
    const { mobile } = await fixture().load();
    const record = { type: 'task', entry: { id: 'task', date: '2026-10-05', checked: false, reminderAt: '2026-10-05T09:00:00Z' } };
    mobile.toggleEntry(record);
    assert.equal(record.entry.checked, true);
    assert.ok(record.entry.completedAt);
    assert.equal(record.entry.reminderAt, null);
    mobile.toggleEntry(record);
    assert.equal(record.entry.checked, false);
    assert.equal(record.entry.date, '2026-10-05');
    assert.equal(record.entry.reminderAt, null);
});

test('sync details expose local save, confirmed cloud time and offline waiting without losing edits', async () => {
 const f = fixture(), { store } = await f.load(); f.accounts.set('a', { user_id: 'a', ...empty(), revision: 0 });
 await store.openNotebook('a'); assert.equal(store.getSyncDetails().phase, 'synced'); assert.ok(store.getSyncDetails().syncedAt);
 f.online = false; store.savePart('notes', [{ id: 'n', title: 'Deutsch 日本語' }]);
 assert.equal(store.getSyncDetails().localSaved, true); assert.equal(store.getSyncDetails().dirty, true);
 await store.flushNotebook(); assert.equal(store.getSyncDetails().phase, 'offline');
 assert.equal(store.getSyncDetails().counts.notes, 1);
 f.online = true; await store.flushNotebook(); assert.equal(store.getSyncDetails().phase, 'synced'); assert.equal(store.getSyncDetails().dirty, false);
 assert.equal(f.accounts.get('a').notes[0].title, 'Deutsch 日本語');
});

test('conflict comparison and keep-both preserve both versions, backups, deletions and restart-safe resolution', async () => {
 const f = fixture(), { store } = await f.load();
 f.accounts.set('a', { user_id: 'a', ...empty(), notes: [{ id: 'same', title: 'Первоначальная', reminder: { mode: 'custom', date: '2099-01-01', time: '12:00' } }], revision: 0 });
 await store.openNotebook('a'); const mine = store.getDraft(); mine.notes[0].title = 'Моя версия 中文'; store.savePart('notes', mine.notes);
 f.accounts.set('a', { user_id: 'a', ...empty(), notes: [{ ...mine.notes[0], title: 'Версия в аккаунте' }, { id: 'cloud-only', title: 'Только в аккаунте' }], revision: 1 });
 await store.flushNotebook(); assert.equal(store.getSyncDetails().conflict, true);
 const preview = await store.inspectConflict(); assert.equal(preview.differences.length, 2);
 const result = await store.resolveConflict('both'); assert.equal(result.notes.length, 3);
 assert.equal(result.notes.find(n => n.id === 'same').title, 'Версия в аккаунте');
 const duplicate = result.notes.find(n => n.conflictCopy); assert.equal(duplicate.title, 'Моя версия 中文'); assert.equal(duplicate.reminder.mode, 'none');
 assert.equal(store.getRecoveryCopy().local.state.notes[0].title, 'Моя версия 中文'); assert.equal(store.getRecoveryCopy().cloud.state.notes.length, 2);
 assert.equal(JSON.parse(f.disk.get('todo-personal:local:a')).conflict, false);
 await store.flushNotebook(); assert.equal(f.accounts.get('a').notes.length, 3); assert.equal(store.getSyncDetails().phase, 'synced');
 store.closeNotebook(); const restarted = await fixture(f.disk).load(); await restarted.store.openNotebook('a'); assert.equal(restarted.store.getSyncDetails().conflict, false);
});

test('replacing with cloud requires a successful backup and refuses stale comparison or changed cloud', async () => {
 const f = fixture(), { store } = await f.load(); f.accounts.set('a', { user_id: 'a', ...empty(), revision: 0 });
 await store.openNotebook('a'); store.savePart('notes', [{ id: 'mine', title: 'Не потерять' }]);
 f.accounts.set('a', { user_id: 'a', ...empty(), notes: [{ id: 'cloud', title: 'Из аккаунта' }], revision: 1 }); await store.flushNotebook();
 await store.inspectConflict(); f.failWrites = true;
 await assert.rejects(store.resolveConflict('cloud'), /резервную копию/); assert.equal(store.getDraft().notes[0].title, 'Не потерять');
 f.failWrites = false; f.accounts.get('a').revision = 2;
 await assert.rejects(store.resolveConflict('cloud'), /обновилась/); assert.equal(store.getDraft().notes[0].title, 'Не потерять');
 await store.inspectConflict(); store.savePart('notes', [{ id: 'mine', title: 'Правка после сравнения' }]);
 await assert.rejects(store.resolveConflict('cloud'), /изменились/);
 await store.inspectConflict(); const result = await store.resolveConflict('cloud'); assert.equal(result.notes[0].title, 'Из аккаунта');
 assert.equal(store.getRecoveryCopy().local.state.notes[0].title, 'Правка после сравнения'); assert.equal(store.getSyncDetails().conflict, false);
});

test('an unresolved conflict survives offline restart and does not resume uploads automatically', async () => {
 const f = fixture(), { store } = await f.load(); f.accounts.set('a', { user_id: 'a', ...empty(), revision: 0 });
 await store.openNotebook('a'); store.savePart('notes', [{ id: 'mine', title: 'Офлайн' }]); f.accounts.get('a').revision = 1; await store.flushNotebook(); store.closeNotebook();
 const next = fixture(f.disk); next.online = false; const restarted = await next.load(); await restarted.store.openNotebook('a');
 assert.equal(restarted.store.getSyncDetails().conflict, true); await restarted.store.flushNotebook(); assert.equal(next.requests, 0);
});

test('edits made during a cloud replacement request cannot be discarded by its delayed response', async () => {
 const f = fixture(), { store } = await f.load(); f.accounts.set('a', { user_id: 'a', ...empty(), revision: 0 });
 await store.openNotebook('a'); store.savePart('notes', [{ id: 'mine', title: 'Первая версия' }]);
 f.accounts.get('a').revision = 1; await store.flushNotebook(); await store.inspectConflict();
 const release = f.holdNextRead(), replacement = store.resolveConflict('cloud');
 store.savePart('notes', [{ id: 'mine', title: 'Правка во время запроса' }]); release();
 await assert.rejects(replacement, /обновилась/); assert.equal(store.getDraft().notes[0].title, 'Правка во время запроса'); assert.equal(store.getRecoveryCopy(), null);
});

test('a mixed task/note batch is persisted as one snapshot and failed storage leaves the previous disk copy intact', async () => {
 const writes = [], disk = new Map();
 const set = disk.set.bind(disk);
 disk.set = (key, value) => { if (key === 'todo-personal:local:a') writes.push(JSON.parse(value)); return set(key, value); };
 const f = fixture(disk), { store } = await f.load(); f.accounts.set('a', { ...empty(), revision: 0 });
 await store.openNotebook('a'); f.online = false; writes.length = 0;
 const next = { todos: { home: [{ id: 'task-a', name: 'Deutsch', date: '2026-10-07' }], today: [], week: [] }, notes: [{ id: 'note-a', title: '日本語', date: '2026-10-07' }] };
 assert.equal(store.saveNotebook(next), true); assert.equal(writes.length, 1);
 assert.equal(writes[0].state.todos.home[0].date, writes[0].state.notes[0].date);
 const safe = disk.get('todo-personal:local:a'); f.failWrites = true;
 assert.equal(store.saveNotebook({ ...next, notes: [{ id: 'note-a', title: 'changed' }] }), false);
 assert.equal(disk.get('todo-personal:local:a'), safe);
 // The caller can revert a rejected batch and retry the original snapshot.
 store.saveNotebook(next); f.failWrites = false; assert.equal(store.saveNotebook(next), true);
 assert.deepEqual(json(store.getDraft()), next);
});


test('unchanged cloud checks transfer only revision; changed checks fetch contents', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 0 });
    await store.openNotebook('a');
    f.selections.length = 0;
    const before = f.disk.get('todo-personal:local:a');
    assert.equal(await store.readCloudChanges(), null);
    assert.deepEqual(f.selections, ['revision']);
    assert.equal(f.disk.get('todo-personal:local:a'), before, 'unchanged checks do not rewrite local contents');
    f.accounts.set('a', { ...empty(), revision: 1, notes: [{ id: 'n', title: 'Remote', text: '' }] });
    f.selections.length = 0;
    assert.equal((await store.readCloudChanges()).notes[0].title, 'Remote');
    assert.deepEqual(f.selections, ['revision', 'revision,todos,notes']);
});

test('local edits during a cloud revision check are retained', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 0 });
    await store.openNotebook('a');
    f.accounts.set('a', { ...empty(), revision: 1, notes: [{ id: 'cloud', title: 'Remote' }] });
    const release = f.holdNextRead();
    const read = store.readCloudChanges();
    store.savePart('notes', [{ id: 'local', title: 'Local edit' }]);
    release();
    assert.equal(await read, null);
    assert.equal(store.getDraft().notes[0].title, 'Local edit');
    assert.equal(store.hasPendingChanges(), true);
});


test('revision-only checks recover a previously failed local snapshot', async () => {
 const f = fixture(), { store } = await f.load();
 f.accounts.set('a', { ...empty(), revision: 0 });
 f.failWrites = true;
 await store.openNotebook('a');
 assert.equal(store.isLocallySaved(), false);
 f.failWrites = false;
 await store.readCloudChanges();
 assert.equal(store.isLocallySaved(), true);
 assert.ok(f.disk.get('todo-personal:local:a'));
});

test('recovered connection is checked during editing without replacing newer cloud data', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 0 });
    await store.openNotebook('a');
    f.online = false;
    await store.readCloudChanges({ checkOnly: true });
    assert.equal(store.getSyncDetails().phase, 'offline');
    f.online = true;
    await store.readCloudChanges({ checkOnly: true });
    assert.equal(store.getSyncDetails().phase, 'synced');
    f.accounts.set('a', { ...empty(), revision: 1, notes: [{ id: 'remote', text: 'remote' }] });
    const before = json(store.getDraft());
    assert.equal(await store.readCloudChanges({ checkOnly: true }), null);
    assert.equal(store.getSyncDetails().phase, 'available');
    assert.deepEqual(json(store.getDraft()), before);
    assert.equal((await store.readCloudChanges()).notes[0].text, 'remote');
});
test('server authentication, permissions and throttling are not reported as offline', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 0 });
    await store.openNotebook('a');
    for (const [failure, phase] of [[{ status: 401 }, 'auth'], [{ code: '42501' }, 'permission'], [{ status: 429 }, 'limited'], [{ status: 503 }, 'server']]) {
        f.failure = failure;
        await store.readCloudChanges();
        assert.equal(store.getSyncDetails().phase, phase);
    }
    store.savePart('notes', [{ id: 'local', text: 'keep me' }]);
    assert.equal(await store.flushNotebook(), false);
    assert.equal(store.getSyncDetails().phase, 'server');
    assert.equal(store.getSyncDetails().dirty, true);
    assert.equal(store.getDraft().notes[0].text, 'keep me');
    f.failure = null;
    await f.listeners.get('online')();
    assert.equal(f.accounts.get('a').notes[0].text, 'keep me');
});

test('browser offline hints cannot turn a reachable server into a false offline status', async () => {
    const f = fixture(), { store } = await f.load();
    f.accounts.set('a', { ...empty(), revision: 0 });
    await store.openNotebook('a');
    await f.listeners.get('offline')();
    assert.equal(store.getSyncDetails().phase, 'synced');
    store.savePart('notes', [{ id: 'n', text: 'still connected' }]);
    await f.listeners.get('offline')();
    assert.equal(store.getSyncDetails().phase, 'synced');
    assert.equal(f.accounts.get('a').notes[0].text, 'still connected');
});

test('actual PostgREST envelope status is retained without exposing response bodies', async () => {
 const f = fixture(), { store } = await f.load();
 f.accounts.set('a', { ...empty(), revision: 0 }); await store.openNotebook('a');
 for (const [status, phase] of [[401, 'auth'], [403, 'permission'], [429, 'limited'], [503, 'server'], [400, 'request']]) {
  f.failure = { status, error: { message: 'secret note token private@example.com', code: '' } };
  await store.readCloudChanges();
  assert.equal(store.getSyncDetails().phase, phase);
  assert.equal(store.getSyncDetails().failure.status, status);
  assert.doesNotMatch(JSON.stringify(store.getSyncDetails().failure), /secret|private|token/);
 }
 f.failure = { status: 406, error: { code: 'PGRST116', message: 'No rows' } };
 await store.readCloudChanges(); assert.equal(store.getSyncDetails().phase, 'account-data');
 store.savePart('notes', [{ id: 'n', text: 'safe local entry' }]);
 f.failure = { status: 429, error: { message: 'slow down' } };
 assert.equal(await store.flushNotebook(), false); assert.equal(store.getSyncDetails().phase, 'limited');
});
test('opening the editor while a cloud download is pending defers the replacement', async () => {
 const f = fixture(), { store } = await f.load();
 f.accounts.set('a', { ...empty(), revision: 0 }); await store.openNotebook('a');
 f.accounts.set('a', { ...empty(), revision: 1, notes: [{ id: 'remote', text: 'remote text' }] });
 let editing = false;
 const release = f.holdNextRead();
 const pending = store.readCloudChanges({ checkOnly: () => editing });
 editing = true; release();
 assert.equal(await pending, null); assert.equal(store.getDraft().notes.length, 0);
 assert.equal(store.getSyncDetails().phase, 'available');
 editing = false;
 assert.equal((await store.readCloudChanges({ checkOnly: () => editing })).notes[0].text, 'remote text');
});

test('edits made during an upload are sent afterward and never marked confirmed prematurely', async () => {
 const f = fixture(), { store } = await f.load();
 f.accounts.set('a', { ...empty(), revision: 0 }); await store.openNotebook('a');
 store.savePart('notes', [{ id: 'n', text: 'first edit' }]);
 const release = f.holdNextUpload(), pending = store.flushNotebook();
 await Promise.resolve(); await Promise.resolve();
 store.savePart('notes', [{ id: 'n', text: 'latest edit' }]);
 assert.equal(store.getSyncDetails().dirty, true);
 assert.notEqual(store.getSyncDetails().phase, 'synced');
 release(); assert.equal(await pending, true);
 assert.equal(f.accounts.get('a').notes[0].text, 'latest edit');
 assert.equal(f.accounts.get('a').revision, 2);
 assert.equal(JSON.parse(f.disk.get('todo-personal:local:a')).dirty, false);
 assert.equal(store.getSyncDetails().phase, 'synced');
});

test('failed token lookup never submits edits anonymously and reconnect resumes the same notebook', async () => {
 const f = fixture(), { store } = await f.load();
 f.accounts.set('a', { ...empty(), revision: 0 });
 await store.openNotebook('a');
 const valid = f.auth.getSession, before = f.requests;
 store.savePart('notes', [{ id: 'n', text: 'pending offline' }]);
 for (const [status, phase] of [[0, 'offline'], [503, 'server'], [429, 'limited'], [400, 'auth']]) {
  f.auth.getSession = async () => ({ error: { status } });
  assert.equal(await store.flushNotebook(), false);
  assert.equal(f.requests, before);
  assert.equal(store.getSyncDetails().phase, phase);
  assert.equal(store.getSyncDetails().dirty, true);
 }
 f.auth.getSession = async () => ({ error: { name: 'AuthRetryableFetchError' } });
 await store.flushNotebook();
 assert.equal(store.getSyncDetails().phase, 'offline');
 f.auth.getSession = valid;
 await f.listeners.get('online')();
 assert.equal(f.accounts.get('a').notes[0].text, 'pending offline');
 assert.equal(store.getSyncDetails().dirty, false);
});

test('a session from another account cannot replay a rejected write', async () => {
 const f = fixture(), { store } = await f.load();
 f.accounts.set('a', { ...empty(), revision: 0 });
 await store.openNotebook('a');
 store.savePart('notes', [{ id: 'n', text: 'for a only' }]);
 const before = f.requests;
 f.failure = { status: 401, error: { code: '42501' } };
 f.auth.refreshSession = async () => {
  f.failure = null;
  return { data: { session: { user: { id: 'b' }, access_token: 'other' } } };
 };
 assert.equal(await store.flushNotebook(), false);
 assert.equal(f.requests, before + 1);
 assert.equal(store.getSyncDetails().phase, 'auth');
 assert.equal(store.getSyncDetails().dirty, true);
 assert.equal(f.accounts.get('a').notes.length, 0);
 assert.equal(store.getDraft().notes[0].text, 'for a only');
});

test('persistent 401 permits one replay and throttles refresh, while 403 never refreshes', async () => {
 const f = fixture(), { store } = await f.load();
 f.accounts.set('a', { ...empty(), revision: 0 });
 await store.openNotebook('a');
 let refreshes = 0;
 f.auth.refreshSession = async () => { refreshes++; return f.auth.getSession(); };
 f.failure = { status: 403, error: { code: '42501' } };
 await store.readCloudChanges();
 assert.equal(refreshes, 0);
 f.failure = { status: 401, error: { code: 'PGRST303' } };
 const before = f.requests;
 await store.readCloudChanges();
 assert.equal(f.requests, before + 2);
 await store.readCloudChanges();
 assert.equal(f.requests, before + 3);
 assert.equal(refreshes, 1);
 assert.equal(store.getSyncDetails().phase, 'auth');
});
