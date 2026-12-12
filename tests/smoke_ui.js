// Playwright mobile 390px smoke: console errors 0, external requests 0
const { chromium } = require('playwright');
const path = require('path');
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let pass = 0, fail = 0;
const ck = (n, c) => { if (c) pass++; else { fail++; console.log('FAIL', n); } };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const errs = [], ext = [];
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', e => errs.push(String(e)));
  p.on('request', r => { if (!r.url().startsWith('file://') && !r.url().startsWith('data:')) ext.push(r.url()); });
  await p.goto(url);
  const txt = () => p.locator('#summary').innerText();
  ck('initial renders', (await txt()).includes('承認見込み'));
  // T01-like
  await p.fill('#self-salary', '1320000');
  ck('T01 full', (await txt()).includes('全額免除'));
  // preset parent -> deferment
  await p.click('[data-preset=parent]');
  ck('parent deferment', (await txt()).includes('納付猶予'));
  ck('head fieldset visible', await p.locator('#fs-head').isVisible());
  ck('head wall warning', (await p.locator('#warnings').innerText()).includes('世帯主'));
  // preset single-parent
  await p.click('[data-preset=single-parent]');
  ck('special full', (await txt()).includes('全額免除'));
  // half
  await p.click('[data-preset=single]');
  await p.fill('#self-income', '1750000'); await p.fill('#self-dep', '1'); await p.fill('#self-depDed', '330000'); await p.fill('#self-soc', '200000');
  ck('half', (await txt()).includes('半額免除'));
  ck('half premium 8,960', (await txt()).includes('8,960円'));
  ck('table 7 rows', (await p.locator('#cmp tbody tr').count()) === 7);
  // unemployed
  await p.click('[data-preset=unemp]');
  ck('unemployed full', (await txt()).includes('全額免除'));
  // tax year toggle
  await p.click('[data-preset=single]');
  await p.selectOption('#taxYear', 'R8'); await p.fill('#self-salary', '1410000');
  ck('R8 full', (await txt()).includes('全額免除'));
  // persistence
  await p.reload();
  ck('persist tax year', (await p.inputValue('#taxYear')) === 'R8');
  ck('persist salary', (await p.inputValue('#self-salary')) === '1410000');
  // reset
  await p.click('#reset');
  ck('reset', (await p.inputValue('#age')) === '28' && (await p.inputValue('#self-salary')) === '');
  // layout: no horizontal overflow on page
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ck('no h-overflow', ov <= 0);
  // no A8 links
  const html = await p.content();
  ck('no a8', !/a8\.net|a8mat/.test(html));
  ck('console errors 0', errs.length === 0);
  ck('external requests 0', ext.length === 0);
  if (errs.length) console.log(errs); if (ext.length) console.log(ext);
  console.log(`PASS=${pass} FAIL=${fail} console_errors=${errs.length} external_requests=${ext.length}`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
