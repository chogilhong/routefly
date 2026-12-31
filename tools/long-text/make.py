#!/usr/bin/env python3
"""「우리나라 산」 긴 영상 해설 대본 → 산 페이지 "글로 읽기" 칸 자료(src/main/webapp/data/long-text.json).

2026-12-22 홍TV님 "1,2 둘 다 진행하자" - 애드센스 세 번째 "가치가 별로 없는 콘텐츠" 뒤, 사람이 쓰고 원문으로 확인한 해설을 산 페이지 글로.
쓰는 법: python3 tools/long-text/make.py <tools 저장소>/video/youtube/docs/long
- 대본 NN-산.md 의 장면 표(| 번호 | 종류 | 무엇 | 화면 글 | 말 |)에서 "말" 만. 3D 장면 가운데 날아 보는 말("날아" 가 든 줄)만 뺌 -
  사진이 모자라 이야기를 3D 위에 얹은 편(88 장산 - 웃뫼 · 화산 · 대마도 · 이무기)도 글에 들어감(2026-12-31 PC-339).
- 읽는 말 표시는 자막 글로: [낱말]{읽기} → 낱말, 낱말{읽기} → 낱말, {,} 같은 쉼도 지움.
- "이제 X입니다." 로 시작하는 장면에서 새 묶음(제목 X). 산 이름은 파일 이름(shorts.json · 산 페이지 id 와 같음).
- 공개한 편만: 올린-주소.tsv 에 영상 ID 가 있는 편.
"""
import json, os, re, sys

# 글에는 사진이 없어 사진을 가리키는 말을 덜어 냄 - (대본 글, 바꿀 글)
TEXT_FIX = [('장산 계곡에는 이렇게 바위벽 사이로', '장산 계곡에는 바위벽 사이로')]   # 88 장산 18(PC-340)

def clean(t):
    t = re.sub(r'\[([^\]]*)\]\{[^}]*\}', r'\1', t)
    t = re.sub(r'\{[^}]*\}', '', t)
    t = t.replace('<br>', ' ')
    return re.sub(r'\s+', ' ', t).strip()

def scenes(path):
    out = []
    for line in open(path, encoding='utf-8'):
        if not re.match(r'^\| *\d+ *\|', line):
            continue
        c = [x.strip() for x in line.rstrip('\n').split('|')]
        if len(c) < 6:
            continue
        kind, say = c[2], c[-2]
        if not say or (kind == '3D' and '날아' in say):
            continue
        if kind == '3D':   # 3D 화면을 가리키는 문장("화면은 …")과, 빠진 날아 보는 말을 받는 "이 길은 · 이 길도 …" 문장은 글에서 뺌(PC-340)
            say = ' '.join(s for s in re.split(r'(?<=\.)\s+', say)
                           if not re.match(r'화면은 ', s) and not re.search(r'(^|\s)이 길[은도] ', s))   # 문장째(PC-341 북악산)
        for a, b in TEXT_FIX:
            say = say.replace(a, b)
        out.append(clean(say))
    return out

def chapters(lines):
    ch, cur = [], {'t': None, 'p': []}
    for s in lines:
        m = re.match(r'^이제 (.+?)입니다\.\s*(.*)$', s)
        if m:
            if cur['p']:
                ch.append(cur)
            cur = {'t': m.group(1), 'p': []}
            s = m.group(2)
        if s:
            cur['p'].append(s)
    if cur['p']:
        ch.append(cur)
    for c in ch:   # 장면을 이어 문단으로(300자 남짓마다 장면 사이에서 끊음)
        paras, buf = [], ''
        for s in c['p']:
            buf = (buf + ' ' + s).strip()
            if len(buf) >= 300:
                paras.append(buf)
                buf = ''
        if buf:
            paras.append(buf)
        c['p'] = paras
    return ch

def main(long_dir):
    vids = {}
    for line in open(os.path.join(long_dir, '올린-주소.tsv'), encoding='utf-8'):
        c = line.rstrip('\n').split('\t')
        if len(c) >= 3 and c[0].isdigit() and c[2].strip():
            vids[int(c[0])] = (c[1].strip(), c[2].strip())
    out = {}
    for f in sorted(os.listdir(long_dir)):
        m = re.match(r'^(\d+)-([^-]+)\.md$', f)
        if not m or int(m.group(1)) not in vids:
            continue
        no, name = int(m.group(1)), m.group(2)
        assert vids[no][0] == name, (no, name, vids[no])
        ch = chapters(scenes(os.path.join(long_dir, f)))
        if ch:
            out[name] = {'no': no, 'video': vids[no][1], 'chapters': ch}
    data = {'_note': '「우리나라 산」 긴 영상 해설(공개한 편) - tools/long-text/make.py 가 tools 저장소 대본에서 만듦(2026-12-22). 손으로 고치지 않음.',
            'mountains': dict(sorted(out.items(), key=lambda kv: kv[1]['no']))}
    dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'main', 'webapp', 'data', 'long-text.json')
    with open(dst, 'w', encoding='utf-8') as w:
        json.dump(data, w, ensure_ascii=False, indent=1)
        w.write('\n')
    print(len(out), 'mountains', sum(len(''.join(''.join(c['p']) for c in v['chapters'])) for v in out.values()), 'chars')

if __name__ == '__main__':
    main(sys.argv[1])
