import test from 'node:test';
import assert from 'node:assert/strict';
import { itemUrl, shareTargets } from '../../src/data/shareLinks.js';

const url = itemUrl('https://subasti.vercel.app', 'item_1');
// Characters that would cut a message short if they weren't encoded.
const title = 'Sofá "2 plazas" & mesa #1 100%?';
const targets = Object.fromEntries(shareTargets({ url, title, loc: 'es' }).map((t) => [t.id, t]));
const param = (href, name) => new URLSearchParams(href.slice(href.indexOf('?') + 1)).get(name);

test('the shared address is the item page', () => {
    assert.equal(url, 'https://subasti.vercel.app/item/item_1');
});

test('every way of sharing carries the item address', () => {
    for (const t of Object.values(targets)) {
        assert.ok(decodeURIComponent(t.href).includes(url), t.id);
    }
});

test('titles with symbols arrive whole', () => {
    const full = `Mira "${title}" en Subasti: ${url}`;
    assert.equal(param(targets.whatsapp.href, 'text'), full);
    assert.equal(param(targets.sms.href, 'body'), full);
    assert.equal(param(targets.email.href, 'subject'), `${title} | Subasti`);
    assert.equal(param(targets.email.href, 'body'), `Mira "${title}" en Subasti:\n\n${url}`);
    assert.equal(param(targets.facebook.href, 'u'), url);
    assert.equal(param(targets.x.href, 'url'), url);
    assert.equal(param(targets.telegram.href, 'url'), url);
});

test('text and email open an app instead of a new tab', () => {
    assert.equal(targets.sms.web, false);
    assert.equal(targets.email.web, false);
    assert.equal(targets.whatsapp.web, true);
});
