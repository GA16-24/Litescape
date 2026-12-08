"""Litescape's own generated block textures, prototype. Every pixel comes from the colours and painters below and from
where the block table's quads sample each sheet (UV rectangles); no game image is read. gen.py <states.json> <outdir> [flat]"""
import json,re,sys,os,zlib,numpy as np
from PIL import Image
S=json.load(open(sys.argv[1]));OUT=sys.argv[2];FLAT='flat' in sys.argv
def h(s):return tuple(int(s[i:i+2],16) for i in (0,2,4))
DYE=dict(white='e6e8e8',orange='ee8234',magenta='c257b8',light_blue='55b4dc',yellow='f3c93f',lime='80c433',pink='ee98b2',gray='4b5056',light_gray='9c9c95',cyan='2a9094',purple='7d40ae',blue='3f4ba2',brown='7b5338',green='5c7734',red='a93733',black='202127')
WOOD=dict(oak='b89462',spruce='7a5833',birch='d2c08c',jungle='b0805b',acacia='b4653c',dark_oak='4b341d',mangrove='7f3e38',cherry='e4b8b0',bamboo='ccb35a',crimson='743854',warped='35756f',pale_oak='e3dad6',poplar='cbb987')
BARK=dict(oak='6e5736',spruce='43301c',birch='dcdbd3',jungle='5b4822',acacia='6b645c',dark_oak='3c2e1c',mangrove='5a4232',cherry='3d2530',bamboo='8aa040',crimson='62263d',warped='42405a',pale_oak='5c524f',poplar='92958c')
COP=dict(copper='c2704f',exposed='a2806a',weathered='6f9c72',oxidized='55a487')
DK='|'.join(sorted(DYE,key=len,reverse=True));WK='|'.join(sorted(WOOD,key=len,reverse=True))
rng=None
def A(c):return np.array(h(c) if isinstance(c,str) else c,float)
def img(c,n=16):a=np.zeros((n,n,4));a[...,:3]=A(c);a[...,3]=255;return a
def q(v,steps):return np.round(v*steps)/steps
def smooth(n,f):
    """tileable value noise, n px, f cells, -1..1"""
    g=rng.random((f,f));t=np.arange(n)*f/n;i=t.astype(int)%f;u=t%1;u=u*u*(3-2*u)
    r=lambda y,x:g[np.ix_(y%f,x%f)]
    U=u[None,:];V=u[:,None]
    return 2*((r(i,i)*(1-U)+r(i,i+1)*U)*(1-V)+(r(i+1,i)*(1-U)+r(i+1,i+1)*U)*V)-1
def shade(a,m):a=a.copy();a[...,:3]=np.clip(a[...,:3]*(1+np.asarray(m)[...,None]),0,255);return a
def noise(c,amt=.07,f=8,fine=.5):
    if FLAT:return img(c)
    v=q((1-fine)*smooth(16,f)+fine*(rng.random((16,16))*2-1),3);return shade(img(c),v*amt*1.5)
def frame(a,hi=.12,lo=-.16):
    if FLAT:return a
    m=np.zeros((16,16));m[0,:]=hi;m[:,0]=hi;m[-1,:]=lo;m[:,-1]=lo;return shade(a,m)
def lines(a,rows,off,amt):
    m=np.zeros((16,16))
    for y in rows:m[y%16,:]=amt
    for (y0,y1,x) in off:m[y0:y1,x%16]=amt
    return shade(a,m)
def planks(c):
    if FLAT:return img(c)
    a=img(c);m=np.zeros((16,16))
    for k in range(4):
        m[k*4:k*4+4]+=q(rng.random()*2-1,2)*.045
        for _ in range(3):
            x=rng.integers(16);l=rng.integers(3,7);m[k*4+rng.integers(3),np.arange(x,x+l)%16]-=.07
        m[k*4]+=.06;m[k*4+3]-=.24
        x=(5 if k%2 else 12)+rng.integers(-1,2);m[k*4:k*4+3,x]-=.18
    return shade(a,m)
def bricks(c,w=8,hh=4,mortar=-.28,var=.06,tall=False):
    if FLAT:return img(c)
    a=noise(c,.03);m=np.zeros((16,16))
    for k in range(16//hh):
        o=(k%2)*w//2
        for j in range(16//w):
            x=(o+j*w+np.arange(w))%16;v=q(rng.random()*2-1,2)*var
            m[k*hh:k*hh+hh,x[0]:x[0]+1]+=0
            for xx in x:m[k*hh:k*hh+hh,xx]+=v
            m[k*hh,x]+=.08;m[k*hh:k*hh+hh,x[-1]]=mortar
        m[k*hh+hh-1]=mortar
    return shade(a,m)
def cobble(c,n=10,gap=-.3):
    if FLAT:return img(c)
    p=rng.random((n,2))*16;yy,xx=np.mgrid[0:16,0:16]
    d=[];
    for (y,x) in p:
        dy=np.abs(yy-y);dx=np.abs(xx-x);d.append(np.hypot(np.minimum(dy,16-dy),np.minimum(dx,16-dx)))
    d=np.array(d);o=np.sort(d,0);i=d.argmin(0);v=q(rng.random(n)*2-1,3)*.09
    m=v[i];m=np.where(o[1]-o[0]<1.1,gap,m)
    up=np.roll(m,1,0);m=np.where((m>gap)&(up==gap),m+.1,m);return shade(a:=noise(c,.03),m)
def bark(c):
    if FLAT:return img(c)
    m=np.zeros((16,16))
    for x in range(16):m[:,x]=q(rng.random()*2-1,2)*.1
    for _ in range(9):
        x=rng.integers(16);y=rng.integers(16);l=rng.integers(3,8);m[np.arange(y,y+l)%16,x]-=.17
    return shade(img(c),m)
def rings(c,b):
    a=img(c)
    if not FLAT:
        yy,xx=np.mgrid[0:16,0:16];r=np.maximum(abs(yy-7.5),abs(xx-7.5));rr=np.hypot(yy-7.5,xx-7.5)*.5+r*.5
        a=shade(a,np.where(rr.astype(int)%2==0,-.1,.03))
    if b is not None:
        k=np.zeros((16,16),bool);k[0]=k[-1]=k[:,0]=k[:,-1]=True;a[k,:3]=A(b)
    return a
def spots(a,c,n=6,r=1.4,hi=.25):
    if FLAT:n=5;r=1.8
    yy,xx=np.mgrid[0:16,0:16]
    cells=[(y,x) for y in (3,8,12) for x in (3,8,13)];rng.shuffle(cells)
    for (y,x) in cells[:n]:
        y+=rng.integers(-1,2);x+=rng.integers(-1,2);R=r*(.8+rng.random()*.5)
        k=np.hypot(yy-y,(xx-x)*.9)<R;s=np.hypot(yy-y-1,xx-x-1)<R
        a[s&~k,:3]*=.75;a[k,:3]=A(c);t=k&~np.roll(k,1,0);a[t,:3]=np.clip(A(c)*(1+hi),0,255)
    return a
def clear():return np.zeros((16,16,4))
def put(a,x,y,c,w=1,hh=1):a[max(0,y):y+hh,max(0,x):x+w]=[*A(c),255]
def glass(c=None):
    a=clear()
    if c is None:
        a[0,:]=a[:,0]=[*A('e4f3f5'),255];a[-1,:]=a[:,-1]=[*A('b4d2d8'),255]
        for k in range(4):put(a,3+k,6-k,'ffffff')
    else:
        a[...]=[*A(c),110];a[0,:]=a[-1,:]=a[:,0]=a[:,-1]=[*A(c),190]
    return a
def leaves(c,holes=.22):
    v=smooth(16,8)+rng.random((16,16))*.9;a=shade(img(c),q(np.clip(v*.6,-1,1),4)*.42) if not FLAT else img(c)
    k=v<np.quantile(v,holes);a[k]=0;return a
def blades(c,n=9,top=2,spread=1):
    a=clear()
    for i in range(n):
        x=rng.integers(1,15);l=rng.integers(16-top-7,16-top+1);d=rng.choice([-1,0,1])*spread;s=.8+rng.random()*.3
        for k in range(l):put(a,int(np.clip(x+d*k*k/90,0,15)),15-k,np.clip(A(c)*s*(.85+.25*k/l),0,255))
    return a
def flower(head,stem='5f9a3c',y=6,shape=0):
    a=clear()
    for k in range(y,16):put(a,8 if k%5 else 7,k,stem)
    for (x,yy) in ((6,12),(5,11),(9,13),(10,12)):put(a,x,yy,A(stem)*1.12)
    H=A(head);k=[(0,0)]+[(dx,dy) for dx in range(-2,3) for dy in range(-2,3) if abs(dx)+abs(dy)<=(3 if shape else 2)]
    for dx,dy in k:put(a,8+dx,y-1+dy,np.clip(H*(1.12 if dy<0 else .88),0,255))
    put(a,8,y-1,np.clip(H*.6+A('f5d860')*.4,0,255) if not shape else H*.55);return a
def bush(c,bits=None,low=3):
    a=leaves(c,.2);yy,xx=np.mgrid[0:16,0:16];k=((xx-7.5)/7.5)**2+((yy-(low+16)/2)/((16-low)/2+.5))**2>1;a[k]=0
    if bits:
        for _ in range(6):put(a,rng.integers(3,12),rng.integers(low+2,13),bits,2,2)
    return a
def door(c,top,metal=False):
    a=img(c) if metal else planks(c);a=frame(a,.14,-.25)
    if not FLAT:
        m=np.zeros((16,16));m[:,3]=m[:,12]=-.18;m[(14 if top else 1),:]-=.2;a=shade(a,m)
    if top:
        for x0 in (4,9):a[3:10,x0:x0+3]=0
    else:put(a,12,1,'3a3632',2,2)
    return a
def trap(c,metal=False):
    a=frame(img(c) if metal else planks(c),.14,-.25)
    for y,x in ((3,3),(3,9),(9,3),(9,9)):a[y:y+4,x:x+4]=0
    return a
def glow(c,core='fffbe0'):
    a=frame(img(c),.1,-.15);yy,xx=np.mgrid[0:16,0:16];r=np.hypot(yy-7.5,xx-7.5)[...,None]/9
    a[...,:3]=a[...,:3]*np.clip(r,0,1)+A(core)*(1-np.clip(r,0,1));return a
def glaz(c):
    a=img(c);B=A(c);yy,xx=np.mgrid[0:16,0:16];r=np.hypot(yy,xx);r2=np.hypot(15-yy,15-xx)
    lite=np.clip(B*.35+A('ffffff')*.65,0,255);dark=B*.6
    a[(r>7)&(r<10),:3]=lite;a[(r>=10)&(r<11.5),:3]=dark;a[r2<5,:3]=dark;a[r2<3,:3]=lite;a[r<4,:3]=A('f2e3b0')
    return a
# ---- rules: first match wins -----------------------------------------------------------------------------------------
STONE=[('smooth_basalt','4b4b50'),('deepslate','525257'),('polished_blackstone','39353f'),('blackstone','2f2b35'),('basalt','55555a'),('granite','9a6d5b'),('diorite','c0c0c1'),('andesite','8b8d8c'),('tuff','6f716a'),('calcite','dfe1dd'),('red_sandstone','bd6a2c'),('sandstone','dccfa2'),('mossy_cobblestone','6f7d5c'),('cobblestone','828282'),('mossy_stone','738063'),('stone','858585'),('red_nether','4c1114'),('nether_brick','331c24'),('mud','8b6c51'),('packed_mud','8f6d50'),('end_stone','dcdea6'),('purpur','aa7fab'),('dark_prismarine','38604f'),('prismarine','67a199'),('quartz','ece6df'),('resin','e2722a'),('sulfur','d3c655'),('cinnabar','a54a3b'),('dripstone','876b5d'),('brick','9b6554')]
SOLID=dict(dirt='86614a',coarse_dirt='775740',rooted_dirt='8a6550',podzol_top='5c4022',podzol_side='86614a',mycelium_top='73686d',mycelium_side='86614a',mud='3d3a3e',clay='a1a7b3',sand='dbd0a4',red_sand='bf6a2b',gravel='857f7d',snow='f2f8f8',powder_snow='f5fafa',ice='94baf2',packed_ice='8fb6f0',blue_ice='79a9f4',moss_block='5c7230',pale_moss_block='6d736c',soul_sand='54423a',soul_soil='4b3a30',netherrack='6e3232',magma='8f4526',bedrock='545454',obsidian='17111f',crying_obsidian='2a1140',sculk='0e2029',sponge='c5c24e',wet_sponge='abb146',hay_block_side='b8952a',hay_block_top='c9a636',bone_block_side='dedac2',bone_block_top='d3cfb4',nether_wart_block='761719',warped_wart_block='1b7879',amethyst_block='8a66bd',budding_amethyst='8661b5',honeycomb_block='e59a25',dried_kelp_side='36402b',dried_kelp_top='36402b',dried_kelp_bottom='36402b',mushroom_stem='cfc8bb',brown_mushroom_block='98745a',red_mushroom_block='c83a36',mushroom_block_inside='cda97f',melon_side='73942a',melon_top='71922c',pumpkin_side='c87a24',pumpkin_top='c97f2c',cactus_side='578a38',cactus_top='5f9440',cactus_bottom='8fae64',terracotta='99604a',packed_mud='8f6d50',netherite_block='443f42',ancient_debris_side='5f433c',ancient_debris_top='63473f',dragon_egg='120a18',muddy_mangrove_roots_side='463b30',muddy_mangrove_roots_top='463b30',raw_iron_block='a98a6d',raw_copper_block='9b6a4e',raw_gold_block='dea531',composter_compost='5b4426',composter_ready='6b5430',farmland='7c573d',farmland_moist='51331e',heavy_core='555b63',lava_still='e2661a',water_still='b4b4b4',frosted_ice='94baf2',tinted_glass='2b2730',straw_bed='c5a43c')
METAL=dict(iron_block='dedede',gold_block='f5d242',diamond_block='6ce6df',emerald_block='35cf61',lapis_block='2a51a4',redstone_block='b5200b',coal_block='1b1b1b',slime_block='75c064')
ORE=dict(gold='f6d84b',iron='d8a98a',coal='2a2a2a',lapis='2c57b8',diamond='59e4dc',redstone='d62314',emerald='2fd061',copper='dd7b52',quartz='ece6df')
FL=dict(dandelion='f7d93c',golden_dandelion='ffc23a',poppy='d8322c',blue_orchid='35a8e8',allium='b977ee',azure_bluet='f1f2ea',red_tulip='d8402e',orange_tulip='ef8a36',white_tulip='eef0f0',pink_tulip='eeb4d8',oxeye_daisy='f6f6f0',cornflower='4c6ee0',wither_rose='2a2428',lily_of_the_valley='f6f6f6',torchflower='ef8a2a',open_eyeblossom='ee8a3a',closed_eyeblossom='8d8d92')
COR=dict(tube='3658d0',brain='d65a9c',bubble='a32aa8',fire='b02a34',horn='d8c63f')
TINTED=('oak','spruce','birch','jungle','acacia','dark_oak','mangrove')
def stone(n):
    for k,c in STONE:
        if k in n:return c
WARM='96602f'
def paint(n):
    m=lambda p:re.search(p,n)
    if (g:=m(rf'^({DK})_(.*)$')):
        c=DYE[g[1]];r=g[2]
        if r=='wool':return noise(c,.07,16,.3)
        if r=='concrete':return noise(c,.015)
        if r=='concrete_powder':return noise(c,.07,16,.9)
        if r=='terracotta':return noise((A(c)*.62+A('99604a')*.38),.025)
        if r=='glazed_terracotta':return glaz(c)
        if r=='stained_glass':return glass(c)
        if r=='stained_glass_pane_top':a=img(c);a[...,3]=190;return a
        if r.startswith('candle'):return noise(c,.06)
        if r.startswith('bed_'):
            a=noise(c,.06,16,.3)
            if r=='bed_head_up':a[0:8]=noise('eceded',.03)[0:8]
            elif 'up' not in r:
                a[:]=planks(WOOD['oak']);a[7:13]=noise(c,.06,16,.3)[7:13];a[0:6]=noise(c,.06)[0:6]
            return a
    if (g:=m(rf'^(stripped_)?({WK})_(.*)$')):
        st,w,r=g[1],g[2],g[3];P=WOOD[w];B=BARK[w]
        if r in('planks','mosaic','fence','fence_gate','sign','shelf','hanging_sign'):
            a=planks(P)
            if r=='mosaic':a=bricks(P,4,4,-.2)
            if r=='hanging_sign':a=planks(A(P)*.9)
            return a
        if r in('log','stem','block','stalk'):return bark(A(P)*1.0) if st else (bark(B) if w!='birch' else spots(noise(B,.03),'3a3835',4,1.2,0))
        if r in('log_top','stem_top','block_top'):return rings(P,A(P)*.82 if st else B)
        if r=='leaves':
            if w in TINTED:return leaves('b8b8b8')
            return leaves(dict(cherry='eeb0cf',pale_oak='7a8278',poplar='d9b83a').get(w,'6f9a3a'))
        if r=='door_top':return door(P,True)
        if r=='door_bottom':return door(P,False)
        if r=='trapdoor':return trap(P)
        if r=='sapling' or 'propagule' in r:return bush(dict(cherry='eeb0cf').get(w,'5f8d3a'),low=4)
        if r.startswith('roots'):return blades(P,10,5)
        if r.startswith('fungus'):return flower('b8352a' if w=='crimson' else '1f9a8c','c8a88c',7,1)
        if r=='nylium':return noise('84222a' if w=='crimson' else '2c7268',.12)
        if r=='nylium_side':a=noise('6e3232',.1);a[:4]=noise('84222a' if w=='crimson' else '2c7268',.12)[:4];return a
        if 'leaves' in r or 'leaf' in r:return blades('6d9a34',8,3,2)
    if (g:=m(r'^(dead_)?(tube|brain|bubble|fire|horn)_coral(.*)$')):
        c='86807c' if g[1] else COR[g[2]];return noise(c,.14) if g[3]=='_block' else bush(c,low=4)
    if (g:=m(r'^(?:waxed_)?(exposed_|weathered_|oxidized_)?(.*copper.*|lightning_rod.*)$')) and 'ore' not in n and 'raw' not in n and 'torch' not in n:
        c=COP[(g[1] or 'copper_')[:-1]];r=g[2]
        if 'door_top' in r:return door(c,True,True)
        if 'door_bottom' in r:return door(c,False,True)
        if 'trapdoor' in r:return trap(c,True)
        if 'grate' in r:
            a=frame(noise(c,.05))
            for y in range(2,14,4):
                for x in range(2,14,4):a[y:y+2,x:x+2]=0
            return a
        if 'bars' in r:return bars(c)
        if 'chain' in r:return chain(c)
        if 'bulb' in r:return frame(glow(c,'ffe6a0' if 'lit' in r else A(c)*.6))
        if 'lantern' in r:return lantern(c,'a8f0b8')
        if 'cut' in r:return bricks(c,8,8,-.16,.03)
        return frame(noise(c,.04),.1,-.1)
    if n in FL:return flower(FL[n])
    if (g:=m(r'^(.*)_ore$')):
        k=g[1];base=noise('525257',.06) if 'deepslate' in k else noise('6e3232',.1) if 'nether' in k else noise('858585',.06)
        return spots(base,ORE[k.split('_')[-1]])
    if n in METAL:a=frame(frame(noise(METAL[n],.02),.12,-.18),.1,-.1);a[...,3]=200 if n=='slime_block' else 255;return a
    if n=='grass_block_top':return noise('b0b0b0',.12)
    if n=='grass_block_side':
        a=noise(SOLID['dirt'],.09);t=noise('6d9b45',.1)
        for x in range(16):a[:3+rng.integers(2),x]=t[0,x]
        return a
    if n=='grass_block_side_overlay':
        a=clear();t=noise('b0b0b0',.12)
        for x in range(16):a[:3+rng.integers(2),x]=t[:5,x][:1]
        return a
    if n=='grass_block_snow':a=noise(SOLID['dirt'],.09);a[:4]=A('f2f8f8').tolist()+[255];return a
    if n=='dirt_path_top':return noise('9b8048',.08)
    if n=='dirt_path_side':a=noise(SOLID['dirt'],.09);a[:3]=noise('9b8048',.08)[:3];return a
    if n in('podzol_side','mycelium_side'):a=noise(SOLID['dirt'],.09);a[:4]=noise(SOLID[n.replace('side','top')],.1)[:4];return a
    if n in SOLID:
        if n in('gravel',):return cobble(SOLID[n],16,-.18)
        if n.startswith('hay'):return frame(bark(SOLID[n])) if 'side' in n else noise(SOLID[n],.1)
        a=noise(SOLID[n],.04 if n in('snow','terracotta','powder_snow','clay','water_still') else .09)
        if n in('water_still',):a[...,3]=165
        if n in('ice','frosted_ice'):a[...,3]=190
        if n=='tinted_glass':a[...,3]=200
        if n in('sand','red_sand'):a=noise(SOLID[n],.05,16,.6)
        return a
    if m(r'^suspicious_sand'):return noise(SOLID['sand'],.1)
    if m(r'^suspicious_gravel'):return cobble(SOLID['gravel'],16,-.18)
    if n=='glass':return glass()
    if n=='glass_pane_top':return img('cfe6ea')
    if n in('azalea_leaves','flowering_azalea_leaves') or n.endswith('poplar_leaves'):
        a=leaves('6b8c34' if 'azalea' in n else dict(orange='dd8a30',yellow='e0bf3c',red='b8442e').get(n.split('_')[0],'c9a93a'))
        if 'flowering' in n:
            for _ in range(6):put(a,rng.integers(1,14),rng.integers(1,14),'d46ad0',2,2)
        return a
    if m(r'_bricks|^bricks|_tiles'):
        c=stone(n) or '8a8a8a'
        if 'tile' in n:a=bricks(A(c)*.85,8,8,-.3,.07)
        else:a=bricks(c,8,4 if n in('bricks','resin_bricks','nether_bricks','red_nether_bricks','mud_bricks') else 8,-.26)
        if 'chiseled' in n:a=chisel(c)
        if 'cracked' in n and not FLAT:
            k=np.zeros((16,16));x=3
            for y in range(2,14):x=(x+rng.integers(-1,3))%16;k[y,x]=-.35
            a=shade(a,k)
        return a
    if 'chiseled' in n and 'bookshelf' not in n:return chisel(stone(n) or 'b0b0b0')
    if m(r'polished_|^cut_|quartz_block|smooth_stone|purpur_pillar_top|quartz_pillar_top|sandstone_top|lodestone|reinforced'):
        c=stone(n) or '9a9a9a'
        if 'smooth_stone' in n:c='a0a0a0'
        a=frame(noise(c,.025),.09,-.14)
        if n=='smooth_stone_slab_side':a=lines(a,[7,8],[],-.12)
        return a
    if 'pillar' in n:return frame(bark(stone(n) or 'd8d8d8'))
    if n in('cobblestone','mossy_cobblestone','cobbled_deepslate'):return cobble(stone(n))
    if n in('sandstone','red_sandstone'):return lines(noise(stone(n),.04),[3,9],[],-.1)
    if n=='prismarine':return cobble(stone(n),12,-.15)
    if (c:=stone(n)) and not m('cutter|redstone|grindstone|glowstone|lodestone'):
        if 'pointed' in n or 'spike' in n:
            a=clear();w={'tip':3,'merge':4,'frustum':6,'middle':8,'base':10}[[k for k in('merge','tip','frustum','middle','base') if k in n][0]]
            t=noise(c,.1);x=8-w//2;a[:,x:x+w]=t[:,x:x+w]
            if 'tip' in n:
                for y in range(16):
                    yy=y if 'down' in n else 15-y
                    if y>11:a[yy]=0
                    elif y>7:ww=1;b=a[yy].copy();a[yy]=0;a[yy,7:9]=b[7:9]
            return a
        if 'basalt_side' in n or n=='deepslate':return shade(bark(c),0) if 'side' in n else noise(c,.07,16,.4)
        return noise(c,.07)
    # --- plants
    if m(r'^(short_grass|fern|tall_grass|large_fern|seagrass|tall_seagrass|bush$)'):
        c='5d8f52' if 'seagrass' in n else 'b4b4b4';return blades(c,11,0 if 'bottom' in n else 4) if n!='bush' else bush(c)
    if m('dry_grass|dead_bush|shrub|hanging_roots'):return blades('b4935a',9,4,2)
    if m('wheat'):
        s=int(n[-1]);return blades('b9a13c' if s>6 else '6f9a35',11,14-2*s if s<7 else 1)
    if m(r'^(carrots|potatoes|beetroots|nether_wart_stage|torchflower_crop|pitcher_crop|sweet_berry|attached|melon_stem|pumpkin_stem|cocoa)'):
        return bush('8f2a2a' if 'wart' in n else 'b4b4b4' if 'stem' in n else '5d9638',low=7,bits='b02a3a' if 'berry' in n else None)
    if m('lilac|rose_bush|peony|sunflower|pitcher_plant'):
        c=dict(lilac='c69ad0',rose_bush='c8332c',peony='e8b8e0').get(re.sub('_(top|bottom)$','',n))
        if 'sunflower_front' in n:
            a=clear();yy,xx=np.mgrid[0:16,0:16];r=np.hypot(yy-7.5,xx-7.5);a[r<7.5]=[*A('f5c832'),255];a[r<4]=[*A('6b4a24'),255];return a
        return bush('568a38',bits=c,low=1) if c else flower('6b9a3a')
    if m('mushroom$'):return flower('c8352c' if 'red' in n else '96704f','dccdb0',9,1)
    if m('vine|lichen|sculk_vein|kelp|weeping|twisting|hanging_moss|moss_carpet|sprouts|dripleaf|lily_pad|azalea|petals|wildflowers|leaf_litter|berry|firefly|chorus_plant|pale_moss'):
        c='b4b4b4' if n in('vine','lily_pad') else '8a5c8a' if 'chorus' in n else '1c6a78' if 'sculk' in n else '8c1f20' if 'weeping' in n else '1f8a78' if m('twisting|sprouts') else 'eba6cf' if n=='pink_petals' else 'f2d860' if n=='wildflowers' else '8a5a36' if 'litter' in n else '9aa39a' if 'pale' in n else '7aa088' if 'lichen' in n else '5d8c3a'
        return leaves(c,.45)
    if n=='sugar_cane':
        a=clear()
        for x in (2,6,10,13):
            for y in range(16):put(a,x,y,A('8fbf6a')*(.75 if y%5==0 else 1),2)
        return a
    if n=='bamboo_stage0':return blades('6d9a34',5)
    # --- fittings
    if n=='cobweb':
        a=clear()
        for k in range(16):put(a,k,k,'e6e6e6');put(a,15-k,k,'e6e6e6');put(a,k,7,'e6e6e6');put(a,7,k,'e6e6e6')
        return a
    if m('torch'):
        a=clear();put(a,7,8,'8a6a3c',2,8);put(a,7,6,dict(soul='58d8e0',copper='7ae0a0').get(n.split('_')[0],'ff3018' if n=='redstone_torch' else '5a1a10' if 'redstone' in n else 'ffd84a'),2,2);return a
    if n=='ladder':
        a=clear();put(a,2,0,'8f6a3e',2,16);put(a,12,0,'8f6a3e',2,16)
        for y in (2,6,10,14):put(a,1,y,'a87e4c',14,1);put(a,1,y+1,'7a5832',14,1)
        return a
    if m('rail'):
        a=clear();c='dca83a' if 'powered' in n else '9a3a30' if m('activator|detector') else '9a9a9a'
        for y in (1,5,9,13):put(a,1,y,'76562f',14,2)
        if n=='rail_corner':
            for k in range(16):put(a,int(2+14-np.sqrt(max(0,196-k*k))) if k<14 else 13,15-k,c);
        put(a,2,0,c,2,16);put(a,12,0,c,2,16)
        if '_on' in n:put(a,7,0,'ff4030',2,16)
        return a
    if m('redstone_dust'):
        a=clear();t=noise('d8d8d8',.15)
        if 'dot' in n:a[5:11,5:11]=t[5:11,5:11]
        elif 'line' in n:a[:,7:9]=t[:,7:9]
        return a
    if m('repeater|comparator'):
        on=n.endswith('_on');a=frame(noise('a0a0a0',.025),.09,-.14);put(a,7,3,'d0281a' if on else '6a1c14',2,10)
        if 'comp' in n:put(a,4,11,'d0281a' if on else '6a1c14',2,2);put(a,10,11,'d0281a' if on else '6a1c14',2,2)
        return a
    if n=='iron_bars':return bars('a2a6a6')
    if n=='iron_chain':return chain('4b505c')
    if n=='lantern':return lantern('4a4f58','ffc85a')
    if n=='soul_lantern':return lantern('4a4f58','62e2e8')
    if n=='iron_door_top':return door('c6c6c6',True,True)
    if n=='iron_door_bottom':return door('c6c6c6',False,True)
    if n=='iron_trapdoor':return trap('c6c6c6',True)
    if m('fire'):
        a=clear()
        for x in range(16):
            l=int(5+9*abs(np.sin(x*1.3))+rng.integers(2));col='48c8d8' if 'soul' in n else 'ff9a20'
            for k in range(l):put(a,x,15-k,A(col)*(1-.4*k/l) if k>3 else A('ffe080'))
        return a
    if m('nether_portal'):a=noise('7a2ad0',.15);a[...,3]=170;return a
    if m('lever'):a=noise('7a5c38',.06);a[:,:7]=0;a[:,9:]=0;a[:6]=0;return a
    if m('tripwire$'):a=clear();a[0:2]=[*A('b0b0b0'),255];return a
    if m('spawner'):a=bars('1e2c38');return a
    if m('scaffolding'):
        a=planks(WOOD['bamboo']) if 'top' in n else clear()
        if 'side' in n:put(a,0,0,'b49a48',2,16);put(a,14,0,'b49a48',2,16);put(a,0,0,'c4aa58',16,2)
        if 'bottom' in n:a=frame(planks(WOOD['bamboo']));a[3:13,3:13]=0
        return a
    if m('bookshelf'):
        a=planks(WOOD['oak'])
        if not m('top|empty') or m('occupied'):
            for y0 in (1,9):
                x=1
                while x<15:
                    w=1+int(rng.integers(2));put(a,x,y0,['9a3a32','3a5a9a','3f7a42','b8923a','6a3f82'][rng.integers(5)],min(w,15-x),6);x+=w
        elif 'empty' in n:a[1:7,1:15,:3]*=.45;a[9:15,1:15,:3]*=.45
        return a
    if m('crafting_table|cartography|fletching|smithing|loom|lectern|barrel|jukebox|note_block|beehive|composter|chest|daylight|campfire_log|cauldron_dummy'):
        a=frame(planks('a5753f' if not m('smithing') else '4a3630'),.12,-.28)
        if m('top') and not m('barrel'):a=lines(a,[5,10],[(0,16,5),(0,16,10)],-.22)
        if m('front|side') and m('crafting|smith|fletch|carto'):put(a,4,4,'5f6266',3,6);put(a,9,4,'6b4a2a',2,8)
        if 'barrel' in n:
            a=lines(bark('7d5a33') if 'side' in n else rings('8a6538','5a4022'),[3,12] if 'side' in n else [],[],-.35)
            if 'open' in n:a[4:12,4:12,:3]=[40,28,18]
        if 'daylight' in n and 'top' in n:a=frame(bricks('8fa4b8',4,4,-.25),.1,-.1)
        if 'loom' in n and 'front' in n:a[3:13,3:13]=noise('e0dcd0',.04)[3:13,3:13]
        if 'beehive' in n:a=frame(planks('c2a05c'));a=lines(a,[7],[],-.4)
        if m('jukebox_top|composter_top'):a[4:12,4:12,:3]=[50,36,26]
        if 'log_lit' in n:a=bark('5a4028');a=spots(a,'ff9a30',5,1.2)
        return a
    if m('furnace|smoker|dispenser|dropper|observer|piston|crafter|stonecutter|blast|grindstone'):
        a=frame(noise('7d7d7d',.05),.1,-.2)
        if 'front' in n and m('furnace|smoker|blast'):
            a[3:6,3:13,:3]=[60,60,62];a[8:14,4:12,:3]=A('ff9a30' if '_on' in n else '2a2a2c')
        if m('dispenser|dropper') and 'front' in n:a[6:11,5:11,:3]=[35,35,38]
        if 'observer_front' in n:a[4:6,3:6,:3]=[40,40,42];a[4:6,10:13,:3]=[40,40,42];a[9:12,6:10,:3]=[40,40,42]
        if 'observer_back' in n:a[6:10,6:10,:3]=A('e03020' if '_on' in n else '5a1a14')
        if 'observer_top' in n:a=lines(a,[],[(4,12,7),(4,12,8)],-.35)
        if 'piston_side' in n:a[0:4]=frame(planks(WOOD['oak']))[0:4]
        if 'piston_top' in n:a=frame(planks(WOOD['oak']),.14,-.28)
        if 'sticky' in n:a[4:12,4:12]=noise('74b45c',.06)[4:12,4:12]
        if 'smoker' in n and 'top' not in n:a[0:3]=planks('5b4628')[0:3]
        if 'saw' in n:a=clear();a[2:14]=[*A('b8bcc0'),255]
        if 'grindstone' in n:a=noise('8f8f8f',.06) if 'round' in n or 'side' in n else planks('4b341d')
        return a
    if m('redstone_lamp'):return frame(glow('b8743a','ffe9a0') if '_on' in n else bricks('6d4226',8,8,-.2),.05,-.3)
    if m('sea_lantern'):return glow('a8ccc4','f6ffff')
    if m('glowstone'):return cobble('e8c070',12,-.2)
    if m('shroomlight'):return glow('ea8a3a','ffd88a')
    if m('froglight'):return glow('f2e8b8' if 'ochre' in n else 'dcecc8' if 'verd' in n else 'ecd8ea')
    if m('jack_o_lantern|carved_pumpkin'):
        a=bark(SOLID['pumpkin_side']);e='ffe060' if 'jack' in n else '4a2a10'
        put(a,3,5,e,3,3);put(a,10,5,e,3,3);put(a,4,11,e,8,2);return a
    if m('end_rod'):return noise('ece4dc',.03)
    if m('anvil'):return noise('474747',.05)
    if m('hopper|cauldron'):
        return frame(noise('45474b',.04),.14,-.14) if 'inside' not in n else noise('2e3033',.03)
    if m('target'):return rings('e6dcd0','d04a3a') if 'top' in n else rings('e6dcd0','c8483a')
    if m('tnt'):
        a=noise('c83a2c',.06)
        if 'side' in n:a[5:11]=noise('e6e2dc',.03)[5:11]
        return a
    if m('cake'):return noise('efe6e0' if m('top|side') else 'b4743a',.05)
    if m('enchanting'):a=frame(noise('17111f',.09));a[:4]=noise('a8302c',.06)[:4];return noise('a8302c',.06) if 'top' in n else a
    if m('beacon'):return frame(noise('7ae0dc',.06),.2,-.1)
    if m('flower_pot'):return noise('8a4a36',.05)
    if m('candle'):return noise('e6cfa0',.05)
    if m('brewing'):return bars('8a8a8a') if n=='brewing_stand' else noise('707070',.06)
    if m('bee_nest'):return lines(noise('c99a42',.06),[2,6,10,14],[],-.14)
    if m('honey'):a=noise('efa02e',.06);a[...,3]=200;return a
    if m('command_block'):return frame(noise('b48a6a' if n.startswith('comm') else '7a6aa8' if 'rep' in n else '7aa89a',.05))
    if m('respawn_anchor'):return noise('2a1140',.12)
    if m('trial_spawner|vault'):return frame(noise('3c4a55',.05),.1,-.2)
    if m('amethyst'):return bush('9a70cc',low=4)
    if m('sculk'):return noise('0f2a33',.12)
    if m('sniffer_egg'):return noise('a5482c',.1)
    if m('turtle_egg'):return noise('e0dcc0',.05)
    if m('dried_ghast'):return noise('b4acaa',.06)
    if m('end_portal_frame'):return noise('dcdea6',.06) if 'top' not in n else frame(noise('3d6a5c',.06))
    if m('chorus_flower'):return noise('ab8aab',.08)
    if m('creaking_heart'):return bark(BARK['pale_oak'])
    if m('structure|jigsaw|test_'):return frame(noise('5a4a60',.05))
    if m('bed_'):return planks(WOOD['oak'])
    if m('item_frame'):return noise('b08a5a',.06)
    return None
def bars(c):
    a=clear()
    for x in (1,5,9,13):put(a,x,0,c,2,16);a[:,x+1,:3]*=.7
    put(a,0,1,c,16,1);put(a,0,14,A(c)*.8,16,1);return a
def chain(c):
    a=clear()
    for x in (0,3):
        for y in range(0,16,4):put(a,x,y,c,3,3);a[y+1,x+1]=0;put(a,x+1,y+3,A(c)*.8,1,1)
    return a
def lantern(c,l):
    a=noise(c,.03);a[2:9,0:6,:3]=A(c);a[3:8,1:5,:3]=A(l);a[4:7,2:4,:3]=A('fff2c0');a[0:2,6:]=0;a[:,11:]=chain(c)[:,0:5];return a
def chisel(c):
    a=frame(noise(c,.03),.1,-.18)
    if not FLAT:
        m=np.zeros((16,16));m[3,3:13]=m[3:13,3]=-.2;m[12,3:13]=m[3:13,12]=.1;m[6:10,6:10]=-.12;a=shade(a,m)
    return a
# ---- sheets (chests, heads, shulkers, bells …): one framed panel per rectangle the models sample ----------------------
rects={}
for e in S['states'].values():
    for qd in e.get('q',()):
        us=[qd[8+5*k] for k in range(4)];vs=[qd[9+5*k] for k in range(4)]
        rects.setdefault(qd[0],set()).add((min(us),min(vs),max(us),max(vs)))
def sheet(i,t,c,lid=None):
    W,H=t['w'],t['h'];a=np.zeros((H,W,4));a[...,:3]=A(c);a[...,3]=255
    for (u0,v0,u1,v1) in sorted(rects.get(i,()),key=lambda r:-(r[2]-r[0])*(r[3]-r[1])):
        x0,y0,x1,y1=[int(round(k)) for k in (u0*W,v0*H,u1*W,v1*H)]
        if x1-x0<2 or y1-y0<2:continue
        t2=np.tile(planks(c),(H//16+1,W//16+1,1))[:y1-y0,:x1-x0] if lid=='wood' else np.tile(noise(c,.04),(H//16+1,W//16+1,1))[:y1-y0,:x1-x0]
        t2=t2.copy()
        if not FLAT:t2[0]*=[.72,.72,.72,1];t2[-1]*=[.72,.72,.72,1];t2[:,0]*=[.72,.72,.72,1];t2[:,-1]*=[.72,.72,.72,1]
        a[y0:y1,x0:x1]=t2
    return a
def ent(i,t,n):
    g=re.search(rf'shulker_({DK})$',n)
    if 'shulker' in n:return sheet(i,t,DYE[g[1]] if g else '966b96')
    if 'chest/' in n:
        k=re.search('copper_?(exposed|weathered|oxidized)?',n)
        return sheet(i,t,(COP[k[1]] if k[1] else COP['copper']) if k else '22373a' if 'ender' in n else 'a5743a',None if k or 'ender' in n else 'wood')
    if 'banner/base' in n:return sheet(i,t,'f0f0f0')
    if 'banner' in n:return sheet(i,t,WOOD['oak'],'wood')
    if 'bell' in n:return sheet(i,t,'e8b83a')
    if 'decorated_pot' in n:return sheet(i,t,'9a5540')
    c=dict(skeleton='c4c4c4',wither_skeleton='2a2a2a',zombie='5c8a4a',steve='b88a70',creeper='62b04c',dragon='1c1a1e',piglin='e8a08a',base='9a8466').get(n.split('/')[-1],'9a9a9a')
    a=sheet(i,t,c)
    if n.split('/')[-1] in('skeleton','wither_skeleton','zombie','steve','creeper','piglin'):  # two eyes and a mouth on the face
        s=t['w']//64;a[11*s:13*s,9*s:11*s,:3]=a[11*s:13*s,13*s:15*s,:3]=[25,25,28];a[14*s:15*s,10*s:14*s,:3]*=.5
    return a
miss=[]
for i,t in enumerate(S['tex']):
    n=t['id'].split(':')[1];rng=np.random.default_rng(zlib.crc32(n.encode()))
    if n.startswith('block/'):a=paint(n[6:])
    else:a=ent(i,t,n)
    if a is None:miss.append(n);a=noise('8a8a8a',.05)
    if a.shape[0]!=t['h'] or a.shape[1]!=t['w']:
        a=np.tile(a,(t['h']//a.shape[0]+1,t['w']//a.shape[1]+1,1))[:t['h'],:t['w']]
    f=f'{OUT}/{n}.png';os.makedirs(os.path.dirname(f),exist_ok=True);Image.fromarray(np.clip(a,0,255).astype('uint8'),'RGBA').save(f)
for n in('item_frame',):
    rng=np.random.default_rng(1);f=f'{OUT}/block/{n}.png';Image.fromarray(np.clip(paint(n),0,255).astype('uint8'),'RGBA').save(f)
print(len(S['tex']),'drawn; no rule for',len(miss),miss)
