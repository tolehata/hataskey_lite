/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, test } from 'vitest';
import { focusTrap, isOutsideActiveFocusTrap } from './focus-trap.js';

const cleanup: Array<() => void> = [];
afterEach(() => { cleanup.splice(0).reverse().forEach(fn => fn()); });

function nestedDialogs() {
	const host = window.document.createElement('div');
	host.innerHTML = '<main><button>page</button></main><section style="z-index:100"><div><button>editor</button></div><section style="z-index:200"><button>prompt</button></section></section>';
	window.document.body.append(host);
	const page = host.querySelector('main')!;
	const outer = host.querySelector('section')!;
	const editor = outer.querySelector('div')!;
	const inner = outer.querySelector('section')!;
	const parentTrap = focusTrap(outer), childTrap = focusTrap(inner);
	cleanup.push(() => { childTrap.release(); parentTrap.release(); host.remove(); });
	return { page, outer, editor, inner, parentTrap, childTrap };
}

test('releasing a nested prompt restores its parent while keeping the page blocked', () => {
	const view = nestedDialogs();
	expect(view.editor.inert).toBe(true);
	view.childTrap.release();
	expect(view.editor.inert).toBe(false);
	expect(view.outer.inert).toBe(false);
	expect(view.page.inert).toBe(true);
	expect(isOutsideActiveFocusTrap(view.editor)).toBe(false);
	expect(isOutsideActiveFocusTrap(view.page)).toBe(true);
	view.parentTrap.release();
	expect(view.page.inert).toBe(false);
});

test('closing a parent before its nested prompt still releases the page after both close', () => {
	const view = nestedDialogs();
	view.parentTrap.release();
	expect(view.page.inert).toBe(true);
	view.childTrap.release();
	expect(view.page.inert).toBe(false);
	expect(isOutsideActiveFocusTrap(view.page)).toBe(false);
});

test('releasing a nested prompt does not unlock a lower dialog behind a separate modal', () => {
	const view = nestedDialogs();
	const sibling = window.document.createElement('section');
	sibling.style.zIndex = '300';
	view.outer.parentElement!.append(sibling);
	const siblingTrap = focusTrap(sibling);
	cleanup.push(() => siblingTrap.release());
	view.childTrap.release();
	expect(view.outer.inert).toBe(true);
	expect(view.page.inert).toBe(true);
	siblingTrap.release();
	expect(view.outer.inert).toBe(false);
	expect(view.editor.inert).toBe(false);
	expect(view.page.inert).toBe(true);
});
