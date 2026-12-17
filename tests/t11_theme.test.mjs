/* 皮肤系统：4 套主题 + 本机记忆 + 默认薄荷奶青 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadIndex, INDEX_PATH } from './lib.mjs';

test('默认皮肤为薄荷奶青，可选 4 套并写入本机记忆', async () => {
  const w = await loadIndex();
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'mint', '默认薄荷奶青');
  assert.equal(w.THEMES.length, 4);
  w.openThemeSheet();
  const box = w.document.getElementById('themeList');
  assert.ok(box.innerHTML.includes('薄荷奶青') && box.innerHTML.includes('雾紫星光') && box.innerHTML.includes('蜜桃奶芙') && box.innerHTML.includes('暖阳积木'));
  assert.ok(w.document.getElementById('mTheme').classList.contains('show'));
  w.pickTheme('lavender');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'lavender');
  assert.equal(w.localStorage.getItem('sp_theme'), 'lavender');
  const meta = w.document.querySelector('meta[name="theme-color"]');
  assert.equal(meta.getAttribute('content'), '#EEEAFB', '状态栏颜色跟随皮肤');
  w.pickTheme('not-exist');
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'mint', '非法值回退默认');
});

test('重新加载后沿用本机保存的皮肤', async () => {
  const w = await loadIndex();
  w.localStorage.setItem('sp_theme', 'peach');
  /* 重新按持久化的偏好应用（等价于下次打开页面） */
  w.applyTheme(w.localStorage.getItem('sp_theme'), false);
  assert.equal(w.document.documentElement.getAttribute('data-theme'), 'peach');
});

test('样式表带版本号（破 Pages 缓存，否则换肤选择器不生效）', async () => {
  const html = readFileSync(INDEX_PATH, 'utf8');
  assert.match(html, /<link rel="stylesheet" href="style\.css\?v=\d+\.\d+\.\d+">/, 'style.css 必须带 ?v= 版本号');
  /* 皮肤按钮为图标按钮，弹窗为预览卡结构 */
  assert.match(html, /id="themeBtn"[^>]*>\s*<svg/, '皮肤入口应为图标按钮');
  assert.ok(html.includes('th-head') && html.includes('选择皮肤'));
});

test('皮肤面板渲染预览卡与选中标记', async () => {
  const w = await loadIndex();
  w.openThemeSheet();
  const box = w.document.getElementById('themeList');
  assert.ok(box.querySelectorAll('.th-card').length === 4, '4 张皮肤预览卡');
  assert.ok(box.innerHTML.includes('th-prev') && box.innerHTML.includes('th-prev-card'), '预览缩略图');
  assert.ok(box.querySelector('.th-card.on'), '当前皮肤高亮');
  w.pickTheme('lavender');
  assert.ok(box.querySelector('.th-card.on').getAttribute('onclick').includes('lavender'));
});
