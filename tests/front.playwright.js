async page=>{
 const ctx=await page.context().browser().newContext({viewport:{width:1400,height:950},acceptDownloads:true})
 const p=await ctx.newPage(),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(20000)
 const check=(ok,msg)=>{if(!ok)throw Error(msg)}
 const btn=name=>p.getByRole('button',{name,exact:true}).first()
 const click=name=>btn(name).click()
 const url='http://127.0.0.1:4291/studio/?demo=front'
 const shot=async(name,full=false)=>{await p.waitForTimeout(350);await (full?p:p.locator('.st-canvas')).screenshot({path:'output/playwright/'+name+'.png'})}
 const set=async n=>{await p.getByLabel('预览行程').evaluate((el,x)=>{
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(x));el.dispatchEvent(new Event('input',{bubbles:true}))
 },n);await p.waitForTimeout(140)}
 try{
  await ctx.route('http://127.0.0.1:4291/studio/**',r=>{
    const file=new URL(r.request().url()).pathname.slice('/studio/'.length)||'index.html'
    return r.fulfill({path:'build/pages/studio/'+file})
  })
  await p.goto(url)
  await btn('前沿起翻').waitFor()
  check(await btn('前沿起翻').getAttribute('aria-pressed')==='true','query')
  await shot('front-panel',true)
  await click('专注预览')
  for(const [i,n] of [0,.25,.5,.75,1].entries()){
    await set(n)
    await shot('front-'+i)
  }
  await click('退出专注')
  await click('复位')
  await click('正面')
  await p.waitForTimeout(300)
  await shot('front-anchor')
  await click('点选起翻位置')
  const box=await p.locator('.st-canvas canvas').boundingBox()
  await p.mouse.click(box.x+box.width*.37,box.y+box.height*.58)
  await p.getByText('已拾取转轴',{exact:false}).waitFor()
  const y=await p.getByLabel('Y',{exact:true}).first().inputValue()
  check(+y>-.17 && +y<-.07,'pick range '+y)
  await click('重置前沿')
  await click('检查全行程')
  await p.locator('.cal-hits').waitFor()
  const save=async(name,file)=>{
    const dl=p.waitForEvent('download');await click(name)
    await (await dl).saveAs('output/playwright/'+file)
  }
  await save('导出 JSON','front.json')
  await click('保存型号')
  await save('导出用户版 · 1 款','front.html')
  await p.keyboard.press('Escape')
  const client=await ctx.newPage()
  client.on('pageerror',e=>errors.push(e.message))
  const demo='http://127.0.0.1:4291/front.html'
  await ctx.route(demo,r=>r.fulfill({path:'output/playwright/front.html',contentType:'text/html; charset=utf-8'}))
  await client.goto(demo)
  const leg=client.getByRole('slider',{name:'左座 · 腿托',exact:true})
  await leg.waitFor()
  await leg.press('End')
  await client.waitForTimeout(3800)
  await client.locator('.stage').screenshot({path:'output/playwright/front-client.png'})
  check(await leg.getAttribute('aria-valuenow')==='90','client control')
  await client.close()
  await click('镜像到右座')
  await click('右座')
  check(await btn('前沿起翻').getAttribute('aria-pressed')==='true','mirror')
  await click('左座')
  check(!errors.length,errors.join())
  return {pickedY:y}
 }catch(e){await shot('front-fail',true);throw Error(e.message+' '+errors.join()+' '+(await p.locator('.st-notice').allTextContents()).join())}
 finally{await ctx.close()}
}
