import numpy as np, subprocess, sys, os
ROOT=os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),'assets','hymnal-audio')
SR=16000; HOP=320; NFFT=1024  # 20 ms frames
def load(p):
    raw=subprocess.run(['ffmpeg','-v','quiet','-i',p,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    return np.frombuffer(raw,dtype=np.float32)
def spec(x):
    n=1+(len(x)-NFFT)//HOP
    idx=np.arange(NFFT)[None,:]+HOP*np.arange(n)[:,None]
    win=np.hanning(NFFT).astype(np.float32)
    return np.abs(np.fft.rfft(x[idx]*win,axis=1))
def vocal_curve(n):
    s=spec(load(f'{ROOT}/cantado/{n:03d}.mp3')); i=spec(load(f'{ROOT}/instrumental/{n:03d}.mp3'))
    f=np.fft.rfftfreq(NFFT,1/SR); band=(f>250)&(f<4000)
    es=np.log1p(s[:,band].sum(1)); ei=np.log1p(i[:,band].sum(1))
    # offset of instrumental vs sung, +-3 s
    best=(None,-1)
    a=es-es.mean(); b=ei-ei.mean(); L=min(len(a),len(b))-200
    for lag in range(-150,151):
        x=a[150:150+L-300] ; y=b[150+lag:150+lag+L-300]
        c=float(np.dot(x,y)/(np.linalg.norm(x)*np.linalg.norm(y)+1e-9))
        if c>best[1]: best=(lag,c)
    lag=best[0]
    # align instrumental frames to sung frames
    ii=np.zeros_like(s)
    t=np.arange(len(s)); u=t+lag; ok=(u>=0)&(u<len(i))
    ii[t[ok]]=i[u[ok]]
    # per-bin gain match (median ratio) then positive residual
    g=np.median((s[:,band]+1e-6)/(ii[:,band]+1e-6),axis=0)
    g=np.clip(g,0.3,3)
    r=np.maximum(0, s[:,band]-1.4*g*ii[:,band]).sum(1)/(s[:,band].sum(1)+1e-6)
    k=np.ones(5)/5; r=np.convolve(r,k,mode='same')
    return r, lag*HOP/SR, best[1]
if __name__=='__main__':
    n=int(sys.argv[1]); r,off,c=vocal_curve(n)
    print('offset',off,'corr',round(c,3))
    for a,b in zip(sys.argv[2::2],sys.argv[3::2]):
        a,b=float(a),float(b)
        seg=r[int(a*50):int(b*50)]
        print(f'{a}-{b}:',' '.join(f'{v:.2f}' for v in seg[::5]))
