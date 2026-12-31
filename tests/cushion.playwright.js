async page=>{
 const ctx=await page.context().browser().newContext({viewport:{width:1410,height:960},acceptDownloads:true})
 const p=await ctx.newPage(),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(20000)
 const check=(ok,msg)=>{if(!ok)throw Error(msg)}
 const btn=name=>p.getByRole('button',{name,exact:true}).first()
 const click=name=>btn(name).click()
 const live=page.url().startsWith('https://zhao8152-hue.github.io/smarter-sofa-App/studio/')
 const url=live?'https://zhao8152-hue.github.io/smarter-sofa-App/studio/?demo=cushion':'http://127.0.0.1:4291/studio/?demo=cushion'
 const shot=async (name,full=false)=>{await p.waitForTimeout(300);await(full?p:p.locator('.st-canvas')).screenshot({path:'output/playwright/'+name+'.png'})}
 const set=async (n,name='预览行程')=>{await p.getByLabel(name,{exact:true}).evaluate((el,x)=>{
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(x));el.dispatchEvent(new Event('input',{bubbles:true}))
 },n);await p.waitForTimeout(130)}
 const save=async (name,file)=>{
   const dl=p.waitForEvent('download');await click(name)
   await (await dl).saveAs('output/playwright/'+file)
 }
 try{
   if(!live)await ctx.route('http://127.0.0.1:4291/studio/**',r=>{
     const file=new URL(r.request().url()).pathname.slice('/studio/'.length)||'index.html'
     return r.fulfill({path:'build/pages/studio/'+file})
   })
   await p.goto(url)
   const coupled=btn('靠背与腿托同步预览')
   await coupled.waitFor()
   check(await coupled.getAttribute('aria-pressed')==='true','coupled')
   await p.locator('.cushion-row summary').click()
   await shot('cushion',true)
   for(const n of [0,.5,1]){await set(n); await shot('both'+n)}
   await coupled.click()
   await set(1); await shot('leg')
   await click('靠背'); await set(1);await shot('back')
   await click('腿托');await click('转轴平移');await set(1);await shot('base-leg')
   await click('四连杆');await set(.75);await shot('four')
   await click('前沿起翻')
   await set(12,'坐面前移')
   await set(9,'坐面前移')
   await set(.5)
   await click('检查全行程')
   await p.locator('.cal-hits').waitFor()
   await save('导出 JSON','motion-seat.json')
   await click('保存型号')
   await save('导出用户版 · 1 款','cushion.html')
   const client=await ctx.newPage()
   client.on('pageerror',e=>errors.push(e.message))
   const demo='http://127.0.0.1:4291/cushion.html'
   await ctx.route(demo,r=>r.fulfill({path:'output/playwright/cushion.html',contentType:'text/html; charset=utf-8'}))
   await client.goto(demo)
   const leg=client.getByRole('slider',{name:'左座 · 腿托',exact:true})
   await leg.waitFor()
   await client.getByRole('button',{name:'左座',exact:true}).last().click()
   await leg.press('End')
   await client.getByRole('slider',{name:'左座 · 靠背',exact:true}).press('End')
   await client.waitForTimeout(3700)
   await client.locator('.stage').screenshot({path:'output/playwright/seat-export.png'})
   check(!errors.length,errors.join())
   return {live,leg:await leg.getAttribute('aria-valuenow'),status:'preview, geometry, settings, scan, export'}
 }catch(e){await shot('failed',true);throw Error(e.message+' '+errors.join())}
 finally{await ctx.close()}
}
