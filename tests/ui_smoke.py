"""Browser-only render smoke test using fictional in-memory fixtures, no live API/DB.
Requires Python Playwright + local Chromium. Run: python tests/ui_smoke.py.
Results verify UI markup and interactions only, NOT end-to-end functionality.
"""
import json, pathlib, base64
from playwright.sync_api import sync_playwright
BASE=pathlib.Path(__file__).resolve().parents[1]/'public'
html=(BASE/'index.html').read_text()
css=(BASE/'assets/styles.css').read_text()
js=(BASE/'assets/app.js').read_text()
# Only the smoke fixture overrides path routing, since an about:blank page cannot pushState.
js=js.replace('crypto.randomUUID()',"'test-fixture-token-00000000001'")
js=js.replace('const path=location.pathname;state.route=path','const path=window.MOCK_PATH||location.pathname;state.route=path')
js=js.replace('const p=location.pathname;if(state.user','const p=window.MOCK_PATH||location.pathname;if(state.user')
html=html.replace('<link rel="stylesheet" href="/assets/styles.css">',f'<style>{css}</style>')
html=html.replace('<link rel="preconnect" href="https://fonts.googleapis.com">','').replace('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>','')
html='\n'.join(line for line in html.split('\n') if 'fonts.googleapis.com/css2?' not in line)
html=html.replace('<script src="/assets/app.js" defer></script>','')
html=html.replace('</body>',f'<script>{js}</script></body>')
def data_img(name):
 data=(BASE/'assets'/name).read_bytes()
 return 'data:image/svg+xml;base64,'+base64.b64encode(data).decode()
photo=data_img('item-placeholder.svg');campus=data_img('campus-placeholder.svg')
user={"id":1,"registration_no":"DEMO0001","full_name":"Demo Student A","role":"student"}
items=[{"id":i,"ref_no":f"FOUND-TEST-{i}","title":t,"kind":k,"category":cat,"location":loc,"incident_date":"2026-11-19","description":"Fixture-only demonstration item","status":"published","has_photo":False,"photo_url":data_img('categories/'+('books' if cat=='Books & Stationery' else 'electronics')+'.svg')} for i,(t,k,loc,cat) in enumerate([('Scientific calculator','found','Central Library','Electronics'),('Blue notebook','lost','Academic Block','Books & Stationery'),('Wireless earbuds','found','Cafeteria','Electronics')],1)]
config={"support_email":"", "desk_name":"Campus Security Office (configure before launch)","pickup_instructions":"Bring your university ID.","retention_days":365,"terms_effective_date":"2026-11-20","campus_image_url":campus}
categories=['Electronics','Books & Stationery','ID Cards','Keys','Bags','Clothing','Accessories','Other']
locations=['Central Library','Main Block','Academic Block','Computer Lab','Cafeteria','Auditorium','Sports Ground','Hostel','Campus Shuttle Stop','Security Office','Other']
responses={
 '/api/reports':{"items":items,"page":1,"has_more":False},
 '/api/my/reports':{"items":[]},
 '/api/my/claims':{"items":[]},
 '/api/notifications':{"items":[]},
 '/api/staff/overview':{"reports":[],"claims":[],"links":[]},
 '/api/reports/1':{"report":{**items[0],"private_detail":"Fixture private","desk_confirmed":False,"custody":"finder"},"is_owner":False},
 '/api/reports/1/matches':{"items":[]},
 '/api/direct':{"items":[{"id":9,"status":"direct_arranging","found_ref":"FOUND-TEST-9","title":"Scientific calculator","owner_name":"Demo Student A","finder_name":"Demo Student B"}]},
 '/api/direct/9':{"direct":{"id":9,"status":"direct_arranging","claimant_id":1,"finder_id":2,"title":"Scientific calculator","found_ref":"FOUND-TEST-9","owner_name":"Demo Student A","finder_name":"Demo Student B","meeting":None},"messages":[{"id":1,"message":"Meet at the Central Library entrance?","author_id":2,"author_name":"Demo Student B","created_at":"2026-11-20 09:00:00"}]},
 '/api/direct/10':{"direct":{"id":10,"status":"direct_disputed","claimant_id":1,"finder_id":2,"title":"Scientific calculator","found_ref":"FOUND-TEST-9","owner_name":"Demo Student A","finder_name":"Demo Student B","meeting":{"dispute_reason":"Finder requested unsafe location"}},"messages":[]},
}
mock_fetch='''(async function(route){
 const q=String(route).split('?')[0];
 const data=q==='/api/session'?window.TEST_SESSION:window.TEST_RESPONSE[q];
 return new Response(JSON.stringify(data||{error:'Not found'}),{status:data?200:404,headers:{'Content-Type':'application/json'}})
})'''

def load(page,route,mode='student'):
 page.goto('about:blank')
 sess={'user':None if mode=='login' else ({**user,'role':'staff'} if mode=='staff' else user),'csrf':'fixture-token','config':config,'categories':categories,'locations':locations}
 page.evaluate('(args)=>{window.TEST_SESSION=args.s;window.TEST_RESPONSE=args.r;window.MOCK_PATH=args.path;window.fetch='+mock_fetch+';}', {'s':sess,'r':responses,'path':route})
 page.set_content(html,wait_until='domcontentloaded',timeout=15000)
OUTPUT=BASE.parent/'previews'
OUTPUT.mkdir(exist_ok=True)
errors=[]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 page=browser.new_page(viewport={'width':1440,'height':900},device_scale_factor=1)
 page.set_default_timeout(5000)
 page.on('pageerror',lambda e:errors.append(str(e)))
 load(page,'/','login');page.get_by_role('heading',name='Sign in to Campus Lost & Found').wait_for();assert page.get_by_label('University registration number').count()==1
 print('PASS: signed-out login labels render')
 load(page,'/app/dashboard');page.get_by_role('heading',name='Recent reports').wait_for();assert page.locator('.item-card').count()==3
 page.screenshot(path=str(OUTPUT/'desktop-dashboard-fixture.png'),full_page=True)
 print('PASS: desktop dashboard and three fictional test cards render')
 load(page,'/app/report/new/lost');page.get_by_role('heading',name='Report lost item').wait_for();assert page.get_by_label('Private verification detail').count()==1
 page.locator('#category').select_option('Other');assert page.locator('#cat-other').is_visible();page.locator('#category').select_option('Electronics');assert not page.locator('#cat-other').is_visible()
 print('PASS: lost form and conditional category field render')
 load(page,'/app/browse');page.get_by_role('heading',name='Browse campus items').wait_for();assert page.get_by_role('tab',name='Found').count()==1
 print('PASS: browse filter controls render')
 load(page,'/app/report/1');page.get_by_text('This might be mine').wait_for();assert page.get_by_label('How can you prove this item is yours?').count()==1
 print('PASS: private claim entry renders')
 load(page,'/app/direct');page.get_by_role('heading',name='Direct returns').wait_for();assert page.get_by_role('link',name='Open secure chat').count()==1
 print('PASS: direct return list renders for verified participants')
 load(page,'/app/direct/9');page.get_by_role('heading',name='Private student chat').wait_for();assert page.locator('#direct-message').count()==1;assert page.get_by_role('button',name='Propose meeting').count()==1
 page.screenshot(path=str(OUTPUT/'direct-return-chat-fixture.png'),full_page=True)
 print('PASS: verified student chat, meeting and confirmation UI render')
 load(page,'/app/direct/10','staff');page.get_by_role('heading',name='Security dispute resolution').wait_for();assert page.get_by_role('button',name='Require security desk handover').count()==1
 print('PASS: staff direct-return dispute controls render')
 load(page,'/app/staff','staff');page.get_by_role('heading',name='Security workspace').wait_for();assert page.get_by_role('link',name='Export handovers CSV').count()==1
 print('PASS: staff workspace and CSV action render')
 mobile=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
 mobile.set_default_timeout(5000)
 mobile.on('pageerror',lambda e:errors.append(str(e)))
 load(mobile,'/app/dashboard');mobile.get_by_role('heading',name='Lost & found').wait_for()
 assert mobile.get_by_role('link',name='Report lost item').is_visible() and mobile.get_by_role('link',name='Report found item').is_visible()
 mobile.screenshot(path=str(OUTPUT/'mobile-dashboard-fixture.png'),full_page=True)
 mobile.get_by_role('button',name='Toggle navigation').click();mobile.locator('.sidebar.open').wait_for(timeout=5000)
 print('PASS: mobile reporting buttons and menu interaction')
 assert not errors,errors
 browser.close()
print('Browser runtime errors: none')
