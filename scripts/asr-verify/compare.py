import json, sys, glob, os, unicodedata, re
from difflib import SequenceMatcher
ROOT=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
H={h['number']:h for h in json.load(open(f'{ROOT}/src/renderer/domain/hymnal-data.json'))}
def norm(w):
    w=unicodedata.normalize('NFD',w.lower()); w=''.join(c for c in w if unicodedata.category(c)!='Mn')
    return re.sub(r'[^a-zñ]','',w)
def sim(a,b):
    if not a or not b: return 0
    return SequenceMatcher(None,a,b).ratio()
def align(L,A):
    # NW: L lyric words, A asr words; returns map lyric idx -> asr idx
    n,m=len(L),len(A); G=-0.4
    import numpy as np
    S=np.zeros((n+1,m+1)); B=np.zeros((n+1,m+1),dtype=np.int8)
    S[1:,0]=np.arange(1,n+1)*G; S[0,1:]=np.arange(1,m+1)*G*0.5
    sc=[[ (sim(L[i],A[j])*2-1) for j in range(m)] for i in range(n)]
    for i in range(1,n+1):
        for j in range(1,m+1):
            d=S[i-1,j-1]+sc[i-1][j-1]; u=S[i-1,j]+G; l=S[i,j-1]+G*0.5
            if d>=u and d>=l: S[i,j]=d;B[i,j]=0
            elif u>=l: S[i,j]=u;B[i,j]=1
            else: S[i,j]=l;B[i,j]=2
    i,j=n,m; M={}
    while i>0 and j>0:
        if B[i,j]==0:
            if sc[i-1][j-1]>0.2: M[i-1]=j-1
            i-=1;j-=1
        elif B[i,j]==1: i-=1
        else: j-=1
    return M
def asr_starts(n, asr):
    h=H[n]; lines=h['slideTexts']
    L=[];owner=[]
    for li,t in enumerate(lines):
        for w in t.replace('*','').split():
            nw=norm(w)
            if nw: L.append(nw); owner.append(li)
    A=[norm(w['word']) for w in asr['words']]
    M=align(L,A)
    starts=[None]*len(lines); conf=[0]*len(lines)
    for li in range(len(lines)):
        idx=[k for k in range(len(L)) if owner[k]==li]
        hits=[k for k in idx[:3] if k in M]
        if not hits: continue
        k=hits[0]; pos=idx.index(k)
        # require >=2 of first 3 words matched, or first word matched strongly
        strong = len(hits)>=2 or (pos==0 and sim(L[k],A[M[k]])>0.8)
        if not strong: continue
        starts[li]=asr['words'][M[k]]['start'] - 0.35*pos
        conf[li]=len(hits)
    return starts
if __name__=='__main__':
    files=sys.argv[1:]
    for f in files:
        asr=json.load(open(f)); n=asr['number']
        if not asr.get('words'): continue
        al=json.load(open(f'{ROOT}/scripts/alignment/{n:03d}.json'))['lines']
        st=asr_starts(n,asr)
        tim=H[n]['timing']
        bad=[]; cov=sum(s is not None for s in st)
        for i,s in enumerate(st):
            if s is None: continue
            # current show time vs sung start: lead = s - timing
            lead=s - tim[i]/1000
            if lead < 0.3 or lead > 9.5: bad.append((i,round(lead,1)))
        print(n, f'cov {cov}/{len(st)}', 'bad', len(bad), bad[:6])
