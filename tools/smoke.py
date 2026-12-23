import asyncio,sys
from playwright.async_api import async_playwright
async def run(url):
  async with async_playwright() as p:
    b=await p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg=await b.new_page(viewport={'width':1100,'height':620});E=pg.evaluate;errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    await pg.goto(url);await pg.wait_for_timeout(1500)
    await pg.click('#newBtn');await pg.click('[data-pick="0"]');await pg.click('#selNext');await pg.wait_for_timeout(1500)
    await E("leaveBase();G.sel_loc='ogrodowa';mSelect()");await pg.wait_for_timeout(300)
    await pg.click('#planBtn');await pg.click('#prepGo');await pg.wait_for_timeout(2500)
    await E("player.x+=200;0");
    for k in ['ArrowRight']*1:
      await pg.keyboard.down(k);await pg.wait_for_timeout(2500);await pg.keyboard.up(k)
    print(url,'GLON',await E("GLON"),'mode',await E("mode"),'errs',errs)
    await pg.screenshot(path='smoke_%s.png'%('gl' if 'gl=0' not in url else '2d'))
    await b.close()
for u in ['http://localhost:8765/index.html','http://localhost:8765/index.html?gl=0']:asyncio.run(run(u))
