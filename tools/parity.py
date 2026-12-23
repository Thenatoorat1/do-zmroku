import asyncio,base64,io,sys,json
import numpy as np
from PIL import Image
from playwright.async_api import async_playwright
URL=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8765/index_gl.html'
INIT="""
window.__seed=1;window.__rngReset=(s)=>{window.__seed=s};
Math.random=function(){let t=window.__seed+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296};
"""
def dec(u):return Image.open(io.BytesIO(base64.b64decode(u.split(',')[1]))).convert('RGB')
async def snap(pg,name):
  r=await pg.evaluate("""()=>{
    if(!window.__cv2){window.__cv2=document.createElement('canvas');window.__c2d=__cv2.getContext('2d')}
    __cv2.width=cv.width;__cv2.height=cv.height;
    const glc=ctx;
    window.__rngReset(12345);render();const a=cv.toDataURL();   // GL: render wrapper beginFrame/flush
    ctx=__c2d;GLON=false;window.__rngReset(12345);render();const b=__cv2.toDataURL();ctx=glc;GLON=true;
    return[a,b]}""")
  a,b=dec(r[0]),dec(r[1]);A=np.asarray(a).astype(int);B=np.asarray(b).astype(int)
  d=np.abs(A-B).max(2);m=d.mean();big=(d>40).mean()
  Image.fromarray(np.hstack([A,B,np.repeat((np.minimum(d*4,255))[:,:,None],3,2)]).astype('uint8')).resize((a.width*3//2,a.height//2)).save(f'par_{name}.png')
  a.save(f'gl_{name}.png');b.save(f'c2_{name}.png')
  print(name,'mean diff %.3f  >40: %.3f%%'%(m,big*100))
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle'])
    pg=await b.new_page(viewport={'width':1100,'height':620});E=pg.evaluate
    pg.on('pageerror',lambda e:print('ERR',e))
    pg.on('console',lambda m:print('CON',m.text) if m.type in('error','warning') else None)
    await pg.add_init_script(INIT)
    await pg.goto(URL);await pg.wait_for_timeout(2500)
    print('GLON',await E("GLON"))
    await snap(pg,'menu')
    await pg.click('#newBtn');await pg.click('[data-pick="0"]');await pg.click('#selNext');await pg.wait_for_timeout(2500)
    await snap(pg,'base')
    await E("leaveBase();G.sel_loc='ogrodowa';mSelect()");await pg.wait_for_timeout(400)
    await pg.click('#planBtn');await pg.click('#prepGo');await pg.wait_for_timeout(3500)
    await snap(pg,'raid')
    await E("zombies.length=0;window.V=mkVeh(Object.keys(VEH)[0],player.x+260,0,true);FXO.push(V);znSpawn('smieciarz',420,-1);znSpawn('maratonczyk',300,-1);0");await pg.wait_for_timeout(1200)
    await snap(pg,'fire')
    await E("clock=1330;WX.t='storm';WX.k=1;0");await pg.wait_for_timeout(1500)
    await snap(pg,'night_storm')
    await E("clock=1330;WX.t='rain';WX.k=.8;mode='play';0");await pg.wait_for_timeout(800)
    await pg.keyboard.press('Tab');await pg.wait_for_timeout(500)
    await snap(pg,'inv')
    print('STAT',await E("JSON.stringify([ctx.stat,ctx.gl.getError(),ctx.gl.getParameter(ctx.gl.MAX_TEXTURE_SIZE)])"))
    await b.close()
asyncio.run(main())
