async (page) => {
  const ctx = await page
    .context()
    .browser()
    .newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    })
  try {
    const p = await ctx.newPage()
    p.setDefaultTimeout(5000)
    await p.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype
      const original = proto.drawImage
      window.sequenceProbe = { sources: new Set(), cells: new Set(), draws: 0, position: [] }
      proto.drawImage = function (image, ...args) {
        if (this.canvas.classList.contains('comfort-effects')) {
          const probe = window.sequenceProbe
          const [x, y, w, h] = args
          if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > image.naturalWidth || y + h > image.naturalHeight)
            throw Error('atlas bounds')
          probe.cells.add([image.naturalWidth, image.naturalHeight, x, y].join('/'))
          if (!image.dataset.preview) probe.sources.add(image.src)
          probe.draws++
          const m = this.getTransform()
          probe.position = [m.a, m.b, m.c, m.d, m.e, m.f]
        }
        return original.call(this, image, ...args)
      }
    })
    await p.goto(page.url())
    const tap = (name) => p.getByRole('button', { name, exact: true }).last().tap()
    const canvas = p.locator('canvas.comfort-effects')
    const check = (ok, msg) => {
      if (!ok) throw Error(msg)
    }
    const set = async (key, n) => {
      const button = p.locator('.tile.' + key)
      if ((await button.getAttribute('aria-expanded')) !== 'true') await button.tap()
      await p.locator('.levels button').nth(n).tap()
    }
    const sample = () =>
      canvas.evaluate((el) => {
        const c = el.getContext('2d')
        const pixels = c.getImageData(0, 0, el.width, el.height).data
        let left = 0,
          right = 0
        for (let i = 3; i < pixels.length; i += 4) {
          if ((i / 4) % el.width < el.width * 0.5) left += pixels[i]
          else right += pixels[i]
        }
        return [left, right]
      })
    const wait = () => p.waitForTimeout(280)
    await tap('左座')
    const atlasCount = () =>
      p.evaluate(
        () => performance.getEntriesByType('resource').filter((r) => r.name.includes('/effects/')).length,
      )
    check((await atlasCount()) === 0, 'eager atlas request')
    for (const key of ['ventilation', 'heating', 'massage']) {
      for (const level of [1, 2, 3]) {
        await p.evaluate(() => window.sequenceProbe.cells.clear())
        await set(key, level)
        await wait()
        const [a, b] = await sample()
        await wait()
        const after = await sample()
        check(await p.evaluate(() => window.sequenceProbe.cells.size > 2), key + ' sprite sequence stalled')
        check(
          a > 0 && b === 0 && a !== after[0],
          key + ' ' + level + ' did not animate independently ' + [a, b] + ' -> ' + after,
        )
      }
      await set(key, 0)
      check(!(await canvas.count()), 'canvas should stop')
    }
    check(await p.evaluate(() => window.sequenceProbe.sources.size === 3), 'expected three shared sheets')
    await tap('双座联动')
    await set('ventilation', 2)
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await wait()
    const still = await sample()
    await wait()
    check(still[1] > 0 && still.join() === (await sample()).join(), 'reduced motion')
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await wait()
    check(still.join() !== (await sample()).join(), 'resume animation')
    check(!(await p.locator('canvas:not(.comfort-effects)').count()), 'WebGL loaded before 3D')
    await tap('定时关闭')
    await tap('15 min')
    await tap('控制锁')
    check((await p.locator('.tile.heating').isDisabled()) && (await canvas.count()) === 1, 'lock')
    await p.clock.setFixedTime(new Date(Date.now() + 17 * 60 * 1000))
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await canvas.waitFor({ state: 'detached' })
    await tap('解除锁定')
    await set('heating', 1)
    await tap('3D 视图')
    await p.locator('canvas:not(.comfort-effects)').waitFor()
    await p.waitForTimeout(1300)
    check(
      (await sample()).every((v) => v > 0),
      'projection',
    )
    const pose = () => p.evaluate(() => window.sequenceProbe.position)
    const initial = await pose()
    await tap('旋转')
    for (let i = 0; i < 4; i++) await p.locator('.turn-plane').press('ArrowLeft')
    await p.waitForTimeout(800)
    const rotated = await pose()
    check(
      Math.abs(rotated[0] - initial[0]) > 1 && Math.abs(rotated[4] - initial[4]) > 5,
      'rotation did not move and rescale the sequence',
    )
    await tap('完成')
    await tap('设备设置')
    await tap('断开连接')
    await tap('确认断开')
    await tap('沙发控制')
    check(!(await canvas.count()) && (await p.locator('.tile.ventilation').isDisabled()), 'disconnect')
    return 'Passed both modes, independent levels, reduced motion, lock, timer and disconnect'
  } finally {
    await ctx.close()
  }
}
