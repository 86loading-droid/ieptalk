"""IEP톡 v31 점검: 「나이스 연동」 한 화면(학교 확인·학교/내 인증키·연결 시험·학사일정 한 번에·내 시간표 채우기), 과목 앞 [기] 빼기,
설정 옮기기(내려받기·올리기). 나이스 응답은 v30-test의 가짜 응답을 쓴다.
실행: python3 -m http.server 8765 (저장소 폴더) 뒤 OUT=/tmp/shots python3 tools/v31-test.py"""
import asyncio, json, os
HERE = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(HERE, 'v30-test.py'), encoding='utf-8').read().split('async def main')[0])  # B, chk, errs, ok, neis_route
from playwright.async_api import async_playwright
OUT = os.environ.get('OUT', '/tmp')
_orig = neis_body
def neis_body(svc, q):  # [기] 붙은 특수학교 시간표 흉내
  r = _orig(svc, q)
  if svc.endswith('Timetable') and svc in r:  # 특수학교처럼 중·고 과정에 같은 학년·반이 있음
    rows = r[svc][1]['row']
    for row in rows: row['ITRT_CNTNT'] = '[기]' + row['ITRT_CNTNT'].lstrip('- '); row['SCHUL_CRSE_SC_NM'] = '중학교'
    extra = [dict(x, ITRT_CNTNT='[기]진로와 직업', SCHUL_CRSE_SC_NM='고등학교') for x in rows]
    r[svc][1]['row'] = extra + rows
    r[svc][0]['head'][0]['list_total_count'] = len(extra + rows)
  if svc == 'classInfo' and svc in r:
    rows = [{'GRADE': g, 'CLASS_NM': c, 'SCHUL_CRSE_SC_NM': co} for co in ['중학교', '고등학교'] for g in '123' for c in '12']
    rows += [rows[0]]  # 같은 줄이 두 번 와도 한 번만
    r[svc][1]['row'] = rows; r[svc][0]['head'][0]['list_total_count'] = len(rows)
  return r
async def neis_route2(route):
  from urllib.parse import urlparse, parse_qs
  u = urlparse(route.request.url); svc = u.path.rsplit('/', 1)[-1]
  await route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(neis_body(svc, parse_qs(u.query)), ensure_ascii=False))
KEY = 'A1B2C3D4E5F6A7B8C9D0E1F2A3B4C5D6'

async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch()
    for vw in [(1440, 900), (390, 844)]:
      ctx = await b.new_context(viewport={'width': vw[0], 'height': vw[1]}, locale='ko-KR', accept_downloads=True)
      await ctx.route('https://open.neis.go.kr/**', neis_route2)
      pg = await ctx.new_page()
      pg.on('pageerror', lambda e: errs.append(f'pageerror {e}'))
      await pg.goto(B + '?demo=1&as=admin'); await pg.wait_for_timeout(800)
      await pg.evaluate("localStorage.removeItem('ieptalk-demo-v1')")
      await pg.goto(B + '?demo=1&as=admin#/today'); await pg.wait_for_timeout(1200)
      cs = await pg.evaluate("async()=>{const m=await import('./js/neis.js');return [m.cleanSubject('[기]국어'), m.cleanSubject('[기][공] 진로와 직업'), m.cleanSubject('- 사회')]}")
      chk(cs == ['국어', '진로와 직업', '사회'], f'clean subject {cs}')
      nav = pg.locator('.sidenav a[href="#/neis"]') if vw[0] > 800 else pg.locator('.tabbar a[href="#/neis"]')
      chk(await nav.count() == 1, 'nav 나이스 연동')
      await pg.goto(B + '?demo=1&as=admin#/neis'); await pg.wait_for_timeout(800)
      chk(await pg.locator('.neis-step').count() == 5, 'five steps')
      chk('인증키 없음' in await pg.inner_text('.neis-status'), 'status no key')
      # 학교 찾기
      await pg.fill('[data-neis-find] [name=q]', '포항명도학교'); await pg.click('[data-neis-find] button'); await pg.wait_for_timeout(500)
      await pg.click('[data-act="neis-pick"]'); await pg.wait_for_timeout(500)
      chk('특수학교' in await pg.inner_text('.neis-status'), 'school kind set')
      # 잘못된 키
      await pg.fill('[data-neis-key="school"] [name=k]', 'abc'); await pg.click('[data-neis-key="school"] button'); await pg.wait_for_timeout(300)
      chk('인증키 없음' in await pg.inner_text('.neis-status'), 'bad key rejected')
      await pg.fill('[data-neis-key="school"] [name=k]', KEY); await pg.click('[data-neis-key="school"] button'); await pg.wait_for_timeout(500)
      chk('학교 인증키 사용 중' in await pg.inner_text('.neis-status'), 'school key saved')
      await pg.click('[data-act="neis-check"]'); await pg.wait_for_timeout(700)
      chk('정상' in await pg.inner_text('.neis-test'), 'check ok with key')
      # 학사일정 한 번에
      await pg.click('[data-act="neis-acad"][data-mode="add"]'); await pg.wait_for_timeout(1200)
      n1 = await pg.evaluate("async()=>{const st=await import('./js/state.js');return st.S.acad.filter(a=>a.source==='neis').length}")
      chk(n1 >= 4, f'acad added {n1}')
      titles = await pg.evaluate("async()=>{const st=await import('./js/state.js');return st.S.acad.filter(a=>a.source==='neis').map(a=>a.title+'|'+a.date+'|'+a.endDate)}")
      chk(any(t.startswith('학부모 상담 주간|2026-03-16|2026-03-20') for t in titles) and not any('토요휴업일' in t or '어린이날' in t for t in titles), f'acad merged, holidays out {titles}')
      await pg.click('[data-act="neis-acad"][data-mode="add"]'); await pg.wait_for_timeout(1000)
      n2 = await pg.evaluate("async()=>{const st=await import('./js/state.js');return st.S.acad.filter(a=>a.source==='neis').length}")
      chk(n2 == n1, f'no duplicates {n1}->{n2}')
      await pg.click('[data-act="neis-acad"][data-mode="resync"]'); await pg.wait_for_timeout(1500)
      n3 = await pg.evaluate("async()=>{const st=await import('./js/state.js');return st.S.acad.filter(a=>a.source==='neis').length}")
      chk(n3 == n1, f'resync same count {n3}')
      # 내 시간표 채우기
      await pg.click('[data-act="neis-classes"]'); await pg.wait_for_timeout(600)
      chk(await pg.locator('[data-neis-cls]').count() == 12, 'classes listed by course, deduped')
      await pg.check('[data-neis-cls="중학교|2|1"]'); await pg.check('[data-neis-cls="고등학교|3|2"]')
      await pg.fill('[data-neis-week]', '2027-03-08'); await pg.dispatch_event('[data-neis-week]', 'change')
      await pg.check('[data-neis-replace]')
      await pg.click('[data-act="neis-tt"]'); await pg.wait_for_timeout(900)
      cells = await pg.evaluate("async()=>{const st=await import('./js/state.js');return st.S.desk?.cells||{}}")
      vals = list(cells.values())
      chk(cells.get('1-1') == '국어 중2-1' and not any('[기]' in v for v in vals), f'timetable cells clean, course filtered {cells}')
      chk(cells.get('1-2') == '수학 중2-1' and not any('진로와 직업 중' in v for v in vals) and '고3-2' not in cells.get('1-1', ''), 'first class wins, empty only, high course rows not mixed')
      chk('칸을 넣었습니다' in await pg.inner_text('#main'), 'tt message')
      # 교사: 내 인증키
      await pg.goto(B + '?demo=1&as=teacher#/neis'); await pg.wait_for_timeout(1000)
      chk(await pg.locator('[data-neis-key="school"]').count() == 0, 'teacher cannot set school key')
      await pg.fill('[data-neis-key="mine"] [name=k]', 'F' * 32); await pg.click('[data-neis-key="mine"] button'); await pg.wait_for_timeout(500)
      chk('내 인증키 사용 중' in await pg.inner_text('.neis-status'), 'my key used first')
      src = await pg.evaluate("async()=>{const m=await import('./js/neis.js');return [m.keySource(), m.neisKey().slice(0,4)]}")
      chk(src == ['내 인증키', 'FFFF'], f'key source {src}')
      chk(await pg.locator('[data-act="neis-acad"]').count() == 0, 'teacher no acad buttons')
      # 보조인력: 메뉴 없음
      await pg.goto(B + '?demo=1&as=aide#/today'); await pg.wait_for_timeout(800)
      chk(await pg.locator('a[href="#/neis"]').count() == 0, 'aide no neis menu')
      # 설정 옮기기
      await pg.goto(B + '?demo=1&as=admin#/admin'); await pg.wait_for_timeout(900)
      async with pg.expect_download() as dl:
        await pg.click('[data-act="cfg-export"]')
      d = await dl.value; j = json.load(open(await d.path(), encoding='utf-8'))
      chk(j['kind'] == 'settings' and j['school'].get('mealSchool') == '8750361' and 'neisKey' not in j['school'] and len(j['acad']) >= n1, f'export settings {list(j["school"].keys())[:8]}')
      chk(not any(k in json.dumps(j, ensure_ascii=False) for k in ['도담', '이든', '하람']), 'export has no students')
      await pg.check('[data-cfg-key]')
      async with pg.expect_download() as dl2:
        await pg.click('[data-act="cfg-export"]')
      j2 = json.load(open(await (await dl2.value).path(), encoding='utf-8'))
      chk(j2['school'].get('neisKey') == KEY, 'export with key when chosen')
      # 새 학교(빈 저장소)로 올리기
      j2['school']['mealSchoolName'] = '옮김시험학교'
      fp = os.path.join(OUT, 'cfg_test.json'); json.dump(j2, open(fp, 'w', encoding='utf-8'), ensure_ascii=False)
      await pg.evaluate("localStorage.removeItem('ieptalk-demo-v1')"); await pg.reload(); await pg.wait_for_timeout(1500)
      a0 = await pg.evaluate("async()=>{const st=await import('./js/state.js');return st.S.acad.length}")
      await pg.set_input_files('[data-cfg-import]', fp); await pg.wait_for_timeout(1500)
      st = await pg.evaluate("async()=>{const st=await import('./js/state.js');return [st.S.school.mealSchoolName, st.S.school.neisKey, st.S.acad.length]}")
      chk(st[0] == '옮김시험학교' and st[1] == KEY and st[2] > a0, f'import settings {st} from {a0}')
      ow = await pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')
      chk(ow <= 1, f'no hscroll {ow}')
      await pg.goto(B + '?demo=1&as=admin#/neis'); await pg.wait_for_timeout(800)
      ow = await pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')
      chk(ow <= 1, f'no hscroll neis {ow}')
      await pg.screenshot(path=f'{OUT}/v31_neis_{vw[0]}.png', full_page=True)
      await ctx.close()
    await b.close()
asyncio.run(main())
print('OK', len(ok)) if not errs else print('FAIL', errs, 'ok', len(ok))
