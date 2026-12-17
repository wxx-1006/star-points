/* 皮肤系统：1 套淡色（薄荷奶青）+ 2 套多巴胺色系（橘子汽水 / 莓果气泡）+ 本机记忆 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadIndex, INDEX_PATH } from './lib.mjs';

test('默认皮肤为薄荷奶青，共 3 套（1 淡色 + 2 多巴胺）并写入本机记忆', async () => {
  const w = await loadIndex();
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'mint', '默认薄荷奶青');
  assert.equal(w.THEMES.length, 3);
  assert.deepEqual(Array.from(w.THEMES, (t) => t.id).join(','), 'mint,soda,berry', '淡色仅保留薄荷，另两套为多巴胺');
  w.openThemeSheet();
  const box = w.document.getElementById('themeList');
  assert.ok(box.innerHTML.includes('薄荷奶青') && box.innerHTML.includes('橘子汽水') && box.innerHTML.includes('莓果气泡'));
  assert.ok(w.document.getElementById('mTheme').classList.contains('show'));
  w.pickTheme('soda');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'soda');
  assert.equal(w.localStorage.getItem('sp_theme'), 'soda');
  const meta = w.document.querySelector('meta[name="theme-color"]');
  assert.equal(meta.getAttribute('content'), '#FFE9A8', '状态栏颜色跟随皮肤');
  w.pickTheme('berry');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'berry');
  assert.equal(w.document.querySelector('meta[name="theme-color"]').getAttribute('content'), '#FFD6EA');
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

test('皮肤面板渲染 3 张预览卡与选中标记', async () => {
  const w = await loadIndex();
  w.openThemeSheet();
  const box = w.document.getElementById('themeList');
  assert.ok(box.querySelectorAll('.th-card').length === 3, '3 张皮肤预览卡');
  assert.ok(box.innerHTML.includes('th-prev') && box.innerHTML.includes('th-prev-card'), '预览缩略图');
  assert.ok(box.querySelector('.th-card.on'), '当前皮肤高亮');
  w.pickTheme('soda');
  assert.ok(box.querySelector('.th-card.on').getAttribute('onclick').includes('soda'));
});
