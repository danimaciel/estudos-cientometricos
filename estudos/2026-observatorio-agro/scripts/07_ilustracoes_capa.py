"""Ilustrações da capa em traço de gravura (SVG desenhado por código, sem imagem de terceiros).

Gera site/ilustracao-cafe.svg e site/ilustracao-culturas.svg (trigo e soja). A capa usa a do produto em destaque no
mês; os produtos sem desenho próprio usam a de várias culturas (lista em site/destaque.js). Uso:

    python estudos/2026-observatorio-agro/scripts/07_ilustracoes_capa.py site
"""
import math, random, sys
TR="#b9d3b4"; FUNDO="#12412f"
def bez(p,t):
    a,b,c,d=p; u=1-t
    return tuple(u**3*a[i]+3*u*u*t*b[i]+3*u*t*t*c[i]+t**3*d[i] for i in (0,1))
def nor(p,t):
    x0,y0=bez(p,max(0,t-.01)); x1,y1=bez(p,min(1,t+.01)); L=math.hypot(x1-x0,y1-y0) or 1
    return ((x1-x0)/L,(y1-y0)/L,-(y1-y0)/L,(x1-x0)/L)
def poli(pts): return "M"+"L".join(f"{x:.1f} {y:.1f}" for x,y in pts)
class D:
    def __init__(s,sem=3): s.o=[]; s.r=random.Random(sem)
    def tr(s,d,w,op=1,fill="none"): s.o.append(f'<path d="{d}" fill="{fill}" stroke="{TR}" stroke-width="{w}"'+(f' opacity="{op}"' if op!=1 else '')+'/>')
    def folha(s,base,ponta,larg,curva,nerv=9,onda=.04,cheio=.42):
        """Folha: nervura central em arco, contorno ondulado, nervuras laterais e hachura mais densa num dos lados."""
        dx,dy=ponta[0]-base[0],ponta[1]-base[1]; L=math.hypot(dx,dy); nx,ny=-dy/L,dx/L
        p=(base,(base[0]+dx*.3+nx*curva,base[1]+dy*.3+ny*curva),(base[0]+dx*.72+nx*curva,base[1]+dy*.72+ny*curva),ponta)
        f=s.r.random()*6
        def w(t,l): return larg*(math.sin(math.pi*t**.82)**.85)*(1-.25*t)*(1+onda*math.sin(t*nerv*2*math.pi+f+l)) if 0<t<1 else 0
        def pt(t,k,l):
            x,y=bez(p,t); n=nor(p,t); return (x+l*n[2]*w(t,l)*k,y+l*n[3]*w(t,l)*k)
        N=46
        cont=[pt(i/N,1,1) for i in range(N+1)]+[pt(i/N,1,-1) for i in range(N,-1,-1)]
        s.tr(poli(cont)+"Z",1.5,fill=FUNDO)
        fina=[]; 
        for l in (1,-1):
            for i in range(nerv):
                t0=.05+i*.86/nerv
                v=[pt(t0+.13*k**1.5,k*.97,l) for k in [j/8 for j in range(9)] if t0+.13*k**1.5<1]
                s.tr(poli(v),1,.85)
            H=nerv*(7 if l==1 else 5)
            for i in range(H):
                t0=.03+i*.9/H
                fim=(.97 if l==1 else cheio+.2*s.r.random()); ini=.08 if l==1 else .02
                fina.append(poli([pt(min(.995,t0+.13*k**1.5),k,l) for k in [ini+(fim-ini)*j/6 for j in range(7)]]))
        s.tr("".join(fina),.5,.6)
        s.tr(poli([bez(p,i/24) for i in range(25)]),1.9)
    def fruto(s,x,y,r,ang=0,ry=None):
        ry=ry or r*1.08; c,sn=math.cos(ang),math.sin(ang)
        R=lambda u,v:(x+u*c-v*sn,y+u*sn+v*c)
        s.tr(poli([R(r*math.cos(a/20*math.pi),ry*math.sin(a/20*math.pi)) for a in range(41)])+"Z",1.5,fill=FUNDO)
        h=[]
        for i in range(-7,8):
            k=i/7.6
            a0,a1=(-1.35,1.35) if k>.05 else (.15-abs(k)*.2,1.35)
            h.append(poli([R(r*k*math.cos(a0+(a1-a0)*j/10),ry*.98*math.sin(a0+(a1-a0)*j/10)) for j in range(11)]))
        s.tr("".join(h),.55,.75)
        s.tr(poli([R(r*.2*math.cos(a/6*math.pi),-ry*.86+r*.1*math.sin(a/6*math.pi)) for a in range(13)])+"Z",1,fill=FUNDO)
    def caule(s,p,w0,w1):
        N=30; A=[];B=[]
        for i in range(N+1):
            t=i/N; x,y=bez(p,t); n=nor(p,t); w=w0+(w1-w0)*t; A.append((x+n[2]*w,y+n[3]*w)); B.append((x-n[2]*w,y-n[3]*w))
        s.tr(poli(A+B[::-1])+"Z",1.3,fill=FUNDO)
        s.tr("".join(poli([(A[i][0]+(B[i][0]-A[i][0])*k,A[i][1]+(B[i][1]-A[i][1])*k) for i in range(N+1)]) for k in (.55,.7,.85)),.5,.7)
    def vagem(s,base,ponta,larg,curva,n=3):
        dx,dy=ponta[0]-base[0],ponta[1]-base[1]; L=math.hypot(dx,dy); nx,ny=-dy/L,dx/L
        p=(base,(base[0]+dx*.3+nx*curva,base[1]+dy*.3+ny*curva),(base[0]+dx*.7+nx*curva,base[1]+dy*.7+ny*curva),ponta)
        def w(t): return larg*min(1,(t*7)**.7,((1-t)*6)**.7)*(.8+.2*math.cos((t*n-.5)*2*math.pi)) if 0<t<1 else 0
        def pt(t,k): x,y=bez(p,t); q=nor(p,t); return (x+q[2]*w(t)*k,y+q[3]*w(t)*k)
        s.tr(poli([pt(i/50,1) for i in range(51)]+[pt(i/50,-1) for i in range(50,-1,-1)])+"Z",1.4,fill=FUNDO)
        s.tr("".join(poli([pt(i/70,-.1+.2*s.r.random()),pt(i/70,.97)]) for i in range(5,66)),.5,.65)
        for i in range(n):
            t=(i+.5)/n*.86+.07; x,y=bez(p,t); q=nor(p,t); r=larg*.62
            s.tr(poli([(x+q[0]*r*1.25*math.cos(a)+q[2]*r*math.sin(a),y+q[1]*r*1.25*math.cos(a)+q[3]*r*math.sin(a)) for a in [2.6+j*.36 for j in range(11)]]),1,.9)
    def espiga(s,p,n=13,g=21):
        s.caule(p,3.4,2)
        for i in range(n):
            t=.44+i*.54/n; x,y=bez(p,t); q=nor(p,t)
            for l in ((1,-1) if i<n-1 else (0,)):
                a=math.atan2(q[1],q[0])+l*.48; k=g*(1.05-.35*i/n)
                bx,by=x+q[2]*l*2,y+q[3]*l*2; tx,ty=bx+math.cos(a)*k*1.75,by+math.sin(a)*k*1.75
                aa=math.atan2(q[1],q[0])+l*.2; s.tr(f"M{tx:.1f} {ty:.1f}Q{tx+math.cos(a)*30:.1f} {ty+math.sin(a)*30:.1f} {tx+math.cos(aa)*95:.1f} {ty+math.sin(aa)*95:.1f}",.8,.8)
                mx,my=(bx+tx)/2,(by+ty)/2; c,z=math.cos(a),math.sin(a); R=lambda u,v:(mx+u*c-v*z,my+u*z+v*c); h=k*.92
                C=lambda e:[R(-h*math.cos(j/16*math.pi),e*k*.42*math.sin(j/16*math.pi)**.8) for j in range(17)]
                s.tr(poli(C(1)+C(-1)[::-1])+"Z",1.3,fill=FUNDO)
                s.tr("".join(poli(C(e)[1:-1]) for e in (-.55,-.15,.2,.42,.62,.8)),.5,.75)
    def svg(s,caixa): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{caixa}" stroke-linecap="round" stroke-linejoin="round">'+"".join(s.o)+"</svg>\n"
def cafe():
    d=D(4)
    d.folha((262,150),(40,190),52,-46); d.folha((286,122),(500,40),46,-30)
    d.folha((246,262),(92,440),56,44); d.folha((300,190),(462,300),54,-40)
    d.folha((268,100),(222,40),15,-6,5); d.folha((286,92),(318,28),14,6,5); d.folha((276,84),(268,8),11,4,5)
    d.caule(((112,470),(190,370),(262,250),(280,84)),7,2.6)
    d.folha((222,318),(420,500),60,-52)
    for x,y,r,a in [(262,138,13,.3),(284,132,12,-.2),(246,172,22,-.5),(292,170,20,.4),(270,206,24,.1),(236,214,20,-.5),(302,214,23,.5),(286,244,20,.3),
                    (206,300,22,-.4),(178,330,24,-.6),(236,322,23,.5),(204,342,25,0),(162,366,20,-.6),(228,362,20,.4),(202,384,20,.1)]: d.fruto(x,y,r,a)
    return d.svg("30 0 480 510")
def culturas():
    d=D(9)
    d.espiga(((250,515),(215,360),(160,240),(70,120)),14,20)
    d.espiga(((262,515),(258,350),(240,200),(212,70)),15,22)
    # soja: caule, folhas em trifólio e vagens
    d.caule(((272,515),(300,400),(330,260),(352,96)),5.5,2.2)
    for (bx,by),(px,py),e in [((344,170),(420,120),1.0),((322,300),(418,268),1.08)]:
        d.caule(((bx,by),(bx+25,by-20),(px-25,py+10),(px,py)),2,1.5)
        d.folha((px,py),(px+4*e,py-98*e),32*e,6,7); d.folha((px,py),(px+96*e,py+42*e),32*e,8,7); d.folha((px,py),(px+92*e,py-52*e),30*e,-6,7)
    d.folha((352,100),(330,22),22,-5,6); d.folha((352,100),(392,30),22,6,6)
    d.vagem((338,218),(286,300),13,12);
    d.vagem((316,322),(262,398),13,12); d.vagem((318,330),(366,412),13,-12); d.vagem((302,378),(330,470),12,-10,3); d.vagem((336,232),(362,322),12,-10)
    return d.svg("-10 -45 550 565")
if __name__=="__main__":
    o=sys.argv[1]
    for n,f in (("cafe",cafe),("culturas",culturas)): open(f"{o}/ilustracao-{n}.svg","w").write(f())
