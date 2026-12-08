import os,sys;from PIL import Image,ImageDraw,ImageFont
R=os.environ['ROOT']+'/shots/';out,name,w=sys.argv[1],sys.argv[2],int(sys.argv[3]);sets=sys.argv[4].split(',');cols=int(sys.argv[5]) if len(sys.argv)>5 else 2
L=dict(vanilla="The game's textures (what Litescape shows today)",ppf="Pixel Perfection Fidelity (open, CC BY-SA)",ocd="rE-oCd (no permission found)",clean="Clean pack (CC BY)",ppl="Pixel Perfection Legacy, gaps filled",gen="Litescape's own textures (prototype)",flat="Plain colours",pplraw="Pixel Perfection Legacy only")
ims=[Image.open(f'{R}{name}-{s}.png').convert('RGB') for s in sets];h=int(ims[0].height*w/ims[0].width);f=ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc',max(18,w//40))
ims=[i.crop((0,int(i.height*.2),i.width,int(i.height*.86))) if name=='blocks' else i for i in ims];h=int(ims[0].height*w/ims[0].width)
rows=-(-len(sets)//cols);o=Image.new('RGB',(w*cols,h*rows))
for i,(s,im) in enumerate(zip(sets,ims)):
    im=im.resize((w,h),Image.LANCZOS);d=ImageDraw.Draw(im);t=L.get(s,s);b=d.textbbox((0,0),t,font=f);d.rectangle((0,0,b[2]+24,b[3]+18),fill=(20,20,24));d.text((12,8),t,font=f,fill='white');o.paste(im,(w*(i%cols),h*(i//cols)))
o.save(out,quality=92)
