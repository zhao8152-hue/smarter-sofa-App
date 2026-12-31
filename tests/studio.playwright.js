async page=>{
 const reports=[]
 for(const [width,height] of [[1440,900],[1024,768],[820,1180],[390,844],[320,660],[844,390],[568,320]]){
 const touch=width<1000
 const c=await page.context().browser().newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1})
 const p=await c.newPage(),errors=[]
 p.setDefaultTimeout(7000)
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,180))})
 const url='http://127.0.0.1:4291/SofaStudio.html'
 const button=name=>p.getByRole('button',{name,exact:true}).first()
 const click=name=>button(name).click()
 const check=(v,msg)=>{if(!v)throw Error(width+' '+msg)}
 const shot=async key=>{await p.waitForTimeout(320);await p.screenshot({path:'output/playwright/'+key+width+'.png'})}
 try{
 await c.route(url,r=>r.fulfill({path:'release/SofaStudio.html',contentType:'text/html; charset=utf-8'}))
 await c.setOffline(true)
 await p.goto(url)
 await p.waitForSelector('.st-save:enabled')
 await shot('editor')
 const checkLayout=async()=>{
 const data=await p.evaluate(()=>{
 const sel=q=>document.querySelector(q)
 const width=innerWidth
 const out=[...document.querySelectorAll('.st-nav button,.st-nav label,.st-tabs button,.st-view-tools button,.st-yaw button,.st-motion button')].filter(el=>{
 const r=el.getBoundingClientRect()
 return r.width&&(r.left<-.1||r.right>width+.5||r.bottom>innerHeight+.5)
 })
 return {out:out.map(el=>el.innerText||el.getAttribute('aria-label')),spill:sel('.st-card').scrollWidth-sel('.st-card').clientWidth,canvas:sel('.st-canvas canvas').clientWidth}
 })
 check(!data.out.length&&data.spill<3&&data.canvas>150,JSON.stringify(data))
 }
 await checkLayout()
 const tag=await p.locator('.st-tag span').boundingBox(),viewport=await p.locator('.st-view').boundingBox()
 check(tag.x>=viewport.x&&tag.x+tag.width<=viewport.x+viewport.width,'tag clipped')
 check(await button('导出 JSON').innerText().then(t=>t.includes('导出')),'missing export label')
 await click('显示网格')
 check(await button('显示网格').getAttribute('aria-pressed')==='false','grid')
 await click('侧面')
 check(await p.getByLabel('旋转模型').inputValue()==='-90','yaw')
 await click('还原视角')
 await click('专注预览')
 check(!await p.locator('.st-card').isVisible(),'focus')
 await click('退出专注')
 await click('工具说明')
 await p.getByRole('dialog').waitFor()
 await p.keyboard.press('Escape')
 await click('右座')
 await click('腿托')
 check(await p.getByLabel('绑定节点').inputValue()==='legrest_right','binding')
 for(const tab of ['运动校准','功能配置','模型拆面','模型减面']){
 await click(tab);await checkLayout()
 }
 await click('面域权重');await checkLayout()
 await click('型号库')
 await p.locator('.catalog').waitFor()
 await p.keyboard.press('Escape')
 await p.locator('.st-caption').evaluate(el=>document.activeElement.blur())
 await p.keyboard.press('1')
 if(width>=1000){
 await p.keyboard.press('f')
 await button('退出专注').waitFor()
 await p.keyboard.press('Escape')
 await button('专注预览').waitFor()
 }
 check(!errors.length,errors.join())
 reports.push(width)
 }catch(e){await shot('layout-failed');throw Error(e.message+' '+errors.join())}
 finally{await c.close()}
 }
 return reports
}
