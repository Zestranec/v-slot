"""Gold frame of the reels and the winged ring of SPIN, cut out of the original dragon mockup
(right half, mirrored: claws hide the left one) → public/games/dragon3d/art/{frame,spin}.webp.
Run by `npm run dragon3d:art`."""
from pathlib import Path
import cv2, numpy as np
ROOT=Path(__file__).resolve().parents[5]; OUT=ROOT/'public/games/dragon3d/art'
im=cv2.imread(str(ROOT/'src/games/dragon/art/source.png'))[:,:,:3]
def save(name,p): cv2.imwrite(str(OUT/f'{name}.webp'),np.clip(p,0,255).astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,92])
def pm(shape,polys,k):
    m=np.zeros(shape,np.uint8); [cv2.fillPoly(m,[np.round(np.array(p,float)*k).astype(np.int32)],1) for p in polys]; return m
def cut(x0,y0,x1,y1,may,sure,k=3,it=6):
    c=cv2.resize(im[y0:y1,x0:x1],None,fx=k,fy=k,interpolation=cv2.INTER_CUBIC); o=np.array([x0,y0])
    P=lambda ps:pm(c.shape[:2],[np.array(p)-o for p in ps],k)
    a,b=P(may),P(sure); m=np.where(b>0,1,np.where(a>0,3,0)).astype(np.uint8)
    cv2.grabCut(c,m,None,np.zeros((1,65)),np.zeros((1,65)),it,cv2.GC_INIT_WITH_MASK)
    f=((m==1)|(m==3)).astype(np.uint8)
    n,l,st,_=cv2.connectedComponentsWithStats(f); 
    for i in range(1,n):
        if st[i,4]<400: f[l==i]=0
    inv=1-f; n,l,st,_=cv2.connectedComponentsWithStats(inv)
    for i in range(1,n):
        if st[i,4]<250: f[l==i]=1
    f=cv2.GaussianBlur(f.astype(np.float32),(0,0),k*.55); f=np.clip((f-.35)/.5,0,1)
    return cv2.resize(f,(x1-x0,y1-y0),interpolation=cv2.INTER_AREA)
Z=lambda ps:[(690+x/4,350+y/4) for x,y in ps]
drag=Z([(610,250),(635,190),(700,160),(760,150),(805,95),(845,90),(845,135),(935,70),(935,135),(1030,125),(1005,185),(1080,200),(1060,225),(1115,240),(1090,290),(1100,360),(1050,400),(1055,445),(1090,440),(1085,520),(1030,590),(1010,660),(1010,760),(900,760),(905,320),(690,335)])
drag_s=Z([(660,215),(740,185),(800,185),(900,200),(980,250),(1030,330),(1000,400),(950,470),(960,540),(985,560),(950,640),(945,600),(935,480),(960,400),(985,340),(950,280),(870,240),(780,235)])
al=np.zeros(im.shape[:2],np.float32)
def put(x0,y0,x1,y1,may,sure): al[y0:y1,x0:x1]=np.maximum(al[y0:y1,x0:x1],cut(x0,y0,x1,y1,may,sure))
put(840,362,971,545,[drag],[drag_s])
put(480,392,860,440,[[(486,394),(500,408),(545,402),(610,398),(612,408),(850,406),(850,433),(486,433)]],[[(486,414),(850,414),(850,430),(486,430)]])
# side bar, bottom bar, bottom corner
al[430:1246,920:939]=1; al[412:432,486:921]=1
Q=lambda ps:[(540+(x-1130)/1.787,1180+(y-620)/1.787) for x,y in ps]
bc=Q([(1812,560),(1850,600),(1868,655),(1862,745),(1800,778),(1740,772),(1690,760),(1640,775),(1580,765),(1130,768),(1130,728),(1812,728)])
put(486,1140,971,1290,[bc],[Q([(1040,738),(1800,738),(1800,755),(1040,755)])])
al[1241:1262,486:930]=1
# window
win=np.zeros_like(al); win[433:1239,0:920]=1; keepd=pm(al.shape,[Z([(640,240),(720,190),(860,290),(925,330),(925,520),(900,520),(900,335),(760,320),(700,310)])],1)
al[(win>0)&(keepd==0)]=0
R=al.copy(); C=971
rgba=np.dstack([im,R*255]).astype(np.float32); half=rgba[:,486:]            # mirror about x=485.5
full=rgba.copy(); full[:,:486]=0; w=min(486,half.shape[1]); full[:,486-w:486]=half[:,:w][:,::-1]
fr=full[360:1290]
# bleed colour into the soft edge
def bleed(p):
    a=p[...,3:]/255; c=p[...,:3].copy(); s=(a[...,0]>.9).astype(np.float32); n=cv2.GaussianBlur(c*s[...,None],(0,0),2); d=cv2.GaussianBlur(s,(0,0),2)[...,None]
    e=np.where(d>1e-3,n/np.maximum(d,1e-3),c); return np.dstack([np.where(a>.9,c,e),p[...,3]])
fr=bleed(fr)
# moonlit blue tips of the vines -> gold like the rest
lum=fr[...,:3].mean(2,keepdims=True); cold=np.clip((fr[...,0:1]-fr[...,2:3]*.75)/40,0,1); fr[...,:3]=fr[...,:3]*(1-cold)+lum*np.array([.35,.95,1.6])*cold
save('frame',fr)
# spin
T=lambda ps:[(320+(x-1130)/2.3,1340+y/2.3) for x,y in ps]
wing=T([(1500,48),(1640,55),(1680,60),(1700,95),(1750,98),(1832,82),(1818,130),(1830,168),(1897,172),(1852,240),(1868,300),(1910,345),(1842,385),(1825,462),(1770,445),(1745,475),(1735,530),(1640,535),(1500,548)])
sure=T([(1500,60),(1640,90),(1740,160),(1800,190),(1790,240),(1830,320),(1790,400),(1700,470),(1600,530),(1500,540)])
x0,y0,x1,y1=484,1355,668,1585
a=cut(x0,y0,x1,y1,[wing],[sure]); cy=1469
half=np.dstack([im[y0:y1,x0:x1],a*255]).astype(np.float32)
sp=np.hstack([half[:,1:][:,::-1],half]); sp=bleed(sp); h,w=sp.shape[:2]
yy,xx=np.mgrid[:h,:w]; r=np.hypot(xx-(w-1)/2,yy-(cy-y0)); core=np.clip((86-r)/3,0,1)[...,None]
k=np.clip(r/86,0,1)[...,None]; dark=np.array([3,7,16])*(1-k**2)+np.array([5,30,62])*k**2
sp[...,:3]=sp[...,:3]*(1-core)+dark*core
save('spin',sp)
