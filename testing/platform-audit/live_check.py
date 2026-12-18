"""Probe deployed extraction and fully download small video + MP3 selections."""
import concurrent.futures, json, pathlib, subprocess, time
import requests
BASE='https://snapdrop-yu8c.onrender.com'
OUT=pathlib.Path(__file__).parent
SAMPLES={
'youtube':'https://www.youtube.com/watch?v=jNQXAC9IVRw',
'instagram':'https://www.instagram.com/nasa/reel/Dbdvl-LPCI2/',
'facebook':'https://www.facebook.com/NASA/videos/10154861046561772/',
'twitter':'https://twitter.com/giphz/status/657991469417025536',
'twitch':'https://clips.twitch.tv/FaintLightGullWholeWheat',
'snapchat':'https://www.snapchat.com/spotlight/W7_EDlXWTBiXAEEniNoMPwAAYYWtidGhudGZpAX1TKn0JAX1TKnXJAAAAAA',
}
def check(item):
 name,url=item
 r={'platform':name,'sample':url,'app_accepts':'Check current validator results separately','downloads':[]}
 try:
  response=requests.post(BASE+'/api/extract',json={'url':url},timeout=100)
  r['status']=response.status_code
  data=response.json()
  if not response.ok:
   r['error']=data; return r
  r['title']=data.get('title'); r['duration']=data.get('duration_seconds'); r['media_type']=data.get('type')
  formats=data.get('formats',[])
  r['formats']=[{k:f.get(k) for k in ('format_id','type','ext','quality')} for f in formats]
  if (r['duration'] or 0)>180:
   r['download_skip']='Sample exceeds 180-second audit download limit'; return r
  video=next((f for f in reversed(formats) if f['type'] in ('video','video_mux')),None)
  audio=next((f for f in formats if f['type']=='audio' and f['ext']=='mp3'),None)
  for kind,f in [('video',video),('audio',audio)]:
   d={'kind':kind}; r['downloads'].append(d)
   if not f: d['error']='No matching format offered'; continue
   path=OUT/f'live-{name}-{kind}.{f["ext"]}'
   params={'type':kind,'filename':path.name}
   for key in ('url','video_url','audio_url','bitrate'):
    if f.get(key): params[key]=f[key]
   target=BASE+'/api/stream'
   headers={}
   if f.get('requires_proxy') is False and f.get('url'):
    target=f['url']; params={}; headers=f.get('headers') or {}
   try:
    with requests.get(target,params=params,headers=headers,stream=True,timeout=(20,50)) as resp:
     d['http_status']=resp.status_code; resp.raise_for_status()
     count=0; started=time.monotonic()
     with path.open('wb') as handle:
      for chunk in resp.iter_content(65536):
       count+=len(chunk)
       if count>40*1024*1024 or time.monotonic()-started>90: raise RuntimeError('Audit size/time limit reached; not a complete download')
       handle.write(chunk)
     d['bytes']=count
    probe=subprocess.run(['ffprobe','-v','error','-show_entries','stream=codec_name,codec_type:format=duration,format_name','-of','json',str(path)],capture_output=True,text=True,timeout=15)
    d['probe']=json.loads(probe.stdout or '{}'); d['complete']=True
    kinds=[s.get('codec_type') for s in d['probe'].get('streams',[])]
    d['verified']=probe.returncode==0 and kind in kinds
    d['contains_audio']='audio' in kinds
   except Exception as exc: d['error']=str(exc)
 except Exception as exc: r['error']=str(exc)
 return r
if __name__=='__main__':
 results=[]
 with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
  for result in pool.map(check,SAMPLES.items()):
   results.append(result); print(json.dumps(result),flush=True)
   (OUT/'live-results.json').write_text(json.dumps({'backend':BASE,'scope':'Hosted backend and desktop download; not Android Gallery verification','results':results},indent=2))
