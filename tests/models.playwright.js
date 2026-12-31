async (page) => {
  const ctx = await page
    .context()
    .browser()
    .newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  const p = await ctx.newPage(),
    errors = [];
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => errors.push(e.message));
  const check = (ok, why) => {
    if (!ok) throw Error(why);
  };
  const btn = (name) => p.getByRole('button', { name, exact: true }).first();
  const click = async (name) => btn(name).click();
  const shot = (key) => p.screenshot({ path: 'output/playwright/' + key + '.png' });
  const drag = async (loc, dx, dy) => {
    const b = await loc.boundingBox(),
      x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 8 });
    await p.mouse.up();
    await p.waitForTimeout(200);
  };
  try {
    const base='http://127.0.0.1:4291/'
    const tool=base+'release/SofaStudio.html'
    const allowed=['release/SofaStudio.html','release/SofaApp.html','output/playwright/single.html','output/playwright/both.html']
    await ctx.route('**/*',route=>{
      const url=route.request().url().split('?')[0]
      const path=allowed.find(file=>url===base+file)
      if(path&&route.request().isNavigationRequest())return route.fulfill({path,contentType:'text/html; charset=utf-8'})
      if(url.startsWith('data:')||url.startsWith('blob:'))return route.continue()
      errors.push('external request '+url.slice(0,110))
      return route.abort()
    })
    await ctx.setOffline(true)
    await p.goto(base+'release/SofaApp.html?view=studio&model=studio-duo')
    await p.locator('.device').click()
    check(await p.locator('.model-choice').count()===1,'only original included')
    check(!/模型适配|Studio Duo|GLB/.test(await p.locator('dialog').innerText()),'tool in device menu')
    await shot('devices')
    await p.keyboard.press('Escape')
    await p.locator('nav button').last().click()
    check(!/模型适配|Studio Duo|GLB/.test(await p.locator('main').innerText()),'tool in settings')
    await p.goto(tool)

    await p.waitForSelector('.st-save:enabled');
    await p.waitForTimeout(600)
    const canvas=await p.locator('.st-canvas canvas').boundingBox()
    await p.mouse.click(canvas.x+canvas.width*.64,canvas.y+canvas.height*.42)
    await p.waitForTimeout(200)
    check(await p.getByLabel('绑定节点').inputValue()==='backrest_right','pick right back')
    await p.getByLabel('导入 GLB').setInputFiles('release/Cognac-Duo.glb');
    await p.locator('.st-caption').filter({ hasText: 'CUSTOM' }).waitFor();
    await p.waitForTimeout(800);
    await shot('loaded');
    await p.getByLabel('型号名称').fill('测试沙发');
    await p.getByLabel('绑定节点').selectOption('backrest_right');
    check(await btn('保存型号').isDisabled(), 'duplicate binding accepted');
    await p.getByLabel('绑定节点').selectOption('backrest_left');
    await click('运动校准');
    await p.waitForTimeout(450);
    const y = p.getByLabel('Y', { exact: true }).first(),
      before = await y.inputValue();
    await drag(btn('拖动转轴'), -8, -25);
    check((await y.inputValue()) !== before, 'pivot unchanged');
    await click('白点');
    await drag(btn('拖动白点'), 8, -10);
    await click('坐垫中心');
    await drag(btn('拖动坐垫中心'), 9, -10);
    await click('播放行程');
    await p.waitForTimeout(950);
    check(+(await p.getByLabel('预览行程').inputValue()) > 0, 'no stroke');
    await shot('motion');
    await click('功能配置');
    await p.getByLabel('按摩', { exact: true }).selectOption('0');
    await p.getByLabel('音响', { exact: true }).uncheck();
    await p.getByLabel('氛围灯', { exact: true }).uncheck();
    const saved = p.waitForEvent('download');
    await click('导出 JSON');
    const output = 'output/playwright/test.config.json';
    await (await saved).saveAs(output);
    await p.getByLabel('导入 JSON').setInputFiles(output);
    await p.getByText('已载入配置', { exact: false }).waitFor();
    await click('保存型号')
    const deliver=async (count,file)=>{
    const downloaded=p.waitForEvent('download')
    await click('导出用户版 · '+count+' 款')
    await (await downloaded).saveAs('output/playwright/'+file)
    }
    await p.waitForSelector('.catalog')
    await shot('catalog')
    await deliver(1,'single.html')
    await p.locator('.catalog-row input').last().check()
    await deliver(2,'both.html')
    await p.reload()
    await click('型号库')
    await p.locator('.catalog-row').filter({hasText:'测试沙发'}).waitFor()
    await p.goto(base+'output/playwright/single.html?view=studio')
    await p.locator('.device').click()
    check(await p.locator('.model-choice').count()===1,'draft leaked')
    await p.keyboard.press('Escape')

    await p.locator('.stage .view').waitFor();
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(700);
    await p.locator('.tile.ventilation').click();
    await p.locator('.levels button').last().click();
    check((await p.locator('.levels button').count()) === 6, 'levels');
    check((await p.locator('.tile.massage').count()) === 0, 'massage');
    check((await p.locator('nav button').count()) === 2, 'media');
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(550);
    await shot('custom');
    const grip = p.locator('.grip').first();
    await drag(grip, 0, 44);
    check(+(await grip.getAttribute('aria-valuenow')) > 0, 'grip drag');
    await p.locator('.stage .view').click();
    await p.locator('.stage > img').waitFor();
    await p.waitForTimeout(500);
    await shot('still');
    await p.reload();
    await p.locator('.device').filter({ hasText: '测试沙发' }).waitFor();
    await p.locator('.stage .view').waitFor();
    await p.locator('.device').click();
    await p.keyboard.press('Escape')
    await p.goto(base+'output/playwright/both.html')
    await p.locator('.device').click()
    check(await p.locator('.model-choice').count()===2,'two models')
    await p.locator('dialog .list-row').last().click();
    await p.locator('.stage > img').waitFor();
    check((await p.locator('nav button').count()) === 3, 'default restore');
    await p.locator('.device').click();
    await p.locator('dialog .list-row').first().click();
    await p.locator('.stage .view').waitFor();
    await p.locator('.tile.ventilation').click();
    await p.locator('.levels button').last().click();
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(400);
    await shot('five');
    check(!errors.length, errors.join(','));
    return 'Offline isolation, single + multi-client exports, GLB groups, JSON, pivot, anchors, stroke, mobile, grip, still, persistence, restore, 5 levels passed';
  } catch (e) {
    await shot('failed');
    throw Error(e.message + ' ' + errors.join(','));
  } finally {
    await ctx.close();
  }
}
