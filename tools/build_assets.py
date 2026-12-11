"""원본 이미지(image/)를 웹용 에셋(assets/)으로 변환한다. 원본은 건드리지 않는다.
실행: python3 -I tools/build_assets.py  (프로젝트 루트에서)
"""
from collections import deque
import json, os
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
Hi = np.linalg.inv(H)

def P(x, z):
    p = H @ [x, z, 1]
    return np.array([p[0]/p[2], p[1]/p[2]])

def to_floor(u, v):
    p = Hi @ [u, v, 1]
    return float(p[0]/p[2]), float(p[1]/p[2])

def load(name):
    return Image.open(os.path.join(SRC, name)).convert('RGBA')

def bbox(im, limit=(0, 0, 2580, 1400)):
    a = im.split()[3].crop(limit).point(lambda v: 255 if v > 8 else 0)
    b = a.getbbox()
    return (b[0]+limit[0], b[1]+limit[1], b[2]+limit[0], b[3]+limit[1])

def largest_cc(mask):
    ys, xs = np.where(mask)
    if len(ys) == 0:
        return mask
    y0, y1, x0, x1 = int(ys.min()), int(ys.max())+1, int(xs.min()), int(xs.max())+1
    vis = np.zeros(mask.shape, dtype=np.uint8)
    best = []
    for y in range(y0, y1):
        for x in range(x0, x1):
            if mask[y, x] and not vis[y, x]:
                q = deque([(y, x)])
                vis[y, x] = 1
                pts = [(y, x)]
                while q:
                    cy, cx = q.popleft()
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = cy+dy, cx+dx
                        if y0 <= ny < y1 and x0 <= nx < x1 and mask[ny, nx] and not vis[ny, nx]:
                            vis[ny, nx] = 1
                            q.append((ny, nx))
                            pts.append((ny, nx))
                if len(pts) > len(best):
                    best = pts
    out = np.zeros_like(mask)
    for y, x in best:
        out[y, x] = True
    return out

layout = {'size': [2720, 1530], 'H': H.tolist(), 'layers': {}}

def save(im, name, q=88):
    name = name if name.endswith('.webp') else name + '.webp'
    im.save(os.path.join(OUT, name), 'WEBP', quality=q, method=6)

def save_placed(crop_im, name, scale, x, y):
    nw, nh = round(crop_im.width * scale), round(crop_im.height * scale)
    im = crop_im.resize((nw, nh), Image.LANCZOS) if abs(scale - 1.0) > 1e-4 else crop_im
    save(im, name)
    layout['layers'][name] = {'x': round(x), 'y': round(y), 'w': nw, 'h': nh}
    return im

# 배경: 그대로
save(load('배경.png').convert('RGB'), 'bg.webp', 86)

# ── 1. 선반: 책상과 겹치는 아래쪽 선반을 제거하고 위쪽 벽 선반만 깔끔히 분리 ──
sh = load('선반.png')
sa = np.array(sh).astype(np.float32)
H_im, W_im = sa.shape[:2]
yy, xx = np.mgrid[0:H_im, 0:W_im]
cut_left = 488.0 + (582.0 - 488.0) * (xx - 1610.0) / (1872.0 - 1610.0)
cut_right = 582.0 + (545.0 - 582.0) * (xx - 1872.0) / (1980.0 - 1872.0)
cut_y = np.where(xx <= 1872, cut_left, cut_right)
sr, sg, sb_c, sa_c = sa[..., 0], sa[..., 1], sa[..., 2], sa[..., 3]
near_seam = (yy > cut_y - 26) & (yy <= cut_y + 8)
is_wood = (sr > sb_c + 8) & (sr < 140)
keep_upper = ((yy <= cut_y - 26) | (near_seam & is_wood)) & (sa_c > 12) & (xx < 2580) & (yy < 1400)
keep_upper = largest_cc(keep_upper)
km = Image.fromarray((keep_upper * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.5))
sa[..., 3] = sa[..., 3] * (np.array(km) / 255.0)
shelf_im = Image.fromarray(sa.clip(0, 255).astype(np.uint8))
sh_b = bbox(shelf_im)
shelf_crop = shelf_im.crop(sh_b)

# ── 2. 서랍 + 화분 분리 + 화분 옆 액자(사진) 완전 제거 ──
drawer = load('서랍.png')
arr = np.array(drawer).astype(np.int32)
r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
lum = 0.3*r + 0.59*g + 0.11*b
navy = (b > r + 8) & (lum < 85)

# 서랍 윗면 뒤쪽 모서리 (부드러운 둥근 코너)
back_left = 591.0 + (528.0 - 591.0) * (xx - 1235.0) / (1394.0 - 1235.0)
back_right = 528.0 + (615.0 - 528.0) * (xx - 1394.0) / (1576.0 - 1394.0)
backline = np.maximum(back_left, back_right) + 5.0 * np.exp(-np.abs(back_left - back_right) / 8.0)

# 화분 마스크 (액자가 섞이지 않도록 오른쪽 경계를 x<=1408로 제한)
ox, oy = 1200, 380
plant_reg = (xx >= ox+28) & (xx <= ox+208) & (yy >= oy+15) & (yy <= oy+238)
plant_mask = plant_reg & (a > 0) & ~navy
pm = Image.fromarray((plant_mask*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
pm = np.array(pm).astype(np.float32) / 255.0
plant = arr.copy().astype(np.float32)
plant[..., 3] = plant[..., 3] * pm
plant_im = Image.fromarray(plant.clip(0, 255).astype(np.uint8))
pl_b = bbox(plant_im)
plant_crop = plant_im.crop(pl_b)

# 서랍 윗면 앞쪽 베벨 경계
front_left = 606.0 + (684.0 - 606.0) * (xx - 1245.0) / (1440.0 - 1245.0)
front_right = 684.0 + (632.0 - 684.0) * (xx - 1440.0) / (1568.0 - 1440.0)
frontline = np.minimum(front_left, front_right)

# 깨끗한 서랍 상판 픽셀로 매끄러운 남색 그라데이션 평면 피팅
frame_box = (xx >= 1400) & (xx <= 1556) & (yy >= 445) & (yy <= 652)
top_clean = (xx >= 1255) & (xx <= 1562) & (yy >= backline + 6) & (yy <= frontline - 6) & (pm < 0.02) & (~frame_box) & navy & (a > 240)
ty, tx = np.where(top_clean)
X_mat = np.column_stack([tx, ty, np.ones_like(tx)])
coefs = [np.linalg.lstsq(X_mat, arr[ty, tx, ch].astype(np.float32), rcond=None)[0] for ch in range(3)]

# 서랍 원본 실루엣(수평 좌우 끝 경계)을 넘어 바깥으로 삐져나오지 않게 클램프
d = arr.copy().astype(np.float32)
top_replace = (yy >= backline - 1.5) & (yy <= frontline - 2) & ((pm > 0.03) | frame_box) & (xx >= 1252) & (xx <= 1564)
tr_blur = np.array(Image.fromarray((top_replace * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5))).astype(np.float32) / 255.0

for y in range(400, 690):
    for x in range(1225, 1595):
        bl = backline[y, x]
        if y < bl - 1.5:
            d[y, x, 3] = 0.0
            continue
        m = tr_blur[y, x]
        if m > 0.01 and 1248 <= x <= 1566:
            pred = np.array([coefs[c][0]*x + coefs[c][1]*y + coefs[c][2] for c in range(3)], np.float32)
            edge_shade = min(1.0, max(0.84, 0.84 + 0.16 * (y - bl) / 8.0))
            pred *= edge_shade
            d[y, x, :3] = pred * m + d[y, x, :3] * (1 - m)
            if y < bl + 2.0:
                d[y, x, 3] = 255.0 * min(1.0, max(0.0, (y - (bl - 1.5)) / 3.0))
            else:
                d[y, x, 3] = max(d[y, x, 3], 255.0 * m)

# 잔여 미세 픽셀 제거 (가장 큰 서랍 본체만 유지)
d_clean_mask = largest_cc((d[..., 3] > 20) & (xx < 2580) & (yy < 1400))
d[..., 3] = np.where(d_clean_mask, d[..., 3], 0.0)
drawer_im = Image.fromarray(d.clip(0, 255).astype(np.uint8))
dr_b = bbox(drawer_im)
drawer_crop = drawer_im.crop(dr_b)

# ── 3. set.png 레이아웃 기준 배치 (가구 간 겹침 없이 깔끔하게!) ──
# 서랍 + 화분: 안쪽 코너 창문 아래
DR_SCALE, DR_X, DR_Y = 0.87, 1212, 518
save_placed(drawer_crop, 'drawer', DR_SCALE, DR_X, DR_Y)
PL_X = DR_X + round((pl_b[0] - dr_b[0]) * DR_SCALE)
PL_Y = DR_Y + round((pl_b[1] - dr_b[1]) * DR_SCALE)
save_placed(plant_crop, 'plant', DR_SCALE, PL_X, PL_Y)

# 침대: 왼쪽 벽 전구 아래, 서랍·의자와 충분한 간격
bed_raw = load('침대.png')
bed_crop = bed_raw.crop(bbox(bed_raw))
save_placed(bed_crop, 'bed', 0.91, 682, 578)

# 책상: 오른쪽 벽, 서랍과 겹치지 않게 깔끔히 배치
desk_raw = load('책상.png')
desk_b = bbox(desk_raw)
desk_crop = desk_raw.crop(desk_b)
DK_SCALE, DK_X, DK_Y = 0.92, 1548, 636
save_placed(desk_crop, 'desk', DK_SCALE, DK_X, DK_Y)

# 선반: 오른쪽 벽 책상 바로 위 (책상·스탠드와 겹침 없음)
save_placed(shelf_crop, 'shelf', 0.93, 1638, 326)

# 의자: set.png처럼 아담한 크기로 책상 앞쪽에 배치 (침대·서랍과 겹침 없음)
chair_raw = load('의자.png')
chair_crop = chair_raw.crop(bbox(chair_raw))
save_placed(chair_crop, 'chair', 0.275, 1482, 782)

# 주요 오브젝트 화면 좌표 기록 (main.js 조명/물주기용)
# 램프 구슬 중심 (원본 책상.png 기준 (1836, 664))
lamp_x = round(DK_X + (1836 - desk_b[0]) * DK_SCALE)
lamp_y = round(DK_Y + (664 - desk_b[1]) * DK_SCALE)
plant_top_x = round(PL_X + layout['layers']['plant']['w'] * 0.52)
plant_top_y = round(PL_Y + layout['layers']['plant']['h'] * 0.62)
layout['anchors'] = {
    'lamp': [lamp_x, lamp_y],
    'plantTop': [plant_top_x, plant_top_y],
}

# ID 카드 / 초상화
card = load('까마귀 캐릭터 id 카드.png').convert('RGB')
save(card, 'idcard_full.webp', 86)
save(card.crop((136, 340, 750, 1414)), 'idcard.webp', 90)
save(card.crop((250, 466, 636, 842)), 'portrait.webp', 90)

with open(os.path.join(OUT, 'layout.json'), 'w') as f:
    json.dump(layout, f, indent=1)
print(json.dumps(layout['layers'], indent=1))
print('anchors:', layout['anchors'])
