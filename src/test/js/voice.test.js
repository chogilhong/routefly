// 목소리 만들기(/check/voice) 순수 함수 · 화면 조각 - clipfly app/test/voice-core.test.js 를 그대로 옮김(2026-12-11 홍TV님 "clipfly 를 참조해서 동일하게 소스 동기화").
// 화면 파일(js/voice-core.js · voice-page.js)이 clipfly 와 같으므로 테스트도 같음 - clipfly 의 웹 · 프로그램 사본 비교와 clipfly 테마 파일 검사만 뺌. VoiceJsTest 가 node 로 돌림.
'use strict';
const test = require('node:test');
const assert = require('assert');
const V = require('../../main/webapp/js/voice-core.js');

test('목소리 순수 함수', () => {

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
assert.strictEqual(V.spoken('[켜 두어야]{켜두어야} · 대가야{대 가야}'), '켜두어야 대 가야');   // 띄어 쓴 ' · ' 은 소리에서 뺌(2027-01-01 clipfly f6c0188 그대로)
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
assert.strictEqual(V.clock(83.9), '1:23');
assert.strictEqual(V.clock(5), '0:05');
// 전체 듣기 중 읽는 줄(2026-11-26 홍TV님 "다음 줄부터 볼 수 있도록") - 줄 사이 쉼은 앞 줄
const tm = [[0, 8.3], [8.6, 17.2], [17.5, 23.1]];
assert.strictEqual(V.lineAt(tm, 0), 0);
assert.strictEqual(V.lineAt(tm, 8.4), 0);
assert.strictEqual(V.lineAt(tm, 8.6), 1);
assert.strictEqual(V.lineAt(tm, 30), 2);
assert.strictEqual(V.lineAt([[0, 1]], 5), 0);
// 목소리 고르기 글 - 여러 언어 목소리는 🌐(2026-11-28), 남 · 여 · "여러 언어" 글은 뺌(2026-12-11 - 묶음 제목 · 🌐 와 겹침)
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
// 깨진 소리 찾기(2027-01-01 - PC-355 top-pay 18번). 지어낸 소리(웹에는 실제 wav 가 없음 - 기준은 PC 가 실제 18번 옛 · 새 소리로 견줌):
// 2초 말소리 닮은 소리(크기가 오르내리는 220Hz, 가장 큰 곳 약 0.35)
const voiceLike = (sec, f) => Array.from({ length: 24000 * sec }, (_, i) => { const t = i / 24000, env = 0.2 + 0.15 * Math.sin(2 * Math.PI * 3 * t) ** 2; return Math.round(32767 * (f ? f(t, env) : env * Math.sin(2 * Math.PI * 220 * t))); });
const ok0 = V.crackCheck(V.parseWav(wav(voiceLike(2))));
assert.strictEqual(ok0.bad, false, JSON.stringify(ok0));
assert.ok(ok0.clip === 0 && ok0.jump <= V.CRACK.jump);
// 1.2초 자리에 0.2초 찢어진 소리(한계까지 닿는 큰 소리 - 한 조각에 수백 점) - 그 자리를 짚음
const cr = V.crackCheck(V.parseWav(wav(voiceLike(2, (t, env) => (t >= 1.2 && t < 1.4 ? Math.max(-1, Math.min(0.9999, 3 * Math.sin(2 * Math.PI * 220 * t))) : env * Math.sin(2 * Math.PI * 220 * t))))));
assert.strictEqual(cr.bad, true);
assert.ok(cr.at >= 1.2 && cr.at < 1.4, String(cr.at));
assert.ok(/20ms 안에 한계에 닿은 점 \d+개/.test(cr.why), cr.why);
// 한계에 닿은 점이 흩어져 있으면(한 조각에 몇 개씩) 의심하지 않음 - 멀쩡한 줄의 최대 28점(PC-357)
const sp = voiceLike(2); for (let k = 0; k < 40; k++) sp[k * 1000 + 7] = 32767;
assert.strictEqual(V.crackCheck(V.parseWav(wav(sp))).bad, false);
// 한 점만 튀는 것(딸깍 소리)
const clk = voiceLike(2); clk[30000] = 32767; clk[30001] = -32768;
const ck = V.crackCheck(V.parseWav(wav(clk)));
assert.strictEqual(ck.bad, true); assert.ok(/튐/.test(ck.why), ck.why); assert.ok(ck.at >= 1.2 && ck.at <= 1.3, String(ck.at));   // 30000점 = 1.25초(0.1초로 반올림)
// 조용한 소리 · 16비트가 아닌 것
assert.strictEqual(V.crackCheck(V.parseWav(wav(new Array(24000).fill(0)))).bad, false);
assert.strictEqual(V.crackCheck({ rate: 24000, channels: 1, bits: 8, pcm: new Uint8Array(10) }), null);
assert.strictEqual(V.crackCheck(null), null);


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
  // 견줘 듣기 목소리(2026-11-30 홍TV님) - 있으면 파일에, 없으면 '' (예전 파일도 그대로 읽힘)
  assert.strictEqual(q.try, '');
  assert.ok(f.indexOf('"try"') < 0);
  assert.strictEqual(V.readProj(V.projFile(Object.assign({}, p, { try: 'pt-BR-MacerioMultilingualNeural' }))).try, 'pt-BR-MacerioMultilingualNeural');
  assert.strictEqual(q.en, '');   // 영어 자막 글도 작업 파일에(2026-12-02) - 없으면 '' · 파일에 열쇠도 없음
  assert.ok(f.indexOf('"en"') < 0);
  assert.strictEqual(V.readProj(V.projFile(Object.assign({}, p, { en: 'Line one\nLine two' }))).en, 'Line one\nLine two');
})();

// 이번 달 사용량 글(서버 /api/voices usage)
assert.strictEqual(V.usageLine({ used: 1234, limit: 500000 }), '이번 달 1,234 / 500,000자 · 남은 것 498,766자');
assert.strictEqual(V.usageLine({ used: 600, limit: 500 }), '이번 달 600 / 500자 · 남은 것 0자');
assert.strictEqual(V.usageLine(null), '');
});

test('웹 목소리 화면이 쓰는 함수(routefly voice.test.js 에서 옮김)', () => {
  const tm = [[0, 8.3], [8.6, 17.2], [17.5, 23.1]];
const sg = V.playSig('ko-KR-A', 5, 300, ['대가야{대 가야} 땅', '둘']);
assert.strictEqual(V.playSig('ko-KR-A', 5, 300, ['대 가야 땅', '둘']), sg);
assert.notStrictEqual(V.playSig('ko-KR-A', 5, 300, ['대가야 땅', '둘']), sg);
assert.notStrictEqual(V.playSig('ko-KR-A', 0, 300, ['대 가야 땅', '둘']), sg);
assert.notStrictEqual(V.playSig('ko-KR-A', 5, 200, ['대 가야 땅', '둘']), sg);
assert.strictEqual(V.resumeFrom(tm, 9, [[0, 6.5], [7, 16.6], [17, 25]]), 7);
assert.strictEqual(V.resumeFrom(tm, 3, [[0, 6.5], [7, 16.6]]), 0);
assert.strictEqual(V.resumeFrom(tm, 30, [[0, 6.5], [7, 16.6]]), 7);   // 줄이 줄었으면 마지막 줄
assert.strictEqual(V.resumeFrom(null, 5, [[0, 1]]), 0);
assert.strictEqual(V.usageText(8059, 1200, 7860, 500000), '이번 달 50만 자 중 · 전에 쓴 것 8,059자 · 이번 작업 1,200 / 7,860자 · 남은 것 490,741자');
assert.strictEqual(V.usageText(0, 0, 0, 500000), '이번 달 50만 자 중 · 전에 쓴 것 0자 · 이번 작업 0자 · 남은 것 500,000자');
assert.strictEqual(V.usageText(499000, 2000, 2000, 500000).slice(-7), '남은 것 0자');
assert.deepStrictEqual(V.lineNumbers('```\n첫 줄\n\n  둘째 줄 \n```'), [null, 1, null, 2, null]);
assert.strictEqual(V.lineNumbers('가\n나\n다').filter(Boolean).length, V.lines('가\n나\n다').length);
});


test('한도가 만 단위가 아니면 그대로(clipfly 회원 한도)', () => {
  assert.strictEqual(V.usageText(16, 0, 0, 60), '이번 달 60 자 중 · 전에 쓴 것 16자 · 이번 작업 0자 · 남은 것 44자');
  assert.ok(V.usageText(0, 0, 0, 50000).startsWith('이번 달 5만 자 중'));
});

// 새 글을 올렸는지(2026-11-30 홍TV님 "글을 새롭게 올리면 이어 듣기를 초기화") - 한두 줄 고치기 · 끼우기는 아님
assert.strictEqual(V.isNewText('', '가\n나'), true);
assert.strictEqual(V.isNewText('가\n나\n다\n라', '가\n나\n고친 줄\n라'), false);
assert.strictEqual(V.isNewText('가\n나\n다', '가\n새 줄\n나\n다'), false);
assert.strictEqual(V.isNewText('가\n나\n다', '북한산\n도봉산\n가'), true);
assert.strictEqual(V.isNewText('가', ''), false);
// 목소리 칸 저장소 이름(2026-12-01 아이디마다) - 설치 프로그램 ?u=아이디 면 따로, 없으면(웹 · 예전 주인) 예전 그대로
assert.deepStrictEqual(V.space(''), { ns: '', db: 'clipfly-voice' });
assert.deepStrictEqual(V.space('?u=kim_1'), { ns: 'u:kim_1:', db: 'clipfly-voice-kim_1' });
assert.deepStrictEqual(V.space('?x=1&u=Kim%2F..'), { ns: 'u:kim___:', db: 'clipfly-voice-kim___' });


test('실패 글 - 이유가 분명하면 이유만, 연결 · 서버 오류 · 이유 없음일 때만 ↻ 로 다시', () => {
  // 실제 서버 응답(2026-12-03 화면) - 글자를 다 쓴 것은 다시 눌러도 같으므로 ↻ 를 붙이지 않음
  assert.strictEqual(V.failText('이번 달 목소리 글자를 다 썼습니다(49983 / 50000자)'), '실패 - 이번 달 목소리 글자를 다 썼습니다(49983 / 50000자)');
  assert.strictEqual(V.failText('HTTP 502'), '실패 - 서버 오류(502) · ↻ 로 다시');
  assert.strictEqual(V.failText('HTTP 404'), '실패 - 요청 오류(404) · ↻ 로 다시');
  assert.strictEqual(V.failText('Failed to fetch'), '실패 - 서버에 닿지 못함(인터넷 연결 확인) · ↻ 로 다시');
  assert.strictEqual(V.failText(undefined), '실패 - 원인을 모름 · ↻ 로 다시');
  assert.ok(!V.failText('로그인이 필요합니다').includes('↻'));
});
test('만들다 실패해 멈추면 그 줄을 화면 가운데로(2026-12-05 홍TV님 "실패가 났을 때 그 부분으로 스크롤 해줘", routefly VoiceFailScrollTest 와 같음)', () => {
  const fs = require('fs'), path = require('path'), js = fs.readFileSync(path.join(__dirname, '..', '..', 'main/webapp/js/voice-page.js'), 'utf8');
  assert.ok(js.includes("info('멈춤: ' + e.message); showLine(x); });"));
  assert.ok(js.includes("i = lines($('vcText').value).map(function (x) { return spoken(V.voiced(x, cast, '', 0).text); }).indexOf(say), li = $('vcLines').children[i];") && js.includes("if (li) li.scrollIntoView({ block: 'center', behavior: 'smooth' });"));
});

test('찜한 목소리 - 맨 위 묶음 · 찜 넣고 빼기(2026-12-09 홍TV님 "목소리를 찜할 수 있도록")', () => {
  const V = require('../../main/webapp/js/voice-core.js');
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
});


test('목소리 묶음 - 찜도 남 · 여로, 묶음 안은 한글 → 영문 → 그 밖 순(2026-12-11 홍TV님 "목소리를 남자, 여자 로 분리해 줘" · "찜한 목소리도 남,여, 소팅 해줘. 그런데 소팅은 한글 - 영문- 중국 등 기타 로")', () => {
  const V = require('../../main/webapp/js/voice-core.js');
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
});

test('읽기 사전 - 한 번 적은 낱말을 모든 줄의 읽는 말에서 바꿈, 자막 · { } 는 그대로(2026-12-11)', () => {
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
});


test('Azure 가 세는 글자 어림 billedGuess(routefly 서버 셈과 같음 - routefly 점검 16차 H3, 2026-12-11 두 곳 같게)', () => {
  assert.strictEqual(V.billedGuess('산 山', 'ko-KR-SunHiNeural', 0), '<prosody rate="+0%">산 山</prosody>'.length + 1);   // 한자는 2자
  assert.strictEqual(V.billedGuess('가나', 'en-US-AvaMultilingualNeural', -10), '<lang xml:lang="ko-KR"><prosody rate="-10%">가나</prosody></lang>'.length);
  assert.strictEqual(V.billedGuess('가'.repeat(18), 'ko-KR-SunHiNeural', 0), 48);
  assert.strictEqual(V.billedGuess('A&B', 'ko-KR-SunHiNeural', 5), '<prosody rate="+5%">A&amp;B</prosody>'.length);
});

test('소리 틀기 실패 · 이어 듣기 자리 · 서버가 센 글자(routefly 점검 15차 C8 · 16차 H3, 2026-12-11 두 곳 같게)', () => {
  const fs = require('fs'), path = require('path'), js = fs.readFileSync(path.join(__dirname, '..', '..', 'main/webapp/js/voice-page.js'), 'utf8');
  assert.ok(js.includes("if (from > 0) a.addEventListener('loadedmetadata', function () { if (audio === a) a.currentTime = from; });"), '자리는 길이를 안 뒤에');
  assert.ok(!/\b(audio|one)\.play\(\)/.test(js), 'play() 는 늘 playOr 로(실패를 받음)');
  assert.ok(js.includes('playOr(a, function () { if (audio === a) { stop(); info(PLAY_FAIL); } });'));
  assert.ok(js.includes('playOr(a, function () { if (audio === a) { pause(); info(PLAY_FAIL); } });'));
  assert.ok(js.includes("billed: +r.headers.get('X-Billed-Chars')"), '웹 길은 서버가 센 글자 머리');
  assert.ok(js.includes('billed = got.billed || cost(x, voice, rate)'), '셈이 없으면 같은 셈의 어림(2026-12-24 "모두 Azure 셈" - clipfly a645dae)');
  assert.ok(js.includes('isGoogle(voice) ? String(x).trim().length : billedGuess(x, voice, rate)'), 'clipfly 서버 어림 - Azure 는 꼬리표까지, Google 은 글 길이');
  assert.ok(js.includes("['글', chars.toLocaleString() + '자'], ['쓰는 글자', bill.toLocaleString()]") && js.includes('if (!billSeen[bk]) { billSeen[bk] = 1; bill += cost(say, L.voice, L.rate); }'), '줄 요약에 글 · 쓰는 글자를 나눠(PC-269), 같은 줄은 한 번(PC-270)');
  assert.ok(js.includes('return s + cost(t.say, t.voice, t.rate);'), '이번 작업 전체 어림도 서버 잇기의 셈으로(화자 줄은 그 목소리로 - 2026-12-13)');
});

test('화자별 목소리(2026-12-13 clipfly c25b96b 그대로 - 홍TV님 "맞추시오"): 화자 표 · 대사 줄 · 열쇠 · 자막 · 웹 화면', () => {
  const t = '@선생님: ko-KR-InJoonNeural +10\n@학생:\n선생님: 캔들은{캔들은} 네 가지 값입니다.\n학생: 정말요?\n주의: 예시 숫자입니다.\n그냥 줄';
  const c = V.castOf(t);
  assert.deepStrictEqual(c.names, ['선생님', '학생']);
  assert.deepStrictEqual(c.cast['선생님'], { voice: 'ko-KR-InJoonNeural', rate: 10 }); assert.deepStrictEqual(c.cast['학생'], { voice: '', rate: null });   // 빈 칸 = 작업 목소리
  assert.deepStrictEqual(V.lines(t), ['선생님: 캔들은{캔들은} 네 가지 값입니다.', '학생: 정말요?', '주의: 예시 숫자입니다.', '그냥 줄'], '표 줄은 대사가 아님');
  assert.deepStrictEqual(V.lineNumbers(t), [null, null, 1, 2, 3, 4]);
  const L = V.lines(t).map(x => V.voiced(x, c.cast, 'ko-KR-SunHi', 5));
  assert.deepStrictEqual(L.map(x => [x.who, x.voice, x.rate]), [['선생님', 'ko-KR-InJoonNeural', 10], ['학생', 'ko-KR-SunHi', 5], ['', 'ko-KR-SunHi', 5], ['', 'ko-KR-SunHi', 5]]);
  assert.strictEqual(V.shown(L[0].text), '캔들은 네 가지 값입니다.', '자막에는 이름을 뺀 대사');
  assert.strictEqual(L[2].text, '주의: 예시 숫자입니다.', '표에 없는 이름은 그대로 대사');
  assert.deepStrictEqual(V.projKeys(t, 'ko-KR-SunHi', 5), ['ko-KR-InJoonNeural|10|캔들은 네 가지 값입니다.', 'ko-KR-SunHi|5|정말요?', 'ko-KR-SunHi|5|주의: 예시 숫자입니다.', 'ko-KR-SunHi|5|그냥 줄']);
  assert.notStrictEqual(V.playSig('a', 0, 300, V.lines(t), c.cast), V.playSig('a', 0, 300, V.lines(t), V.castOf(t.replace('InJoon', 'Hyunsu')).cast), '화자 목소리가 바뀌면 다시 이어 붙임');
  assert.strictEqual(V.playSig('a', 0, 300, ['하나', '둘']), 'a|0|300|하나\n둘', '화자 표가 없으면 예전과 같음');
  assert.strictEqual(V.castLine('학생', 'ko-KR-A', -10), '@학생: ko-KR-A -10'); assert.strictEqual(V.castLine('학생', '', null), '@학생:');
  assert.deepStrictEqual(V.castOf(V.castLine('학생', 'ko-KR-A', 15)).cast['학생'], { voice: 'ko-KR-A', rate: 15 });
  const fs = require('fs'), path = require('path'), js = fs.readFileSync(path.join(__dirname, '..', '..', 'main/webapp/js/voice-page.js'), 'utf8');
  assert.ok(js.includes("var L = V.voiced(x, cast, o.voice, o.rate), say = spoken(L.text), c = cache[cacheKey(L.voice, L.rate, say)];"), '줄마다 화자 목소리 열쇠');
  assert.ok(js.includes("fetchLine(x, t.voice, t.rate)"), '만들 때 화자 목소리');
  assert.ok(js.includes("j.texts = xs.map(function (x) { return shown(V.voiced(x, cast, o.voice, o.rate).text); });"), 'srt 에는 이름 뺌');
  assert.ok(js.includes('function castPaint()') && js.includes("V.castLine(name, sel.value"), '화자 목소리 고르는 칸');
});


// 숫자 자동 읽기 · 숫자 남음 검사(clipfly e6915d6 그대로 - 2026-12-13 홍TV님 "1 + 2 로 만들고 기존 것은 놔두자" - "1편" 을 "한편", "2026년" 을 "이공이육년" 으로 읽은 일)
test('숫자 자동 읽기 - 늘 한자어로 읽는 단위만', () => {
  assert.strictEqual(V.sinoNum('2026'), '이천이십육');
  assert.strictEqual(V.sinoNum('1999'), '천구백구십구');
  assert.strictEqual(V.sinoNum('10000'), '만');
  assert.strictEqual(V.sinoNum('46000000'), '사천육백만');
  assert.strictEqual(V.sinoNum('100000000'), '일억');
  assert.strictEqual(V.sinoNum('0'), '영');
  assert.strictEqual(V.sinoNum('11.78'), '십일 점 칠팔');
  assert.strictEqual(V.spoken('2026년의 테슬라'), '이천이십육 년의 테슬라');
  assert.strictEqual(V.spoken('1편에서 봤습니다'), '일 편에서 봤습니다');
  assert.strictEqual(V.spoken('1등은 보스였습니다'), '일 등은 보스였습니다');
  assert.strictEqual(V.spoken('6월 · 10월 · 3월'), '유월 시월 삼 월');
  assert.strictEqual(V.spoken('98.2% 구간'), '구십팔 점 이 퍼센트 구간');
  assert.strictEqual(V.spoken('2,850마일 · 212km · 1990년대'), '이천팔백오십 마일 이백십이 킬로미터 천구백구십 년대');
  assert.strictEqual(V.spoken('7억 4,900만 유로'), '7억 4,900만 유로');   // 억 · 만 사이 숫자는 단위가 아니라 그대로 - 아래 검사가 잡음
  assert.strictEqual(V.spoken('23대 · 5명 · 3시'), '23대 5명 3시');   // 한 명 / 일 명이 갈리는 단위는 바꾸지 않음
  assert.strictEqual(V.spoken('2026년{이천이십육 년}'), '이천이십육 년');   // 적어 둔 { } 이 이김(예전 대본 그대로)
  assert.strictEqual(V.shown('2026년의 1편'), '2026년의 1편');   // 자막은 숫자 그대로
});
test('숫자 남음 검사 - 목소리로 갈 글에 숫자가 남은 줄', () => {
  assert.deepStrictEqual(V.digitLines('첫 줄 2026년\n둘째 줄 23대{스물세 대}\n셋째 23대가 왔습니다\n넷째 5명'), [{ n: 3, say: '셋째 23대가 왔습니다' }, { n: 4, say: '넷째 5명' }]);
  assert.deepStrictEqual(V.digitLines('숫자 없는 줄'), []);
});
