import sys,os,threading,http.server,functools
from playwright.sync_api import sync_playwright
OUT='/tmp/rv';os.makedirs(OUT,exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=os.environ.get('L4','/home/claude/lane4')));threading.Thread(target=srv.serve_forever,daemon=True).start()
B=f'http://127.0.0.1:{srv.server_port}/test/rv.html?'
BOT=open('/home/claude/swim/test/play.py').read().split("BOT='''")[1].split("'''")[0].replace('LCview.sim','V.sim')
n=0
def page(p,q,w=740,h=360):
    b=p.chromium.launch();g=b.new_context(viewport={'width':w,'height':h},device_scale_factor=2,has_touch=True,is_mobile=True).new_page()
    g.on('pageerror',lambda e:print(q,'ERR',e));g.on('console',lambda m:m.type=='error' and print(q,m.text));g.goto(B+q);g.wait_for_timeout(400);return b,g
def shot(g,t): g.screenshot(path=f'{OUT}/{t}.png')
def clock(g,t): g.wait_for_function('t=>V.sim.clock>=t||document.querySelector(".rv-board")',arg=t,timeout=120000)
def sheet(names,out,cols=3):
    from PIL import Image
    o=Image.new('RGB',(cols*700,((len(names)+cols-1)//cols)*345))
    for i,x in enumerate(names):
        a=Image.open(f'{OUT}/{x}.png').convert('RGB');a.thumbnail((696,341));o.paste(a,((i%cols)*700,(i//cols)*345))
    o.save(out)
