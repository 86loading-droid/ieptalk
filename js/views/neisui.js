// 나이스 글자 수(바이트) 표시줄: data-neis가 붙은 글상자 아래에 「나이스 n / 한도 바이트」와 「나이스용 정리·복사」를 단다.
// data-neis="1500" 처럼 한도를 적으면 넘을 때 붉게 표시하고 「한도에 맞춰 자르기」를 보여 준다. data-neis="0"은 세기만 한다.
import { neisBytes, neisClean, neisFit } from '../neis.js';
import { toast } from '../util.js';

const limitOf = (ta) => Number(ta.dataset.neis) || 0;
function paint(ta) {
  const bar = ta.nextElementSibling; if (!bar?.classList.contains('neis-bar')) return;
  const n = neisBytes(ta.value), lim = limitOf(ta);
  const left = lim ? Math.floor((lim - n) / 3) : 0;
  bar.querySelector('.neis-n').textContent = lim ? `나이스 ${n.toLocaleString()} / ${lim.toLocaleString()}바이트 · ${left >= 0 ? `한글 약 ${left}자 남음` : `한글 약 ${-left}자 넘음`}` : `나이스 ${n.toLocaleString()}바이트(한글 약 ${Math.ceil(n / 3)}자)`;
  bar.classList.toggle('over', !!lim && n > lim);
  const fit = bar.querySelector('[data-neis-fit]'); if (fit) fit.hidden = !(lim && n > lim);
}
function attach(ta) {
  if (ta.dataset.neisOn) return; ta.dataset.neisOn = '1';
  const bar = document.createElement('div'); bar.className = 'neis-bar';
  bar.innerHTML = `<span class="neis-n" aria-live="polite"></span><span class="grow"></span><button type="button" class="link sm" data-neis-fit hidden>한도에 맞춰 자르기</button><button type="button" class="ghost sm" data-neis-copy>나이스용 정리·복사</button>`;
  ta.insertAdjacentElement('afterend', bar);
  bar.querySelector('[data-neis-copy]').onclick = async () => {
    const { text, notes } = neisClean(ta.value);
    try { await navigator.clipboard.writeText(text); toast(`나이스에 붙여 넣을 글을 복사했습니다(${neisBytes(text).toLocaleString()}바이트)${notes.length ? ' · ' + notes.join(', ') : ''}`); }
    catch { toast('복사하지 못했습니다. 글을 직접 골라 복사하세요'); }
  };
  bar.querySelector('[data-neis-fit]').onclick = () => {
    const { text, cut } = neisFit(neisClean(ta.value).text, limitOf(ta));
    ta.value = text; ta.dispatchEvent(new Event('input', { bubbles: true })); paint(ta);
    toast(`뒤에서부터 문장 ${cut}개를 빼서 한도에 맞췄습니다. 빠진 내용을 확인하세요`);
  };
  paint(ta);
}
const scan = (root = document) => root.querySelectorAll?.('textarea[data-neis]').forEach(attach);
document.addEventListener('input', (e) => { if (e.target.matches?.('textarea[data-neis]')) paint(e.target); });
new MutationObserver((ms) => { for (const m of ms) m.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.matches?.('textarea[data-neis]')) attach(n); else scan(n); } }); })
  .observe(document.documentElement, { childList: true, subtree: true });
scan();
export { scan as neisScan };
