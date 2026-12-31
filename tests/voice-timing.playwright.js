async page=>{
 const ctx=await page.context().browser().newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true})
 try{
  const p=await ctx.newPage()
  p.setDefaultTimeout(10000)
  await p.goto(page.url())
  const mic=p.locator('.voice-trigger')
  const check=(ok,why)=>{if(!ok)throw Error(why)}
  const phase=name=>p.locator('.voice-feedback[data-phase="'+name+'"]').waitFor()
  const shot=name=>p.screenshot({path:'output/playwright/'+name+'.png',scale:'css'})
  const start=async scenario=>{
    // Choose a branch in this one isolated click. Timing within the branch stays random.
    await mic.evaluate((el,value)=>{
      const random=Math.random
      let first=true
      try{
        Math.random=()=>{if(first){first=false;return value}return random()}
        el.click()
      }finally{Math.random=random}
    },scenario)
    await phase('waiting')
  }
  const pose=async()=>[await p.locator('output').allInnerTexts(),await p.locator('.tile').allInnerTexts(),await p.locator('.seat-switch [aria-pressed=true]').innerText()].join('/')
  const log=[]
  await mic.waitFor()
  const initial=await pose()
  await start(.90)
  await phase('prompt')
  await p.waitForTimeout(320);await shot('still-listening')
  await phase('silence')
  await p.waitForTimeout(500);await shot('silence')
  check(await pose()===initial,'silent activation changed state')
  log.push(await p.locator('.voice-confirm').innerText())
  await start(.98)
  await phase('processing')
  await p.waitForTimeout(380);await shot('slow')
  await phase('unclear')
  await p.waitForTimeout(510);await shot('unclear')
  check(await pose()===initial,'failed recognition changed state')
  log.push(await p.locator('.voice-confirm').innerText())
  await start(.75)
  await phase('prompt')
  await phase('listening')
  await phase('recognizing')
  await phase('heard')
  check((await p.locator('.voice-caption strong').innerText()).includes('左座按摩二档'),'failure skipped command')
  await phase('done')
  check((await p.locator('.tile.massage').innerText()).includes('2 档'),'retry failed')
  log.push(await p.locator('.voice-confirm').innerText())
  const after=await pose()
  await start(.83)
  await phase('processing')
  await mic.tap()
  await p.waitForTimeout(4550)
  check(!await p.locator('.voice-feedback').count()&&await pose()===after,'cancelled command executed')
  await start(.84)
  await phase('processing')
  await phase('heard')
  await phase('done')
  check((await p.locator('output').allInnerTexts()).join(',')==='30°,45°','slow command failed')
  log.push(await p.locator('.voice-confirm').innerText())
  return log
 }finally{await ctx.close()}
}
