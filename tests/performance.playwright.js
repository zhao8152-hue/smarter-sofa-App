async page=>{
 const browser=page.context().browser()
 const results=[]
 for(const [width,height,rate] of [[390,844,1],[820,1180,1],[390,844,4]]){
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:2})
 try{
 const p=await ctx.newPage()
 const session=await ctx.newCDPSession(p)
 await session.send("Emulation.setCPUThrottlingRate",{rate})
 await p.addInitScript(()=>{
   window.metrics={draws:[],long:[]}
   new PerformanceObserver(list=>{for(const e of list.getEntries())metrics.long.push({start:e.startTime,ms:Math.round(e.duration)})}).observe({type:'longtask'})
   const proto=WebGL2RenderingContext.prototype
   for(const key of ['drawElements','drawArrays']){
     const orig=proto[key]
     proto[key]=function(...args){
      if(this.canvas.isConnected && this.canvas.width>240 && args[key==='drawElements'?1:2]>100){
         if(!metrics.draws.length||document.timeline.currentTime!==metrics.frame){
            metrics.draws.push(performance.now());metrics.frame=document.timeline.currentTime
         }
      }
      return orig.apply(this,args)
     }
   }
 })
 await p.goto(page.url())
 await p.waitForSelector('.spot.left')
 await p.waitForTimeout(250)
 await p.evaluate(()=>{metrics.open=performance.now();document.querySelector('.view').click()})
 await p.waitForFunction(()=>metrics.draws.length&&document.querySelector('.grip')?.getBoundingClientRect().x>0,null,{timeout:20000})
 await p.waitForTimeout(750)
 const data=await p.evaluate(async()=>{
   const cv=document.querySelector('canvas')
   const gl=cv.getContext('webgl2'),debug=gl.getExtension('WEBGL_debug_renderer_info')
   const renderer=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):'unknown'
   const el=document.querySelector('.grip')
   const r=el.getBoundingClientRect()
   const point=(type,y)=>el.dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:10,isPrimary:true,bubbles:true,buttons:1,clientX:r.x+22,clientY:r.y+22+y}))
   const before=metrics.draws[0]-metrics.open
   // Drive the same vertical motion at display cadence without automation round trips.
   const capture=el.setPointerCapture
   el.setPointerCapture=()=>{}
   point('pointerdown',0)
   const start=performance.now()
   await new Promise(resolve=>{function go(t){
    const ms=Math.max(0,t-start)
    point('pointermove',Math.round(46*(1-Math.cos(ms*.00628))))
    if(ms<2500)requestAnimationFrame(go);else resolve()
   }requestAnimationFrame(go)})
   point('pointerup',0)
   el.setPointerCapture=capture
   const end=performance.now()
   const samples=metrics.draws.filter(t=>t>start&&t<end)
   const gaps=samples.slice(1).map((t,i)=>t-samples[i]).sort((a,b)=>a-b)
   const longs=metrics.long.filter(e=>e.start>=metrics.open-5&&e.start<start).map(e=>e.ms)
   await new Promise(r=>setTimeout(r,1750))
   return {renderer,before:Math.round(before),longest:Math.max(0,...longs),fps:+(samples.length*1000/(end-start)).toFixed(1),p95:Math.round(gaps[Math.floor(gaps.length*.95)]||0),buffer:[cv.width,cv.height],idle:metrics.draws.filter(t=>t>end+1250).length,angle:el.getAttribute('aria-valuenow')}
 })
 results.push({width,rate,...data,renderer:results.length?undefined:data.renderer})
 }finally{await ctx.close()}
 }
 return results
}
