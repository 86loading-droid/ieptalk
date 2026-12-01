// 나이스(NEIS) 연동 — 교육정보 개방 포털(open.neis.go.kr) 공개 API와 나이스 입력 글자 수(바이트) 규칙.
// 공개 API는 학생 개인정보를 다루지 않는다(학교 정보·학사일정·시간표·급식·학급 정보). 학생 정보는 어디에도 보내지 않는다.
// 인증키가 없으면 나이스가 맛보기 5건만 돌려주므로(2026-12 확인), 학사일정·시간표 전체를 받으려면 관리자가 학교 설정에 인증키를 넣는다.
// 인증키는 개방 포털에서 무료로 발급되는 공개 자료 열쇠이며 학교 구성원 모두가 읽을 수 있는 학교 설정 문서에 둔다.
import { S } from './state.js';

const HUB = 'https://open.neis.go.kr/hub/';
// 인증키: 내 인증키(교사 개인 설정, desks.neisKey)가 있으면 그것, 없으면 학교 인증키(관리자 설정). 동료 교사들이 각자 키를 넣으면 하루 조회 한도를 나눠 쓴다.
export const myNeisKey = () => (S.desk?.neisKey || '').trim();
export const schoolNeisKey = () => (S.school?.neisKey || '').trim();
export const neisKey = () => myNeisKey() || schoolNeisKey();
export const keySource = () => (myNeisKey() ? '내 인증키' : schoolNeisKey() ? '학교 인증키' : '');
export const neisSchool = () => ({ office: S.school?.mealOffice || 'R10', school: S.school?.mealSchool || '8750361', name: S.school?.mealSchoolName || '포항명도학교', kind: S.school?.neisKind || '' });

const MSG = {
  'INFO-200': '해당하는 자료가 없습니다',
  'INFO-300': '관리자에 의해 인증키 사용이 제한되었습니다',
  'ERROR-290': '인증키가 맞지 않습니다. 관리 화면의 나이스 인증키를 확인하세요',
  'ERROR-300': '필수 값이 빠졌습니다(학교 코드 확인)',
  'ERROR-310': '없는 서비스입니다',
  'ERROR-336': '한 번에 가져올 수 있는 건수(1,000건)를 넘었습니다',
  'ERROR-337': '오늘 나이스 조회 한도를 넘었습니다. 내일 다시 시도하세요',
  'ERROR-500': '나이스 서버 오류입니다. 잠시 뒤 다시 시도하세요',
  'ERROR-600': '나이스 데이터베이스 연결 오류입니다',
  'ERROR-601': '나이스 조회 문장 오류입니다'
};
export class NeisError extends Error { constructor(code, msg) { super(MSG[code] || msg || code); this.code = code; } }

// 한 서비스의 모든 쪽을 모은다. 인증키가 없으면 첫 5건만(sample: true).
export async function neis(svc, params = {}, { maxPages = 10, fetcher = fetch } = {}) {
  const key = neisKey();
  const size = key ? 1000 : 5;
  const rows = []; let total = 0;
  for (let p = 1; p <= (key ? maxPages : 1); p++) {
    const q = new URLSearchParams({ Type: 'json', pIndex: String(p), pSize: String(size), ...(key ? { KEY: key } : {}), ...params });
    let j;
    try { j = await (await fetcher(`${HUB}${svc}?${q}`)).json(); } catch (e) { throw new NeisError('NET', '나이스에 연결하지 못했습니다(인터넷 연결 확인)'); }
    if (j.RESULT) { if (j.RESULT.CODE === 'INFO-200') break; throw new NeisError(j.RESULT.CODE, j.RESULT.MESSAGE); }
    const body = j[svc]; if (!body) throw new NeisError('ERR', '나이스 응답 형식이 바뀌었습니다');
    const head = body[0]?.head || [];
    total = head[0]?.list_total_count || 0;
    const code = head[1]?.RESULT?.CODE;
    if (code && code !== 'INFO-000') throw new NeisError(code, head[1]?.RESULT?.MESSAGE);
    rows.push(...(body[1]?.row || []));
    if (rows.length >= total) break;
  }
  return { rows, total, sample: !key && total > rows.length };
}

const ymd = (d) => d.replaceAll('-', '');
const iso = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
// 지역 날짜로 하루 더하기(toISOString은 한국 시간 자정을 전날로 바꾸므로 쓰지 않는다)
const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDay = (isoD, n = 1) => { const t = new Date(isoD + 'T00:00:00'); t.setDate(t.getDate() + n); return local(t); };

// 학교 찾기: 이름 → [{office, school, name, kind, addr}]
export async function findSchool(name) {
  const { rows } = await neis('schoolInfo', { SCHUL_NM: name }, { maxPages: 1 });
  return rows.map((r) => ({ office: r.ATPT_OFCDC_SC_CODE, school: r.SD_SCHUL_CODE, name: r.SCHUL_NM, kind: r.SCHUL_KND_SC_NM, addr: r.ORG_RDNMA || '' }));
}
// 학교급 → 시간표 서비스
export const TT_SVC = { 초등학교: 'elsTimetable', 중학교: 'misTimetable', 고등학교: 'hisTimetable', 특수학교: 'spsTimetable' };
export const ttService = (kind) => TT_SVC[kind] || (/특수/.test(kind) ? 'spsTimetable' : /초등/.test(kind) ? 'elsTimetable' : /중학/.test(kind) ? 'misTimetable' : 'hisTimetable');

// 학사일정: 기간 안 일정을 같은 이름이 이어지는 날끼리 묶어 「YYYY.MM.DD ~ YYYY.MM.DD 이름」 줄로 돌려준다(학사일정 미리보기에 그대로 넣음).
export const SKIP_EVENT = /^(토요휴업일|일요일|공휴일)$/;
export async function schoolSchedule(from, to) {
  const { office, school } = neisSchool();
  const { rows, total, sample } = await neis('SchoolSchedule', { ATPT_OFCDC_SC_CODE: office, SD_SCHUL_CODE: school, AA_FROM_YMD: ymd(from), AA_TO_YMD: ymd(to) });
  return { ...groupSchedule(rows), total, sample };
}
export function groupSchedule(rows) {
  const evs = rows.map((r) => ({ date: iso(r.AA_YMD), title: String(r.EVENT_NM || '').trim(), grades: [r.ONE_GRADE_EVENT_YN, r.TW_GRADE_EVENT_YN, r.THREE_GRADE_EVENT_YN, r.FR_GRADE_EVENT_YN, r.FIV_GRADE_EVENT_YN, r.SIX_GRADE_EVENT_YN].map((v, i) => (v === 'Y' ? i + 1 : 0)).filter(Boolean), off: r.SBTR_DD_SC_NM === '휴업일' }))
    .filter((e) => e.title && !SKIP_EVENT.test(e.title)).sort((a, b) => (a.date + a.title > b.date + b.title ? 1 : -1));
  const out = [];
  const next = (d) => addDay(d);
  const skipWeekend = (d) => { let x = next(d); while ([0, 6].includes(new Date(x + 'T00:00:00').getDay())) x = next(x); return x; };
  for (const e of evs) {
    const last = out.find((o) => o.title === e.title && (o.end === e.date || next(o.end) === e.date || skipWeekend(o.end) === e.date));
    if (last) last.end = e.date; else out.push({ title: e.title, start: e.date, end: e.date, grades: e.grades, off: e.off });
  }
  const dot = (d) => d.replaceAll('-', '.');
  const lines = out.map((o) => `${dot(o.start)}${o.end !== o.start ? ` ~ ${dot(o.end)}` : ''} ${o.title}${o.grades.length && o.grades.length < 3 ? ` (${o.grades.join('·')}학년)` : ''}`);
  return { lines, events: out };
}

// 학급 목록(학년·반)
export async function classList(year) {
  const { office, school } = neisSchool();
  const { rows } = await neis('classInfo', { ATPT_OFCDC_SC_CODE: office, SD_SCHUL_CODE: school, AY: String(year) }, { maxPages: 2 });
  const seen = new Set();
  return rows.map((r) => ({ grade: String(r.GRADE), cls: String(r.CLASS_NM), course: r.SCHUL_CRSE_SC_NM || '' }))
    .filter((c) => { const k = `${c.course}|${c.grade}|${c.cls}`; return seen.has(k) ? false : seen.add(k); });
}
// 특수학교는 초·중·고 과정마다 1학년 1반이 따로 있으므로 과정을 함께 표시한다(예: 고1-2).
export const COURSE_SHORT = { 초등학교: '초', 중학교: '중', 고등학교: '고' };
export const courseShort = (c) => COURSE_SHORT[c] ?? (c ? c.replace(/과정$/, '').slice(0, 2) : '');
export const classLabel = (c) => `${courseShort(c.course)}${c.grade}-${c.cls}`;
// 한 주(월~금) 학급 시간표 → { 'k-perio': '과목' } (k: 1=월 … 5=금)
export async function weekTimetable(mondayIso, grade, cls, kind = neisSchool().kind, course = '') {
  const { office, school } = neisSchool();
  const { rows, sample } = await neis(ttService(kind), { ATPT_OFCDC_SC_CODE: office, SD_SCHUL_CODE: school, GRADE: String(grade), CLASS_NM: String(cls), TI_FROM_YMD: ymd(mondayIso), TI_TO_YMD: ymd(addDay(mondayIso, 4)) });
  const cells = {};
  rows.filter((r) => !course || !r.SCHUL_CRSE_SC_NM || r.SCHUL_CRSE_SC_NM === course).forEach((r) => { const d = new Date(iso(r.ALL_TI_YMD) + 'T00:00:00').getDay(); const k = d >= 1 && d <= 5 ? d : 0; const p = Number(r.PERIO); if (k && p) cells[`${k}-${p}`] = cleanSubject(r.ITRT_CNTNT); });
  return { cells, sample, n: rows.length };
}
// 과목 이름 정리: 앞의 「[기]」(기본교육과정)·「[공]」 같은 대괄호 표시와 「- 」를 뺀다(교수님 확정 2026-12-02).
export const cleanSubject = (s) => String(s || '').replace(/^\s*(\[[^\]]{1,4}\]\s*)+/, '').replace(/^\s*[-·]\s*/, '').replace(/\s+/g, ' ').trim();

/* ---------- 나이스 입력 글자 수(바이트) ---------- */
// 나이스 학교생활기록부 입력란: 한글·한자·전각 기호 3바이트, 영문·숫자·반각 기호·띄어쓰기 1바이트, 줄바꿈(Enter) 2바이트.
// 교과 세부능력 및 특기사항·행동특성 및 종합의견은 1,500바이트(한글 약 500자) 한도. 학교급·항목별 한도는 해마다 기재요령에서 확인.
export function neisBytes(text) {
  let n = 0;
  for (const ch of String(text || '').replace(/\r\n/g, '\n')) {
    if (ch === '\n') n += 2;
    else n += ch.codePointAt(0) <= 0x7f ? 1 : 3;
  }
  return n;
}
// 나이스에 붙여 넣기 전 정리: 그림 문자·제어 문자 빼기, 굽은 따옴표·전각 공백 바꾸기, 겹친 띄어쓰기 줄이기. 바뀐 것을 함께 알려 준다.
export function neisClean(text) {
  const notes = [];
  let t = String(text || '').replace(/\r\n/g, '\n');
  const emo = t.match(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu); if (emo) { t = t.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, ''); notes.push(`그림 문자 ${emo.length}개 뺌`); }
  const q = t.match(/[‘’“”]/g); if (q) { t = t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"'); notes.push(`굽은 따옴표 ${q.length}개를 곧은 따옴표로`); }
  const tab = t.match(/[\t　 ]/g); if (tab) { t = t.replace(/[\t　 ]/g, ' '); notes.push('탭·전각 공백을 띄어쓰기로'); }
  const ctl = t.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F​]/g); if (ctl) { t = t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F​]/g, ''); notes.push('보이지 않는 문자 뺌'); }
  const before = t; t = t.replace(/ {2,}/g, ' ').replace(/ +\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); if (t !== before.trim()) notes.push('겹친 띄어쓰기·빈 줄 줄임');
  return { text: t, notes };
}
// 한도에 맞춰 문장 단위로 자르기(넘는 문장은 뒤에서부터 뺀다)
export function neisFit(text, limit = 1500) {
  if (neisBytes(text) <= limit) return { text, cut: 0 };
  const parts = String(text).split(/(?<=[.!?。]|다\.)\s+/);
  let out = '', kept = 0;
  for (const s of parts) { const nx = out ? `${out} ${s}` : s; if (neisBytes(nx) > limit) break; out = nx; kept++; }
  return { text: out, cut: parts.length - kept };
}
