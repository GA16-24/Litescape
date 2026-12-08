import json,numpy as np,sys,os
from PIL import Image
R=os.environ['ROOT']+'/';S=json.load(open(R+'states.json'));V=R+'vanilla/assets/minecraft/textures/'
def lab(rgb):
    c=np.asarray(rgb)/255;c=np.where(c>.04045,((c+.055)/1.055)**2.4,c/12.92)
    x=c@np.array([[.4124,.2126,.0193],[.3576,.7152,.1192],[.1805,.0722,.9505]])/np.array([.9505,1,1.089])
    f=np.where(x>.008856,np.cbrt(x),7.787*x+16/116);return np.array([116*f[1]-16,500*(f[0]-f[1]),200*(f[1]-f[2])])
def avg(f):
    im=Image.open(f).convert('RGBA');a=np.asarray(im.crop((0,0,im.width,min(im.width,im.height)))).astype(float).reshape(-1,4);w=a[:,3:]
    return (a[:,:3]*w).sum(0)/w.sum() if w.sum() else None
for n,p in dict(gen='sets/gen/').items():
    d=[]
    for t in S['tex']:
        i=t['id'].split(':')[1];f=R+p+i+'.png'
        if not i.startswith('block/') or not os.path.exists(f):continue
        a,b=avg(V+i+'.png'),avg(f)
        if a is None or b is None:continue
        d.append((float(np.linalg.norm(lab(a)-lab(b))),i[6:]))
    x=np.array([k for k,_ in d]);print(n,len(d),'median colour difference %.1f'%np.median(x),'clearly different (>20): %d%%'%((x>20).mean()*100),[i for k,i in sorted(d)[::-1] if 'planks' in i or 'concrete' in i or 'wool' in i or 'terracotta' in i][:10])
