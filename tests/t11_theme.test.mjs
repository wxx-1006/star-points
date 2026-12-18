/* 皮肤系统：1 套淡色（薄荷奶青）+ 3 套多巴胺色系（橘子汽水 / 莓果气泡 / 彩虹糖）+ 本机记忆 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadIndex, INDEX_PATH } from './lib.mjs';

test('默认皮肤为薄荷奶青，共 4 套（1 淡色 + 3 多巴胺）并写入本机记忆', async () => {
  const w = await loadIndex();
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'mint', '默认薄荷奶青');
  assert.equal(w.THEMES.length, 4);
  assert.deepEqual(Array.from(w.THEMES, (t) => t.id).join(','), 'mint,soda,berry,candy', '淡色仅保留薄荷，另三套为多巴胺');
  w.openThemeSheet();
  const box = w.document.getElementById('themeList');
  assert.ok(box.innerHTML.includes('薄荷奶青') && box.innerHTML.includes('橘子汽水') && box.innerHTML.includes('莓果气泡') && box.innerHTML.includes('彩虹糖'));
  assert.ok(w.document.getElementById('mTheme').classList.contains('show'));
  w.pickTheme('soda');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'soda');
  assert.equal(w.localStorage.getItem('sp_theme'), 'soda');
  const meta = w.document.querySelector('meta[name="theme-color"]');
  assert.equal(meta.getAttribute('content'), '#FFE9A8', '状态栏颜色跟随皮肤');
  w.pickTheme('berry');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'berry');
  assert.equal(w.document.querySelector('meta[name="theme-color"]').getAttribute('content'), '#FFD6EA');
  w.pickTheme('candy');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'candy');
  assert.equal(w.document.querySelector('meta[name="theme-color"]').getAttribute('content'), '#FFE66E', '状态栏颜色跟随皮肤');
  w.pickTheme('not-exist');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'mint', '非法值回退默认');
});

test('已下线的旧淡色皮肤（lavender/peach/cream）自动回退默认薄荷奶青', async () => {
  const w = await loadIndex();
  for (const old of ['lavender', 'peach', 'cream']) {
    w.applyTheme(old, false);
    assert.equal(w.document.documentElement.getAttribute('data-theme'), 'mint', old + ' 应回退 mint');
  }
});

test('重新加载后沿用本机保存的皮肤', async () => {
  const w = await loadIndex();
  w.localStorage.setItem('sp_theme', 'berry');
  w.applyTheme(w.localStorage.getItem('sp_theme'), false);
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'berry');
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

test('彩虹糖为多色多巴胺主题：玫红/明黄/亮蓝/薄荷绿齐上，底色四色渐变，样式表具备对应规则', async () => {
  const w = await loadIndex();
  w.pickTheme('candy');
  assert.equal(w.curTheme(), 'candy');
  const css = readFileSync(INDEX_PATH.replace('index.html', 'style.css'), 'utf8');
  const block = css.slice(css.indexOf('html[data-theme="candy"]{'), css.indexOf('html[data-theme="candy"] body'));
  assert.ok(block.includes('--primary:#FF3D8B') && block.includes('--yellow:#FFD93D'), '玫红主色 + 柠檬黄');
  assert.ok(block.includes('--blue:#39B6FF') && block.includes('--green:#22D6A5'), '亮蓝 + 薄荷绿同时在场');
  assert.ok(block.includes('--red:#FF4D5E'), '亮红语义色');
  const bg = css.slice(css.indexOf('html[data-theme="candy"] body'), css.indexOf('html[data-theme="candy"] body') + 120);
  assert.ok((bg.match(/#/g) || []).length >= 4, '页面背景为黄→粉→紫→青四色渐变');
  assert.ok(css.includes('html[data-theme="candy"] .cta{background:linear-gradient'), '主按钮玫红→橙渐变');
  assert.ok(css.includes('html[data-theme="candy"] .pc{background:linear-gradient'), '总积分卡玫红→橙→柠檬黄渐变');
  const core = readFileSync(INDEX_PATH.replace('index.html', 'core.js'), 'utf8');
  assert.ok(core.includes('pv.mid'), '皮肤预览支持三段渐变（多色色带）');
  const html = readFileSync(INDEX_PATH, 'utf8');
  assert.ok(html.includes("'candy':1"), '首屏脚本放行 candy');
  assert.ok(!html.includes("'blueberry':1"), '旧蓝莓偏好回退默认');
});
