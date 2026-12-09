import test from 'node:test';
import assert from 'node:assert/strict';

import { isChineseLocale } from '../src/locale';

test('Chinese locales are recognised', () => {
	for (const value of ['zh', 'zh-CN', 'zh-cn', 'zh_CN', 'zh-TW', ' zh ']) {
		assert.equal(isChineseLocale(value), true, value);
	}
});

test('other locales are not', () => {
	for (const value of ['en', 'en-GB', 'ja', 'de', '', null, undefined]) {
		assert.equal(isChineseLocale(value), false, String(value));
	}
});
