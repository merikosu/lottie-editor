/**
 * Path edit mode (Enter on a shape, like Figma's vector edit mode) on the built-in "bounce"
 * sample: points are dragged on the canvas, an ellipse becomes a path only once a point moves,
 * and keying the path animates the shape (edits at another frame add a keyframe there). While
 * the mode is on, the timeline shows the edited paths' Path rows, keyed there too.
 */
import type { Locator, Page } from '@playwright/test'
import { expect, pressShortcut, test, type Editor } from './support/app.ts'

/** A point of path edit mode: `target:index` (the Ball's outline is path 0). */
function point(page: Page, key: string): Locator {
  return page.getByTestId('viewport-edited').locator(`svg circle[data-point="${key}"]`)
}

async function center(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('The point is not on screen')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 })
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 })
  await page.mouse.up()
}

/** The timeline row of a Path property (`item` is the shape item path inside the layer). */
function pathRow(editor: Editor, item: string): Locator {
  return editor.timeline.locator(`[data-ctx="property"][data-row$="#${item}/ks"]`)
}

async function enterPathEdit(page: Page, editor: Editor): Promise<void> {
  await editor.rendered(['layers', 0]).click()
  await expect(editor.layer('Ball')).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('path-edit-chip')).toBeVisible()
}

test.beforeEach(async ({ editor }) => {
  await editor.openSample('bounce')
})

test('Enter shows the points of the selected shape; dragging one is one undo step', async ({
  page,
  editor,
}) => {
  await enterPathEdit(page, editor)
  // The ball and its highlight: 4 points each (ellipses are shown as the paths they draw).
  await expect(page.getByTestId('viewport-edited').locator('svg circle[data-point]')).toHaveCount(8)
  // Entering changes nothing.
  await expect(editor.undoButton).toHaveAccessibleName('Nothing to undo')

  const top = point(page, '0:0')
  const start = await center(top)
  await drag(page, start, 0, 40)
  await expect(editor.undoButton).toHaveAccessibleName('Undo Move path points')
  await expect.poll(async () => (await center(top)).y - start.y).toBeGreaterThan(30)
  await expect(top).toHaveAttribute('class', /fill-accent/)

  await pressShortcut(page, 'mod+z')
  await expect(editor.undoButton).toHaveAccessibleName('Nothing to undo')
  await expect.poll(async () => Math.abs((await center(top)).y - start.y)).toBeLessThan(1)

  // Esc leaves the mode; the layer stays selected.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('path-edit-chip')).toBeHidden()
  await expect(editor.layer('Ball')).toHaveAttribute('aria-selected', 'true')
})

test('keying the path animates the shape: an edit at another frame adds a keyframe', async ({
  page,
  editor,
}) => {
  await enterPathEdit(page, editor)
  const key = page.getByTestId('path-key-button')
  await expect(key).toHaveAttribute('data-status', 'static')
  await expect(key).toHaveText('Add keyframe')
  await key.click()
  await expect(key).toHaveAttribute('data-status', 'key')
  await expect(key).toHaveText('Remove keyframe')
  await expect(editor.undoButton).toHaveAccessibleName('Undo Animate property')

  await editor.currentFrame.fill('20')
  await editor.currentFrame.press('Enter')
  await expect(key).toHaveAttribute('data-status', 'animated')
  const top = point(page, '0:0')
  const at20 = await center(top)
  await drag(page, at20, 0, 40)
  await expect(editor.undoButton).toHaveAccessibleName('Undo Move path points')
  await expect.poll(async () => (await center(top)).y - at20.y).toBeGreaterThan(30)

  // Frame 0 keeps the round shape: the top point is one radius above the side points.
  await editor.currentFrame.fill('0')
  await editor.currentFrame.press('Enter')
  await expect(key).toHaveAttribute('data-status', 'key')
  await expect
    .poll(async () => {
      const top0 = await center(top)
      const right0 = await center(point(page, '0:1'))
      const left0 = await center(point(page, '0:3'))
      return Math.abs(right0.y - top0.y - (right0.x - left0.x) / 2)
    })
    .toBeLessThan(2)
})

test('double-click adds a point on a segment; Delete removes the selected points', async ({
  page,
  editor,
}) => {
  await enterPathEdit(page, editor)
  const right = await center(point(page, '0:1'))
  const bottom = await center(point(page, '0:2'))
  // On the circle between the right and bottom points.
  const mid = {
    x: bottom.x + (right.x - bottom.x) * Math.SQRT1_2,
    y: right.y + (bottom.y - right.y) * Math.SQRT1_2,
  }
  await page.mouse.dblclick(mid.x, mid.y)
  await expect(editor.undoButton).toHaveAccessibleName('Undo Add path point')
  const added = point(page, '0:2')
  await expect(added).toHaveAttribute('class', /fill-accent/)
  expect(Math.hypot((await center(added)).x - mid.x, (await center(added)).y - mid.y)).toBeLessThan(
    3,
  )

  await page.keyboard.press('Delete')
  await expect(editor.undoButton).toHaveAccessibleName('Undo Delete path point')
  await expect(page.getByTestId('viewport-edited').locator('svg circle[data-point]')).toHaveCount(8)
  // Delete removed a point, not the layer.
  await expect(editor.layer('Ball')).toBeVisible()
})

test('the timeline shows the edited paths before their first key; ◆ there keys the shape', async ({
  page,
  editor,
}) => {
  const ball = pathRow(editor, 'shapes/0/it/0')
  const highlight = pathRow(editor, 'shapes/1/it/0')
  await expect(ball).toHaveCount(0)
  await enterPathEdit(page, editor)
  // Opened down to the Path rows of both ellipses, though nothing is animated yet.
  await expect(ball).toBeVisible()
  await expect(ball).toContainText('Path')
  await expect(highlight).toBeAttached()

  await ball.getByRole('button', { name: 'Add keyframe at playhead' }).click()
  await expect(editor.undoButton).toHaveAccessibleName('Undo Add keyframe')
  await expect(ball.getByRole('button', { name: 'Remove keyframe at playhead' })).toBeVisible()

  // Selecting the row (its shape) keeps the mode on.
  await ball.click({ position: { x: 60, y: 10 } })
  await expect(page.getByTestId('path-edit-chip')).toBeVisible()

  // Done: the static row goes, the keyed one stays.
  await page.getByTestId('path-edit-chip').getByRole('button', { name: 'Done' }).click()
  await expect(page.getByTestId('path-edit-chip')).toBeHidden()
  await expect(highlight).toHaveCount(0)
  await expect(ball).toBeVisible()
})
