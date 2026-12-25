import { site, cast, people, scenes, sprites, script, nights, ending } from './config.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k) { try { return localStorage.getItem('nv.' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('nv.' + k, v); } catch { /* 저장 못 해도 진행에는 문제 없음 */ } },
  del(k) { try { localStorage.removeItem('nv.' + k); } catch { /* 위와 같음 */ } },
};
/* ---------- 언어 ---------- */
// 대본과 화면 글은 한국어가 원본이고, 다른 언어는 보여 줄 때만 js/lang/에서 짝을 찾아 바꾼다.
const LANGS = ['ko', 'ja', 'en'];
let lang = 'ko';
let dict = {};
const T = (s) => dict[s] ?? s;
async function loadLang(code) {
  try {
    const next = code === 'ko' ? {} : (await import(`./lang/${code}.js`)).default;
    dict = next; lang = code;
  } catch { /* 못 받으면 지금 언어 그대로 */ }
}
// 주소의 ?lang= → 지난번에 고른 언어 → 브라우저 언어 순서. 셋 다 아니면 영어
await loadLang([new URLSearchParams(location.search).get('lang'), store.get('lang'), (navigator.language || '').slice(0, 2)]
  .find((c) => LANGS.includes(c)) || 'en');

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- 호감도 1위 고르기 ---------- */
// 동점이면 cast에 적힌 순서(먼저 만난 사람)가 이긴다.
export function pickTop(love) {
  let best = null;
  for (const k of Object.keys(cast)) {
    if (best === null || (love[k] || 0) > (love[best] || 0)) best = k;
  }
  return best;
}
console.assert(pickTop({ seola: 0, eulhee: 0, haram: 0 }) === 'seola', '전부 0이면 설아');
console.assert(pickTop({ seola: 2, eulhee: 2, haram: 1 }) === 'seola', '동점이면 먼저 만난 설아');
console.assert(pickTop({ seola: 1, eulhee: 2, haram: 2 }) === 'eulhee', '을희·하람 동점이면 을희');
console.assert(pickTop({ seola: 1, eulhee: 0, haram: 4 }) === 'haram', '하람 단독 1위');

/* ---------- 제목 화면 ---------- */
// 제목은 앞 세 단어(작게) / 뒤 두 단어(크게) 두 줄 세로쓰기
const zeta = $('#zeta');
function paintText() {
  document.documentElement.lang = lang;
  document.title = T(site.title);
  $('meta[name="description"]').content = T('크리스마스까지, 산길은 열리지 않는다. 눈의 마을에서 보내는 첫날 밤.');
  const w = site.title.split(' ');
  const small = document.createElement('span'); small.className = 'small'; small.textContent = T(w.slice(0, 3).join(' '));
  const big = document.createElement('span'); big.className = 'big'; big.textContent = T(w.slice(3).join(' '));
  $('#titleMain').replaceChildren(small, ' ', big);
  $('#titleSub').textContent = site.sub;
  $('#titleTag').innerHTML = site.tagline.map((l) => `<span>${T(l)}</span>`).join('');
  $('#endTitle').textContent = T(ending.title);
  $('#endLines').innerHTML = ending.lines.map((l) => `<p>${T(l)}</p>`).join('');
  $('#restart').textContent = T(ending.restart);
  $('#toMenu').textContent = T(ending.menu);
  $('#menu').textContent = T('메인으로');
  $('#skip').textContent = T('넘기기');
  $('#openLog').textContent = $('#logTitle').textContent = T('지난 대사');
  $('#logClose').textContent = T('닫기');
  $('#resume').textContent = T('이어하기');
  $('#start').textContent = T('시작');
  $('#openPeople').textContent = T('만난 사람');
  $('#people').setAttribute('aria-label', T('만난 사람'));
  $('#peopleBack').textContent = T('돌아가기');
  $('#title .menu').setAttribute('aria-label', T('메인 메뉴'));
  $('#soundPanel label').textContent = T('음악 크기');
  zeta.textContent = T(site.zetaUrl ? ending.zetaLabel : ending.zetaWaiting);
  document.querySelectorAll('#langs button').forEach((b) => b.setAttribute('aria-pressed', String(b.lang === lang)));
}
paintText();
$('#langs').addEventListener('click', async (e) => {
  e.stopPropagation();
  const code = e.target.lang;
  if (!code || code === lang) return;
  await loadLang(code);
  store.set('lang', lang);
  paintText();
  paintSound();
});
if (site.zetaUrl) {
  zeta.href = site.zetaUrl; zeta.target = '_blank'; zeta.rel = 'noopener';
} else {
  zeta.setAttribute('aria-disabled', 'true');
  zeta.classList.add('waiting');
}

/* ---------- 소리 ---------- */
const bgm = $('#bgm');
// 사파리는 ogg를 못 틀 수 있어서 mp3로 대신
bgm.src = bgm.canPlayType('audio/ogg; codecs="vorbis"') ? site.bgm : site.bgm.replace(/\.ogg$/, '.mp3');
const soundBtn = $('#sound');
const soundPanel = $('#soundPanel');
const mute = $('#mute');
const volEl = $('#vol');
const savedVol = parseInt(store.get('vol'), 10);
let vol = savedVol >= 0 && savedVol <= 100 ? savedVol : 55;
let soundOn = store.get('sound') !== 'off';
let heard = false;       // 한 번이라도 시작했는지. 그 전에는 브라우저가 소리를 막는다
function paintSound() {
  soundBtn.textContent = soundOn ? `${T('소리')} ${vol}` : T('소리 꺼짐');
  soundBtn.setAttribute('aria-label', `${T('소리 조절, 지금')} ${soundOn ? vol : T('꺼짐')}`);
  mute.textContent = T(soundOn ? '끄기' : '켜기');
  volEl.value = soundOn ? vol : 0;
  volEl.style.setProperty('--v', volEl.value + '%');
}
// 아이폰은 audio.volume을 바꿀 수 없어서 Web Audio로 크기를 줄인다
bgm.volume = 0.5;
const volumeLocked = bgm.volume !== 0.5;
let gain = null;
function playBgm() {
  if (volumeLocked && !gain && location.origin !== 'null' && window.AudioContext) {
    const ac = new AudioContext();
    gain = ac.createGain();
    ac.createMediaElementSource(bgm).connect(gain).connect(ac.destination);
  }
  if (gain) gain.context.resume();
  applyVol();
  bgm.play().catch(() => {});
}
function applyVol() {
  if (gain) gain.gain.value = vol / 100;
  else bgm.volume = vol / 100;
}
function setSound(on) {
  soundOn = on;
  store.set('sound', on ? 'on' : 'off');
  paintSound();
  if (on && heard) playBgm();
  else bgm.pause();
}
applyVol();
paintSound();
function openSound(open) {
  soundPanel.hidden = !open;
  soundBtn.setAttribute('aria-expanded', String(open));
}
soundBtn.addEventListener('click', (e) => { e.stopPropagation(); openSound(soundPanel.hidden); });
soundPanel.addEventListener('click', (e) => e.stopPropagation());
mute.addEventListener('click', () => { if (!vol) vol = 55; setSound(!soundOn); });
volEl.addEventListener('input', () => {
  const v = Number(volEl.value);
  if (v > 0) { vol = v; store.set('vol', String(v)); applyVol(); }
  if ((v > 0) !== soundOn) setSound(v > 0);   // 끝까지 내리면 꺼지고, 올리면 켜진다
  else paintSound();
});

/* ---------- 그림 ---------- */
const stage = $('#stage');
const cam = $('#cam');
const bg = $('#bg');
const sprite = $('#sprite');
let sceneKey = 'forest';
let spriteKey = null;    // 지금 서 있는 그림 (예: 'seola.smug')
// 장면이 바뀔 때 늦게 뜨지 않게 미리 받아 둔다
Object.values(scenes).forEach((s) => { new Image().src = s.src; });
const loaded = new Set();   // 다 받은 서 있는 그림
Object.entries(sprites).forEach(([key, src]) => {
  const im = new Image();
  im.onload = () => loaded.add(key);
  im.src = src;
});
function setScene(key) {
  const s = scenes[key];
  sceneKey = key;
  stage.dataset.scene = key;
  bg.style.backgroundColor = s.tint;
  // 그림 파일이 없으면 색만 남는다.
  const probe = new Image();
  probe.onload = () => {
    if (stage.dataset.scene !== key) return;   // 그사이 장면이 또 바뀌었다
    const old = bg.style.backgroundImage;
    if (!reduced && old && old !== 'none' && !old.includes(s.src)) {
      // 이전 그림을 위에 남겨 두고 서서히 지운다
      const ghost = bg.cloneNode();
      ghost.removeAttribute('id');
      bg.after(ghost);
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: 'ease', fill: 'forwards' });
      setTimeout(() => ghost.remove(), 950);
    }
    bg.style.backgroundImage = `url("${s.src}")`;
    bg.classList.add('has-art');
  };
  probe.onerror = () => { bg.style.backgroundImage = 'none'; bg.classList.remove('has-art'); };
  probe.src = s.src;
}
function setSprite(key) {
  const before = spriteKey;
  spriteKey = key;
  if (!key) { sprite.hidden = true; sprite.removeAttribute('src'); return; }
  const src = sprites[key];
  // 서 있던 사람이 바뀌면 새로 떠오르고, 같은 사람이면 표정만 바뀐다
  if (before && before.split('.')[0] !== key.split('.')[0]) sprite.hidden = true;
  void sprite.offsetWidth;
  if (loaded.has(key)) sprite.hidden = false;   // 바로 다음 줄의 감정 표시가 머리 위에 뜨도록
  sprite.onerror = () => { sprite.hidden = true; };
  sprite.onload = () => { sprite.hidden = false; };
  sprite.alt = T(cast[key.split('.')[0]].name);
  sprite.src = src;
}

/* ---------- 진행 ---------- */
const labels = {};
script.forEach((s, i) => { if (s.label) labels[s.label] = i; });

const box = $('#box');
const who = $('#who');
const line = $('#line');
const choicesEl = $('#choices');
let lines = script;      // 지금 읽는 대본(본편 또는 밤 장면)
let pc = 0;
let love = { seola: 0, eulhee: 0, haram: 0 };
let started = false;
let typing = null;       // 글자 찍는 중이면 타이머
let waiting = false;     // 선택지·화면 전환 기다리는 중
let run = 0;             // 처음부터 다시 하면 늘어남. 지난 판의 늦은 타이머를 무시하려고

function typeLine(text) {
  clearInterval(typing);
  if (reduced || skipping) { line.textContent = text; typing = null; return; }
  line.textContent = '';
  let i = 0;
  typing = setInterval(() => {
    i += 1;
    line.textContent = text.slice(0, i);
    if (i >= text.length) { clearInterval(typing); typing = null; }
  }, lang === 'en' ? 15 : 28);   // 영어는 글자 수가 두 배쯤이라 빨리 찍는다
}
function finishTyping() {
  if (!typing) return false;
  clearInterval(typing);
  typing = null;
  line.textContent = line.dataset.full;
  return true;
}

/* ---------- 연출 ---------- */
// 카메라: 'close'면 얼굴 쪽으로 확대, null이면 원래대로. 배경이 바뀌면 자동으로 풀린다.
function setCam(mode) { cam.dataset.cam = mode || ''; }

// 말하는 사람의 그림이 서 있으면 그 그림을, 아니면 대사창 이름표를 기준으로 삼는다.
function speakerEl(whoKey) {
  // 이름을 모르는 동안('???')에도 서 있는 사람이 말하는 것이다
  if (spriteKey && !sprite.hidden && (whoKey === '???' || spriteKey.split('.')[0] === whoKey)) return sprite;
  return who;
}
function hop(whoKey) {
  if (reduced) return;
  const el = speakerEl(whoKey);
  const base = el === sprite ? 'translate(-50%, 0)' : 'translateY(0)';
  const up = el === sprite ? 'translate(-50%, -14px)' : 'translateY(-5px)';
  el.animate([{ transform: base }, { transform: up, offset: 0.35 }, { transform: base }],
    { duration: 320, easing: 'cubic-bezier(.3,.7,.4,1)' });
}
// 글자로 두면 ?와 !마다 좌우 여백과 밑줄 높이가 달라 삐뚤어 보인다. 실제 먹이 닿은 크기를 재서 정가운데에 그린다.
function drawMark(mark) {
  const H = 34, k = 3;
  const cv = document.createElement('canvas');
  const c = cv.getContext('2d');
  const font = "700 26px 'Noto Serif KR', Batang, serif";
  c.font = font;
  const m = c.measureText(mark);
  const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const W = Math.max(H, Math.ceil(w) + 20);
  cv.width = W * k; cv.height = H * k;
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  c.scale(k, k);
  c.font = font;
  c.fillStyle = '#f3efe6';
  c.fillText(mark, W / 2 - w / 2 + m.actualBoundingBoxLeft, H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  return cv;
}
// 머리 위(그림이 없으면 이름표 옆)에 감정 표시가 톡 떴다가 사라진다.
function emote(whoKey, mark) {
  const el = speakerEl(whoKey);
  const r = el.getBoundingClientRect();
  const e = document.createElement('span');
  e.className = 'emote';
  e.append(drawMark(mark));
  const onFace = el === sprite;
  const x = onFace ? r.left + r.width * 0.64 : r.right + 30;
  const y = onFace ? r.top + r.height * 0.06 : r.top + r.height / 2;
  const at = (v) => `translate(-50%, ${onFace ? v : -50}%)`;   // 이름표 옆에서는 이름과 높이를 맞춘 채 뜬다
  Object.assign(e.style, { left: x + 'px', top: y + 'px' });
  stage.append(e);
  const a = e.animate(reduced
    ? [{ opacity: 1 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }]
    : [
        { opacity: 0, transform: at(-50) + ' scale(.3)' },
        { opacity: 1, transform: at(-70) + ' scale(1.15)', offset: 0.14 },
        { opacity: 1, transform: at(-75), offset: 0.24 },
        { opacity: 1, transform: at(-85), offset: 0.8 },
        { opacity: 0, transform: at(-100) },
      ], { duration: 1500, easing: 'ease-out', fill: 'forwards' });
  setTimeout(() => e.remove(), 1600);
}

// 손전등 같은 흰 빛이 번쩍
const flashEl = $('#flash');
function flash() {
  if (reduced) return;
  flashEl.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.25 }, { opacity: 0 }],
    { duration: 650, easing: 'ease-out' });
}
// 시작: 눈보라에 하얗게 날아간 화면에서 색이 천천히 돌아온다
function whiteout() {
  if (reduced) return;
  flashEl.animate([{ opacity: 1 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }],
    { duration: 2600, easing: 'ease-in-out' });
  cam.animate([{ filter: 'brightness(2.2) saturate(.2)' }, { filter: 'brightness(1) saturate(1)' }],
    { duration: 3400, easing: 'ease-out' });
}
// 눈 깜빡임: 눈꺼풀이 감겼다가(그사이 장면이 바뀌고) 다시 뜬다
const lid = $('#lid');
function blink(mid) {
  if (reduced) { mid(); return; }
  const r = run;
  const at = (ms, f) => setTimeout(() => { if (r === run) f(); }, ms);
  const move = (dur, from, to) => {
    lid.getAnimations().forEach((a) => a.cancel());
    lid.animate([{ height: from }, { height: to }], { duration: dur, easing: 'cubic-bezier(.5,0,.5,1)', fill: 'forwards' });
  };
  // 졸린 눈처럼 반쯤 감겼다 살짝 뜨고, 완전히 감긴다
  move(520, '260vh', '45vh');
  at(540, () => move(260, '45vh', '75vh'));
  at(820, () => move(420, '75vh', '0vh'));
  at(1500, () => {
    mid();
    at(350, () => move(1000, '0vh', '260vh'));
  });
}

/* ---------- 이어하기 ---------- */
// 대사 한 줄, 선택지 하나를 보여 줄 때마다 그 자리를 적어 둔다.
// 대본을 고치면 번호가 밀리므로 그 줄의 글도 같이 적어 두고, 다르면 버린다.
const lineText = (s) => s && (s.t || (s.choice && s.choice.map((c) => c.t).join('|')));
const nightKey = () => Object.keys(nights).find((k) => nights[k] === lines) || null;
function save() {
  const night = nightKey();
  store.set('save', JSON.stringify({
    night, pc: pc - 1, text: lineText(lines[pc - 1]), love, scene: sceneKey, sprite: spriteKey, cam: cam.dataset.cam, log,
  }));
}
function loadSave() {
  let d;
  try { d = JSON.parse(store.get('save')); } catch { return null; }
  if (!d || !d.love) return null;
  const from = d.night ? nights[d.night] : script;
  const ok = from && d.text && lineText(from[d.pc]) === d.text && scenes[d.scene]
    && (!d.sprite || sprites[d.sprite]) && Object.keys(cast).every((k) => Number.isInteger(d.love[k]) && d.love[k] >= 0);
  return ok ? d : null;
}

/* ---------- 지난 대사 ---------- */
// 이번 판에 지나온 줄: [밤 이름 또는 null, 대본 번호, 고른 선택지 번호]
let log = [];
const logLine = ([night, i, pick]) => {
  const s = (night ? nights[night] : script)?.[i];
  return pick === undefined ? s : s?.choice?.[pick];
};
const logEl = $('#log');
const logList = $('#logList');
function openLog() {
  stopSkip();
  logList.replaceChildren(...log.map((e) => {
    const s = logLine(e);
    const div = document.createElement('div');
    div.className = e.length > 2 ? 'log-pick' : s.who ? 'log-say' : 'log-tell';
    if (s.who) {
      const n = document.createElement('p');
      n.className = 'who'; n.textContent = cast[s.who] ? T(cast[s.who].name) : s.who;
      n.style.color = cast[s.who]?.color || '';
      div.append(n);
    }
    const p = document.createElement('p');
    p.textContent = T(s.t);
    div.append(p);
    return div;
  }));
  logEl.showModal();
  logList.scrollTop = logList.scrollHeight;
  logList.focus();
}
logEl.addEventListener('click', (e) => { e.stopPropagation(); if (e.target === logEl) logEl.close(); });   // 바깥을 눌러도 닫힌다

/* ---------- 읽은 대사 넘기기 ---------- */
// 줄 번호 대신 글의 짧은 지문을 적어 둔다. 대본을 고치면 고친 줄만 다시 안 읽은 줄이 된다.
const mark = (t) => { let h = 5381; for (const c of t) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
const read = new Set((store.get('read') || '').split(',').filter(Boolean));
const skipBtn = $('#skip');
let skipping = false;
let skipTimer = 0;
let wasRead = false;     // 지금 줄을 전에도 읽었는지
function paintSkip() {
  skipBtn.hidden = !started || !box.offsetParent || !(wasRead || skipping);
  skipBtn.textContent = T(skipping ? '멈추기' : '넘기기');
  skipBtn.setAttribute('aria-pressed', String(skipping));
}
function stopSkip() {
  clearTimeout(skipTimer);
  skipping = false;
  paintSkip();
}
// 안 읽은 줄이 나오면 멈춘다. 선택지에서는 기다렸다가 고르고 나면 이어서 넘긴다.
function skipOn() {
  clearTimeout(skipTimer);
  if (!skipping || waiting) return;
  if (!wasRead) { stopSkip(); return; }
  skipTimer = setTimeout(() => { if (skipping && !waiting) step(); }, 70);
}
function toggleSkip() {
  if (skipping) { stopSkip(); return; }
  skipping = true;
  finishTyping();
  paintSkip();
  skipOn();
}

// 첫날 밤까지 본 사람
const loadMet = () => (store.get('met') || '').split(',').filter((k) => cast[k]);

function step() {
  while (pc < lines.length) {
    const s = lines[pc++];
    if (s.bg) { setScene(s.bg); setCam(null); }
    if ('show' in s) setSprite(s.show);
    if ('cam' in s) setCam(s.cam);
    if (s.fx === 'flash' && !skipping) flash();
    if (s.fx === 'blink' && !skipping) {
      waiting = true;
      const r = run;
      blink(() => { if (r !== run) return; waiting = false; step(); });
      return;
    }
    if (s.label) continue;
    if (s.go) { pc = labels[s.go]; continue; }
    if (s.night) { lines = nights[pickTop(love)]; pc = 0; continue; }
    if (s.choice) { save(); showChoices(s.choice); return; }
    if (s.t) {
      wasRead = read.has(mark(s.t));
      if (!wasRead) {
        if (skipping) stopSkip();
        read.add(mark(s.t));
        store.set('read', [...read].join(','));
      }
      log.push([nightKey(), pc - 1]);
      save(); say(s); paintSkip(); skipOn();
      return;
    }
  }
  if (lines !== script) showEnd();
}

function say(s) {
  const c = cast[s.who];
  who.textContent = c ? T(c.name) : (s.who || '');
  who.style.color = c ? c.color : '';
  who.hidden = !s.who;
  box.classList.toggle('narration', !s.who);
  line.dataset.full = T(s.t);
  typeLine(line.dataset.full);
  // 이름표가 튀는 중에 자리를 재면 감정 표시 높이가 어긋난다
  who.getAnimations().forEach((a) => a.cancel());
  if (skipping) return;
  if (s.emote) emote(s.who, s.emote);
  if (s.hop) hop(s.who);
}

function showChoices(list) {
  waiting = true;
  choicesEl.innerHTML = '';
  for (const opt of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'choice';
    b.textContent = T(opt.t);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (choicesEl.classList.contains('picked')) return; // 연타 막기
      log.push([nightKey(), pc - 1, list.indexOf(opt)]);
      const gained = Object.keys(opt.love || {});
      for (const [k, v] of Object.entries(opt.love || {})) love[k] += v;
      const r = run;
      const go = () => {
        if (r !== run) return;
        choicesEl.hidden = true;
        choicesEl.classList.remove('picked');
        stage.classList.remove('choosing');
        waiting = false;
        pc = labels[opt.go];
        step();
        box.focus({ preventScroll: true });
      };
      if (reduced) return go();
      choicesEl.classList.add('picked');
      b.classList.add('chosen');
      burst(b, gained.map((k) => cast[k].color));
      setTimeout(go, 700);
    });
    b.style.setProperty('--i', choicesEl.children.length);
    choicesEl.append(b);
  }
  stage.style.setProperty('--box', box.offsetHeight + 'px');   // 대사가 길어 창이 커져도 겹치지 않게
  stage.classList.add('choosing');
  choicesEl.hidden = false;
  choicesEl.querySelector('button').focus();
}

// 고른 선택지에서 눈송이 같은 빛가루가 흩어진다. 호감이 오른 사람 색이 섞인다.
function burst(el, colors) {
  const r = el.getBoundingClientRect();
  const pal = colors.length ? [...colors, '#f3efe6'] : ['#f3efe6', '#e7c48a'];
  for (let i = 0; i < 22; i++) {
    const p = document.createElement('span');
    p.className = 'spark';
    const size = 3 + Math.random() * 5;
    const x = r.left + Math.random() * r.width;
    const y = r.top + r.height / 2 + (Math.random() - 0.5) * r.height * 0.6;
    const a = Math.random() * Math.PI * 2;
    const d = 30 + Math.random() * 70;
    Object.assign(p.style, {
      left: x + 'px', top: y + 'px', width: size + 'px', height: size + 'px',
      background: pal[i % pal.length], color: pal[i % pal.length],
    });
    stage.append(p);
    p.animate([
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d - 24}px)) scale(0.2)`, opacity: 0 },
    ], { duration: 600 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
    setTimeout(() => p.remove(), 1200); // 탭이 뒤로 가서 애니메이션이 멈춰도 남지 않게
  }
}

function showEnd() {
  box.hidden = true;
  stopSkip();
  $('#openLog').hidden = true;
  menuBtn.hidden = true;
  setSprite(null);
  store.del('save');
  const hearts = $('#hearts');
  hearts.innerHTML = '';
  const top = pickTop(love);
  store.set('met', [...new Set([...loadMet(), top])].join(','));
  for (const [k, c] of Object.entries(cast)) {
    const li = document.createElement('li');
    if (k === top) li.className = 'top';
    li.innerHTML = `<span class="hn" style="color:${c.color}">${T(c.name)}</span><span class="hv" aria-label="${T('호감도')} ${love[k]}">${'●'.repeat(love[k])}${'○'.repeat(Math.max(0, 4 - love[k]))}</span>`;
    hearts.append(li);
  }
  $('#end').hidden = false;
  $('#restart').focus();
}

function advance() {
  if (!started || box.hidden || logEl.open) return;
  if (skipping) { stopSkip(); return; }   // 넘기는 중에 누르면 멈추기만 한다
  if (waiting) return;
  if (finishTyping()) return;
  step();
}

// 하던 것을 전부 멈추고 화면을 비운다
function reset() {
  run += 1;
  log = []; wasRead = false;
  stopSkip();
  logEl.close();
  $('#openLog').hidden = true;
  clearInterval(typing); typing = null;
  [lid, flashEl, cam].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  $('#title').hidden = true;
  $('#langs').hidden = true;
  $('#people').hidden = true;
  $('#end').hidden = true;
  stage.classList.remove('choosing');
  choicesEl.hidden = true; choicesEl.classList.remove('picked');
  waiting = false;
  setSprite(null); setCam(null);
  document.querySelectorAll('.emote').forEach((e) => e.remove());
}
function begin(from) {
  reset();
  started = true;
  heard = true;
  lines = script; pc = 0;
  love = { seola: 0, eulhee: 0, haram: 0 };
  if (from) {
    if (from.night) lines = nights[from.night];
    pc = from.pc;
    log = Array.isArray(from.log) ? from.log.filter((e) => Array.isArray(e) && logLine(e)?.t) : [];
    if (log.at(-1)?.[1] === pc && log.at(-1).length === 2) log.pop();   // 이 줄은 곧 다시 적힌다
    love = { ...love, ...from.love };
    setScene(from.scene); setSprite(from.sprite); setCam(from.cam);
  } else whiteout();
  box.hidden = false;
  menuBtn.hidden = false;
  $('#openLog').hidden = false;
  stage.classList.add('playing');
  if (soundOn) { bgm.currentTime = 0; playBgm(); }
  step();
  if (!waiting) box.focus({ preventScroll: true });
}

/* ---------- 메인 화면 ---------- */
const menuBtn = $('#menu');
function showTitle() {
  reset();
  started = false;
  box.hidden = true;
  menuBtn.hidden = true;
  stage.classList.remove('playing');
  // 하룻밤을 끝까지 보고 나면 산길이 아니라 불 켜진 마을에서 시작한다
  setScene(loadMet().length ? 'village' : 'forest');
  $('#resume').hidden = !loadSave();
  $('#langs').hidden = false;
  $('#title').hidden = false;
}
function showPeople() {
  const met = loadMet();
  const list = $('#peopleList');
  list.innerHTML = '';
  for (const [k, c] of Object.entries(cast)) {
    const known = met.includes(k);
    const li = document.createElement('li');
    li.className = known ? 'person known' : 'person';
    li.style.setProperty('--c', c.color);
    // 그림이 있으면 깔린다. 아직 못 만난 사람은 검은 실루엣.
    const img = new Image();
    img.alt = '';
    img.onload = () => li.prepend(img);
    img.src = sprites[c.face];
    const add = (cls, text) => { const p = document.createElement('p'); p.className = cls; p.textContent = text; li.append(p); };
    add('person-name', known ? T(c.name) : '？？？');
    add('person-role', known ? T(c.role) : '');
    add('person-quote', T(known ? c.quote : people.unknown));
    list.append(li);
  }
  $('#title').hidden = true;
  $('#langs').hidden = true;
  $('#people').hidden = false;
  $('#peopleBack').focus();
}

const on = (id, f) => $(id).addEventListener('click', (e) => { e.stopPropagation(); f(); });
on('#start', () => begin());
on('#resume', () => begin(loadSave()));
on('#openPeople', showPeople);
on('#peopleBack', () => { showTitle(); $('#openPeople').focus({ preventScroll: true }); });
on('#restart', () => begin());
on('#toMenu', showTitle);
on('#menu', showTitle);
on('#skip', toggleSkip);
on('#openLog', openLog);
on('#logClose', () => logEl.close());
zeta.addEventListener('click', (e) => { if (!site.zetaUrl) e.preventDefault(); e.stopPropagation(); });
// 소리 창이 열려 있을 때 바깥을 누르면 창만 닫는다
stage.addEventListener('click', () => { if (!soundPanel.hidden) openSound(false); else advance(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !soundPanel.hidden) { openSound(false); soundBtn.focus(); return; }
  if (e.key !== ' ' && e.key !== 'Enter') return;
  // 버튼에 포커스가 있으면 버튼이 알아서 처리
  if (document.activeElement && ['BUTTON', 'INPUT'].includes(document.activeElement.tagName)) return;
  e.preventDefault();
  advance();
});

showTitle();

/* ---------- 눈 ---------- */
// 두 겹: 뒤쪽(캐릭터 뒤)은 작고 느린 눈, 앞쪽(캐릭터 앞)은 크고 빠르고 드문 눈.
function makeSnow(cv, o) {
  const ctx = cv.getContext('2d');
  let flakes = [];
  return {
    resize() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.max(o.min, Math.round((innerWidth * innerHeight) / o.area));
      flakes = Array.from({ length: n }, () => ({
        x: Math.random() * innerWidth,
        y: Math.random() * innerHeight,
        r: o.r0 + Math.random() * o.r1,
        v: o.v0 + Math.random() * o.v1,
        s: Math.random() * Math.PI * 2,
        a: o.a0 + Math.random() * o.a1,
      }));
    },
    draw(move) {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      ctx.fillStyle = '#eef3ff';
      for (const f of flakes) {
        if (move) {
          f.y += f.v;
          f.s += o.sway;
          f.x += Math.sin(f.s) * o.drift;
          if (f.y > innerHeight + f.r * 2) { f.y = -f.r * 2; f.x = Math.random() * innerWidth; }
        }
        ctx.globalAlpha = f.a;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  };
}
const snows = [
  makeSnow($('#snow'), { area: 9000, min: 40, r0: 0.6, r1: 2.2, v0: 0.3, v1: 1.1, a0: 0.4, a1: 0.45, sway: 0.01, drift: 0.35 }),
  makeSnow($('#snowFront'), { area: 75000, min: 6, r0: 3.5, r1: 4.5, v0: 1.6, v1: 1.6, a0: 0.35, a1: 0.35, sway: 0.008, drift: 0.7 }),
];
const resizeSnow = () => snows.forEach((w) => { w.resize(); if (reduced) w.draw(false); });
resizeSnow();
addEventListener('resize', resizeSnow);
if (!reduced) (function loop() { snows.forEach((w) => w.draw(true)); requestAnimationFrame(loop); })();
