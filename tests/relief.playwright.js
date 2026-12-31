async page=>{
 const ctx=await page.context().browser().newContext({viewport:{width:1400,height:960},acceptDownloads:true,hasTouch:true})
 const p=await ctx.newPage(),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(16000)
 const check=(v,msg)=>{if(!v)throw Error(msg)}
 const btn=name=>p.getByRole('button',{name,exact:true}).first()
 const click=name=>btn(name).click()
 const live=page.url().startsWith('https://zhao8152-hue.github.io/smarter-sofa-App/studio/')
 const url=live?'https://zhao8152-hue.github.io/smarter-sofa-App/studio/?demo=relief':'http://127.0.0.1:4291/studio/?demo=relief'
 const pause=()=>p.waitForTimeout(260)
 const shot=async name=>{await pause();await p.screenshot({path:'output/playwright/relief-'+name+'.png'})}
 const save=async (name,file)=>{
   const dl=p.waitForEvent('download');await click(name)
   await (await dl).saveAs('output/playwright/'+file)
 }
 try {
   if(!live)await ctx.route('http://127.0.0.1:4291/studio/**',r=>{
     const file=new URL(r.request().url()).pathname.slice('/studio/'.length)||'index.html'
     return r.fulfill({path:'build/pages/studio/'+file})
   })
   await p.goto(url)
   await btn('形变权重刷').waitFor()
   check(await p.getByLabel('预览行程').inputValue()==='1','full stroke')
   await shot('calibrated')
   const compare=await btn('按住对比').boundingBox()
   await p.mouse.move(compare.x+10,compare.y+10);await p.mouse.down()
   await shot('original');await p.mouse.up()
   await pause()
   check(await btn('按住对比').getAttribute('aria-pressed')==='false','comparison stuck')
   check(await btn('压低前沿').getAttribute('aria-pressed')==='true','default relief')
   await click('形变权重刷')
   await click('隐藏权重')
   await shot('after')
   await click('清空')
   await shot('before')
   await click('撤销')
   check(await btn('压低前沿').getAttribute('aria-pressed')==='true','undo')
   await click('显示权重')
   await click('俯视')
   await shot('weights')
   await click('清空')
   const b=await p.locator('.st-canvas canvas').first().boundingBox()
   const xy=(x,y)=>[b.x+x*b.width,b.y+y*b.height]
   await p.mouse.click(...xy(.63,.62))
   check(await btn('清空').isDisabled(),'crossed seat')
   await p.mouse.move(...xy(.32,.64));await p.mouse.down()
   await p.mouse.move(...xy(.43,.64),{steps:14});await p.mouse.up()
   await shot('stroke')
   check(!await btn('清空').isDisabled(),'no brush')
   await save('导出 JSON','stroke.json')
   await click('恢复抬升')
   await p.touchscreen.tap(...xy(.36,.64));await pause()
   await save('导出 JSON','erase.json')
   await click('撤销')
   await click('完成涂抹')
   await click('镜像到右座')
   await save('导出 JSON','mirror.json')
   await p.getByLabel('导入 JSON').setInputFiles('output/playwright/mirror.json')
   await p.getByText('已载入配置',{exact:false}).waitFor()
   await click('保存型号')
   await save('导出用户版 · 1 款','painted.html')
   await p.keyboard.press('Escape')
   await click('运动校准')
   await click('腿托')
   await p.setViewportSize({width:390,height:844})
   await click('形变权重刷')
   await shot('mobile')
   check(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'mobile overflow')
   check(!errors.length,errors.join())
   return {live,ok:true}
 }catch(e){await shot('failed');throw Error(e.message+errors.join())}
 finally{await ctx.close()}
}
