// A large, detailed build of our own: a harbour town on a slope, deterministic. Writes view JSON via the desktop app's own viewOf.
import fs from 'node:fs';
const REPO=process.argv[2];const OUT=process.argv[3];
const {viewOf,blockTable,blocksDir}=await import(REPO+'/desktop/farm.js');
const N=[84,44,64];const grid=new Map();const K=(x,y,z)=>`${x},${y},${z}`;
const set=(x,y,z,s)=>{x|=0;y|=0;z|=0;if(x<0||y<0||z<0||x>=N[0]||y>=N[1]||z>=N[2])return;s===null?grid.delete(K(x,y,z)):grid.set(K(x,y,z),s)};
const get=(x,y,z)=>grid.get(K(x,y,z));
const hash=(x,y,z)=>{let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,1440662683);h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/2**32};
const pick=(a,x,y,z)=>a[Math.floor(hash(x,y,z)*a.length)];
const smooth=t=>t*t*(3-2*t);
const noise=(x,z)=>{const a=Math.floor(x),b=Math.floor(z),u=smooth(x-a),v=smooth(z-b),g=(i,j)=>hash(i,77,j);return(g(a,b)*(1-u)+g(a+1,b)*u)*(1-v)+(g(a,b+1)*(1-u)+g(a+1,b+1)*u)*v};
const SEA=5;
// Land: sea in the south (high z), rising north.
const top=(x,z)=>{const shore=44+3*noise(x/9,1);if(z>shore+4)return 2+Math.round(noise(x/4,z/4)*1.5);if(z>shore)return 4;return Math.round(7+Math.max(0,(26-z))*.16+noise(x/11,z/11)*1.6)};
const flat=new Map();
const T=(x,z)=>flat.get(x+','+z)??top(x,z);
const plots=[]; // x0,z0,x1,z1,height
const level=(x0,z0,x1,z1)=>{const y=Math.max(7,top((x0+x1)>>1,(z0+z1)>>1));for(let x=x0-1;x<=x1+1;x++)for(let z=z0-1;z<=z1+1;z++)flat.set(x+','+z,y);return y};
const H1=[6,20,18,32],H2=[26,6,38,15],H3=[46,22,57,33],TW=[64,8,72,16],H4=[8,4,18,12],H5=[64,26,76,36];
const y1=level(...H1),y2=level(...H2),y3=level(...H3),yT=level(...TW),y4=level(...H4),y5=level(...H5);
const road=(x,z)=>Math.abs(z-38-1.5*Math.sin(x/9))<2||(z<38&&Math.abs(x-42-2*Math.sin(z/6))<1.6)||(z>=17&&z<19&&x>8&&x<74)||(x>=67&&x<69&&z>16&&z<26);
for(let x=0;x<N[0];x++)for(let z=0;z<N[2];z++){const h=T(x,z);
  for(let y=0;y<=h;y++)set(x,y,z,y<h-2?pick(['stone','stone','andesite','stone','tuff'],x,y,z):y<h?(h<=4?'sand':'dirt'):h<=4?(hash(x,1,z)<.8?'sand':'gravel'):road(x,z)?pick(['dirt_path','dirt_path','gravel','cobblestone','mossy_cobblestone','andesite'],x,0,z):'grass_block[snowy=false]');
  for(let y=h+1;y<=SEA;y++)set(x,y,z,'water[level=0]');
  if(h>SEA&&!road(x,z)&&!flat.has(x+','+z)){const r=hash(x,3,z);
    if(r<.2)set(x,h+1,z,'short_grass');else if(r<.24)set(x,h+1,z,'fern');else if(r<.30)set(x,h+1,z,pick(['poppy','dandelion','cornflower','allium','oxeye_daisy','azure_bluet','red_tulip','blue_orchid'],x,9,z));else if(r<.31)set(x,h+1,z,'sweet_berry_bush[age=3]')}}
const wall=(x,y,z,s)=>set(x,y,z,s);
const box=(x0,y0,z0,x1,y1,z1,f)=>{for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(let z=z0;z<=z1;z++){const e=(x===x0||x===x1)+(z===z0||z===z1);const s=typeof f==='function'?f(x,y,z,e):f;if(s!==undefined)set(x,y,z,s)}};
/** A timber-framed house; gable roof along x. */
function house([x0,z0,x1,z1],g,o){
  const{base,frame,fill,roof,slab,floors=2,wood,glass='glass_pane',door=wood,trim}=o;const fh=4;const ytop=g+1+floors*fh;
  box(x0,g,z0,x1,g,z1,wood+'_planks');
  for(let f=0;f<floors;f++){const y0=g+1+f*fh;
    box(x0,y0,z0,x1,y0+fh-1,z1,(x,y,z,e)=>{if(!e)return null;
      if(e===2)return frame+'[axis=y]';
      const along=(z===z0||z===z1)?x-x0:z-z0,len=(z===z0||z===z1)?x1-x0:z1-z0;
      if(y===y0+fh-1)return (z===z0||z===z1)?frame+'[axis=x]':frame+'[axis=z]';
      if(f===0&&y===y0)return pick(base,x,y,z);
      if(along%4===0&&along>0&&along<len-1)return frame+'[axis=y]';
      if(along%4===2&&y>=y0+1&&y<=y0+2&&along<len)return '#pane:'+glass;
      return f===0?pick(base,x,y,z):pick(fill,x,y,z)});
    if(f)box(x0+1,y0-1,z0+1,x1-1,y0-1,z1-1,wood+'_planks');
    // inside
    set(x0+1,y0,z0+1,'bookshelf');set(x0+2,y0,z0+1,'crafting_table');set(x1-1,y0,z0+1,'chest[facing=south,type=single,waterlogged=false]');set(x1-1,y0,z1-1,'barrel[facing=up,open=false]')}
  // flower boxes
  for(let x=x0+2;x<x1;x+=4){set(x,g+1+fh,z1+1,`${wood}_trapdoor[facing=south,half=bottom,open=true,powered=false,waterlogged=false]`);set(x,g+fh+0,z1+1,null)}
  // door in the south wall
  const dx=(x0+x1)>>1;for(const [a,b]of[['lower',0],['upper',1]])set(dx,g+1+b,z1,`${door}_door[facing=north,half=${a},hinge=left,open=false,powered=false]`);
  set(dx,g+3,z1,frame+'[axis=x]');set(dx,g+1,z1+1,'stone_brick_slab[type=bottom,waterlogged=false]');set(dx-1,g+3,z1+1,'wall_torch[facing=south]');
  set(dx+1,g+2,z1+1,`${wood}_wall_sign[facing=south,waterlogged=false]`);
  // gable roof: ridge along x
  const d=z1-z0+2;for(let k=0;k<=Math.ceil(d/2);k++){const a=z0-1+k,b=z1+1-k,y=ytop+k;if(a>b)break;
    for(let x=x0-1;x<=x1+1;x++){if(a===b){set(x,y,a,slab+'[type=bottom,waterlogged=false]')}else{set(x,y,a,`${roof}_stairs[facing=south,half=bottom,shape=straight,waterlogged=false]`);set(x,y,b,`${roof}_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]`)}}
    for(const x of[x0,x1])for(let z=a+1;z<b;z++)set(x,y,z,(z===((z0+z1)>>1)&&k>0&&k<3)?'#pane:'+glass:(z===((z0+z1)>>1)?frame+'[axis=y]':pick(fill,x,y,z)));}
  // chimney
  const cx=x1-2,cz=z0+2;for(let y=g+1;y<=ytop+Math.ceil(d/2)+1;y++)set(cx,y,cz,pick(['bricks','bricks','granite'],cx,y,cz));
  set(cx,ytop+Math.ceil(d/2)+2,cz,'campfire[facing=north,lit=true,signal_fire=false,waterlogged=false]');
  // lantern hanging at eaves
  for(const x of[x0,x1])set(x,ytop-1,z1+1,'lantern[hanging=true,waterlogged=false]');
}
house(H1,y1,{base:['stone_bricks','cobblestone','stone_bricks','mossy_stone_bricks'],frame:'dark_oak_log',fill:['white_terracotta','white_concrete','white_terracotta'],roof:'dark_oak',slab:'dark_oak_slab',wood:'spruce'});
house(H2,y2,{base:['bricks','bricks','granite'],frame:'stripped_spruce_log',fill:['birch_planks'],roof:'deepslate_tile',slab:'deepslate_tile_slab',wood:'oak',glass:'light_blue_stained_glass_pane'});
house(H3,y3,{base:['polished_andesite','andesite'],frame:'cherry_log',fill:['pink_terracotta','cherry_planks','pink_terracotta'],roof:'waxed_oxidized_cut_copper',slab:'waxed_oxidized_cut_copper_slab',wood:'cherry',floors:3});
house(H4,y4,{base:['mud_bricks','packed_mud'],frame:'mangrove_log',fill:['yellow_terracotta','orange_terracotta'],roof:'mangrove',slab:'mangrove_slab',wood:'jungle',floors:1});
house(H5,y5,{base:['deepslate_bricks','cracked_deepslate_bricks','polished_deepslate'],frame:'stripped_oak_log',fill:['light_gray_concrete','calcite'],roof:'brick',slab:'brick_slab',wood:'bamboo',door:'acacia',glass:'orange_stained_glass_pane'});
// Clock tower
{const[x0,z0,x1,z1]=TW,c=[(x0+x1)>>1,(z0+z1)>>1];const g=yT,H=20;
 box(x0,g+1,z0,x1,g+H,z1,(x,y,z,e)=>{if(!e)return null;if(e===2)return y%5===0?'chiseled_stone_bricks':'polished_diorite';if((y-g)%6===4&&(x===c[0]||z===c[1]))return '#pane:blue_stained_glass_pane';if((y-g)%6===5&&(x===c[0]||z===c[1]))return '#pane:blue_stained_glass_pane';return pick(['stone_bricks','stone_bricks','cracked_stone_bricks','mossy_stone_bricks','stone'],x,y,z)});
 for(const[dx,dz]of[[0,-4],[0,4],[-4,0],[4,0]])for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){if(Math.abs(a)===2&&Math.abs(b)===2)continue;set(c[0]+(dx||a),g+H-4+b,c[1]+(dz||(dx?a:a)),a===0&&b===0?'gold_block':Math.max(Math.abs(a),Math.abs(b))===2?'gilded_blackstone':'quartz_block')}
 box(x0-1,g+H+1,z0-1,x1+1,g+H+1,z1+1,'polished_deepslate');
 for(let x=x0-1;x<=x1+1;x++)for(let z=z0-1;z<=z1+1;z++)if(x===x0-1||x===x1+1||z===z0-1||z===z1+1)set(x,g+H+2,z,(x+z)%2?'stone_brick_wall':'#fence:stone_brick_wall');
 for(let k=0;k<6;k++)for(let x=x0+k;x<=x1-k;x++)for(let z=z0+k;z<=z1-k;z++){const ed=x===x0+k||x===x1-k||z===z0+k||z===z1-k;if(ed&&k<4){const f=z===z0+k?'south':z===z1-k?'north':x===x0+k?'east':'west';const sh=(x===x0+k||x===x1-k)&&(z===z0+k||z===z1-k)?(( z===z0+k)===(x===x0+k)?'outer_left':'outer_right'):'straight';set(x,g+H+2+k*2,z,`waxed_weathered_cut_copper`);set(x,g+H+3+k*2,z,`waxed_weathered_cut_copper_stairs[facing=${f},half=bottom,shape=${f==='south'&&x===x0+k?'outer_left':f==='south'&&x===x1-k?'outer_right':f==='north'&&x===x0+k?'outer_right':f==='north'&&x===x1-k?'outer_left':'straight'},waterlogged=false]`)}}
 set(c[0],g+H+10,c[1],'waxed_copper_block');set(c[0],g+H+11,c[1],'lightning_rod[facing=up,powered=false,waterlogged=false]');
 set(c[0],g+1,z1,'oak_door[facing=north,half=lower,hinge=left,open=false,powered=false]');set(c[0],g+2,z1,'oak_door[facing=north,half=upper,hinge=left,open=false,powered=false]');
 for(const dx of[-2,2]){set(c[0]+dx,g+4,z1+1,'red_wall_banner[facing=south]');set(c[0]+dx,g+8,z1+1,'blue_wall_banner[facing=south]')}}
// Market stalls on the quay road
const DY=['red','orange','yellow','lime','light_blue','magenta'];
for(let i=0;i<6;i++){const x=12+i*10,z=41,g=T(x,z);if(g<=SEA)continue;
 for(let a=0;a<5;a++)for(let b=0;b<4;b++)set(x+a,g+4,z-b+1,a%2?'white_wool':DY[i]+'_wool');
 for(const[a,b]of[[0,0],[4,0],[0,3],[4,3]])for(let y=1;y<=3;y++)set(x+a,T(x+a,z-b+1)+y<g+4?g+y:g+3,z-b+1,'#fence:spruce_fence');
 for(let a=1;a<4;a++){set(x+a,g+1,z+1,pick(['barrel[facing=up,open=false]','barrel[facing=south,open=false]','composter[level=4]','hay_block[axis=y]','melon','pumpkin','chest[facing=south,type=single,waterlogged=false]'],x+a,2,z));set(x+a,g+2,z+1,pick(['potted_poppy','potted_cherry_sapling','candle[candles=3,lit=true,waterlogged=false]','decorated_pot[cracked=false,facing=north,waterlogged=false]','air','lantern[hanging=false,waterlogged=false]','cake[bites=0]'],x+a,3,z))}
 set(x+2,g+3,z-1,'lantern[hanging=true,waterlogged=false]')}
// Pier
for(let x=30;x<=33;x++)for(let z=44;z<=62;z++){set(x,SEA+2,z,x===30||x===33?'stripped_spruce_log[axis=z]':'spruce_planks');for(let y=SEA+3;y<SEA+6;y++)set(x,y,z,null);if((x===30||x===33)&&z%5===0){for(let y=1;y<=SEA+3;y++)set(x,y,z,'spruce_log[axis=y]');set(x,SEA+4,z,z%10?'soul_lantern[hanging=false,waterlogged=false]':'lantern[hanging=false,waterlogged=false]')}else if(x===30||x===33)set(x,SEA+3,z,'#fence:oak_fence')}
for(const[dx,dz,s]of[[31,50,'barrel[facing=up,open=false]'],[31,51,'barrel[facing=north,open=false]'],[31,52,'chest[facing=east,type=single,waterlogged=false]'],[32,58,'hay_block[axis=x]'],[31,61,'campfire[facing=north,lit=true,signal_fire=false,waterlogged=false]']])set(dx,SEA+3,dz,s);
// A sailing boat
{const cx=52,cz=54;for(let a=-8;a<=8;a++){const w=Math.round(3.2*Math.sqrt(1-(a/9)**2));for(let b=-w;b<=w;b++){set(cx+a,SEA,cz+b,'dark_oak_planks');if(Math.abs(b)===w||Math.abs(a)===8){set(cx+a,SEA+1,cz+b,'spruce_planks');set(cx+a,SEA+2,cz+b,'spruce_slab[type=bottom,waterlogged=false]')}else{set(cx+a,SEA+1,cz+b,'stripped_oak_log[axis=x]')}}}
 for(let y=SEA+2;y<SEA+20;y++)set(cx,y,cz,'stripped_dark_oak_log[axis=y]');for(let y=SEA+6;y<SEA+18;y++){const w=Math.round((SEA+19-y)*.65);for(let a=1;a<=w;a++)set(cx+a,y,cz,y%4?'white_wool':'red_wool')}
 for(let y=SEA+6;y<SEA+14;y++)for(let a=1;a<=Math.round((SEA+15-y)*.5);a++)set(cx-a,y,cz,'white_wool');set(cx,SEA+20,cz,'blue_banner[rotation=4]');set(cx-5,SEA+2,cz,'chest[facing=east,type=single,waterlogged=false]');set(cx+5,SEA+2,cz,'lantern[hanging=false,waterlogged=false]')}
// Trees
function tree(x,z,log,leaf,h,r){const g=T(x,z);if(g<=SEA)return;for(let y=1;y<=h;y++)set(x,g+y,z,log+'[axis=y]');for(let dx=-r;dx<=r;dx++)for(let dy=-r+1;dy<=r-1;dy++)for(let dz=-r;dz<=r;dz++){const d=Math.hypot(dx,dy*1.3,dz);if(d<r-.1+hash(x+dx,dy,z+dz)*.5&&!get(x+dx,g+h+dy,z+dz))set(x+dx,g+h+dy,z+dz,leaf+'[distance=1,persistent=true,waterlogged=false]')}
 if(leaf==='cherry_leaves')for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++){const q=T(x+a,z+b);if(q>SEA&&hash(x+a,5,z+b)<.35&&get(x+a,q,z+b)?.startsWith('grass')&&(!get(x+a,q+1,z+b)||/grass|fern/.test(get(x+a,q+1,z+b))))set(x+a,q+1,z+b,'pink_petals[facing=north,flower_amount=4]')}}
for(const[x,z,l,f,h,r]of[[24,24,'cherry_log','cherry_leaves',5,4],[36,28,'cherry_log','cherry_leaves',6,4],[60,20,'oak_log','oak_leaves',6,3],[4,14,'birch_log','birch_leaves',7,3],[22,4,'spruce_log','spruce_leaves',8,3],[44,4,'oak_log','oak_leaves',6,4],[52,10,'birch_log','birch_leaves',7,3],[56,5,'dark_oak_log','dark_oak_leaves',6,4],[78,6,'spruce_log','spruce_leaves',9,3],[80,20,'cherry_log','cherry_leaves',5,4],[3,36,'oak_log','oak_leaves',5,3],[79,40,'oak_log','flowering_azalea_leaves',5,3],[44,14,'oak_log','azalea_leaves',4,2]])tree(x,z,l,f,h,r);
// Wheat field with water, fence
for(let x=20;x<26;x++)for(let z=8;z<15;z++){const g=T(x,z);set(x,g,z,x===22?'water[level=0]':'farmland[moisture=7]');set(x,g+1,z,x===22?null:pick(['wheat[age=7]','wheat[age=5]','carrots[age=7]','potatoes[age=7]'],x>>1,1,0))}
// Garden: rails with a minecart track along the north road, redstone lamp posts
for(let x=8;x<74;x+=8){const g=T(x,20);if(flat.has(x+',20'))continue;for(let y=1;y<=3;y++)set(x,g+y,20,'#fence:dark_oak_fence');set(x,g+4,20,x%16?'redstone_lamp[lit=true]':'sea_lantern')}
// resolve panes and fences: connect to neighbours
const air=s=>!s||s==='air';
const solid=s=>s&&!/^#|air|_slab|stairs|door|lantern|torch|banner|sign|grass$|fern|poppy|dandelion|cornflower|allium|daisy|bluet|tulip|orchid|petals|water|potted|candle|bush|leaves|campfire|wheat|carrots|potatoes|chest|cake|pot\[/.test(s);
for(const[key,s]of[...grid])if(s.startsWith('#')){const[kind,id]=s.slice(1).split(':');const[x,y,z]=key.split(',').map(Number);
 const j=(a,b)=>{const t=get(x+a,y,z+b);return!!t&&(solid(t)||t.startsWith('#'+kind)||(t.includes('_pane[')&&kind==='pane')||(t.includes('_fence[')&&kind==='fence'))};
 const d={east:j(1,0),north:j(0,-1),south:j(0,1),west:j(-1,0)};
 grid.set(key,id.endsWith('_wall')?`${id}[east=${d.east?'low':'none'},north=${d.north?'low':'none'},south=${d.south?'low':'none'},up=true,waterlogged=false,west=${d.west?'low':'none'}]`:`${id}[east=${d.east},north=${d.north},south=${d.south},waterlogged=false,west=${d.west}]`)}
for(const[key,s]of[...grid])if(s==='air')grid.delete(key);
const states=['air',...new Set(grid.values())].map(s=>{const m=s.match(/^([^[]+)(?:\[(.*)\])?$/);return{Name:'minecraft:'+m[1],Properties:m[2]?Object.fromEntries(m[2].split(',').map(p=>p.split('='))):{}}});
const idx=new Map(['air',...new Set(grid.values())].map((s,i)=>[s,i]));
const blocks=new Uint16Array(N[0]*N[1]*N[2]);for(const[key,s]of grid){const[x,y,z]=key.split(',').map(Number);blocks[(y*N[2]+z)*N[0]+x]=idx.get(s)}
const v=viewOf({name:'Harbour town',size:N,palette:states,blocks,entities:[],blockEntities:[]},blockTable(blocksDir('26.3')),'town');
fs.writeFileSync(OUT,JSON.stringify(v));console.log(grid.size,'blocks',states.length,'states',new Set(states.map(s=>s.Name)).size,'kinds',v.tex.length,'textures; unknown',v.unknown.join(' '));
