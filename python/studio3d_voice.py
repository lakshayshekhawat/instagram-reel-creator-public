# Reel Studio 3D: spoken lines (line_N.wav) + beats.json -> voice.wav and timed.json (beat, word and mouth-shape times).
# Usage: python studio3d_voice.py <work folder>
import json,sys,subprocess,wave,numpy as np,re
d=sys.argv[1]+"/"; beats=json.load(open(d+"beats.json",encoding="utf8")); SR=48000; FPS=30
from faster_whisper import WhisperModel
wm=WhisperModel("small",device="cpu",compute_type="int8",local_files_only=True)
# steady loudness, no rumble, a little more presence, long gaps trimmed; Alex gets a small lift in pace
F={"alex":"highpass=f=85,silenceremove=start_periods=1:start_threshold=-60dB:stop_periods=-1:stop_duration=0.3:stop_threshold=-42dB:stop_silence=0.17,equalizer=f=3200:t=q:w=1.1:g=2.5,acompressor=threshold=-20dB:ratio=2.5:attack=6:release=120,atempo=1.06",
"claude":"asetrate=24000*0.95,aresample=48000,silenceremove=start_periods=1:start_threshold=-45dB,highpass=f=80","narrator":"silenceremove=start_periods=1:start_threshold=-45dB,highpass=f=90"}
t=0.0;track=[];mouth={"alex":[],"claude":[]};marks=[]
def tail(x):
    k=np.where(np.abs(x)>0.012)[0]; return x[:min(len(x),k[-1]+int(.06*SR))] if len(k) else x
for i,b in enumerate(beats):
    b["start"]=round(t,3)
    if b.get("say"):
        o=f"{d}l{i}.wav"; subprocess.run(["ffmpeg","-v","error","-y","-i",f"{d}line_{i}.wav","-af",F[b["voice"]]+",loudnorm=I=-16:TP=-1.5:LRA=7","-ar",str(SR),"-ac","1","-c:a","pcm_s16le",o],check=True)
        w=wave.open(o); x=tail(np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(np.float32)/32768)
        dur=len(x)/SR; b["speechStart"]=round(t,3); b["speechEnd"]=round(t+dur,3)
        y=np.interp(np.arange(0,len(x),3),np.arange(len(x)),x).astype(np.float32)
        segs,_=wm.transcribe(y,language="en",word_timestamps=True); ws=[q for s in segs for q in s.words]
        heard=" ".join(q.word.strip() for q in ws); n=lambda s:re.sub(r"[^a-z' ]","",s.lower())
        toks=b["say"].split(); ok=n(heard)==n(b["say"]); print(i,b["voice"],round(dur,2),"OK" if ok else "HEARD: "+heard)
        if len(ws)==len(toks): b["words"]=[round(t+q.start,3) for q in ws]
        if b["voice"] in mouth: marks.append((b["voice"],t,x))
        track.append(x); t+=dur
        g=b.get("gap",.15); track.append(np.zeros(int(g*SR),np.float32)); t+=g
    else:
        track.append(np.zeros(int(b["hold"]*SR),np.float32)); t+=b["hold"]; b["speechStart"]=b["start"]
    b["end"]=round(t,3)
N=int(t*FPS)+2
for k in mouth: mouth[k]=[[0,0] for _ in range(N)]
for who,at,x in marks:
    H=SR//FPS; env=[];wid=[]
    for f in range(0,len(x),H):
        s=x[f:f+H]; e=float(np.sqrt((s**2).mean())); env.append(e)
        sp=np.abs(np.fft.rfft(s,2048)); fr=np.fft.rfftfreq(2048,1/SR); m=(fr>200)&(fr<5000); c=(sp[m]*fr[m]).sum()/(sp[m].sum()+1e-6); wid.append(float(np.clip((c-900)/1300,-.3,1)))
    top=np.percentile(env,92)
    for j,(e,wd) in enumerate(zip(env,wid)):
        q=int(round(at*FPS))+j
        if q<N: mouth[who][q]=[round(float(np.clip((e/top-.12)/.88,0,1))**.75,3),round(wd,2)]
v=np.concatenate(track); w=wave.open(d+"voice.wav","w"); w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR); w.writeframes((np.clip(v,-1,1)*32767).astype(np.int16).tobytes()); w.close()
json.dump({"beats":beats,"mouth":mouth},open(d+"timed.json","w")); print("total",round(t,2))
