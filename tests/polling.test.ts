import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { pollWhileVisible } from '../src/components/polling';

/** A stand-in for `document` whose visibility the test controls. */
function fakePage(hidden = false) {
  const target = new EventTarget();
  const page = {
    hidden,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    setHidden(value: boolean) { page.hidden = value; target.dispatchEvent(new Event('visibilitychange')); },
  };
  return page;
}

test('polls on the interval while visible, not at all while hidden, and catches up on return', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const page = fakePage();
  const task = mock.fn();
  const stop = pollWhileVisible(task, 1000, page as unknown as Document);

  t.mock.timers.tick(3000);
  assert.equal(task.mock.callCount(), 3);

  page.setHidden(true);
  t.mock.timers.tick(10_000);
  assert.equal(task.mock.callCount(), 3, 'a hidden tab makes no requests');

  page.setHidden(false);
  assert.equal(task.mock.callCount(), 4, 'refreshes at once when the tab is shown again');
  t.mock.timers.tick(1000);
  assert.equal(task.mock.callCount(), 5);

  stop();
  t.mock.timers.tick(5000);
  page.setHidden(true);
  page.setHidden(false);
  assert.equal(task.mock.callCount(), 5, 'nothing runs after stopping, even on visibility changes');
});

test('a page that starts hidden waits until it is shown', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const page = fakePage(true);
  const task = mock.fn();
  const stop = pollWhileVisible(task, 1000, page as unknown as Document);
  t.mock.timers.tick(5000);
  assert.equal(task.mock.callCount(), 0);
  page.setHidden(false);
  t.mock.timers.tick(1000);
  assert.equal(task.mock.callCount(), 2);
  stop();
});
