// 나이스 명렬표로 학생 여러 명 넣기: 나이스에서 내려받은 학생 명렬표(엑셀 xlsx·xls·csv)를 이 브라우저 안에서만 읽는다.
// 실명은 미리보기에서 가명을 정하는 데만 보이고 어디에도 저장·전송하지 않는다. 저장하는 것은 가명과 학년·반뿐이다.
import { esc, toast, openModal, closeModal } from '../util.js';
import { S, on, rerender } from '../state.js';

const lib = () => import('../vendor/parsers.js');
const norm = (v) => String(v ?? '').replace(/\s+/g, '').trim();
// 머리줄 찾기: 「성명/이름」 칸이 있는 첫 줄. 번호·학년·반 칸은 있으면 쓴다.
export function parseRoster(aoa) {
  const hi = aoa.findIndex((r) => r.some((c) => /^(성명|이름|학생명)$/.test(norm(c))));
  if (hi < 0) return { rows: [], warn: '「성명」 또는 「이름」 칸을 찾지 못했습니다. 나이스 학생 명렬표를 그대로 내려받아 올려 주세요.' };
  const h = aoa[hi].map(norm);
  const col = (re) => h.findIndex((c) => re.test(c));
  const ci = { name: col(/^(성명|이름|학생명)$/), no: col(/^(번호|출석번호|번)$/), grade: col(/^학년$/), cls: col(/^(반|학급)$/), sex: col(/^성별$/) };
  const rows = aoa.slice(hi + 1).map((r) => ({ name: String(r[ci.name] ?? '').trim(), no: ci.no >= 0 ? String(r[ci.no] ?? '').trim() : '', grade: ci.grade >= 0 ? String(r[ci.grade] ?? '').trim() : '', cls: ci.cls >= 0 ? String(r[ci.cls] ?? '').trim() : '' }))
    .filter((r) => r.name && !/^(성명|이름|합계|계)$/.test(r.name));
  return { rows, warn: '' };
}
export const aliasFor = (r, i, pat) => {
  const no = (r.no || String(i + 1)).padStart(2, '0');
  if (pat === 'initial') return `${r.name.slice(0, 1)}○○(가명)`;
  return `학생${no}`;
};
const gradeOf = (r, fallback) => (r.grade || r.cls ? `${r.grade ? r.grade + '학년' : ''}${r.cls ? ` ${r.cls}반` : ''}`.trim() : fallback);

function step1() {
  return `<form class="imp-form"><h2>나이스 명렬표로 학생 여러 명 넣기</h2>
    <p class="small">나이스 [학적 → 학생명렬표] 등에서 내려받은 엑셀(xlsx·xls·csv)을 올리세요. 「성명」 칸과(있으면) 번호·학년·반 칸을 읽습니다.</p>
    <label class="drop" data-drop><input type="file" name="file" accept=".xlsx,.xls,.csv" class="sr-only"><span class="drop-big">명렬표 파일을 끌어 놓거나 눌러서 고르세요</span></label>
    <p class="small alert">실명은 이 컴퓨터 안에서 가명을 정하는 데만 쓰고 저장하지 않습니다. IEP톡에는 가명과 학년·반만 들어갑니다.</p>
    <p class="imp-status small" aria-live="polite"></p>
    <div class="actions"><span class="grow"></span><button type="button" class="ghost" data-close>닫기</button></div></form>`;
}
function preview(st) {
  const have = new Set(S.students.map((s) => s.alias));
  return `<form class="imp-form"><h2>가명 정하기 (${st.rows.length}명)</h2>
    <div class="row2"><label>가명 만드는 방식<select name="pat"><option value="no" ${st.pat === 'no' ? 'selected' : ''}>번호로(학생01)</option><option value="initial" ${st.pat === 'initial' ? 'selected' : ''}>성만 남기기(김○○(가명))</option></select></label>
      <label>학년·반(파일에 없을 때)<input name="gr" value="${esc(st.gr)}" placeholder="예: 3학년 2반"></label></div>
    <div class="imp-table-wrap"><table class="imp-table nb-tbl"><thead><tr><th>넣기</th><th>번호</th><th>명렬표 이름(저장 안 함)</th><th>가명(저장)</th><th>학년·반</th></tr></thead><tbody>
    ${st.rows.map((r, i) => `<tr><td><input type="checkbox" data-i="${i}" data-f="on" ${r.on ? 'checked' : ''} aria-label="${i + 1}번째 넣기"></td><td>${esc(r.no)}</td><td class="muted">${esc(r.name)}</td>
      <td><input data-i="${i}" data-f="alias" value="${esc(r.alias)}" aria-label="가명">${have.has(r.alias) ? '<small class="warn-t">같은 가명이 이미 있음</small>' : ''}</td><td><input data-i="${i}" data-f="grade" value="${esc(r.gradeOut)}" aria-label="학년·반"></td></tr>`).join('')}
    </tbody></table></div>
    <p class="small muted">특수교육대상학생만 골라 넣으세요(통합학급 전체 명렬표라면 해당 학생만 체크). 가명은 학생을 알아볼 수 없게 정하고, 실명이나 생년월일을 가명 칸에 쓰지 마세요.</p>
    <div class="actions"><button type="button" class="ghost" data-back>다른 파일</button><span class="grow"></span><button type="button" class="ghost" data-close>취소</button><button type="submit" class="primary">고른 ${st.rows.filter((r) => r.on).length}명 넣기</button></div></form>`;
}
export function openRoster() {
  const m = openModal(step1(), { wide: true });
  const st = { rows: [], pat: 'no', gr: '' };
  const remake = () => st.rows.forEach((r, i) => { if (!r.touched) r.alias = aliasFor(r, i, st.pat); if (!r.gtouched) r.gradeOut = gradeOf(r, st.gr); });
  const show = () => { m.innerHTML = preview(st); bindPreview(); };
  const bind1 = () => {
    const f = m.querySelector('form'), input = f.querySelector('input[type=file]'), drop = f.querySelector('[data-drop]'), status = f.querySelector('.imp-status');
    const read = async (file) => {
      status.textContent = '읽는 중…';
      try {
        const { read: rd, utils } = await lib();
        const wb = rd(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
        const aoa = utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
        const r = parseRoster(aoa);
        if (!r.rows.length) { status.innerHTML = `<span class="alert">${esc(r.warn || '학생을 찾지 못했습니다')}</span>`; return; }
        st.rows = r.rows.map((x) => ({ ...x, on: r.rows.length <= 12 })); remake(); show();
      } catch (err) { status.innerHTML = `<span class="alert">파일을 읽지 못했습니다: ${esc(err.message)}</span>`; }
    };
    input.addEventListener('change', () => input.files[0] && read(input.files[0]));
    ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => { const fl = e.dataTransfer.files[0]; if (fl) read(fl); });
  };
  const bindPreview = () => {
    const f = m.querySelector('form');
    const btn = () => { f.querySelector('[type=submit]').textContent = `고른 ${st.rows.filter((r) => r.on).length}명 넣기`; };
    f.addEventListener('input', (e) => {
      const el = e.target;
      if (el.name === 'gr') { st.gr = el.value; remake(); st.rows.forEach((r, i) => { const g = f.querySelector(`[data-i="${i}"][data-f="grade"]`); if (g && !r.gtouched) g.value = r.gradeOut; }); return; }
      const i = el.dataset.i; if (i === undefined) return; const r = st.rows[+i];
      if (el.dataset.f === 'on') { r.on = el.checked; btn(); } else if (el.dataset.f === 'alias') { r.alias = el.value; r.touched = true; } else { r.gradeOut = el.value; r.gtouched = true; }
    });
    f.pat.addEventListener('change', () => { st.pat = f.pat.value; st.rows.forEach((r) => { r.touched = false; }); remake(); show(); });
    f.querySelector('[data-back]').onclick = () => { m.innerHTML = step1(); bind1(); };
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pick = st.rows.filter((r) => r.on && r.alias.trim());
      if (!pick.length) return toast('넣을 학생을 고르세요');
      const leak = pick.find((r) => r.name.length > 1 && r.alias.includes(r.name));
      if (leak) return toast(`가명에 실명이 들어 있습니다: ${leak.alias}`);
      const b = f.querySelector('[type=submit]'); b.disabled = true; b.textContent = '넣는 중…';
      let n = 0;
      for (const r of pick) { await S.store.create('students', {}, { alias: r.alias.trim(), grade: r.gradeOut.trim(), note: '', caseManager: S.me.uid, teamUids: [S.me.uid], aideUids: [], source: 'neis-roster', createdBy: S.me.uid, createdAt: Date.now(), updatedAt: Date.now() }); n++; }
      st.rows.forEach((r) => { r.name = ''; }); // 실명은 화면 상태에서도 지운다
      closeModal(); toast(`학생 ${n}명을 가명으로 넣었습니다`); rerender();
    });
  };
  bind1();
}
on('stu-neis', () => openRoster());
