"""원본 이미지(image/)를 웹용 에셋(assets/)으로 변환한다. 원본은 건드리지 않는다.
실행: python3 -I tools/build_assets.py  (프로젝트 루트에서)
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'image')
OUT = os.path.join(ROOT, 'assets')
os.makedirs(OUT, exist_ok=True)

# 바닥 호모그래피: 월드 (x,z) ∈ [0,10]² → 원본 픽셀
B, L, R, F = (1360, 722), (632, 1018), (2082, 1012), (1352, 1350)
N = 10
def homography():
    A = []
    for (x, z), (u, v) in zip([(0, 0), (0, N), (N, 0), (N, N)], [B, L, R, F]):
        A.append([x, z, 1, 0, 0, 0, -u*x, -u*z, -u])
        A.append([0, 0, 0, x, z, 1, -v*x, -v*z, -v])
    H = np.linalg.svd(np.array(A, float))[2][-1].reshape(3, 3)
    return H / H[2, 2]
H = homography()
def P(x, z):
    p = H @ [x, z, 1]
    return np.array([p[0]/p[2], p[1]/p[2]])

def load(name):
    return Image.open(os.path.join(SRC, name)).convert('RGBA')

def bbox(im, limit=(0, 0, 2580, 1400)):
    a = im.split()[3].crop(limit).point(lambda v: 255 if v > 8 else 0)
    b = a.getbbox()
    return (b[0]+limit[0], b[1]+limit[1], b[2]+limit[0], b[3]+limit[1])

layout = {'size': [2720, 1530], 'H': H.tolist(), 'layers': {}}

def save(im, name, q=88):
    name = name if name.endswith('.webp') else name + '.webp'
    im.save(os.path.join(OUT, name), 'WEBP', quality=q, method=6)

# 배경: 그대로
save(load('배경.png').convert('RGB'), 'bg.webp', 86)

def sprite(src, name, im=None):
    im = im or load(src)
    b = bbox(im)
    save(im.crop(b), name)
    layout['layers'][name] = {'x': b[0], 'y': b[1], 'w': b[2]-b[0], 'h': b[3]-b[1]}
    return b

sprite('선반.png', 'shelf')
sprite('침대.png', 'bed')
sprite('책상.png', 'desk')

# 서랍 + 화분 분리 (화분은 흔들/성장 애니메이션용 별도 레이어)
drawer = load('서랍.png')
arr = np.array(drawer).astype(np.int32)
h, w = arr.shape[:2]
yy, xx = np.mgrid[0:h, 0:w]
ox, oy = 1200, 380                     # 화분 주변 영역 기준점
region = (xx >= ox+28) & (xx <= ox+222) & (yy >= oy+15) & (yy <= oy+238)
r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
lum = 0.3*r + 0.59*g + 0.11*b
navy = (b > r + 8) & (lum < 75)        # 서랍 상판(남색)
plant_mask = region & (a > 0) & ~navy
# 마스크를 약간 부드럽게
pm = Image.fromarray((plant_mask*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
pm = np.array(pm).astype(np.float32)/255.0
plant = arr.copy().astype(np.float32)
plant[..., 3] = plant[..., 3]*pm
plant_im = Image.fromarray(plant.clip(0, 255).astype(np.uint8))
# 서랍 레이어에서 화분 제거: 상판 뒷선 아래는 상판색으로 채우고, 위는 투명
backline = lambda x: oy + 210 - 0.235*(x - (ox+35))
d = arr.copy().astype(np.float32)
hole = pm > 0.05
below = yy > backline(xx)
top_color = np.array([40, 45, 66, 255], np.float32)
for x in range(ox, ox+240):
    col = np.where(hole[:, x])[0]
    if len(col) == 0:
        continue
    # 구멍 아래쪽에서 가장 가까운 상판 픽셀 색을 위로 끌어올린다
    yb = col.max() + 1
    while yb < h-1 and (hole[yb, x] or d[yb, x, 3] < 200):
        yb += 1
    src = d[yb, x].copy() if d[yb, x, 3] >= 200 else top_color
    for y in col:
        if below[y, x]:
            t = min(1.0, max(0.0, (y - backline(x)) / 3.0))   # 뒷선은 살짝 부드럽게
            d[y, x, :3] = src[:3]
            d[y, x, 3] = 255*t + d[y, x, 3]*(1-pm[y, x])*(1-t)
        else:
            d[y, x, 3] = d[y, x, 3]*(1-pm[y, x])
drawer_im = Image.fromarray(d.clip(0, 255).astype(np.uint8))
sprite(None, 'drawer', drawer_im)
sprite(None, 'plant', plant_im)

# 의자: 원본은 너무 크므로 책상 앞 바닥 위치에 맞춰 축소 배치
chair = load('의자.png')
cb = bbox(chair)
legL, legM, legR = np.array([1128, 1212]), np.array([1387, 1349]), np.array([1633, 1214])
cx, cz, half = 6.45, 2.4, 0.66        # 의자 월드 중심/반폭 (등받이가 +z, 좌석은 책상 밑으로 밀어 넣음 → 뒤로 통로)
tL, tM, tR = P(cx-half, cz+half), P(cx+half, cz+half), P(cx+half, cz-half)
s = (np.linalg.norm(tR - tL) / np.linalg.norm(legR - legL))
off = ((tL + tM + tR) - s*(legL + legM + legR)) / 3
cim = chair.crop(cb)
nw, nh = round(cim.width*s), round(cim.height*s)
cim = cim.resize((nw, nh), Image.LANCZOS)
save(cim, 'chair')
layout['layers']['chair'] = {'x': round(cb[0]*s + off[0]), 'y': round(cb[1]*s + off[1]), 'w': nw, 'h': nh}
layout['chair'] = {'cx': cx, 'cz': cz, 'half': half, 'scale': s}
print('chair scale', s, layout['layers']['chair'])

# ID 카드 / 초상화
card = load('까마귀 캐릭터 id 카드.png').convert('RGB')
save(card, 'idcard_full.webp', 86)
save(card.crop((136, 340, 750, 1414)), 'idcard.webp', 90)
save(card.crop((250, 466, 636, 842)), 'portrait.webp', 90)

with open(os.path.join(OUT, 'layout.json'), 'w') as f:
    json.dump(layout, f, indent=1)
print(json.dumps(layout['layers'], indent=1))
