"""
Verify each hymn's line timing against the sung recording and correct the
lines the slide shows late.

Two independent signals must agree before a line moves:
  1. speech recognition (scripts/asr*/NNN.json, faster-whisper word timestamps)
     finds the line's words at an earlier time than scripts/alignment says, and
  2. a vocal-onset curve (sung track minus instrumental track) shows the voices
     starting there, more sharply than at the old time.
A move must also keep the line in order with its neighbours.

  .venv-align/bin/python -I scripts/asr-verify/fix.py [numbers...]   # writes corrections.json
  node scripts/asr-verify/apply.mjs [--dry-run]                         # rewrites alignment + timing
Originals of every touched alignment file are kept in scripts/alignment-pre-asr/.
"""
import json, sys, os, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compare import H, norm, sim, align, ROOT
from vocal import vocal_curve
import numpy as np

SOURCES=('asr-stem','asr-large-v3','asr','asr-words')

def all_evidence(n):
    out=[]
    for src in SOURCES:
        f=f'{ROOT}/scripts/{src}/{n:03d}.json'
        if not os.path.exists(f): continue
        d=json.load(open(f))
        if d.get('words'): out.append((src,line_evidence(n,d)))
    return out

def cover(ev):
    return sum(1 for e in ev if e[0] is not None or e[1] is not None)

def asr_file(n):
    """The transcript that hears the most of this hymn. The vocal-stem one
    usually wins; on a few recordings the prompted model recites the lyrics
    back in a burst and the plain transcript of the full mix hears more."""
    best=None; score=-1
    for src in SOURCES:
        f=f'{ROOT}/scripts/{src}/{n:03d}.json'
        if not os.path.exists(f): continue
        d=json.load(open(f))
        if not d.get('words'): continue
        c=cover(line_evidence(n,d))
        if c>score: best,score=d,c
    return best

def merged_evidence(n):
    """Line evidence from the best transcript, with the lines it missed filled
    in from the others where their times sit between the neighbours'."""
    # The medium model on the vocal stem places words most precisely; the
    # large model hears more but its word times drift, so it only fills gaps.
    srcs=all_evidence(n)
    if not srcs: return None
    def rank(x):
        src,ev=x
        return (src=='asr-stem' and cover(ev)>=0.5*len(ev), cover(ev))
    evs=[ev for _,ev in sorted(srcs, key=rank, reverse=True)]
    ev=list(evs[0])
    filled=set()
    for other in evs[1:]:
        for i,(a,e,k) in enumerate(other):
            if ev[i][0] is not None or a is None: continue
            prev=next((ev[j][0] for j in range(i-1,-1,-1) if ev[j][0] is not None), -1e9)
            nxt=next((ev[j][0] for j in range(i+1,len(ev)) if ev[j][0] is not None), 1e9)
            if prev+0.8 < a < nxt-0.8: ev[i]=(a,e,k); filled.add(i)
    FILLED[n]=filled
    return ev

# lines whose evidence came from a second transcript: these move only on a
# clear vocal onset, never on recognition alone
FILLED={}

def reliable(words):
    """Drop words the recogniser piled onto one instant. Prompted with the
    lyrics, it sometimes recites the prompt back as a burst of zero-length
    words; those carry the right text at the wrong time."""
    out=[]
    for k,w in enumerate(words):
        if w['start'] is None or w['end'] is None: continue
        same=sum(1 for v in words[max(0,k-2):k+3] if v['start'] is not None and abs(v['start']-w['start'])<0.05)
        # and words stamped at the very top of the file, where it recites the prompt
        if w['end']-w['start']<0.08 or same>=3 or w['start']<1.0: continue
        out.append(w)
    return out

def line_evidence(n, asr):
    lines=H[n]['slideTexts']; L=[]; owner=[]
    for li,t in enumerate(lines):
        for w in t.replace('*','').split():
            nw=norm(w)
            if nw: L.append(nw); owner.append(li)
    W=reliable(asr['words']); A=[norm(w['word']) for w in W]
    M=align(L,A)
    matched=set(M.values())
    ev=[]
    for li in range(len(lines)):
        idx=[k for k in range(len(L)) if owner[k]==li]
        head=[k for k in idx[:3] if k in M and sim(L[k],A[M[k]])>=0.6]
        tail=[k for k in idx[-3:] if k in M and sim(L[k],A[M[k]])>=0.6]
        # matched words must hang together in time; a first word picked from
        # an earlier singing of the same phrase is dropped
        while len(head)>=2 and W[M[head[1]]]['start']-W[M[head[0]]]['start'] > 2.5*(idx.index(head[1])-idx.index(head[0])):
            head=head[1:]
        # (compared by where words start: a line's last word is often held for
        # seconds, and that is exactly the ending this has to keep)
        while len(tail)>=2 and W[M[tail[-1]]]['start']-W[M[tail[-2]]]['start'] > 2.5*(idx.index(tail[-1])-idx.index(tail[-2])):
            tail=tail[:-1]
        start=end=None
        if len(head)>=2 or (len(idx)==1 and head):
            k=head[0]; pos=idx.index(k); start=W[M[k]]['start']-0.35*pos
            # the line's first words were misheard ("Te" for "Me"): take the
            # recognised words just before the anchor, if nothing else owns them
            j=M[k]-pos
            if pos and j>=0 and j not in matched and W[j]['start']>start-3:
                start=W[j]['start']
        if len(tail)>=2 or (len(idx)==1 and tail):
            k=tail[-1]; end=W[M[k]]['end']+0.35*(len(idx)-1-idx.index(k))
        ev.append((start,end,len(head)))
    return ev

RELAXED='--relaxed' in sys.argv
TIGHT='--tight' in sys.argv
EARLY=0.8
# Measured on 1,118 lines with a clear vocal onset: recognised word starts run
# about 0.24 s early, so a start taken from them alone is nudged back by that.
ASR_BIAS=0.25   # ASR says the line starts this much before the alignment -> slide is late

def correct(n):
    al=json.load(open(f'{ROOT}/scripts/alignment/{n:03d}.json'))
    lines=al['lines']
    if len(lines)!=len(H[n]['timing']): return None
    ev=merged_evidence(n)
    if ev is None: return None
    cf=os.path.join(os.path.dirname(os.path.abspath(__file__)),'vcache',f'{n:03d}.npz')
    os.makedirs(os.path.dirname(cf), exist_ok=True)
    if os.path.exists(cf):
        z=np.load(cf); r=z['r']; corr=float(z['corr'])
    else:
        r,off,corr=vocal_curve(n); np.savez(cf,r=r,corr=corr)
    def win(a,b):
        seg=r[max(0,int(a*50)):max(0,int(b*50))]
        return float(seg.mean()) if len(seg) else 0.0
    def score(a):
        # how sharply vocals begin at `a`: singing just after minus just before
        return win(a,a+0.8)-win(a-1.0,a-0.2)
    def snap(a):
        lo=max(1,int((a-0.4)*50)); hi=min(len(r)-1,int((a+0.4)*50))
        if hi<=lo: return a
        d=r[lo+5:hi+5]-r[lo-1:hi-1] if hi+5<len(r) else None
        if d is None or not len(d): return a
        return (lo+int(np.argmax(d))+2)/50
    S=[l['start'] for l in lines]; E=[l['end'] for l in lines]
    fr=lambda t:int(t*50)
    spans=[r[fr(x):fr(y)] for x,y in zip(S,E) if x is not None and y is not None and y>x]
    level=float(np.median(np.concatenate(spans))) if spans else 0.0
    newS=S[:]; newE=E[:]; changed=[]; rejected=[]
    def similar(i):
        # a nearby line with nearly the same words ("¡Coronadle, santos todos!" /
        # "¡Coronadle Rey de reyes!") can lend its timing to this one
        # unless that line was heard too, on its own side of this one
        t=norm(lines[i]['text']); a=ev[i][0]
        for j in range(max(0,i-4),min(len(lines),i+5)):
            if j==i or sim(t,norm(lines[j]['text']))<0.6: continue
            b=ev[j][0]
            if b is None or (j<i and b>=a-1) or (j>i and b<=a+1): return True
        return False
    for i,(a,e,_) in enumerate(ev):
        if a is None or S[i] is None: continue
        d=a-S[i]
        # Only ever bring a slide earlier. A "later" move is where a repeated
        # line or a spoken intro can fool the recogniser, and a slide shown a
        # little early costs far less than one shown late.
        if not d < -EARLY: continue
        # must stay in order with neighbours as currently timed (rejects matches on intros/repeats)
        # the same words sung twice in a row cannot be told apart by recognition
        txt=[norm(lines[j]['text']) for j in (i-1,i,i+1) if 0<=j<len(lines)]
        if len(set(txt))<len(txt) and txt.count(norm(lines[i]['text']))>1: rejected.append(i); continue
        lo = newS[i-1] + 0.8 if i>0 and newS[i-1] is not None else 0
        # a repeated line ("¡Nuestro Dios reina hoy!" twice) can match the first
        # singing of it: never start before the previous line was heard to end
        if i>0 and ev[i-1][1] is not None: lo=max(lo, ev[i-1][1]-0.3)
        hi = S[i+1] - 0.5 if i+1<len(S) and S[i+1] is not None else 1e9
        # a neighbour that ASR also moved can widen the window
        if i+1<len(ev) and ev[i+1][0] is not None: hi=max(hi, ev[i+1][0]-0.5)
        if not (lo <= a <= hi): continue
        if corr < 0.3: rejected.append(i); continue
        # never onto silence: a transcript's stray word in an instrumental intro
        if level > 0 and win(a, a+1.5) < 0.25*level: rejected.append(i); continue
        if score(a) >= 0.15 and score(a) >= score(S[i]) + 0.05 and win(a,a+0.8) >= 0.35:
            a=snap(a)  # a clear onset: put the line exactly on it
        elif i in FILLED.get(n,()):
            rejected.append(i); continue
        elif RELAXED and level > 0 and win(a,a+0.8) >= max(0.15, 0.5*level) and a + ASR_BIAS - S[i] < -EARLY:
            a += ASR_BIAS
        elif TIGHT and (ev[i][2] >= 3 or (ev[i][2] >= 2 and ev[i][1] is not None)) and not similar(i) and a + ASR_BIAS - S[i] < -EARLY:
            # the line heard start to end (or its first three words): strong enough on its
            # own, for the choral recordings where the vocal curve is too weak
            a += ASR_BIAS
        else:
            rejected.append(i); continue
        # RELAXED: in continuous singing there is no onset to see, so it is
        # enough that the voices are already going where the words were heard.
        newS[i]=round(a,2); changed.append(i)
        if e is not None and e>a: newE[i]=round(e,2)
        elif E[i] is not None and E[i] <= a: newE[i]=None
        if i>0 and newE[i-1] is not None and newE[i-1] > a:
            pe=ev[i-1][1]
            newE[i-1]=round(pe,2) if pe is not None and pe<=a else round(a,2)
    return dict(n=n, S=S, E=E, newS=newS, newE=newE, changed=changed, rejected=rejected, corr=corr, cov=sum(x[0] is not None for x in ev), total=len(ev))

if __name__=='__main__':
    nums=[int(x) for x in sys.argv[1:] if x.isdigit()] or range(1,614)
    out={}
    for n in nums:
        r=correct(n)
        if r is None: continue
        out[n]=r
        if r['changed']:
            print(n, f"cov {r['cov']}/{r['total']} corr {r['corr']:.2f}", [(i, r['S'][i], round(r['newS'][i],2)) for i in r['changed']], 'rej', r['rejected'])
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'corrections.json'),'w'))
