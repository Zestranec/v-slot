"""The scenery of the original dragon mockup without its dragon, buttons and reels
(everything they hid is painted from the neighbouring art) + a depth map for the 3D relief.
Reads src/games/dragon/art/source.png → public/games/dragon3d/art/{scene.jpg,depth.png}.
Run by `npm run dragon3d:art` (pip: opencv-python-headless scipy numba)."""
from pathlib import Path
import cv2, numpy as np
import scipy.sparse as sp, scipy.sparse.linalg as sl
from fill import fill
ROOT=Path(__file__).resolve().parents[5]; OUT=ROOT/'public/games/dragon3d/art'
im=cv2.imread(str(ROOT/'src/games/dragon/art/source.png'))[:,:,:3]; H,W=im.shape[:2]
def poisson(known,fillimg,hole):
    """keep the filled detail, take the colour from the known surroundings"""
    H_,W_=hole.shape; idx=-np.ones((H_,W_),int); ys,xs=np.nonzero(hole); n=len(ys); idx[ys,xs]=np.arange(n)
    f=fillimg.astype(np.float64); kn=known.astype(np.float64); diag=np.zeros(n); rhs=np.zeros((n,3)); I=[];J=[]
    for dy,dx in ((0,1),(0,-1),(1,0),(-1,0)):
        y,x=ys+dy,xs+dx; ok=(y>=0)&(y<H_)&(x>=0)&(x<W_); y,x=np.clip(y,0,H_-1),np.clip(x,0,W_-1)
        inn=ok&hole[y,x]; edge=ok&~hole[y,x]; diag+=ok
        rhs[inn]+=f[ys[inn],xs[inn]]-f[y[inn],x[inn]]; rhs[edge]+=kn[y[edge],x[edge]]
        I.append(np.nonzero(inn)[0]); J.append(idx[y[inn],x[inn]])
    I=np.concatenate(I);J=np.concatenate(J)
    A=sp.coo_matrix((-np.ones(len(I)),(I,J)),(n,n)).tocsr()+sp.diags(diag+2e-4)
    rhs+=2e-4*f[ys,xs]
    o=kn.copy(); lu=sl.splu(A.tocsc())
    for c in range(3): o[ys,xs,c]=lu.solve(rhs[:,c])
    return np.clip(o,0,255).astype(np.float32)
def poly(ps):
    m=np.zeros((H,W),np.uint8); [cv2.fillPoly(m,[np.array(p,np.int32)],1) for p in ps]; return m>0
A=[(245,0),(350,0),(356,40),(350,72),(314,56),(312,84),(274,92),(282,112),(238,133),(256,152),(240,178),(216,168),(203,130),(207,60),(243,40)]
B=[(449,0),(971,0),(971,92),(945,112),(880,142),(853,150),(852,172),(878,182),(872,215),(850,250),(800,297),(755,318),(700,358),(655,372),(600,392),(598,350),(616,318),(655,290),(672,240),(668,228),(640,190),(640,150),(614,112),(598,120),(582,70),(538,26),(526,58),(500,42),(470,22)]
C=[(402,240),(418,250),(455,292),(495,310),(518,350),(528,385),(490,368),(474,336),(455,326),(418,302),(392,275),(388,258)]
D=[(0,205),(40,202),(78,218),(98,262),(72,274),(40,288),(18,305),(0,322)]
keep=poly([A,B,C,D])
for c in ((816,58),(912,58)): 
    m=np.zeros((H,W),np.uint8); cv2.circle(m,c,43,1,-1); keep&=m==0

f=im.astype(int); b,g_,r_=f[...,0],f[...,1],f[...,2]
warm=(r_>b-8)&(r_>70)
safe=poly([[(676,150),(845,150),(845,268),(676,268)],[(670,295),(748,295),(748,346),(670,346)],[(628,14),(782,14),(782,165),(628,165)]])
keep&=~(cv2.dilate((warm&~safe).astype(np.uint8),np.ones((9,9)))>0)
keep&=~poly([[(590,352),(700,330),(700,400),(590,400)]])
k=cv2.erode(keep.astype(np.uint8),np.ones((3,3)))[:440]>0
top=im[:440].copy()
yy=np.repeat((np.arange(440)/440.)[:,None],W,1)
# mountains for the right side: the left ones, mirrored and enlarged
two=np.hstack([top,top[:,::-1]]); kt=np.hstack([k,k[:,::-1]])
castle=poly([[(620,5),(790,5),(800,110),(862,190),(880,270),(640,270),(655,160),(620,150)],[(655,280),(760,280),(760,350),(655,350)]])[:440]
src=kt&~np.hstack([castle,castle[:,::-1]]); hole=~kt; hole[:,W:]=False
r=fill(two,hole,src,4,np.hstack([yy,yy]),130.)[:,:W]
def paste(dst,sx0,sx1,sy0,sy1,scale,flip,cx,cy,fe=26):
    pat=im[sy0:sy1,sx0:sx1]; al=k[sy0:sy1,sx0:sx1].astype(np.uint8)
    if flip: pat,al=pat[:,::-1],al[:,::-1]
    pat=cv2.resize(pat,None,fx=scale,fy=scale,interpolation=cv2.INTER_CUBIC); al=cv2.resize(al,(pat.shape[1],pat.shape[0]),interpolation=cv2.INTER_NEAREST)
    al=cv2.copyMakeBorder(al,1,1,1,1,cv2.BORDER_CONSTANT); d=cv2.distanceTransform(al,cv2.DIST_L2,5)[1:-1,1:-1]; w=np.clip(d/fe,0,1); w=(w*w*(3-2*w))[...,None]
    h,wd=al.shape[0]-2,al.shape[1]-2; y0,x0=int(cy-h/2),int(cx-wd/2)
    Y0,X0=max(y0,0),max(x0,0); Y1,X1=min(y0+h,dst.shape[0]),min(x0+wd,dst.shape[1])
    q=np.s_[Y0-y0:Y1-y0,X0-x0:X1-x0]; dst[Y0:Y1,X0:X1]=dst[Y0:Y1,X0:X1]*(1-w[q])+pat[q]*w[q]
r=r.astype(np.float32); h1=~k
soft=cv2.GaussianBlur(r,(0,0),9); a=(h1*np.clip((205-np.arange(440))/50.,0,1)[:,None])[...,None]; r=r*(1-a)+soft*a
r=poisson(top,r,h1)
paste(r,0,100,203,322,1.9,True,905,290); paste(r,0,100,203,322,1.7,False,160,290); paste(r,0,100,203,322,1.5,True,330,300)
paste(r,388,530,238,388,1.5,True,520,330)
out=im.astype(np.float32).copy(); out[:440]=r
# side walls: mirrored strips beside the frame
for y in range(400,1290):
    a=np.clip((y-560)/60.,0,1)
    for side in (0,1):
        n=26; st=im[y,:n] if side==0 else im[y,W-n:][::-1]
        idx=np.abs((np.arange(480)+n)%(2*n)-n); idx=np.minimum(idx,n-1); line=st[idx].astype(np.float32)
        base=out[min(y,439),:480] if side==0 else out[min(y,439),W-480:][::-1]
        line=line*a+base*(1-a)
        if side==0: out[y,:480]=line if y>=440 else out[y,:480]
        else: out[y,W-480:]=line[::-1] if y>=440 else out[y,W-480:]
# lower band
y0=1230; low=im[y0:].copy(); LH=H-y0; hl=np.zeros((LH,W),np.uint8)
hl[:1294-y0,24:947]=1
for x0,x1 in ((18,301),(316,631),(646,953)): cv2.rectangle(hl,(x0,1279-y0),(x1,1365-y0),1,-1)
for c in ((92,1466),(243,1469),(728,1469),(878,1466)): cv2.circle(hl,(c[0],c[1]-y0),71,1,-1)
cv2.ellipse(hl,(487,1462-y0),(178,116),0,0,360,1,-1)
hl=hl>0; g2=np.repeat((np.arange(LH)/440.)[:,None],W,1)
two=np.hstack([low,low[:,::-1]]); h2=np.hstack([hl,hl[:,::-1]]); sr=~h2; h2=h2.copy(); h2[:,W:]=False
res=fill(two,h2,sr,4,np.hstack([g2,g2]),160.)[:,:W].astype(np.float32)
res=poisson(low,res,hl&(np.arange(LH)[:,None]>45))
a=np.clip((np.arange(LH)-44)/12.,0,1)[:,None,None]
out[y0:]=res*a+out[y0:]*(1-a)
cv2.imwrite(str(OUT/'scene.jpg'),np.clip(out,0,255).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,90])

# depth: 8 bit, value = NEAR / distance (config.json scene3d.scenery.near = the nearest ground)
NEAR=30.
yp=[0,205,232,300,440,900,1290,1420,1619]; dp=[330,330,230,170,105,85,60,44,NEAR]
d=np.repeat(np.interp(np.arange(H),yp,dp)[:,None],W,1)
rock=poly([[(676,268),(678,172),(690,165),(702,190),(712,186),(714,115),(722,105),(730,130),(738,110),(753,48),(770,110),(778,140),(784,128),(792,160),(800,130),(810,190),(822,200),(830,180),(840,235),(852,232),(860,262),(800,330),(760,350),(612,350),(660,290)]])
rock=cv2.dilate(rock.astype(np.uint8),np.ones((9,9)))>0
d[rock]=np.minimum(d[rock],115)
v=cv2.GaussianBlur((NEAR/d*255).astype(np.float32),(0,0),5)
cv2.imwrite(str(OUT/'depth.png'),cv2.resize(v,(W//4,H//4),interpolation=cv2.INTER_AREA).round().astype(np.uint8))
