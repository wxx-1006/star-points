/* 皮肤系统：4 套偏男生冷调/活力主题（松石青 / 橘子汽水 / 深海蓝 / 超能撞色）+ 本机记忆 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadIndex, INDEX_PATH } from './lib.mjs';

test('默认皮肤为松石青，共 4 套（冷色三套 + 撞色一套）并写入本机记忆', async () => {
  const w = await loadIndex();
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'mint', '默认松石青');
  assert.equal(w.THEMES.length, 4);
  assert.deepEqual(Array.from(w.THEMES, (t) => t.id).join(','), 'mint,soda,ocean,candy', '松石青/橘子汽水/深海蓝/超能撞色');
  w.openThemeSheet();
  const box = w.document.getElementById('themeList');
  assert.ok(box.innerHTML.includes('松石青') && box.innerHTML.includes('橘子汽水') && box.innerHTML.includes('深海蓝') && box.innerHTML.includes('超能撞色'));
  assert.ok(w.document.getElementById('mTheme').classList.contains('show'));
  w.pickTheme('soda');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'soda');
  assert.equal(w.localStorage.getItem('sp_theme'), 'soda');
  const meta = w.document.querySelector('meta[name="theme-color"]');
  assert.equal(meta.getAttribute('content'), '#FFE08A', '状态栏颜色跟随皮肤');
  w.pickTheme('ocean');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'ocean');
  assert.equal(w.document.querySelector('meta[name="theme-color"]').getAttribute('content'), '#B9D9FF');
  w.pickTheme('candy');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'candy');
  assert.equal(w.document.querySelector('meta[name="theme-color"]').getAttribute('content'), '#8FE0FF', '状态栏颜色跟随皮肤');
  w.pickTheme('not-exist');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'mint', '非法值回退默认');
});

test('已下线的旧皮肤（lavender/peach/cream/berry）自动回退默认松石青', async () => {
  const w = await loadIndex();
  for (const old of ['lavender', 'peach', 'cream', 'berry']) {
    w.applyTheme(old, false);
    assert.equal(w.document.documentElement.getAttribute('data-theme'), 'mint', old + ' 应回退 mint');
  }
});

test('重新加载后沿用本机保存的皮肤', async () => {
  const w = await loadIndex();
  w.localStorage.setItem('sp_theme', 'ocean');
  w.applyTheme(w.localStorage.getItem('sp_theme'), false);
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'ocean');
});

test('样式表带版本号（破 Pages 缓存，否则换肤选择器不生效）', async () => {
  const html = readFileSync(INDEX_PATH, 'utf8');
  assert.match(html, /<link rel="stylesheet" href="style\.css\?v=\d+\.\d+\.\d+">/, 'style.css 必须带 ?v= 版本号');
  assert.match(html, /id="themeBtn"[^>]*>\s*<svg/, '皮肤入口应为图标按钮');
  assert.ok(html.includes('th-head') && html.includes('选择皮肤'));
});

test('皮肤面板渲染 4 张预览卡与选中标记', async () => {
  const w = await loadIndex();
  w.openThemeSheet();
  const box = w.document.getElementById('themeList');
  assert.ok(box.querySelectorAll('.th-card').length === 4, '4 张皮肤预览卡');
  assert.ok(box.innerHTML.includes('th-prev') && box.innerHTML.includes('th-prev-card'), '预览缩略图');
  assert.ok(box.querySelector('.th-card.on'), '当前皮肤高亮');
  w.pickTheme('soda');
  assert.ok(box.querySelector('.th-card.on').getAttribute('onclick').includes('soda'));
});

test('整体配色偏男生：四套主题均无粉紫，主色为青/橙/蓝/蓝橙撞色', async () => {
  const w = await loadIndex();
  const css = readFileSync(INDEX_PATH.replace('index.html', 'style.css'), 'utf8');
  assert.equal(w.THEMES.map((t) => t.id).join(','), 'mint,soda,ocean,candy');
  assert.ok(!w.THEMES.some((t) => /粉|紫|莓|桃|彩虹糖/.test(t.name + t.desc)), '主题名称与描述不含粉嫩词');
  const pink = /#FF4D8D|#FF3D8B|#E86B86|#FFD6EA|#FFF0F7|#FFB8DD|#FF3D73/;
  assert.ok(!pink.test(css), '样式表已清除粉紫/玫红配色');
  /* 四套主题的主色 */
  const primaries = { mint: '#0E8F7A', soda: '#FF6A1A', ocean: '#1F6BFF', candy: '#1E6BFF' };
  for (const [id, hex] of Object.entries(primaries)) {
    const block = css.slice(css.indexOf('html[data-theme="' + id + '"]{'), css.indexOf('html[data-theme="' + id + '"] body'));
    assert.ok(block.includes('--primary:' + hex), id + ' 主色应为 ' + hex);
  }
  /* 超能撞色：蓝/青/绿/黄/橙多色同屏，按钮蓝→青、次按钮黄→橙、积分卡蓝青绿 */
  const candy = css.slice(css.indexOf('html[data-theme="candy"]{'), css.indexOf('html[data-theme="candy"] .header'));
  assert.ok(candy.includes('--blue:#00A8E8') && candy.includes('--green:#18C97A') && candy.includes('--yellow:#FFD93D') && candy.includes('--red:#FF4D4D'), '多色撞色齐全');
  assert.ok(css.includes('html[data-theme="candy"] .cta{background:linear-gradient(135deg,#1E6BFF 0%,#00B8D9 100%)'), '主按钮蓝→青');
  assert.ok(css.includes('html[data-theme="candy"] .pc{background:linear-gradient(135deg,#1E6BFF'), '总积分卡蓝→青→绿');
  const html = readFileSync(INDEX_PATH, 'utf8');
  assert.ok(html.includes("'ocean':1") && html.includes("'candy':1") && !html.includes("'berry':1"), '首屏脚本同步');
});
