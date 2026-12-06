#!/usr/bin/env python3
"""Original procedural festival SFX; no third-party samples."""
from __future__ import annotations
import hashlib, json, math
from pathlib import Path
import numpy as np, soundfile as sf
from scipy import signal
SR=48_000
ROOT=Path(__file__).resolve().parents[2]
PUBLIC=ROOT/'public'/'audio'
MASTERS=ROOT/'docs'/'stage-13-v128'/'audio'/'masters'
def axis(s): return np.arange(int(round(s*SR)),dtype=np.float64)/SR
def filt(x,kind,cut,order=2):
 if kind == "bandpass":
  lo=max(20.0,cut*0.6)/(SR/2); hi=min(18000.0,cut*1.8)/(SR/2); wn=(lo,hi)
 else:
  wn=min(18000.0,cut)/(SR/2)
 b,a=signal.butter(order,wn,btype=kind)
 return signal.lfilter(b,a,x)
def norm(x,db=-1.0):
 return x*(10**(db/20)/max(1e-9,float(np.max(np.abs(x)))))
def env(n,a=0.01,d=0.1):
 t=np.arange(n)/SR; e=np.minimum(1,t/max(1e-6,a)); return e*np.exp(-np.maximum(0,t-a)/max(1e-6,d))
def stereo(x,pan=0.0):
 p=max(-1,min(1,pan)); ang=(p+1)*math.pi/4; return np.stack([x*math.cos(ang),x*math.sin(ang)],axis=0)
def reverb(x,length=0.7,decay=0.32):
 rng=np.random.default_rng(44); n=int(length*SR); ir=rng.standard_normal(n)*np.exp(-np.arange(n)/(SR*decay)); ir/=np.max(np.abs(ir)); y=signal.fftconvolve(x,ir,mode='full')[:len(x)]; return y
def launch(length=1.4):
 t=axis(length); rng=np.random.default_rng(801); n=len(t)
 air=filt(rng.standard_normal(n),'bandpass',1500,1)*0.12
 whistle=np.sin(2*np.pi*(250*t+850*t*t))*0.35
 crack=filt(rng.standard_normal(n),'highpass',3500)*0.05
 x=(air+whistle+crack)*np.minimum(1,t/0.08)*np.exp(-np.maximum(0,t-0.7)/0.45)
 x+=reverb(x,0.25,0.12)*0.25
 return stereo(norm(x,-3.0), -0.12)
def burst(length=2.8):
 t=axis(length); rng=np.random.default_rng(802); n=len(t)
 thump=np.sin(2*np.pi*(52*t+18*t*t))*np.exp(-t/0.55)*1.1
 body=filt(rng.standard_normal(n),'lowpass',900)*np.exp(-t/0.38)*0.9
 crack=np.zeros(n); idx=rng.choice(n,220,replace=False); crack[idx]=rng.uniform(-1,1,220); crack=filt(crack,'highpass',2200)*np.exp(-t/0.9)*1.2
 x=thump+body+crack; x+=reverb(x,0.9,0.45)*0.28
 return stereo(norm(x,-1.2),0.06)
def distant(length=3.5):
 t=axis(length); rng=np.random.default_rng(803); n=len(t)
 boom=np.sin(2*np.pi*(42*t+8*t*t))*np.exp(-t/1.25)*0.7
 rumble=filt(rng.standard_normal(n),'lowpass',240)*np.exp(-t/1.8)*0.9
 x=boom+rumble; x+=np.roll(x,int(0.28*SR))*0.35; x+=np.roll(x,int(0.55*SR))*0.2
 return stereo(norm(x,-5.0),0.15)
def cheer(length=4.0):
 t=axis(length); rng=np.random.default_rng(804); n=len(t)
 crowd=filt(rng.standard_normal(n),'bandpass',700,1)*0.7
 modulation=0.35+0.65*np.minimum(1,t/0.9)*np.exp(-np.maximum(0,t-2.2)/1.1)
 x=crowd*modulation
 for i in range(16):
  f0=rng.uniform(160,360); start=rng.uniform(0.2,2.8); dur=rng.uniform(0.25,0.8); seg=axis(dur)
  voice=(np.sin(2*np.pi*f0*seg)+0.45*np.sin(2*np.pi*f0*2.02*seg))*np.exp(-seg/0.22)
  pos=int(start*SR); end=min(n,pos+len(voice)); x[pos:end]+=voice[:end-pos]*0.07
 x+=reverb(x,0.6,0.35)*0.18
 return stereo(norm(x,-4.0),0.0)
ASSETS=[
 {'id':'firework-launch','file':'sfx/firework-launch.ogg','title':'烟花升空','length':1.4,'gain':0.55,'cooldown':0.8,'tags':['festival:firework','sfx'],'prompt':'Original procedural firework launch whoosh and rising whistle; no third-party samples.','fn':launch},
 {'id':'firework-burst','file':'sfx/firework-burst.ogg','title':'烟花绽放','length':2.8,'gain':0.62,'cooldown':0.5,'tags':['festival:firework','sfx'],'prompt':'Original procedural firework burst: low thump, airy body, crackle tail; no third-party samples.','fn':burst},
 {'id':'distant-firework','file':'sfx/distant-firework.ogg','title':'远岸烟花','length':3.5,'gain':0.48,'cooldown':1.2,'tags':['festival:firework','sfx','distance'],'prompt':'Original procedural distant firework boom with soft river-bank tail; no third-party samples.','fn':distant},
 {'id':'crowd-cheer','file':'sfx/crowd-cheer.ogg','title':'人群喝彩','length':4.0,'gain':0.42,'cooldown':2.0,'tags':['festival:crowd','sfx'],'prompt':'Original procedural crowd swell and cheer without intelligible speech; no third-party samples.','fn':cheer},
]
def sha(p): h=hashlib.sha256(); h.update(p.read_bytes()); return h.hexdigest()
def write_ogg(x,path):
 path.parent.mkdir(parents=True,exist_ok=True); frames=np.ascontiguousarray(x.T,dtype=np.float32)
 with sf.SoundFile(path,'w',samplerate=SR,channels=2,format='OGG',subtype='VORBIS') as dst:
  for i in range(0,len(frames),65536): dst.write(frames[i:i+65536])
def main():
 mpath=PUBLIC/'audio-manifest.json'; doc=json.loads(mpath.read_text(encoding='utf-8')); doc['version']='0.2.0'
 for item in ASSETS:
  x=item['fn'](item['length']); x=norm(x,-1.0); wav=MASTERS/(item['id']+'.wav'); ogg=PUBLIC/item['file']; MASTERS.mkdir(parents=True,exist_ok=True)
  sf.write(wav,np.ascontiguousarray(x.T,dtype=np.float32),SR,subtype='PCM_24'); write_ogg(x,ogg); info=sf.info(ogg)
  doc['assets']=[a for a in doc['assets'] if a.get('id')!=item['id']]
  doc['assets'].append({'id':item['id'],'path':item['file'],'type':'sfx','tags':item['tags'],'duration':round(info.frames/info.samplerate,3),'loopStart':0.0,'loopEnd':round(info.frames/info.samplerate,3),'gain':item['gain'],'priority':60,'cooldown':item['cooldown'],'license':'original-procedural','source':'local-numpy-synthesis','prompt':item['prompt'],'title':item['title'],'sha256':sha(ogg),'version':'0.2.0'})
  print(item['id'],wav.stat().st_size,ogg.stat().st_size,flush=True)
 doc['assets'].sort(key=lambda a:a['id']); mpath.write_text(json.dumps(doc,ensure_ascii=False,indent=2),encoding='utf-8')
 print('manifest',len(doc['assets']),mpath.stat().st_size)
if __name__=='__main__': main()