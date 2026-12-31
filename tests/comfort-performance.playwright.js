async (page) => {
  const browser = page.context().browser()
  const width = 390,
    height = 844,
    rate = 1,
    order = [0, 3]
  // For the optional cadence experiment, set order=[3,3] and trialHz=[24,12].
  // The change only exists in the test browser for the duration of a gesture.
  const trialHz = []
  const ctx = await browser.newContext({
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    reducedMotion: 'no-preference',
  })
  const p = await ctx.newPage(),
    client = await ctx.newCDPSession(p)
  const result = { width, rate, rows: [] }
  const assert = (ok, msg) => {
    if (!ok) throw Error(msg)
  }
  try {
    p.setDefaultTimeout(7000)
    await p.addInitScript(() => {
      window.bench = { frames: [], fx: [], inputs: [], values: [], tasks: [] }
      const b = window.bench
      b.cost = []
      const gl = WebGL2RenderingContext.prototype,
        clear = gl.clear
      gl.clear = function (mask) {
        if (this.canvas.isConnected && this.canvas.width > 240 && b.prev !== document.timeline.currentTime) {
          b.prev = document.timeline.currentTime
          b.frames.push(performance.now())
        }
        return clear.call(this, mask)
      }
      const proto = CanvasRenderingContext2D.prototype,
        clear2 = proto.clearRect
      proto.clearRect = function (...args) {
        if (this.canvas.classList?.contains('comfort-effects')) {
          // Wall time through the end of this callback, excluding GPU completion.
          const start = performance.now()
          b.fx.push(start)
          queueMicrotask(() => b.cost.push([start, performance.now() - start]))
        }
        return clear2.apply(this, args)
      }
      addEventListener(
        'pointermove',
        (e) => {
          if (e.isTrusted && e.pointerType === 'touch') b.inputs.push([e.timeStamp, performance.now()])
        },
        true,
      )
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) b.tasks.push([e.startTime, e.duration])
      }).observe({ type: 'longtask' })
    })
    if (trialHz.length) {
      assert(trialHz.length === order.length, 'trial mismatch')
      await p.route('**/assets/index-*.js', async (route) => {
        const response = await route.fetch()
        const source = await response.text()
        const stop = source.indexOf('className:"comfort-effects"')
        const start = source.lastIndexOf('prefers-reduced-motion', stop)
        const chunk = source.slice(start, stop)
        if (start < 0 || stop < 0 || chunk.split('1e3/24').length !== 3) {
          await route.abort()
          return
        }
        const body =
          source.slice(0, start) +
          chunk.replaceAll('1e3/24', '1e3/(window.testCadence||24)') +
          source.slice(stop)
        await route.fulfill({ response, body })
      })
    }
    await p.goto(page.url())
    const tap = async (name) => p.getByRole('button', { name, exact: true }).last().tap()
    await tap('3D 视图')
    await p.waitForFunction(
      () => bench.frames.length > 1 && document.querySelector('.grip')?.style.transform,
      {},
      { timeout: 18000 },
    )
    await p.waitForTimeout(650)
    result.environment = await p.evaluate(() => {
      const cv = document.querySelector('.lounge canvas'),
        gl = cv.getContext('webgl2'),
        e = gl.getExtension('WEBGL_debug_renderer_info')
      return {
        gpu: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown',
        buffer: [cv.width, cv.height],
        ua: navigator.userAgent,
      }
    })
    const send = (type, x = 0, y = 0) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
      })
    async function gesture(key, ms) {
      const spin = key === 'turn',
        back = key === 'head'
      const target = spin
        ? p.locator('.turn-plane')
        : p.getByRole('slider', { name: '右座 · ' + (back ? '靠背' : '腿托'), exact: true })
      const box = await target.boundingBox()
      const x = box.x + box.width * 0.5,
        y = box.y + box.height * 0.5
      const selector = spin ? '.turn-plane' : '.grip[aria-label="右座 · ' + (back ? '靠背' : '腿托') + '"]'
      await p.evaluate((sel) => {
        const el = document.querySelector(sel)
        bench.values = []
        bench.observer = new MutationObserver(() => bench.values.push(+el.getAttribute('aria-valuenow')))
        bench.observer.observe(el, { attributes: true, attributeFilter: ['aria-valuenow'] })
      }, selector)
      await send('touchStart', x, y)
      await p.waitForTimeout(80)
      const before = await p.evaluate(() => performance.now())
      const origin = Date.now()
      const work = []
      for (let k = 1; k <= (ms * 60) / 1000; k++) {
        const wait = origin + (k * 1000) / 60 - Date.now()
        if (wait >= 1) await p.waitForTimeout(wait)
        const v = (k % 60) / 60
        const travel = 1 - Math.abs(2 * v - 1)
        work.push(
          send(
            'touchMove',
            x + (spin ? Math.sin(v * Math.PI * 2) * 122 : 0),
            y + (back ? 92 : -110) * travel * (spin ? 0 : 1),
          ),
        )
      }
      await Promise.all(work)
      await send('touchEnd')
      await p.waitForTimeout(140)
      const data = await p.evaluate(
        ({ before, ms }) => {
          bench.observer.disconnect()
          // Discard the first 100 ms for the gesture threshold. nextP95 is
          // event timestamp to next WebGL clear, not display latency.
          const start = before + 100,
            end = before + ms
          const time = (t) => t >= start && t < end
          const frames = bench.frames.filter(time)
          const gaps = frames.slice(1).map((t, i) => t - frames[i])
          const inputs = bench.inputs.filter(([t]) => time(t))
          const dispatch = inputs.map(([t, d]) => d - t)
          const response = inputs
            .map(([t, d]) => bench.frames.find((f) => f >= d) - t)
            .filter(Number.isFinite)
          const p95 = (a) => Math.round(a.sort((a, b) => a - b)[Math.ceil(0.95 * a.length) - 1])
          const hz = (a) => +((a.length * 1000) / (end - start)).toFixed(1)
          const costs = b.cost
            .filter(([t]) => time(t))
            .map(([, ms]) => ms)
            .sort((a, b) => a - b)
          return {
            costMs: costs.length ? +costs[Math.floor(costs.length / 2)].toFixed(2) : 0,
            fps: hz(frames),
            p95: p95(gaps),
            max: Math.round(Math.max(...gaps)),
            over50: gaps.filter((v) => v >= 50).length,
            inputP95: p95(dispatch),
            nextP95: p95(response),
            events: inputs.length,
            fx: hz(bench.fx.filter(time)),
            long: bench.tasks.filter(([t]) => time(t)).length,
            range: [Math.min(...bench.values), Math.max(...bench.values)],
          }
        },
        { before, ms },
      )
      assert(
        data.events > 10 && data.fps > 0 && data.range[1] - data.range[0] > (spin ? 48 : back ? 30 : 48),
        key + JSON.stringify(data),
      )
      return data
    }
    // Warm up the shaders, input pipeline and bending mesh before both runs.
    await gesture('head', 1000)
    await gesture('leg', 1000)
    await client.send('Emulation.setCPUThrottlingRate', { rate })
    for (const [round, level] of order.entries()) {
      await tap('一键复位')
      for (const key of ['ventilation', 'heating', 'massage']) {
        const tile = p.locator('.tile.' + key)
        await tile.tap()
        await p.locator('.levels button').nth(level).tap()
        if (level) await tile.tap()
      }
      await p.locator('.stage').evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await p.waitForTimeout(950)
      assert(
        (await p.locator('.tile').allInnerTexts()).every((t) => t.includes(level ? '3 档' : '关闭')),
        'levels',
      )
      const baseline = await p.evaluate(() => [bench.frames.length, bench.fx.length, performance.now()])
      await p.waitForTimeout(1000)
      const idle = await p.evaluate(
        ([a, b, t]) => [
          bench.frames.length - a,
          Math.round(((bench.fx.length - b) * 1000) / (performance.now() - t)),
        ],
        baseline,
      )
      assert(level ? idle[1] > 0 : idle[1] === 0, 'idle ' + idle)
      const row = { level, idle }
      if (trialHz.length) {
        row.cadence = trialHz[round]
        await p.evaluate((n) => {
          window.testCadence = n
        }, row.cadence)
      }
      for (const key of ['head', 'leg', 'turn']) {
        if (key === 'turn') {
          await tap('旋转')
          await p.waitForTimeout(270)
        }
        row[key] = await gesture(key, 2000)
        if (key === 'turn') {
          await tap('恢复视角')
          await tap('完成')
        }
        await p.waitForTimeout(260)
      }
      if (trialHz.length)
        await p.evaluate(() => {
          window.testCadence = 24
        })
      result.rows.push(row)
    }
    return result
  } finally {
    await ctx.close()
  }
}
