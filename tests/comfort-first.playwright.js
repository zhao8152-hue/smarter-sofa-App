async page => {
  const reports = []
  for (const mode of ['photo', '3d']) {
    const ctx = await page.context().browser().newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    })
    let release
    const gate = new Promise(resolve => { release = resolve })
    const errors = []
    try {
      const p = await ctx.newPage()
      p.setDefaultTimeout(20000)
      p.on('pageerror', e => errors.push(e.message))
      await p.route('**/effects/*.webp', async route => {
        await gate
        await route.continue()
      })
      await p.addInitScript(() => {
        const original = CanvasRenderingContext2D.prototype.drawImage
        window.framesSeen = { small: new Set(), full: new Set() }
        CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
          if (this.canvas.classList.contains('comfort-effects')) {
            const kind = image.dataset.preview ? 'small' : 'full'
            window.framesSeen[kind].add(image.naturalWidth + ':' + image.naturalHeight)
          }
          return original.call(this, image, ...args)
        }
      })
      await p.goto(page.url())
      const tap = name => p.getByRole('button', { name, exact: true }).last().tap()
      const assert = (ok, msg) => { if (!ok) throw Error(mode + ': ' + msg) }
      if (mode === '3d') {
        await tap('3D 视图')
        await p.waitForSelector('canvas:not(.comfort-effects)')
        await p.waitForTimeout(800)
      }
      const keys = ['ventilation', 'heating', 'massage']
      for (const [i, key] of keys.entries()) {
        const tile = p.locator('.tile.' + key)
        await tile.tap()
        assert(await tile.getAttribute('data-on') === 'true', key + ' did not start on first tap')
        assert(await p.locator('.levels button').nth(1).getAttribute('aria-pressed') === 'true', 'level 1')
        await p.waitForFunction(n => window.framesSeen.small.size === n, i + 1, { timeout: 2500 })
      }
      const visible = () => p.locator('.comfort-effects').evaluate(el =>
        el.getContext('2d').getImageData(0, 0, el.width, el.height).data.some(x => x))
      assert(await visible(), 'blank during download')
      release()
      await p.waitForFunction(() => window.framesSeen.full.size === 3)
      assert(await visible(), 'blank after loading')
      await p.locator('.levels button').nth(3).tap()
      await p.locator('.tile.massage').tap()
      await p.locator('.tile.massage').tap()
      assert(await p.locator('.levels button').nth(3).getAttribute('aria-pressed') === 'true', 'level reset')
      for (const key of keys) {
        await p.locator('.tile.' + key).tap()
        await p.locator('.levels button').first().tap()
      }
      await p.locator('.comfort-effects').waitFor({ state: 'detached' })
      await p.locator('.tile.massage').tap()
      assert(await p.locator('.tile.massage').getAttribute('data-on') === 'true', 'restart')
      assert(!errors.length, errors.join(','))
      reports.push(mode)
    } finally {
      release()
      await ctx.close()
    }
  }
  return reports
}
