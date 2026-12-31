async page=>{
 const results=[]
 for(const [width,height] of [[390,844],[820,1180],[320,700]]){
 const ctx=await page.context().browser().newContext({hasTouch:true,isMobile:true,viewport:{width,height},deviceScaleFactor:2})
 try{
 const p=await ctx.newPage()
 await p.goto(page.url())
 const tap=name=>p.getByRole('button',{name,exact:true}).tap({timeout:3000})
 const pause=()=>p.waitForTimeout(520)
 const read=n=>p.getByRole('slider',{name:n,exact:true})
 const check=(ok,msg)=>{if(!ok)throw Error(width+' '+msg)}
 await tap('3D 视图');await p.waitForSelector('canvas');await p.waitForTimeout(800)
 p.setDefaultTimeout(2500);const session=await ctx.newCDPSession(p)
 const send=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
 const finger=async name=>{
 const b=await p.getByRole('button',{name,exact:true}).boundingBox()
 await send('touchStart',[{x:b.x+b.width/2,y:b.y+b.height/2}])
 await p.waitForTimeout(60)
 await send('touchEnd',[])
 await p.waitForTimeout(180)
}
const view=p.locator('.stage')
 const shot=async key=>view.screenshot({path:'output/playwright/'+key+width+'.png',scale:'css'})
 const grip=(part)=>read('右座 · '+part)
 async function swipe(b,dx,dy,xOffset=0){
  const x=b.x+b.width/2+xOffset,y=b.y+b.height/2
  await send('touchStart',[{x,y}])
  for(let i=1;i<=8;i++)await send('touchMove',[{x:x+dx*i/8,y:y+dy*i/8}])
  await send('touchEnd',[])
  await pause()
 }
 await shot('adjust')
 const start=await grip('靠背').boundingBox()
 const foot=await grip('腿托').boundingBox()
 await swipe(start,-75,1)
 check((await grip('靠背').getAttribute('aria-valuenow'))==='0','jitter')
 await swipe(start,-68,40,27)
 check((await grip('靠背').getAttribute('aria-valuenow'))==='22','back near miss: '+await grip('靠背').getAttribute('aria-valuenow'))
 check(Math.abs((await grip('腿托').boundingBox()).x-foot.x)<1,'unintended rotation')
 await swipe(foot,86,-60)
 check((await grip('腿托').getAttribute('aria-valuenow'))==='43','leg')
 await finger('旋转');await pause()
 check(await p.locator('.grip:visible').count()===0,'handles still visible')
 await swipe(await view.boundingBox(),-122,55)
 const yaw=await read('旋转').getAttribute('aria-valuenow')
 check(Number(yaw)<-40,'no rotation '+yaw)
 await shot('rotate')
 await finger('完成');await pause()
 check((await grip('腿托').getAttribute('aria-valuenow'))==='43','angle changed during rotation')
 check((await grip('靠背').getAttribute('aria-valuenow'))==='22','back changed during rotation')
 await swipe(await grip('腿托').boundingBox(),-60,40)
 check((await grip('腿托').getAttribute('aria-valuenow'))==='14','after rotation')
 await finger('旋转');await finger('恢复视角');await finger('完成');await pause()
 await finger('右座');await finger('一键复位');await pause()
 check(await p.locator('.grip:visible').count()===2,'selection')
 await finger('控制锁');check(await p.locator('.grip:visible').count()===0,'lock')
 results.push({width,yaw})
 }finally{await ctx.close()}
 }
 return results
}
