/* Микрофон для диктовки деталей.
   - Браузер (Chrome, Edge, Safari на iPhone и Mac): встроенное распознавание речи браузера, русский язык.
   - Android-приложение: системное распознавание Google (окно «Говорите»), см. native/bridge.js → window.artisanVoice.
   - Программа для ПК (Electron, Tauri): встроенного распознавания там нет, текст вводят или вставляют вручную. */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
// Превью программы на claude.ai: там микрофон браузера закрыт, но страница может получить диктовку от самой площадки.
let cdict = null;
try { window.claude?.use?.('dictation').then(d => { cdict = d; window.dispatchEvent(new Event('voiceready')); }).catch(() => {}); } catch { /* нет площадки */ }

/** 'web' | 'native' | 'off' (программа для ПК) | 'none' (браузер не умеет). */
export function voiceKind() {
  const n = window.artisanVoice;
  if (n?.kind === 'native') return 'native';
  if (n?.kind === 'off') return 'off';
  if (cdict) return 'claude';
  return SR ? 'web' : 'none';
}

const ERR = {
  'not-allowed': 'Нет доступа к микрофону. Разрешите микрофон для этого сайта (значок слева от адреса) и нажмите ещё раз.',
  'service-not-allowed': 'Браузер не дал распознавать речь. Откройте программу в Chrome или Edge.',
  'audio-capture': 'Микрофон не найден. Проверьте, что он подключён.',
  network: 'Распознавание не отвечает: нужен интернет (браузер распознаёт речь через свой сервер).',
  'language-not-supported': 'Этот браузер не распознаёт русскую речь. Откройте программу в Chrome.',
  'no-recognizer': 'На телефоне нет распознавания речи Google. Установите приложение Google или голосовой ввод Gboard.',
};

const CERR = {
  not_granted: 'Диктовка не разрешена. Разрешите её в меню «Разрешения» этой страницы и нажмите ещё раз.',
  dismissed: 'Вы закрыли вопрос о разрешении. Нажмите «Говорить» ещё раз.',
  unavailable: 'Диктовка здесь недоступна (нужен Chrome или Edge). Впишите текст вручную.',
  rate_limited: 'Микрофон сейчас занят. Попробуйте через минуту.',
  upstream_error: 'Микрофон или распознавание не ответили. Попробуйте ещё раз.',
};

const KY_NO = 'Здесь кыргызская речь не распознаётся. Переключите на «Русский» или впишите текст: кыргызские слова (жети жүз, даана, тегерете) программа понимает и в тексте.';

let rec = null, want = false;
export const listening = () => want;

/** Начать слушать. on: { final(text), interim(text), state(name, message) }. state: 'listen' | 'idle' | 'error'. */
export function startVoice(on, lang = 'ru-RU') {
  const ky = lang.startsWith('ky');
  const kind = voiceKind();
  if (kind === 'native') {
    want = true; on.state('listen');
    window.artisanVoice.listen(lang).then(t => { want = false; if (t) on.final(t); on.state('idle'); })
      .catch(e => { want = false; const m = String(e?.message || e); on.state('error', (ky && m === 'no-recognizer' ? 'Телефон не распознаёт кыргызскую речь. ' : '') + (ERR[m] || 'Не удалось распознать: ' + m)); });
    return;
  }
  if (kind === 'claude') {
    // start() нужно вызвать сразу из нажатия, ничего не дожидаясь.
    want = true;
    const offs = [cdict.onPartial(e => on.interim(e.text || '')), cdict.onFinal(e => on.final(e.text, true)),
      cdict.onState(e => {
        if (e.state === 'listening') on.state('listen');
        if (e.state !== 'idle') return;
        want = false; offs.forEach(f => f()); on.interim('');
        const r = e.reason || '';
        on.state(/^(stopped|viewer_stopped|hidden|time_limit)$/.test(r) || !r ? 'idle' : 'error', (ky && r === 'unavailable' ? KY_NO : CERR[r]) || 'Ошибка распознавания: ' + r);
      })];
    cdict.start({ language: lang.slice(0, 2) }).catch(e => { if (want) { want = false; offs.forEach(f => f()); on.state('error', (ky && e?.code === 'unavailable' ? KY_NO : CERR[e?.code]) || 'Не удалось включить диктовку: ' + (e?.message || e)); } });
    return;
  }
  if (kind !== 'web') return on.state('error', kind === 'off'
    ? 'В программе для ПК распознавания речи нет. Откройте программу в Chrome или Edge, или на телефоне, либо впишите и вставьте текст сюда.'
    : 'Этот браузер не распознаёт речь. Откройте программу в Chrome, Edge или Safari, либо впишите текст сюда.');
  stopVoice();
  let err = '';
  const r = rec = new SR();
  r.lang = lang; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
  r.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const x = e.results[i];
      if (x.isFinal) on.final(x[0].transcript.trim()); else interim += x[0].transcript;
    }
    on.interim(interim);
  };
  r.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') err = e.error; };
  // Браузер сам останавливается после паузы: пока не нажали «Стоп», слушаем дальше.
  r.onend = () => {
    if (rec !== r) return;
    if (want && !err) { try { r.start(); return; } catch { /* ниже */ } }
    want = false; rec = null; on.interim('');
    on.state(err ? 'error' : 'idle', err ? (ky && /language|network/.test(err) ? KY_NO : ERR[err]) || 'Ошибка распознавания: ' + err : '');
  };
  want = true;
  try { r.start(); on.state('listen'); } catch (e) { want = false; rec = null; on.state('error', 'Не удалось включить микрофон: ' + e.message); }
}

export function stopVoice() {
  if (cdict && want && voiceKind() === 'claude') { cdict.stop().catch(() => {}); return; }
  want = false;
  if (rec) { try { rec.stop(); } catch { /* уже остановлен */ } }
}
