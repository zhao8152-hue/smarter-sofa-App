async (page) => {
  const ctx = await page
    .context()
    .browser()
    .newContext({ viewport: { width: 1400, height: 960 }, acceptDownloads: true, hasTouch: true });
  const p = await ctx.newPage(),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(16000);
  const check = (v, msg) => {
    if (!v) throw Error(msg);
  };
  const btn = (name) => p.getByRole('button', { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const live = page.url().startsWith('https://zhao8152-hue.github.io/smarter-sofa-App/studio/');
  const url = live
    ? 'https://zhao8152-hue.github.io/smarter-sofa-App/studio/?demo=smooth'
    : 'http://127.0.0.1:4291/studio/?demo=smooth';
  const pause = () => p.waitForTimeout(260);
  const shot = async (name) => {
    await pause();
    await p.screenshot({ path: 'output/playwright/smooth-' + name + '.png' });
  };
  const save = async (name, file) => {
    const dl = p.waitForEvent('download');
    await click(name);
    await (await dl).saveAs('output/playwright/' + file);
  };
  try {
    if (!live)
      await ctx.route('http://127.0.0.1:4291/studio/**', (r) => {
        const file = new URL(r.request().url()).pathname.slice('/studio/'.length) || 'index.html';
        return r.fulfill({ path: 'build/pages/studio/' + file });
      });
    await p.goto(url);

    await btn('完成平滑').waitFor();
    await shot('initial');
    await click('俯视');
    await shot('top');
    const b = await p.locator('.st-canvas canvas').first().boundingBox();
    const xy = (x, y) => [b.x + x * b.width, b.y + y * b.height];
    await p.mouse.click(...xy(0.63, 0.62));
    check(await btn('还原坐面').isDisabled(), 'crossed seat');
    const stroke = async () => {
      await p.mouse.move(...xy(0.28, 0.62));
      await p.mouse.down();
      await p.mouse.move(...xy(0.43, 0.62), { steps: 10 });
      await p.mouse.up();
      await pause();
    };
    await stroke();
    check(!(await btn('还原坐面').isDisabled()), 'no brush');
    await save('导出 JSON', 'sculpt.json');
    await shot('paint');
    await stroke();
    await stroke();
    await p.mouse.move(...xy(0.38, 0.62));
    await shot('three');
    await save('导出 JSON', 'sculpt3.json');

    const compare = await btn('按住对比').boundingBox();
    await p.mouse.move(compare.x + 10, compare.y + 10);
    await p.mouse.down();
    await shot('compare');
    await p.mouse.up();
    await pause();
    check((await btn('按住对比').getAttribute('aria-pressed')) === 'false', 'comparison stuck');
    await click('局部还原');
    await p.touchscreen.tap(...xy(0.36, 0.62));
    await save('导出 JSON', 'restore.json');
    await click('撤销');
    await click('柔和平滑');
    await p.touchscreen.tap(...xy(0.36, 0.56));
    await save('导出 JSON', 'soft.json');
    await click('撤销');
    await click('还原坐面');
    check(await btn('还原坐面').isDisabled(), 'reset failed');
    await click('撤销');
    await p.getByLabel('预览行程').press('End');
    await click('还原视角');
    await shot('extended');
    await click('完成平滑');
    await click('镜像到右座');
    await save('导出 JSON', 'both.json');
    await click('撤销镜像');
    await save('导出 JSON', 'unmirror.json');
    await p.getByLabel('导入 JSON').setInputFiles('output/playwright/both.json');
    await p.getByText('已载入配置', { exact: false }).waitFor();
    await click('保存型号');
    await save('导出用户版 · 1 款', 'smoothed.html');
    await p.keyboard.press('Escape');
    await click('运动校准');
    await click('腿托');
    await p.setViewportSize({ width: 390, height: 844 });
    await click('坐垫平滑笔刷');
    await shot('mobile');
    check(await p.evaluate(() => document.documentElement.scrollWidth === innerWidth), 'mobile overflow');
    check(!errors.length, errors.join());
    return { live, ok: true };
  } catch (e) {
    await shot('failed');
    throw Error(e.message + errors.join());
  } finally {
    await ctx.close();
  }
};
