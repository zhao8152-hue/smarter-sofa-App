async page=>{
 const results=[]
 for(const mobile of [false,true]){
 const ctx=await page.context().browser().newContext({viewport:mobile?{width:390,height:844}:{width:1320,height:930},hasTouch:mobile,isMobile:mobile})
 const p=await ctx.newPage()
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(10000)
 const url='http://127.0.0.1:4291/SofaStudio.html'
 const check=(ok,msg)=>{if(!ok)throw Error(msg)}
 const btn=name=>p.getByRole('button',{name,exact:true}).first()
 const shot=async name=>{await p.waitForTimeout(240);await p.screenshot({path:'output/playwright/'+name+'.png'})}
 const count=async()=>Number((await p.locator('.reduce-line b').innerText()).replace(/[^0-9]/g,''))
 try{
 await ctx.route(url,r=>r.fulfill({path:'release/SofaStudio.html',contentType:'text/html; charset=utf-8'}))
 await ctx.setOffline(true)
 await p.goto(url)
 await p.waitForSelector('.st-save:enabled')
 if(!mobile){
 await p.getByLabel('导入 GLB').setInputFiles('release/Cognac-Duo.glb')
 await p.locator('.st-caption').filter({hasText:'CUSTOM'}).waitFor()
 }
 await btn('模型减面').click()
 await btn('面域权重').click()
 await p.waitForTimeout(550)
 check(await btn('智能选区').getAttribute('aria-pressed')==='true','default')
 const box=await p.locator('.st-canvas canvas').boundingBox()
 const point=(x,y)=>[box.x+box.width*x,box.y+box.height*y]
 if(mobile){
 await p.touchscreen.tap(...point(.38,.30))
 await shot('smart-mobile')
 const selected=await count()
 check(selected>40&&selected<1600,'touch '+selected)
 await btn('撤销').tap()
 check(await count()===0,'touch undo')
 check(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'overflow')
 results.push({mobile,selected})
 }else{
 const hover=async(x,y)=>{
 await p.mouse.move(...point(x,y))
 await p.locator('.area-tip').waitFor()
 await p.waitForTimeout(180)
 return Number((await p.locator('.area-tip').innerText()).replace(/[^0-9]/g,''))
 }
 const head=await hover(.37,.35)
 check(await count()===0,'hover changed weight')
 await shot('smart-head')
 await p.mouse.click(...point(.37,.35))
 await p.waitForTimeout(180)
 check(await count()===head,'head click '+head)
 const back=await hover(.37,.47)
 await shot('smart-back')
 await p.mouse.click(...point(.37,.47))
 await p.waitForTimeout(200)
 check(head>1000&&back>3000&&head+back===await count(),'head/back overlap '+[head,back,await count()])
 await btn('清空').click()
 await btn('精细').click()
 const small=await hover(.37,.47)
 await btn('宽松').click()
 const wide=await hover(.37,.47)
 check(small<back&&wide>=back,'sensitivity '+[small,back,wide])
 await btn('标准').click()
 await btn('涂抹').click()
 await p.mouse.move(...point(.37,.35));await p.mouse.down()
 await p.mouse.move(...point(.37,.52),{steps:14})
 await p.mouse.up();await p.waitForTimeout(200)
 const dab=await count()
 check(dab>0&&dab<=head,'crossed edge '+dab)
 await shot('smart-clip')
 await btn('智能选区').click()
 await p.mouse.click(...point(.37,.35))
 await p.waitForTimeout(200)
 check(await count()===head,'stroke outside head')
 await btn('生成减面预览').click()
 await btn('应用减面').waitFor()
 const stats=await p.locator('.reduce-stat b').allTextContents()
 results.push({mobile,head,back,small,wide,dab,stats})
 }
 check(!errors.length,errors.join(';'))
 }catch(e){await shot('smart-failed');throw Error(e.message+' '+errors.join(','))}finally{await ctx.close()}
 }
 return results
}
