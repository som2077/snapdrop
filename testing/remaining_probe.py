import concurrent.futures,json,sys
sys.path.insert(0,'backend')
from extractor import extract_media_info
samples={
 'tiktok_video':'https://www.tiktok.com/@leenabhushan/video/6748451240264420610',
 'reddit_video':'https://www.reddit.com/r/videos/comments/6rrwyj/that_small_heart_attack/',
 'reddit_image':'https://www.reddit.com/r/aww/comments/gm4bqf/before_and_after_raidens_adoption/',
 'linkedin_video':'https://www.linkedin.com/posts/the-mathworks_2_what-is-mathworks-cloud-center-activity-7151241570371948544-4Gu7',
 'threads_image':'https://www.threads.com/@nasa/post/DfaRKFSlI4A',
 'threads_video':'https://www.threads.com/@nasa/post/DKh3vQ2RkLp',
 'instagram_image':'https://instagram.com/p/aye83DjauH/',
}
def run(entry):
 name,url=entry
 try:
  d=extract_media_info(url)
  return {'name':name,'url':url,'type':d.get('type'),'title':d.get('title'),'formats':[{k:f.get(k) for k in ('type','ext','quality','url','video_url','audio_url','requires_proxy')} for f in d.get('formats',[])]}
 except Exception as e:return {'name':name,'url':url,'error':str(e)[:400]}
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
 for r in pool.map(run,samples.items()):
  print(json.dumps({k:v for k,v in r.items() if k!='formats'}),flush=True)
  with open('testing/remaining-results.jsonl','a') as f:f.write(json.dumps(r)+'\n')
