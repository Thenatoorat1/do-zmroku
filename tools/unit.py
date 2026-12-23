import asyncio,base64,io
import numpy as np
from PIL import Image
from playwright.async_api import async_playwright
def dec(u):return Image.open(io.BytesIO(base64.b64decode(u.split(',')[1]))).convert('RGB')
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg=await b.new_page();pg.on('pageerror',lambda e:print('ERR',e));pg.on('console',lambda m:print('CON',m.text) if 'GL Driver' not in m.text else None)
    await pg.goto('http://localhost:8765/_unit.html');await pg.wait_for_timeout(500)
    r=await pg.evaluate("run()");A,B=dec(r[0]),dec(r[1])
    d=np.abs(np.asarray(A).astype(int)-np.asarray(B).astype(int)).max(2)
    print('mean',d.mean(),'>40',(d>40).mean()*100)
    W=Image.new('RGB',(1800,400));W.paste(A,(0,0));W.paste(B,(600,0));W.paste(Image.fromarray(np.minimum(d*3,255).astype('uint8')).convert('RGB'),(1200,0));W.save('unit_out.png')
    await b.close()
asyncio.run(main())
