const assert = require('node:assert/strict');
module.exports = async (browser, origin, { seed, cacheKey }) => {
 const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ru-RU', serviceWorkers: 'block' });
 await context.route('**/*.supabase.co/**', route => route.abort());
 await context.addInitScript(seed => { for (const [key, value] of seed) localStorage.setItem(key, value); }, seed);
 const page = await context.newPage();
 try {
  await page.goto(origin); await page.locator('#todo-app:not([hidden])').waitFor();
  await page.addScriptTag({ url: origin + '/__audit-axe.js' });
  for (const width of [320, 390, 768, 1023, 1024, 1280]) {
   await page.setViewportSize({width, height: 768});
   const layout = await page.evaluate(() => {
    const nav = document.querySelector('.mn-nav').getBoundingClientRect();
    const add = document.querySelector('.mn-add').getBoundingClientRect();
    const main = document.querySelector('.mn-main').getBoundingClientRect();
    return {overflow: document.documentElement.scrollWidth > innerWidth, visible: add.width >= 44 && add.height >= 44,
     centered: Math.abs(add.left + add.width / 2 - innerWidth / 2) <= 1 && nav.bottom === innerHeight,
     sidebar: nav.right <= main.left && nav.left === 0 && nav.width < innerWidth / 2};
   });
   assert.equal(layout.overflow, false, 'no overflow at ' + width);
   assert.ok(layout.visible && (width < 1024 ? layout.centered : layout.sidebar), 'navigation at ' + width);
  }
  await page.setViewportSize({width: 390, height: 844});
  await page.locator('[data-search-toggle]').click();
  await page.locator('#mn-search').fill('Проверить');
  await page.locator('#mn-search').evaluate(el => el.setSelectionRange(3, 3));
  await page.setViewportSize({width: 390, height: 430});
  assert.equal(await page.locator('#mn-search').evaluate(el => document.activeElement === el && el.selectionStart === 3), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#mn-search').isVisible(), false);
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  assert.equal(await page.locator('[data-search-toggle]').evaluate(el => document.activeElement === el), true);
  await page.setViewportSize({width: 390, height: 844});
  await page.locator('[data-view="all"]').click();
  await page.locator('[data-list-toggle]').click();
  const due = page.locator('[data-due-filter]');
  const sort = page.locator('[data-list-sort]');
  if (await page.evaluate(() => CSS.supports('(appearance: base-select) and selector(select::picker(select))'))) {
   await due.focus();
   await page.keyboard.press('Space');
   assert.equal(await due.evaluate(el => el.matches(':open') && getComputedStyle(el).appearance === 'base-select'), true);
   assert.ok(await due.locator('option:checked').evaluate(el => el.getBoundingClientRect().height >= 44));
   await page.keyboard.press('ArrowDown');
   await page.keyboard.press('Escape');
   assert.equal(await due.inputValue(), 'all');
   assert.equal(await due.evaluate(el => document.activeElement === el && !el.matches(':open')), true);
   await sort.click();
   await page.keyboard.press('ArrowDown');
   await page.keyboard.press('Enter');
   assert.equal(await sort.inputValue(), 'newest');
   await sort.selectOption('oldest');
  }
  await page.locator('[data-list-toggle]').click();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.locator('.mn-add').click();
  assert.equal(await page.evaluate(() => window.scrollY === 0 && !document.activeElement.matches('textarea, input')), true, 'opening a phone editor does not summon the keyboard');
  assert.equal(await page.locator('[data-save]').isVisible(), false);
  await page.fill('#mn-text', 'Проверка');
  const heading = await page.locator('.mn-main h1').boundingBox();
  const toolbar = await page.locator('.mn-editor-header').boundingBox();
  assert.ok(heading.y >= toolbar.y + toolbar.height, 'editor title below toolbar');
  assert.ok(await page.locator('#mn-text').evaluate(el => getComputedStyle(el).fontSize === '16px' && getComputedStyle(el).fontWeight === '400'));
  const help = page.locator('.mn-language-examples');
  const screen = await context.newCDPSession(page);
  await screen.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 36, bottom: 24 } });
  assert.ok((await page.locator('[data-back]').boundingBox()).y >= 36, 'back avoids the status bar');
  await help.locator('summary').click();
  assert.deepEqual(await help.locator('li').allTextContents(), ['в пятницу в 18:00', 'через 2 часа']);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  assert.ok((await page.locator('[data-save]').boundingBox()).y >= 36, 'sticky save avoids the status bar after scrolling');
  await screen.send('Emulation.setSafeAreaInsetsOverride', { insets: {} });
  await screen.detach();
  await help.locator('summary').click();
  if (await page.evaluate(() => CSS.supports('field-sizing: content'))) {
   await page.locator('#mn-text').fill('Длинный текст записи. '.repeat(150));
   await page.locator('#mn-text').blur();
   await page.evaluate(() => window.scrollTo(0, 800));
   await page.mouse.click(144, 350);
   await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
   assert.ok(await page.evaluate(() => document.activeElement.id === 'mn-text' && window.scrollY >= 790), 'clicking halfway through a long entry does not jump to its first line');
  }
  assert.equal(await page.locator('#mn-editor-schedule-body').isVisible(), false);
  assert.ok(await page.locator('#mn-text').evaluate(el => el.getBoundingClientRect().height >= 140), 'phone writing area keeps its original height');
  await page.locator('#mn-text').fill('Текст останется после смены размера');
  await page.locator('#mn-text').evaluate(el => { window.layoutField = el; el.focus(); el.setSelectionRange(4, 4); });
  await page.setViewportSize({ width: 390, height: 430 });
  assert.equal(await page.evaluate(() => document.activeElement === window.layoutField && window.layoutField.selectionStart === 4), true, 'keyboard resize preserves the focused field and caret');
  await page.locator('[data-editor-schedule]').click();
  await page.locator('[name="date"]').fill('2099-01-02');
  await page.locator('[name="reminderMode"]').selectOption('custom');
  await page.locator('[data-editor-schedule]').click();
  await page.locator('[data-save]').click();
  assert.equal(await page.locator('#mn-editor-schedule-body').isVisible(), true, 'incomplete reminder reopens the collapsed section');
  assert.ok(await page.locator('[name="reminderMode"]').evaluate(el => document.activeElement === el));
  await page.locator('[name="reminderDate"]').fill('2099-01-01');
  await page.locator('[data-clock="reminderTime"] [data-clock-open]').click();
  await page.locator('.mn-time-dialog [data-clock-part="hour"]').selectOption('17');
  await page.locator('.mn-time-dialog [data-clock-part="minute"]').selectOption('30');
  await page.locator('.mn-time-dialog .mn-primary').click();
  await page.locator('[data-editor-schedule]').click();
  assert.equal(await page.locator('#mn-editor-schedule-body').isVisible(), false);
  await page.locator('[data-save]').click();
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).state.todos.home.find(e => e.name === 'Текст останется после смены размера'), cacheKey);
  assert.equal(saved.date, '2099-01-02'); assert.equal(saved.reminder.mode, 'custom'); assert.equal(saved.reminder.time, '17:30');
  await page.locator('[data-view="all"]').click(); await page.locator(`[data-open="${saved.id}"]`).click();
  assert.equal(await page.locator('#mn-editor-schedule-body').isVisible(), true, 'an existing schedule is open by default');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator('[data-editor-width]').waitFor({ state: 'visible' });
  assert.equal(await page.locator('[data-editor-schedule]').isVisible(), false);
  assert.equal(await page.locator('[data-editor-width]').isVisible(), true);
  assert.ok(await page.evaluate(() => document.querySelector('.mn-editor-options').getBoundingClientRect().left > document.querySelector('.mn-editor-writing').getBoundingClientRect().right), 'desktop options sit beside writing');
  await page.locator('#mn-text').evaluate(el => { window.layoutField = el; });
  await page.locator('[data-editor-width]').click();
  assert.equal(await page.evaluate(() => document.querySelector('#mn-text') === window.layoutField), true);
  assert.ok(await page.evaluate(() => document.querySelector('.mn-editor-options').getBoundingClientRect().top > document.querySelector('.mn-editor-writing').getBoundingClientRect().bottom), 'expanding text moves options below without removing them');
  await page.locator('[data-editor-width]').click();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.locator('[data-editor-width]').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#mn-text').inputValue(), saved.name);
  assert.equal(await page.locator('[name="reminderTime"]').inputValue(), '17:30');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator('[data-back]').click(); await page.locator('[data-view="settings"]').click();
  assert.equal(await page.locator('.mn-settings-group').count(), 3);
  assert.equal(await page.locator('.mn-setting:not(.mn-settings-group .mn-setting) [data-sync-open]').isVisible(), true, 'saving stays outside collapsed groups');
  await page.locator('[data-settings-group="preferences"] > summary').click();
  await page.locator('[data-time-format]').focus();
  await page.locator('[data-time-format]').selectOption('12');
  assert.ok(await page.locator('[data-time-format]').evaluate(el => document.activeElement === el));
  assert.equal(await page.locator('[data-settings-group="preferences"]').getAttribute('open'), '', 'changing format retains the open group');
  await page.locator('[data-language]').selectOption('en');
  assert.equal(await page.locator('[data-settings-group="preferences"]').getAttribute('open'), '');
  assert.match(await page.locator('[data-settings-group="preferences"] > summary').innerText(), /Preferences/);
  await page.locator('[data-settings-group="notifications"] > summary').click();
  const before = await page.locator('[data-toggle-reminders]').innerText();
  await page.locator('[data-toggle-reminders]').click();
  assert.equal(await page.locator('[data-settings-group="notifications"]').getAttribute('open'), '');
  assert.notEqual(await page.locator('[data-toggle-reminders]').innerText(), before);
  const violations = await page.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })));
  assert.deepEqual(violations, [], 'grouped settings remain accessible');
  await page.locator('.mn-add').click();
  assert.equal(await page.locator('[data-back]').innerText(), 'Back');
  assert.deepEqual(await help.locator('li').allTextContents(), ['Friday at 6 pm', 'in 2 hours']);
  await page.locator('[data-back]').click();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('[data-view="all"]').click();
  await page.locator('[data-selection-toggle]').focus();
  for (const next of ['[data-filter="all"]', '[data-filter="task"]', '[data-filter="note"]', '[data-filter="reminder"]', '[data-list-toggle]']) {
   await page.keyboard.press('Tab');
   assert.equal(await page.locator(next).evaluate(el => el === document.activeElement), true, next);
  }
  await page.keyboard.press('Tab');
  const first = page.locator('[data-open]').first();
  await page.waitForFunction(() => {
   const card = document.querySelector('[data-open]');
   return document.activeElement === card &&
    card.getBoundingClientRect().bottom + 6 <= document.querySelector('.mn-nav').getBoundingClientRect().top;
  }, null, { timeout: 3000 });
  assert.ok(await first.evaluate(el => el.getBoundingClientRect().top >= 0));
  await page.keyboard.press('Enter');
  assert.ok(await page.locator('[data-back]').evaluate(el => el === document.activeElement));
  await page.keyboard.press('Enter');
  assert.ok(await first.evaluate(el => el === document.activeElement), 'return focus to the opened entry');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.locator('[data-view="settings"]').click();
  assert.equal(await page.evaluate(() => window.scrollY), 0, 'a new section starts at its heading');
 } finally { await context.close(); }
 console.log('Responsive editor: original phone text area, keyboard caret, hidden-field save, reopened reminder, two columns/full-width, resize and persistent settings groups passed');
};
