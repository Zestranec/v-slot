"""Exemplar fill (PatchMatch + voting, coarse to fine). fill(img, hole, src) -> img"""
import cv2, numpy as np
from numba import njit
R=3
@njit(cache=True)
def dist(a,w,y,x,ty,tx,best):
    s=0.0
    for j in range(-R,R+1):
        for i in range(-R,R+1):
            k=w[y+j,x+i]
            for c in range(a.shape[2]):
                d=a[y+j,x+i,c]-a[ty+j,tx+i,c]; s+=d*d*k
        if s>best: return s
    return s
@njit(cache=True)
def match(a,w,todo,ok,nn,iters,seed):
    np.random.seed(seed); H,W=ok.shape
    ys,xs=np.nonzero(ok); n=len(ys)
    co=np.full((H,W),1e18)
    for y in range(R,H-R):
        for x in range(R,W-R):
            if todo[y,x]:
                ty,tx=nn[y,x]
                if ty<0 or not ok[ty,tx]:
                    k=np.random.randint(n); ty,tx=ys[k],xs[k]
                nn[y,x,0]=ty; nn[y,x,1]=tx; co[y,x]=dist(a,w,y,x,ty,tx,1e18)
    for it in range(iters):
        s=1 if it%2==0 else -1
        for yy in range(R,H-R):
            y=yy if s==1 else H-1-yy
            for xx in range(R,W-R):
                x=xx if s==1 else W-1-xx
                if not todo[y,x]: continue
                for dy,dx in ((s,0),(0,s)):
                    py,px=y-dy,x-dx
                    if todo[py,px]:
                        ty,tx=nn[py,px,0]+dy,nn[py,px,1]+dx
                        if R<=ty<H-R and R<=tx<W-R and ok[ty,tx]:
                            d=dist(a,w,y,x,ty,tx,co[y,x])
                            if d<co[y,x]: co[y,x]=d; nn[y,x,0]=ty; nn[y,x,1]=tx
                r=max(H,W)
                while r>=1:
                    ty=nn[y,x,0]+np.random.randint(-r,r+1); tx=nn[y,x,1]+np.random.randint(-r,r+1)
                    if R<=ty<H-R and R<=tx<W-R and ok[ty,tx]:
                        d=dist(a,w,y,x,ty,tx,co[y,x])
                        if d<co[y,x]: co[y,x]=d; nn[y,x,0]=ty; nn[y,x,1]=tx
                    r//=2
    return co
@njit(cache=True)
def vote(a,hole,todo,nn,co,m):
    H,W,C=a.shape; o=np.zeros_like(a); q=np.zeros((H,W))
    for y in range(R,H-R):
        for x in range(R,W-R):
            if todo[y,x]:
                k=np.exp(-co[y,x]/(2*m)); ty,tx=nn[y,x]
                for j in range(-R,R+1):
                    for i in range(-R,R+1):
                        if hole[y+j,x+i]:
                            q[y+j,x+i]+=k
                            for c in range(C): o[y+j,x+i,c]+=k*a[ty+j,tx+i,c]
    for y in range(H):
        for x in range(W):
            if hole[y,x] and q[y,x]>1e-12:
                for c in range(3): a[y,x,c]=o[y,x,c]/q[y,x]
def fill(img,hole,src,levels=5,guide=None,gw=60.0):
    """guide: extra vertical-position weight so sky stays up and rocks stay down"""
    H0,W0=hole.shape; nn=None; prev=None
    for l in range(levels-1,-1,-1):
        W,H=max(W0>>l,16),max(H0>>l,16)
        a=cv2.resize(img,(W,H),interpolation=cv2.INTER_AREA).astype(np.float64)
        h=cv2.resize(hole.astype(np.float32),(W,H),interpolation=cv2.INTER_AREA)>(0.02 if l<2 else 0.3)
        bad=cv2.resize((~src).astype(np.float32),(W,H),interpolation=cv2.INTER_AREA)>(0.02 if l<2 else 0.3)
        K=np.ones((2*R+1,2*R+1),np.uint8)
        ok=~(cv2.dilate((bad|h).astype(np.uint8),K,borderType=cv2.BORDER_CONSTANT,borderValue=1)>0); ok[:R]=ok[-R:]=0; ok[:,:R]=ok[:,-R:]=0
        todo=cv2.dilate(h.astype(np.uint8),K)>0; todo[:R]=todo[-R:]=0; todo[:,:R]=todo[:,-R:]=0
        g=cv2.resize(guide.astype(np.float64),(W,H))[...,None]*gw if guide is not None else np.zeros((H,W,1))
        if prev is None:
            nn=np.full((H,W,2),-1,np.int64); b=cv2.inpaint(a.astype(np.uint8),h.astype(np.uint8),5,cv2.INPAINT_TELEA).astype(np.float64); a[h]=b[h]
        else:
            up=cv2.resize(prev,(W,H),interpolation=cv2.INTER_CUBIC); a[h]=up[h]
            ph,pw=nn.shape[:2]; yy,xx=np.mgrid[:H,:W]; py=np.minimum(yy//2,ph-1); px=np.minimum(xx//2,pw-1)
            nn=np.stack([nn[py,px,0]*2+yy%2,nn[py,px,1]*2+xx%2],-1); nn[...,0]=np.clip(nn[...,0],R,H-R-1); nn[...,1]=np.clip(nn[...,1],R,W-R-1)
        A=np.concatenate([a,g],2); w=np.where(h,0.4,1.0)
        for e in range([3,5,8,12,16][min(l,4)]):
            co=match(A,w,todo,ok,nn,3,e+l*31); vote(A,h,todo,nn,co,float(np.median(co[todo]))+1e-6)
        prev=np.clip(A[...,:3],0,255)
    return prev.astype(np.uint8)
