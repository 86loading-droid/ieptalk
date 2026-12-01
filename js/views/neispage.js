// 나이스 연동(한 화면): 학교 확인 → 인증키 넣기 → 연결 시험 → 학사일정 한 번에 넣기 → 내 시간표 채우기.
// 학교·학교 인증키·학사일정은 관리자가, 내 인증키·내 시간표는 교사 각자가 한다. 학생 정보는 나이스로 보내지 않는다.
import { esc, toast, todayStr } from '../util.js';
import { S, on, rerender, isAdmin } from '../state.js';
import { saveDesk, desk } from './desk.js';
import { neis, neisSchool, myNeisKey, schoolNeisKey, keySource, findSchool, schoolSchedule, classList, weekTimetable, classLabel } from '../neis.js';
import { finalize, catOf } from '../importer.js';

const PORTAL = 'https://open.neis.go.kr/';
const schoolYear = () => { const y = parseInt((S.school?.yearStart || '').slice(0, 4), 10); if (y) return y; const d = new Date(); return d.getMonth() >= 2 ? d.getFullYear() : d.getFullYear() - 1; };
const mondayOf = (d = new Date()) => { const x = new Date(d); const w = x.getDay() || 7; x.setDate(x.getDate() - (w - 1) + (w >= 6 ? 7 : 0)); return todayStr(x); };
const ui = () => (S.ui.neis ||= { test: '', hits: [], classes: null, pick: [], msg: {} });
const mask = (k) => (k ? `${k.slice(0, 4)}…${k.slice(-4)}` : '');

export function render() {
  const sc = neisSchool(), adm = isAdmin(), u = ui();
  const nAcad = S.acad.filter((a) => a.source === 'neis').length;
  const step = (n, title, done, body) => `<section class="card neis-step ${done ? 'done' : ''}"><h2 class="h3"><span class="neis-no">${done ? '✓' : n}</span> ${title}</h2>${body}</section>`;
  const keyOn = !!(myNeisKey() || schoolNeisKey());
  return `<div class="page-head"><h1>나이스 연동</h1><p class="muted">나이스 교육정보 개방 포털의 공개 자료(학사일정·학급 시간표·급식)를 IEP톡에 바로 넣습니다. 학생 정보는 나이스로 보내지 않습니다.</p></div>
  <div class="neis-status"><span class="tag ${sc.school ? 'ok' : 'warn'}">학교 ${esc(sc.name)}${sc.kind ? ` · ${esc(sc.kind)}` : ''}</span><span class="tag ${keyOn ? 'ok' : 'warn'}">${keyOn ? `${keySource()} 사용 중` : '인증키 없음(맛보기 5건)'}</span><span class="tag ${nAcad ? 'ok' : ''}">나이스 학사일정 ${nAcad}건</span></div>
  ${step(1, '학교 확인', !!sc.school, `<p>지금 학교: <b>${esc(sc.name)}</b> <small class="muted">교육청 ${esc(sc.office)} · 학교 코드 ${esc(sc.school)}${sc.kind ? ` · ${esc(sc.kind)}` : ''}</small></p>
    ${adm ? `<form class="row3 neis-find" data-neis-find><label>다른 학교 이름<input name="q" placeholder="예: 포항명도학교"></label><span class="btns"><button type="submit" class="ghost">찾기</button></span></form>
      ${u.hits.length ? `<ul class="rows">${u.hits.map((h, i) => `<li><span class="grow"><b>${esc(h.name)}</b> <small class="muted">${esc(h.kind)} · ${esc(h.addr)}</small></span><button type="button" class="sm primary" data-act="neis-pick" data-i="${i}">이 학교로</button></li>`).join('')}</ul>` : ''}` : '<p class="small muted">학교는 관리자가 정합니다.</p>'}`)}
  ${step(2, '인증키 넣기', keyOn, `<p class="small">나이스 교육정보 개방 포털(<a href="${PORTAL}" target="_blank" rel="noopener">open.neis.go.kr</a>)에 회원 가입하고 로그인한 뒤 인증키를 신청하면 바로 발급됩니다(무료). 인증키가 없으면 나이스가 맛보기 5건만 보내 학사일정·시간표가 일부만 들어옵니다.</p>
    ${adm ? `<form class="neis-key" data-neis-key="school"><label>학교 인증키 <small class="muted">학교 모든 교사가 함께 씀${schoolNeisKey() ? ` · 지금 ${esc(mask(schoolNeisKey()))}` : ''}</small><input name="k" value="${esc(schoolNeisKey())}" autocomplete="off" spellcheck="false" placeholder="학교(관리자) 인증키"></label><button type="submit" class="primary">학교 인증키 저장</button></form>` : ''}
    <form class="neis-key" data-neis-key="mine"><label>내 인증키 <small class="muted">선택 · 나만 씀, 학교 인증키보다 먼저 씀${myNeisKey() ? ` · 지금 ${esc(mask(myNeisKey()))}` : ''}</small><input name="k" value="${esc(myNeisKey())}" autocomplete="off" spellcheck="false" placeholder="동료 교사 각자 발급한 인증키(없으면 비워 두기)"></label><button type="submit" class="${adm ? 'ghost' : 'primary'}">내 인증키 저장</button></form>
    <p class="small muted">인증키는 학생 정보가 아닌 공개 자료를 받는 열쇠입니다. 나이스 로그인 비밀번호나 인증서 암호를 넣지 마세요. 교사마다 인증키를 넣으면 하루 조회 한도를 나눠 씁니다.</p>`)}
  ${step(3, '연결 시험', /정상/.test(u.test), `<p><button type="button" class="primary" data-act="neis-check">지금 시험하기</button></p><p class="neis-test small" aria-live="polite">${esc(u.test || '아직 시험하지 않았습니다.')}</p>`)}
  ${step(4, '학사일정 한 번에 넣기', nAcad > 0, adm ? `<p class="small">${schoolYear()}학년도(3월~다음 해 2월) 나이스 학사일정을 달력에 넣습니다. 이미 있는 일정과 공휴일·토요휴업일은 빼고, 여러 날 이어지는 일정은 하나로 묶습니다.</p>
    <div class="btns"><button type="button" class="primary" data-act="neis-acad" data-mode="add">새 일정만 넣기</button><button type="button" class="ghost" data-act="neis-acad" data-mode="resync" ${nAcad ? '' : 'disabled'}>나이스로 넣은 일정 지우고 다시 맞추기</button><button type="button" class="ghost" data-act="acad-neis">하나씩 확인하며 넣기</button></div>
    <p class="small muted" aria-live="polite">${esc(u.msg.acad || '')}</p>` : '<p class="small muted">학사일정은 관리자가 넣습니다. 넣은 일정은 일정·예약 달력과 첫 화면 D-Day에 보입니다.</p>')}
  ${step(5, '내 시간표 채우기', Object.keys(desk().cells || {}).length > 0, `<p class="small">내가 수업하는 학급을 고르면 이번 주 나이스 학급 시간표에서 과목을 가져와 내 주간 시간표의 빈 칸에 「과목 학년-반」으로 넣습니다. 특수학급처럼 여러 학급을 맡으면 여러 개 고르세요.</p>
    ${u.classes ? `<div class="neis-classes">${u.classes.map((c) => { const k = `${c.course}|${c.grade}|${c.cls}`; return `<label class="chk"><input type="checkbox" data-neis-cls="${esc(k)}" ${u.pick.includes(k) ? 'checked' : ''}> ${esc(c.course ? c.course.replace('학교', '') + ' ' : '')}${esc(c.grade)}학년 ${esc(c.cls)}반</label>`; }).join('')}</div>
      <div class="row2"><label>주(월요일)<input type="date" data-neis-week value="${esc(u.week || mondayOf())}"></label><label class="chk"><input type="checkbox" data-neis-replace ${u.replace ? 'checked' : ''}> 내 시간표를 비우고 새로 채우기</label></div>
      <div class="btns"><button type="button" class="primary" data-act="neis-tt">고른 학급 시간표 넣기</button><button type="button" class="ghost" data-act="tt-edit">내 시간표 열기</button></div>`
    : `<p><button type="button" class="primary" data-act="neis-classes">학급 목록 불러오기</button></p>`}
    <p class="small muted" aria-live="polite">${esc(u.msg.tt || '')}</p>`)}
  <p class="small muted">급식은 인증키 없이도 첫 화면에 나옵니다. 학교를 바꾸면 급식·학사일정·시간표가 모두 새 학교 기준이 됩니다.</p>`;
}

const saveSchoolNeis = (patch) => S.store.saveSchool(patch);
document.addEventListener('submit', async (e) => {
  const f = e.target;
  if (f.matches?.('[data-neis-find]')) {
    e.preventDefault(); const q = f.q.value.trim(); if (!q) return;
    try { ui().hits = await findSchool(q); if (!ui().hits.length) toast('찾지 못했습니다. 학교 이름을 정확히 적어 주세요'); } catch (err) { toast(`학교를 찾지 못했습니다: ${err.message}`); }
    rerender();
  }
  if (f.matches?.('[data-neis-key]')) {
    e.preventDefault(); const k = f.k.value.trim();
    if (k && !/^[A-Za-z0-9]{16,64}$/.test(k)) return toast('인증키는 영문·숫자 16~64자입니다. 다시 확인해 주세요');
    if (f.dataset.neisKey === 'school') { if (!isAdmin()) return; await saveSchoolNeis({ neisKey: k }); toast(k ? '학교 인증키를 저장했습니다' : '학교 인증키를 지웠습니다'); }
    else { await saveDesk({ neisKey: k }); toast(k ? '내 인증키를 저장했습니다' : '내 인증키를 지웠습니다'); }
    ui().test = ''; rerender();
  }
});
on('neis-pick', async (el) => {
  const h = ui().hits[Number(el.dataset.i)]; if (!h || !isAdmin()) return;
  await saveSchoolNeis({ mealSchoolName: h.name, mealOffice: h.office, mealSchool: h.school, neisKind: ['초등학교', '중학교', '고등학교', '특수학교'].includes(h.kind) ? h.kind : '' });
  ui().hits = []; ui().classes = null; toast(`${h.name}(으)로 정했습니다`); rerender();
});
on('neis-check', async () => {
  const sc = neisSchool(), y = schoolYear(); ui().test = '시험 중…'; rerender();
  try {
    const cl = await neis('classInfo', { ATPT_OFCDC_SC_CODE: sc.office, SD_SCHUL_CODE: sc.school, AY: String(y) }, { maxPages: 1 });
    const ev = await neis('SchoolSchedule', { ATPT_OFCDC_SC_CODE: sc.office, SD_SCHUL_CODE: sc.school, AA_FROM_YMD: `${y}0301`, AA_TO_YMD: `${y + 1}0228` }, { maxPages: 1 });
    const full = !ev.sample && !cl.sample;
    ui().test = `${sc.name}: 학급 ${cl.total}개, ${y}학년도 학사일정 ${ev.total}건 · ${keySource() ? (full ? `${keySource()} 정상 — 전체를 받을 수 있습니다` : `${keySource()}로 받았지만 일부만 왔습니다(인증키 확인)`) : '인증키 없음 — 맛보기 5건만 받습니다'}`;
  } catch (err) { ui().test = `연결 실패: ${err.message}`; }
  rerender();
});
on('neis-acad', async (el) => {
  if (!isAdmin()) return;
  const y = schoolYear(), u = ui(); u.msg.acad = '나이스에서 받는 중…'; rerender();
  try {
    if (el.dataset.mode === 'resync') { for (const a of S.acad.filter((x) => x.source === 'neis')) await S.store.remove('acad', {}, a.id); }
    const r = await schoolSchedule(`${y}-03-01`, `${y + 1}-02-28`);
    const left = S.acad.filter((a) => el.dataset.mode !== 'resync' || a.source !== 'neis');
    const evs = finalize(r.events.map((e) => ({ date: e.start, endDate: e.end, title: e.title + (e.grades.length && e.grades.length < 3 ? ` (${e.grades.join('·')}학년)` : ''), cat: e.off ? 'vac' : catOf('', e.title) })), left, y);
    const add = evs.filter((e) => e.on); let n = 0;
    for (const e of add) { await S.store.create('acad', {}, { title: e.title, cat: e.cat, date: e.date, endDate: e.endDate || e.date, start: '', end: '', place: '', memo: '', source: 'neis', createdBy: S.me.uid, createdAt: Date.now() }); n++; }
    u.msg.acad = `${y}학년도 나이스 일정 ${r.total}건 가운데 ${n}건을 넣었습니다(묶은 일정 ${r.events.length}개, 이미 있음·공휴일 ${evs.length - add.length}개는 뺌)${r.sample ? ' · 인증키가 없어 앞 5건만 받았습니다' : ''}.`;
    toast(`학사일정 ${n}건을 넣었습니다`);
  } catch (err) { u.msg.acad = `넣지 못했습니다: ${err.message}`; }
  rerender();
});
on('neis-classes', async () => {
  const u = ui(); u.msg.tt = '학급 목록을 받는 중…'; rerender();
  try { u.classes = await classList(schoolYear()); u.msg.tt = u.classes.length ? `학급 ${u.classes.length}개${keySource() ? '' : ' (인증키가 없어 5개까지만)'}` : '학급 정보가 없습니다'; } catch (err) { u.msg.tt = `받지 못했습니다: ${err.message}`; }
  rerender();
});
document.addEventListener('change', (e) => {
  const t = e.target, u = S.ui.neis; if (!u) return;
  if (t.dataset?.neisCls) { u.pick = t.checked ? [...new Set([...u.pick, t.dataset.neisCls])] : u.pick.filter((k) => k !== t.dataset.neisCls); }
  if (t.matches?.('[data-neis-week]')) u.week = t.value;
  if (t.matches?.('[data-neis-replace]')) u.replace = t.checked;
});
on('neis-tt', async () => {
  const u = ui(); if (!u.pick.length) return toast('학급을 하나 이상 고르세요');
  u.msg.tt = '시간표를 받는 중…'; rerender();
  try {
    const cells = u.replace ? {} : { ...(desk().cells || {}) };
    let n = 0, sample = false;
    for (const k of u.pick) {
      const [course, g, c] = k.split('|');
      const many = new Set((u.classes || []).map((x) => x.course)).size > 1;
      const r = await weekTimetable(u.week || mondayOf(), g, c, undefined, course); sample ||= r.sample;
      const label = many ? classLabel({ course, grade: g, cls: c }) : `${g}-${c}`;
      Object.entries(r.cells).forEach(([key, subj]) => { if (!subj || cells[key]) return; cells[key] = `${subj} ${label}`; n++; });
    }
    await saveDesk({ cells });
    u.msg.tt = n ? `내 시간표에 ${n}칸을 넣었습니다${sample ? ' (인증키가 없어 학급마다 5칸까지만)' : ''}. 첫 화면 주간 시간표에서 확인하세요.` : '넣을 칸이 없습니다(이미 채워졌거나 이 주 시간표가 없음).';
    toast(n ? `시간표 ${n}칸을 넣었습니다` : '넣을 칸이 없습니다');
  } catch (err) { u.msg.tt = `넣지 못했습니다: ${err.message}`; }
  rerender();
});
