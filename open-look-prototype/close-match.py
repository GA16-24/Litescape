import sys,os,glob,numpy as np
from PIL import Image
V=os.environ['ROOT']+'/vanilla/assets/minecraft/textures/block'
def load(f,n=16):
    im=Image.open(f).convert('RGBA');w=im.width;im=im.crop((0,0,w,min(w,im.height)));return np.asarray(im.resize((n,n),Image.BOX)).astype(float)
g=lambda a:a[...,:3]@[.299,.587,.114]
names=[os.path.basename(f) for f in glob.glob(V+'/*.png')]
for P in sys.argv[1:]:
    c=[];same=0;sz={}
    for n in names:
        f=P+'/'+n
        if not os.path.exists(f):continue
        try:
            w=Image.open(f).width;sz[w]=sz.get(w,0)+1;k=min(16,w) if w>=8 else 8
            v,p=load(V+'/'+n,k),load(f,k)
        except Exception:continue
        m=(v[...,3]>0)&(p[...,3]>0)
        if m.sum()<20:continue
        a,b=g(v)[m],g(p)[m]
        if a.std()<2 or b.std()<.8:continue
        c.append(np.corrcoef(a,b)[0,1])
    c=np.array(c);print(f"{P.split('/packs/')[-1].split('/')[0][:28]:28} n={len(c):5} median={np.median(c) if len(c) else 0:.2f} >.9:{(c>.9).mean()*100 if len(c) else 0:4.0f}% >.75:{(c>.75).mean()*100 if len(c) else 0:4.0f}%  sizes={dict(sorted(sz.items(),key=lambda x:-x[1])[:3])}")
