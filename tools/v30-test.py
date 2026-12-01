"""IEP톡 v30 점검: 나이스 연동 — 바이트 계산·정리·자르기, 글상자 표시줄, 관찰 메모 → 행동특성 초안, 나이스 학사일정 불러오기,
나이스 시간표 불러오기, 명렬표로 학생 가명 넣기(실명 저장 안 함), 관리 화면 인증키·연결 시험. 나이스 응답은 가짜로 대신한다(open.neis.go.kr 가로채기).
실행: python3 -m http.server 8765 (저장소 폴더) 뒤 OUT=/tmp/shots python3 tools/v30-test.py"""
import asyncio, json, os, tempfile
from urllib.parse import urlparse, parse_qs
OUT = os.environ.get('OUT', '/tmp')
from playwright.async_api import async_playwright
B = 'http://127.0.0.1:8765/index.html'
errs = []; ok = []
def chk(c, m): (ok if c else errs).append(m)

def neis_body(svc, q):
  key = q.get('KEY', [''])[0]
  size = int(q.get('pSize', ['5'])[0]); page = int(q.get('pIndex', ['1'])[0])
  if svc == 'SchoolSchedule':
    allrows = [{'AA_YMD': d, 'EVENT_NM': n, 'ONE_GRADE_EVENT_YN': 'Y', 'TW_GRADE_EVENT_YN': 'Y', 'THREE_GRADE_EVENT_YN': 'Y', 'SBTR_DD_SC_NM': s} for d, n, s in [
      ('20260302', '입학식', '해당없음'), ('20260307', '토요휴업일', '휴업일'), ('20260316', '학부모 상담 주간', '해당없음'), ('20260317', '학부모 상담 주간', '해당없음'),
      ('20260318', '학부모 상담 주간', '해당없음'), ('20260319', '학부모 상담 주간', '해당없음'), ('20260320', '학부모 상담 주간', '해당없음'), ('20260415', '개별화교육지원팀 협의회', '해당없음'),
      ('20260505', '어린이날', '휴업일'), ('20260721', '여름방학식', '해당없음'), ('20260722', '여름방학', '휴업일'), ('20260723', '여름방학', '휴업일')]]
  elif svc == 'classInfo':
    allrows = [{'GRADE': g, 'CLASS_NM': c, 'SCHUL_CRSE_SC_NM': '초등학교'} for g in '123' for c in '12']
  elif svc.endswith('Timetable'):
    allrows = [{'ALL_TI_YMD': d, 'PERIO': str(p), 'ITRT_CNTNT': s, 'GRADE': q.get('GRADE', [''])[0], 'CLASS_NM': q.get('CLASS_NM', [''])[0]} for d, p, s in [
      ('20270308', 1, '국어'), ('20270308', 2, '수학'), ('20270309', 1, '- 사회'), ('20270310', 3, '과학'), ('20270312', 6, '체육')]]
  elif svc == 'schoolInfo':
    allrows = [{'ATPT_OFCDC_SC_CODE': 'R10', 'SD_SCHUL_CODE': '8750361', 'SCHUL_NM': '포항명도학교', 'SCHUL_KND_SC_NM': '특수학교', 'ORG_RDNMA': '포항시'}]
  else:
    allrows = []
  if not key: rows = allrows[:5]
  else: rows = allrows[(page - 1) * size: page * size]
  if not allrows: return {'RESULT': {'CODE': 'INFO-200', 'MESSAGE': '해당하는 데이터가 없습니다.'}}
  return {svc: [{'head': [{'list_total_count': len(allrows)}, {'RESULT': {'CODE': 'INFO-000', 'MESSAGE': '정상'}}]}, {'row': rows}]}

async def neis_route(route):
  u = urlparse(route.request.url); svc = u.path.rsplit('/', 1)[-1]
  await route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(neis_body(svc, parse_qs(u.query)), ensure_ascii=False))

async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch()
    for vw in [(1440, 900), (390, 844)]:
      ctx = await b.new_context(viewport={'width': vw[0], 'height': vw[1]}, locale='ko-KR', permissions=['clipboard-read', 'clipboard-write'])
      await ctx.route('https://open.neis.go.kr/**', neis_route)
      pg = await ctx.new_page()
      pg.on('pageerror', lambda e: errs.append(f'pageerror {e}'))
      await pg.goto(B + '?demo=1&as=admin'); await pg.wait_for_timeout(800)
      await pg.evaluate("localStorage.removeItem('ieptalk-demo-v1')")
      await pg.goto(B + '?demo=1&as=admin#/today'); await pg.wait_for_timeout(1200)
      # ---- 바이트 규칙 ----
      r = await pg.evaluate("""async()=>{const m=await import('./js/neis.js');return [m.neisBytes('가나다'), m.neisBytes('abc 1'), m.neisBytes('가\\nA'), m.neisBytes('가\\r\\nA'), m.neisClean('“좋아요”\\t😀  끝  ').text, m.neisFit('가'.repeat(400)+'다. '+'나'.repeat(200)+'다.',1500).text.length]}""")
      chk(r[0] == 9 and r[1] == 5 and r[2] == 6 and r[3] == 6, f'byte rule {r[:4]}')
      chk(r[4] == '"좋아요" 끝', f'clean {r[4]!r}')
      chk(r[5] == 402, f'fit cuts sentence {r[5]}')
      g = await pg.evaluate("""async()=>{const m=await import('./js/neis.js');return m.groupSchedule([{AA_YMD:'20270316',EVENT_NM:'상담 주간'},{AA_YMD:'20270317',EVENT_NM:'상담 주간'},{AA_YMD:'20270319',EVENT_NM:'상담 주간'},{AA_YMD:'20270322',EVENT_NM:'상담 주간'},{AA_YMD:'20270307',EVENT_NM:'토요휴업일'}]).lines}""")
      chk(g == ['2027.03.16 ~ 2027.03.17 상담 주간', '2027.03.19 ~ 2027.03.22 상담 주간'], f'group schedule {g}')
      # ---- 관찰 메모 → 행동특성 초안 ----
      await pg.goto(B + '?demo=1&as=admin#/student/s1/note'); await pg.wait_for_timeout(800)
      await pg.click('[data-act="nt-neis"]'); await pg.wait_for_timeout(400)
      ta = pg.locator('.modal textarea[data-neis="1500"]')
      chk(await ta.count() == 1, 'behavior draft modal')
      txt = await ta.input_value()
      chk(len(txt) > 20 and '보호자' not in txt, 'draft text without guardian contact')
      bar = pg.locator('.modal .neis-bar')
      chk(await bar.count() == 1 and '1,500바이트' in await bar.inner_text(), 'byte bar in modal')
      await ta.fill('가' * 600); await pg.wait_for_timeout(100)
      chk('over' in (await bar.get_attribute('class')) and '넘음' in await bar.inner_text(), 'over limit red')
      await pg.click('.modal [data-neis-fit]'); await pg.wait_for_timeout(100)
      await ta.fill('“시험” 문장입니다.😀'); await pg.click('.modal [data-neis-copy]'); await pg.wait_for_timeout(200)
      clip = await pg.evaluate('navigator.clipboard.readText()')
      chk(clip == '"시험" 문장입니다.', f'copy cleaned {clip!r}')
      await pg.click('.modal [data-close]')
      # 학기말 종합 의견 칸에도 표시줄
      await pg.goto(B + '?demo=1&as=admin#/student/s1/term'); await pg.wait_for_timeout(900)
      chk(await pg.locator('#tr-opinion + .neis-bar').count() == 1, 'term opinion byte bar')
      # ---- 관리 화면: 인증키·학교급·연결 시험 ----
      await pg.goto(B + '?demo=1&as=admin#/admin'); await pg.wait_for_timeout(800)
      chk(await pg.locator('#school-form [name=neisKey]').count() == 1, 'neis key field')
      await pg.click('[data-act="find-school"]'); await pg.wait_for_timeout(500)
      chk(await pg.input_value('#school-form [name=neisKind]') == '특수학교', 'school kind auto')
      await pg.click('[data-act="neis-test"]'); await pg.wait_for_timeout(600)
      chk('인증키 없음' in await pg.inner_text('[data-neis-test]'), 'test without key')
      # ---- 학사일정 불러오기(인증키 없음 → 5건 경고) ----
      await pg.click('[data-act="acad-neis"]'); await pg.wait_for_timeout(900)
      chk(await pg.locator('.modal .imp-table').count() == 1, 'acad preview opens')
      chk('앞 5건만' in await pg.inner_text('.modal'), 'sample warning')
      await pg.click('.modal [data-close]'); await pg.wait_for_timeout(200)
      # 인증키 넣고 다시
      await pg.fill('#school-form [name=neisKey]', 'TESTKEY-not-real'); await pg.click('#school-form button[type=submit]'); await pg.wait_for_timeout(500)
      await pg.click('[data-act="neis-test"]'); await pg.wait_for_timeout(600)
      chk('인증키 정상' in await pg.inner_text('[data-neis-test]'), 'test with key')
      n0 = await pg.evaluate("async()=>{const st=await import('./js/state.js');return st.S.acad.length}")
      await pg.click('[data-act="acad-neis"]'); await pg.wait_for_timeout(900)
      mt = await pg.inner_text('.modal')
      titles = await pg.evaluate("[...document.querySelectorAll('.modal .imp-table [data-f=title]')].map(x=>x.value)")
      chk('앞 5건만' not in mt and '학부모 상담 주간' in titles and '토요휴업일' not in titles and len(titles) == 6, f'full schedule, weekend skipped {titles}')
      rng = await pg.evaluate("[...document.querySelectorAll('.modal .imp-table tbody tr')].map(tr=>[tr.querySelector('[data-f=date]').value,tr.querySelector('[data-f=endDate]').value,tr.querySelector('[data-f=title]').value])")
      chk(['2026-03-16', '2026-03-20', '학부모 상담 주간'] in rng, f'range merged {rng}')
      await pg.click('.modal button[type=submit]'); await pg.wait_for_timeout(900)
      n1 = await pg.evaluate("async()=>{const st=await import('./js/state.js');return st.S.acad.length}")
      chk(n1 > n0, f'acad inserted {n0}->{n1}')
      # ---- 시간표 불러오기 ----
      await pg.goto(B + '?demo=1&as=admin#/today'); await pg.wait_for_timeout(800)
      await pg.click('[data-act="tt-edit"]'); await pg.wait_for_timeout(300)
      await pg.click('.modal .tt-neis summary'); await pg.wait_for_timeout(600)
      chk(await pg.locator('.modal [name=ng] option').count() == 3, 'grades listed')
      await pg.select_option('.modal [name=ng]', '초등학교|2'); await pg.select_option('.modal [name=nc]', '1')
      await pg.fill('.modal [name=nw]', '2027-03-08')
      await pg.uncheck('.modal [name=nempty]')
      await pg.click('.modal [data-neis-tt]'); await pg.wait_for_timeout(500)
      chk(await pg.input_value('.modal [name="c1-1"]') == '국어 2-1' and await pg.input_value('.modal [name="c2-1"]') == '사회 2-1', 'timetable filled with label')
      chk('채웠습니다' in await pg.inner_text('.modal [data-neis-tt-msg]'), 'timetable msg')
      await pg.click('.modal button[type=submit]'); await pg.wait_for_timeout(500)
      # ---- 명렬표로 학생 가명 넣기 ----
      import openpyxl
      wb = openpyxl.Workbook(); ws = wb.active
      ws.append(['학생명렬표']); ws.append(['번호', '성명', '성별', '학년', '반'])
      ws.append([1, '김가상', '남', 3, 2]); ws.append([2, '이가상', '여', 3, 2]); ws.append([3, '박가상', '남', 3, 2])
      fp = os.path.join(tempfile.gettempdir(), 'roster_test.xlsx'); wb.save(fp)
      await pg.goto(B + '?demo=1&as=admin#/students'); await pg.wait_for_timeout(700)
      s0 = await pg.locator('.stu-card').count()
      await pg.click('[data-act="stu-neis"]'); await pg.wait_for_timeout(300)
      await pg.set_input_files('.modal input[type=file]', fp); await pg.wait_for_timeout(900)
      chk(await pg.locator('.modal .nb-tbl tbody tr').count() == 3, 'roster rows')
      chk(await pg.input_value('.modal [data-i="0"][data-f="alias"]') == '학생01', 'alias by number')
      chk(await pg.input_value('.modal [data-i="0"][data-f="grade"]') == '3학년 2반', 'grade from file')
      await pg.fill('.modal [data-i="1"][data-f="alias"]', '이가상')
      await pg.click('.modal button[type=submit]'); await pg.wait_for_timeout(300)
      chk(await pg.locator('.modal .nb-tbl').count() == 1, 'real name in alias blocked')
      await pg.fill('.modal [data-i="1"][data-f="alias"]', '학생02')
      await pg.click('.modal button[type=submit]'); await pg.wait_for_timeout(900)
      chk(await pg.locator('.stu-card').count() == s0 + 3, 'students added')
      db = await pg.evaluate("localStorage.getItem('ieptalk-demo-v1')")
      chk('김가상' not in db and '이가상' not in db and '박가상' not in db, 'real names never stored')
      chk('학생01' in db and 'neis-roster' in db, 'aliases stored')
      ow = await pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')
      chk(ow <= 1, f'no hscroll {ow}')
      await pg.screenshot(path=f'{OUT}/v30_students_{vw[0]}.png')
      await ctx.close()
    await b.close()
asyncio.run(main())
print('OK', len(ok)) if not errs else print('FAIL', errs, 'ok', len(ok))
