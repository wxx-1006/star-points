/* 皮肤系统：1 套淡色（薄荷奶青）+ 2 套多巴胺色系（橘子汽水 / 莓果气泡）+ 1 套高对比暗色（暗夜极光）+ 本机记忆 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadIndex, INDEX_PATH } from './lib.mjs';

test('默认皮肤为薄荷奶青，共 4 套（1 淡色 + 2 多巴胺 + 1 高对比暗色）并写入本机记忆', async () => {
  const w = await loadIndex();
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'mint', '默认薄荷奶青');
  assert.equal(w.THEMES.length, 4);
  assert.deepEqual(Array.from(w.THEMES, (t) => t.id).join(','), 'mint,soda,berry,night', '淡色仅保留薄荷，另两套为多巴胺，再一套高对比暗色');
  w.openThemeSheet();
  const box = w.document.getElementById('themeList');
  assert.ok(box.innerHTML.includes('薄荷奶青') && box.innerHTML.includes('橘子汽水') && box.innerHTML.includes('莓果气泡') && box.innerHTML.includes('暗夜极光'));
  assert.ok(w.document.getElementById('mTheme').classList.contains('show'));
  w.pickTheme('soda');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'soda');
  assert.equal(w.localStorage.getItem('sp_theme'), 'soda');
  const meta = w.document.querySelector('meta[name="theme-color"]');
  assert.equal(meta.getAttribute('content'), '#FFE9A8', '状态栏颜色跟随皮肤');
  w.pickTheme('berry');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'berry');
  assert.equal(w.document.querySelector('meta[name="theme-color"]').getAttribute('content'), '#FFD6EA');
  w.pickTheme('night');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'night');
  assert.equal(w.document.querySelector('meta[name="theme-color"]').getAttribute('content'), '#0E1117', '暗色主题状态栏同步变暗');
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

test('暗夜极光为高对比暗色主题：暗底亮字、主色实底用深字、样式表具备对应规则', async () => {
  const w = await loadIndex();
  w.pickTheme('night');
  assert.equal(w.curTheme(), 'night');
  const css = readFileSync(INDEX_PATH.replace('index.html', 'style.css'), 'utf8');
  const block = css.slice(css.indexOf('html[data-theme="night"]{'), css.indexOf('html[data-theme="night"] body'));
  assert.ok(block.includes('--bg:#0E1117') && block.includes('--ink:#F2F5FA'), '暗底亮字');
  assert.ok(block.includes('--on-primary:#16130A'), '主色实底上用深色文字保证对比');
  assert.ok(css.includes('.cta{') && /\.cta\{[^}]*color:var\(--on-primary\)/.test(css), '主按钮文字使用 --on-primary（暗色下可读）');
  assert.ok(css.includes('html[data-theme="night"] body{background:linear-gradient'), '暗色页面背景');
  /* 首页预置脚本也放行 night，刷新后不丢皮肤 */
  const html = readFileSync(INDEX_PATH, 'utf8');
  assert.ok(html.includes("'night':1"), '首屏脚本放行 night');
});
