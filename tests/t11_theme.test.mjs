/* 皮肤系统：4 套主题 + 本机记忆 + 默认薄荷奶青 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIndex } from './lib.mjs';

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
