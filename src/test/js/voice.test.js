// js/voice.js 의 순수 함수(목소리 만들기, /check/voice) - VoiceJsTest 가 node 로 돌림(node 가 없으면 건너뜀)
'use strict';
const assert = require('assert');
const V = require('../../main/webapp/js/voice.js');

// 줄 나누기 - 대본 문서의 ``` 블록째 붙여도 됨
assert.deepStrictEqual(V.lines('```\n  첫 줄 \n\n둘째 줄\r\n```\n'), ['첫 줄', '둘째 줄']);
assert.strictEqual(V.cacheKey('ko-KR-ANeural', -10, '가'), 'ko-KR-ANeural|-10|가');
// 읽는 말 · 자막 말(2026-11-25 홍TV님 "음성은 바뀐 걸로 자막은 … 대가야 로") - 낱말{읽는 말}
assert.strictEqual(V.spoken('대가야{대 가야} 땅의 산이라 가야산,'), '대 가야 땅의 산이라 가야산,');
assert.strictEqual(V.shown('대가야{대 가야} 땅의 산이라 가야산,'), '대가야 땅의 산이라 가야산,');
assert.strictEqual(V.spoken('6·25{육이오} 때 백학봉{백 학봉}!'), '육이오 때 백 학봉!');
assert.strictEqual(V.shown('6·25{육이오} 때 백학봉{백 학봉}!'), '6·25 때 백학봉!');
assert.strictEqual(V.spoken('그대로인 줄'), '그대로인 줄');
assert.strictEqual(V.spoken('빈 괄호{ }는 앞말'), '빈 괄호는 앞말');
// 띄어 쓴 여러 낱말은 [ ] 로 묶음(2026-11-25 홍TV님 "켜 두어야{켜두어야} → 켜 켜두어야")
assert.strictEqual(V.spoken('화면을 [켜 두어야]{켜두어야} 위치가 갑니다.'), '화면을 켜두어야 위치가 갑니다.');
assert.strictEqual(V.shown('화면을 [켜 두어야]{켜두어야} 위치가 갑니다.'), '화면을 켜 두어야 위치가 갑니다.');
assert.strictEqual(V.spoken('[켜 두어야]{켜두어야} · 대가야{대 가야}'), '켜두어야 · 대 가야');
assert.strictEqual(V.spoken('켜 두어야{켜두어야}'), '켜두어야');   // 2026-11-26 부터 붙인 것이 같으면 [ ] 없이도 앞 낱말들을 함께(예전엔 '켜 켜두어야')
// [ ] 없이도 띄어 쓴 낱말을 붙여 읽기(2026-11-26 홍TV님 "리만 가설{리만가설} … 리만이 두 번 읽혀")
assert.strictEqual(V.spoken('리만 가설{리만가설}이 풀렸습니다'), '리만가설이 풀렸습니다');
assert.strictEqual(V.shown('리만 가설{리만가설}이 풀렸습니다'), '리만 가설이 풀렸습니다');
assert.strictEqual(V.spoken('그 리만 가설{리만가설}, 소수'), '그 리만가설, 소수');
assert.strictEqual(V.spoken('일반화된 리만 가설{일반화된리만가설}'), '일반화된리만가설');
// 쉼만 넣기(2026-11-28 홍TV님 "사용법에 {,} 도 넣어줘, 하산까지{하산까지,} 또는 하산까지 {,}") - 소리만 쉬고 자막은 그대로
assert.strictEqual(V.spoken('하산까지{,} 두 시간'), '하산까지, 두 시간');   // 전에는 낱말이 "," 로 바뀌어 "하산까지" 를 안 읽었음
assert.strictEqual(V.spoken('하산까지 {,} 두 시간'), '하산까지, 두 시간');
assert.strictEqual(V.spoken('하산까지{하산까지,} 두 시간'), '하산까지, 두 시간');
assert.strictEqual(V.spoken('끝{.}'), '끝.');
assert.strictEqual(V.shown('하산까지{,} 두 시간'), '하산까지 두 시간');
assert.strictEqual(V.shown('하산까지 {,} 두 시간'), '하산까지 두 시간');
assert.strictEqual(V.spoken('대가야{대 가야} 땅'), '대 가야 땅');   // 부호가 아닌 읽는 말은 그대로 바꿈
assert.strictEqual(V.spoken('세 낱말 이어 붙이기 안 맞음{다른말}'), '세 낱말 이어 붙이기 안 다른말');   // 붙인 것과 다르면 앞 낱말 하나만(예전대로)
// 이어 듣기 표 - 자막 글만 바뀌면 같음(소리는 그대로), 읽는 말 · 빠르기 · 줄 사이가 바뀌면 다름
const sg = V.playSig('ko-KR-A', 5, 300, ['대가야{대 가야} 땅', '둘']);
assert.strictEqual(V.playSig('ko-KR-A', 5, 300, ['대 가야 땅', '둘']), sg);
assert.notStrictEqual(V.playSig('ko-KR-A', 5, 300, ['대가야 땅', '둘']), sg);
assert.notStrictEqual(V.playSig('ko-KR-A', 0, 300, ['대 가야 땅', '둘']), sg);
assert.notStrictEqual(V.playSig('ko-KR-A', 5, 200, ['대 가야 땅', '둘']), sg);
assert.strictEqual(V.clock(83.9), '1:23');
assert.strictEqual(V.clock(5), '0:05');
// 전체 듣기 중 읽는 줄(2026-11-26 홍TV님 "다음 줄부터 볼 수 있도록") - 줄 사이 쉼은 앞 줄
const tm = [[0, 8.3], [8.6, 17.2], [17.5, 23.1]];
assert.strictEqual(V.lineAt(tm, 0), 0);
assert.strictEqual(V.lineAt(tm, 8.4), 0);
assert.strictEqual(V.lineAt(tm, 8.6), 1);
assert.strictEqual(V.lineAt(tm, 30), 2);
assert.strictEqual(V.lineAt([[0, 1]], 5), 0);
// 고친 뒤 이어 듣기 - 멈춘 줄의 처음부터(새 줄 시각으로)
assert.strictEqual(V.resumeFrom(tm, 9, [[0, 6.5], [7, 16.6], [17, 25]]), 7);
assert.strictEqual(V.resumeFrom(tm, 3, [[0, 6.5], [7, 16.6]]), 0);
assert.strictEqual(V.resumeFrom(tm, 30, [[0, 6.5], [7, 16.6]]), 7);   // 줄이 줄었으면 마지막 줄
assert.strictEqual(V.resumeFrom(null, 5, [[0, 1]]), 0);
// 목소리 고르기 글(2026-12-11 clipfly 와 같게) - 이름 · HD · 나라 표시만, 남 · 여는 묶음 제목이, 여러 언어는 🌐 가
assert.strictEqual(V.voiceLabel({ name: 'ko-KR-SunHiNeural', local: '선희', gender: 'Female' }), '선희 (ko-KR)');
assert.strictEqual(V.voiceLabel({ name: 'ko-KR-SunHi:DragonHDLatestNeural', local: '선히', gender: 'Female' }), '선희 HD (ko-KR)');   // HD 목소리: 같은 사람 한글 이름 + HD
assert.strictEqual(V.voiceLabel({ name: 'ko-KR-Hyunsu:DragonHDLatestNeural', local: 'Hyunsu Dragon HD Latest', gender: 'Male' }), '현수 HD (ko-KR)');   // PC-28: "Hyunsu Dragon HD Latest HD" 였음
assert.strictEqual(V.voiceLabel({ name: 'en-US-Ava:DragonHDLatestNeural', local: 'Ava Dragon HD Latest', gender: 'Female' }), 'Ava HD (en-US)');
assert.strictEqual(V.voiceLabel({ name: 'en-US-JennyMultilingualNeural', local: 'Jenny Multilingual', gender: 'Female', multi: true }), '🌐 Jenny Multilingual (en-US)');
// ⬇ 영어 srt(2026-11-28) - 같은 줄 시각 · 줄 수가 다르면 안 만듦
assert.strictEqual(V.enSrt('Hello\n\nWorld', [[0, 1], [1.3, 2]]).srt, '1\n00:00:00,000 --> 00:00:01,000\nHello\n\n2\n00:00:01,300 --> 00:00:02,000\nWorld\n');
assert.ok(/줄 수/.test(V.enSrt('Hello', [[0, 1], [1.3, 2]]).error));
assert.ok(/비었/.test(V.enSrt('  ', [[0, 1]]).error));
// ▶ 이어 듣기 [n]번(2026-11-28 홍TV님) - n 번 줄 시작 초, 줄 밖 · 빈칸 · 소수는 -1
assert.strictEqual(V.lineStart(tm, 1), 0);
assert.strictEqual(V.lineStart(tm, 2), tm[1][0]);
assert.strictEqual(V.lineStart(tm, tm.length), tm[tm.length - 1][0]);
assert.strictEqual(V.lineStart(tm, 0), -1);
assert.strictEqual(V.lineStart(tm, tm.length + 1), -1);
assert.strictEqual(V.lineStart(tm, NaN), -1);
assert.strictEqual(V.lineStart(tm, 1.5), -1);
assert.strictEqual(V.lineStart(null, 1), -1);

// wav 만들기(테스트용 - 24kHz 16bit 모노, Azure riff-24khz-16bit-mono-pcm 과 같은 모양). extra 는 fmt 와 data 사이에 끼울 덩어리
function wav(samples, extra) {
  const ex = extra || Buffer.alloc(0), n = samples.length * 2, b = Buffer.alloc(44 + ex.length + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + ex.length + n, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  ex.copy(b, 36);
  b.write('data', 36 + ex.length); b.writeUInt32LE(n, 40 + ex.length);
  samples.forEach((s, i) => b.writeInt16LE(s, 44 + ex.length + i * 2));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
const a = V.parseWav(wav(new Array(24000).fill(100)));   // 1초
assert.deepStrictEqual([a.rate, a.channels, a.bits, a.pcm.length], [24000, 1, 16, 48000]);
// 다른 덩어리(LIST)가 끼어 있어도 data 를 찾음 · 홀수 크기 덩어리는 한 바이트 채움
const list = Buffer.alloc(8 + 3); list.write('LIST', 0); list.writeUInt32LE(3, 4);
const withList = Buffer.concat([list, Buffer.alloc(1)]);
assert.strictEqual(V.parseWav(wav([1, 2, 3], withList)).pcm.length, 6);
assert.strictEqual(V.parseWav(new ArrayBuffer(8)), null);
// PCM 이 아니면(형식 3 - float) null
const fl = Buffer.from(wav([1])); fl.writeUInt16LE(3, 20);
assert.strictEqual(V.parseWav(fl.buffer.slice(fl.byteOffset, fl.byteOffset + fl.length)), null);
// data 크기가 실제보다 크게 적혀도(스트림 응답) 남은 만큼
const big = Buffer.from(wav([5, 6])); big.writeUInt32LE(0xFFFFFFFF, 40);
assert.strictEqual(V.parseWav(big.buffer.slice(big.byteOffset, big.byteOffset + big.length)).pcm.length, 4);

// 이어 붙이기 - 1초 + 0.5초, 줄 사이 300ms
const b = V.parseWav(wav(new Array(12000).fill(-7)));
const j = V.joinWav([a, b], 300);
assert.deepStrictEqual(j.times.map(t => t.map(x => +x.toFixed(3))), [[0, 1], [1.3, 1.8]]);
const back = V.parseWav(j.wav);
assert.strictEqual(back.pcm.length, 48000 + 300 * 48 + 24000);
const dv = new DataView(j.wav);
assert.strictEqual(dv.getInt16(44, true), 100);                       // 첫 줄
assert.strictEqual(dv.getInt16(44 + 48000 + 10, true), 0);            // 사이는 조용함
assert.strictEqual(dv.getInt16(44 + 48000 + 14400, true), -7);        // 둘째 줄
assert.strictEqual(dv.getUint32(4, true), 36 + back.pcm.length);      // RIFF 크기
assert.strictEqual(V.joinWav([], 300), null);
const other = Buffer.from(wav([1])); other.writeUInt32LE(16000, 24);
assert.strictEqual(V.joinWav([a, V.parseWav(other.buffer.slice(other.byteOffset, other.byteOffset + other.length))], 0), null);   // 모양이 다르면 null

// srt
assert.strictEqual(V.srtTime(3725.4567), '01:02:05,457');
assert.strictEqual(V.srt(['가', '나'], j.times), '1\n00:00:00,000 --> 00:00:01,000\n가\n\n2\n00:00:01,300 --> 00:00:01,800\n나\n');
// 한 달 무료 양 표시(2026-11-26 홍TV님 "50만자 중 기존 얼마를 사용했고 현재 작업은 얼마고")
assert.strictEqual(V.usageText(8059, 1200, 7860, 500000), '이번 달 50만 자 중 · 전에 쓴 것 8,059자 · 이번 작업 1,200 / 7,860자 · 남은 것 490,741자');
// 이번 작업 예상도 서버 셈(VoiceServlet.billed - Checkup16Test 와 같은 값)으로(2026-11-29 PC: 18자 한 줄이 "이번 작업 48 / 18자")
assert.strictEqual(V.billedGuess('산 山', 'ko-KR-SunHiNeural', 0), '<prosody rate="+0%">산 山</prosody>'.length + 1);
assert.strictEqual(V.billedGuess('가나', 'en-US-AvaMultilingualNeural', -10), '<lang xml:lang="ko-KR"><prosody rate="-10%">가나</prosody></lang>'.length);
assert.strictEqual(V.billedGuess('가'.repeat(18), 'ko-KR-SunHiNeural', 0), 48);
assert.strictEqual(V.billedGuess('A&B', 'ko-KR-SunHiNeural', 5), '<prosody rate="+5%">A&amp;B</prosody>'.length);
assert.strictEqual(V.usageText(0, 0, 0, 500000), '이번 달 50만 자 중 · 전에 쓴 것 0자 · 이번 작업 0자 · 남은 것 500,000자');
assert.strictEqual(V.usageText(499000, 2000, 2000, 500000).slice(-7), '남은 것 0자');
// 해설 칸 줄 번호 - 줄 목록과 같은 번호, 빈 줄 · ``` 줄은 번호 없음(2026-11-26 홍TV님)
assert.deepStrictEqual(V.lineNumbers('```\n첫 줄\n\n  둘째 줄 \n```'), [null, 1, null, 2, null]);
assert.strictEqual(V.lineNumbers('가\n나\n다').filter(Boolean).length, V.lines('가\n나\n다').length);
// 📂 열기(2026-11-27 홍TV님) - 대본 md 는 "## 해설" 아래 첫 블록, srt 는 자막 글만, txt 는 그대로
(function () {
  var md = '# 산\n\n| 1 | 표 |\n\n```\n표 위 블록\n```\n\n## 해설(15줄)\n\n```\n첫 줄 대가야{대 가야}\n둘째 줄\n```\n\n## 끝\n```\n뒤 블록\n```\n';
  var r = V.fromFile('월악산.md', md);
  assert.strictEqual(r.name, '월악산');
  assert.strictEqual(r.text, '첫 줄 대가야{대 가야}\n둘째 줄');
  assert.strictEqual(r.note, '');
  var r2 = V.fromFile('x.md', '```\n가\n```\n```\n나\n다\n```');
  assert.strictEqual(r2.text, '나\n다');   // 해설 제목이 없으면 맨 끝 블록
  assert.ok(r2.note.length > 0);
  assert.strictEqual(V.fromFile('x.md', '글만').text, '');
  var s = V.fromFile('C:\\a\\월악산.srt', '\uFEFF1\r\n00:00:00,000 --> 00:00:01,000\r\n첫 줄\r\n\r\n2\r\n00:00:01,300 --> 00:00:02,000\r\n둘째\r\n줄\r\n');
  assert.strictEqual(s.name, '월악산');
  assert.strictEqual(s.text, '첫 줄\n둘째 줄');
  assert.ok(/\{ \}/.test(s.note));
  // srt 로 만든 글을 다시 열면 같은 줄 수(V.srt 와 짝)
  assert.strictEqual(V.fromFile('a.srt', V.srt(['가 나', '다'], [[0, 1], [1.3, 2]])).text, '가 나\n다');
  assert.strictEqual(V.fromFile('a.txt', ' 가\n나 ').text, '가\n나');
  assert.deepStrictEqual(V.savedNames(['가', '나', '다'], '나'), ['나', '가', '다']);
  assert.deepStrictEqual(V.savedNames(null, ' 라 '), ['라']);
  assert.deepStrictEqual(V.savedNames(['가'], ''), ['가']);
  var many = []; for (var i = 0; i < 70; i++) many.push('산' + i);
  assert.strictEqual(V.savedNames(many, '새').length, 60);
})();
// 💾 저장할 소리 열쇠(2026-11-27 홍TV님) - 줄마다 읽는 말로, 같은 줄은 하나, ``` · 빈 줄 없음, 화면 cache 열쇠와 같음
assert.deepStrictEqual(V.projKeys('```\n가{카}\n\n나\n가{카}\n```', 'v1', 5), ['v1|5|카', 'v1|5|나']);
assert.strictEqual(V.projKeys('가', 'v1', 5)[0], V.cacheKey('v1', 5, V.spoken('가')));
assert.deepStrictEqual(V.projKeys('', 'v', 0), []);
// 💾 목소리 작업 파일(.rfvoice, 2026-11-27 홍TV님) - 저장한 파일을 열면 글 · 설정 · 소리 바이트가 그대로
(function () {
  var pcm = new Uint8Array(70000); for (var i = 0; i < pcm.length; i++) pcm[i] = (i * 7) & 255;
  var p = { name: '정상석GPS-쇼츠', text: '가{카}\n나', voice: 'ko-KR-SunHiNeural', rate: 30, gap: 100, t: 1, snd: {} };
  p.snd[V.cacheKey(p.voice, p.rate, '카')] = { rate: 24000, channels: 1, bits: 16, pcm: pcm };
  var f = V.projFile(p), q = V.readProj(f);
  assert.strictEqual(q.name, p.name); assert.strictEqual(q.text, p.text); assert.strictEqual(q.voice, p.voice);
  assert.strictEqual(q.rate, 30); assert.strictEqual(q.gap, 100);
  var w = q.snd[V.cacheKey(p.voice, p.rate, '카')];
  assert.strictEqual(w.rate, 24000); assert.strictEqual(w.pcm.length, pcm.length); assert.ok(w.pcm.every(function (x, j) { return x === pcm[j]; }));
  var r = V.fromFile('아무이름.rfvoice', f);
  assert.strictEqual(r.name, '정상석GPS-쇼츠'); assert.strictEqual(r.text, p.text); assert.ok(r.proj);
  assert.strictEqual(V.fromFile('a.rfvoice', '{"kind":"x"}').text, '');
  assert.strictEqual(V.readProj('그냥 글'), null);
  assert.strictEqual(V.readProj('\uFEFF' + f).name, p.name);
})();
// 💾 .rfvoice 에 견줘 듣기 목소리(clipfly 004128b 와 같게, 2026-11-30) - 없으면 JSON 에 try 를 안 적고 읽으면 '', 있으면 그대로
(function () {
  var p = { name: 'a', text: '가', voice: 'v1', rate: 5, gap: 300, t: 1, snd: {} };
  var f = V.projFile(p);
  assert.ok(f.indexOf('"try"') < 0); assert.strictEqual(V.readProj(f).try, '');
  p.try = 'ko-KR-HyunsuNeural';
  assert.strictEqual(V.readProj(V.projFile(p)).try, 'ko-KR-HyunsuNeural');
})();
// 새 글인가(clipfly d967dba · 14a5fb9 와 같게) - 다른 글을 통째로 붙이면 이어 듣기를 처음으로, 한두 줄 고치기 · 끼우기는 아님
assert.strictEqual(V.isNewText('', '가\n나'), true);
assert.strictEqual(V.isNewText('가\n나\n다\n라', '가\n나\n고친 줄\n라'), false);
assert.strictEqual(V.isNewText('가\n나\n다', '가\n새 줄\n나\n다'), false);
assert.strictEqual(V.isNewText('가\n나\n다', '북한산\n도봉산\n가'), true);
assert.strictEqual(V.isNewText('가', ''), false);
console.log('voice ok');

// 찜 · 목소리 묶음 · 읽기 사전(2026-12-11 clipfly app/test/voice-core.test.js 에서 옮김 - routefly /check/voice 현행화)
{
  const vs = [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }];
  const sp = V.favSplit(vs, ['c', 'x', 'a', 'c']);   // 찜한 차례 · 없는 목소리(x) · 겹침은 뺌
  assert.deepStrictEqual(sp.fav.map(x => x.name), ['c', 'a']);
  assert.deepStrictEqual(sp.rest.map(x => x.name), ['b', 'd']);
  assert.deepStrictEqual(V.favSplit(vs, []).rest.map(x => x.name), ['a', 'b', 'c', 'd']);
  const f0 = ['a'];
  assert.deepStrictEqual(V.favToggle(f0, 'b'), ['a', 'b']);
  assert.deepStrictEqual(V.favToggle(f0, 'a'), []);
  assert.deepStrictEqual(f0, ['a'], '원래 배열은 그대로');
  assert.deepStrictEqual(V.favToggle(f0, ''), ['a']);
}
{
  // 테스트 데이터: Azure Korea Central 실제 voices/list 응답(2026-11-28) 에서 서버(VoiceServlet.koVoices)와 같은 모양으로
  const raw = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../resources/voice/voices-list-koreacentral.json'), 'utf8'));
  const vs = raw.filter(v => v.Locale === 'ko-KR' || (v.SecondaryLocaleList || []).includes('ko-KR'))
    .map(v => ({ name: v.ShortName, local: v.LocalName, gender: v.Gender, multi: v.Locale !== 'ko-KR' }));
  assert.strictEqual(vs.length, 66);
  // 화면의 찜(홍TV님 화면 그대로 7개)
  const favs = ['fr-FR-RemyMultilingualNeural', 'es-ES-XimenaMultilingualNeural', 'en-US-EmmaMultilingualNeural', 'ko-KR-JiMinNeural',
    'es-ES-ArabellaMultilingualNeural', 'en-US-JennyMultilingualNeural', 'zh-CN-XiaoyuMultilingualNeural'];
  const g = V.voiceGroups(vs, favs);
  assert.deepStrictEqual(g.map(x => x[0]), ['★ 찜한 남자 목소리', '★ 찜한 여자 목소리', '남자 목소리', '여자 목소리', '그 밖 목소리']);
  assert.deepStrictEqual(g[0][1].map(x => x.local), ['Rémy Multilingue']);
  assert.deepStrictEqual(g[1][1].map(x => x.local), ['지민', 'Arabella Multilingual', 'Emma Multilingual', 'Jenny Multilingual', 'Ximena Multilingual', '晓宇 多语言'], '찜도 한글 → 영문 → 그 밖');
  assert.ok(g[0][2] === '★ ' && g[1][2] === '★ ' && g[2][2] === '');
  assert.deepStrictEqual(g[4][1].map(x => x.name + ':' + x.gender), ['en-US-FableTurboMultilingualNeural:Neutral'], '실제 목록의 중성 목소리 하나');
  assert.strictEqual(g.reduce((n, x) => n + x[1].length, 0), 66, '빠진 목소리 없음');
  const cls = n => /^[가-힣]/.test(n) ? 0 : /^[A-Za-z]/.test(n) ? 1 : 2;
  for (const grp of g) {
    assert.ok(grp[1].every(x => grp[0].includes('그 밖') ? x.gender !== 'Male' && x.gender !== 'Female' : x.gender === (grp[0].includes('남자') ? 'Male' : 'Female')), grp[0] + ': 성별');
    const names = grp[1].map(x => V.voiceLabel(x).replace(/^🌐 /, '').replace(/ \([^)]*\)$/, ''));
    assert.deepStrictEqual(names.map(cls), names.map(cls).slice().sort(), grp[0] + ': 한글 → 영문 → 그 밖 차례');
    for (const c of [0, 1, 2]) {
      const part = names.filter(n => cls(n) === c).map(n => n.toLowerCase());
      assert.deepStrictEqual(part, part.slice().sort(), grp[0] + ': 같은 글자 무리 안은 가나다 · abc 순');
    }
  }
  assert.deepStrictEqual(g[2][1].slice(0, 4).map(x => x.local), ['국민', '봉진', '인준', '현수'], '남자 묶음은 한글 이름이 맨 앞');
  // 2026-12-11 홍TV님 "바꿔" - Microsoft 목록의 "선히" 를 화면에서는 "선희" 로(이름 순서도 선희로)
  const sunhi = vs.find(x => x.name === 'ko-KR-SunHiNeural');
  assert.strictEqual(sunhi.local, '선히', '실제 목록의 LocalName');
  assert.strictEqual(V.voiceLabel(sunhi), '선희 (ko-KR)');
  assert.deepStrictEqual(g[3][1].slice(0, 4).map(x => x.name), ['ko-KR-SeoHyeonNeural', 'ko-KR-SunHiNeural', 'ko-KR-SoonBokNeural', 'ko-KR-YuJinNeural'], '서현 · 선희 · 순복 · 유진');
  // 찜이 없으면 찜 묶음 없음 · 성별 모름은 "그 밖"
  const g2 = V.voiceGroups([{ name: 'b', local: '나', gender: 'Male' }, { name: 'a', local: 'Zed' }], []);
  assert.deepStrictEqual(g2.map(x => [x[0], x[1].map(y => y.name)]), [['남자 목소리', ['b']], ['그 밖 목소리', ['a']]]);
}
{
  const d = V.parseDict('GitHub=깃허브\nAI=에이아이\n# 메모\nGit=깃\n=빈것\n잘못된 줄\nA{x}=b');
  assert.deepStrictEqual(d, [['GitHub', '깃허브'], ['Git', '깃'], ['AI', '에이아이']]);   // 긴 낱말 먼저 · 메모 · 틀린 줄 · { } 든 줄은 뺌
  V.setDict(d);
  try {
    assert.strictEqual(V.spoken('GitHub 에서 AI 를 써요. Git{기트} 도 Git 도'), '깃허브 에서 에이아이 를 써요. 기트 도 깃 도');   // { } 를 단 낱말은 대본이 이김
    assert.strictEqual(V.spoken('[Git 허브]{깃 허브} 와 GitHub'), '깃 허브 와 깃허브');
    assert.strictEqual(V.shown('GitHub 에서 AI'), 'GitHub 에서 AI');
    assert.strictEqual(V.spoken('하산까지 {,} AI'), '하산까지, 에이아이');   // 쉼 표시도 그대로
  } finally { V.setDict([]); }
  assert.strictEqual(V.spoken('GitHub AI'), 'GitHub AI');
}
