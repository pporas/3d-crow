"""원본 이미지(image/)를 웹용 에셋(assets/)으로 변환한다. 원본은 건드리지 않는다.
- set.png 구도에 맞춰 겹침 없이 배치하고, 서랍을 바닥에 단단히 밀착
- 화분 옆 액자(사진) 제거 및 선반 하단 제거
- 방 배경과 모든 가구를 고급스러운 화이트 & 다크(옵시디언·차콜·크리스프 화이트·샴페인 실버) 톤으로 통일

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

# ── 화이트 & 다크 럭셔리 모노크롬 컬러 그레이딩 유틸 ──
def rgb_to_lum(rgb):
    return 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]

def grade_dark_white_furniture(im, mode='default'):
    """가구를 고급 화이트 & 옵시디언 다크 톤으로 통일한다 (알파 보존)."""
    arr = np.array(im).astype(np.float32)
    rgb = arr[..., :3]
    a = arr[..., 3]
    lum = rgb_to_lum(rgb)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    sat = (np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)) / (np.maximum(np.maximum(r, g), b) + 1e-5)

    # 기본 중성 쿨-차콜 톤 (아주 미세한 고급 슬레이트 틴트)
    neutral = np.stack([lum * 0.985, lum * 0.995, lum * 1.02], axis=-1)

    if mode == 'bed':
        # 프레임(어두운 남색) -> 매트 옵시디언 블랙, 이불(청록) -> 딥 스모크 차콜, 매트리스/베개(밝음) -> 크리스프 화이트
        is_white = (lum > 145) & (sat < 0.22)
        is_teal = (b > r + 15) & (g > r + 8) & (lum > 40) & (lum < 155)
        out = neutral.copy()
        # 다크 프레임: 깊이감 있는 옵시디언 블랙 (약간 대비 강조)
        dark_val = np.clip((lum - 8.0) * 0.88 + 10.0, 12, 72)
        out = np.stack([dark_val * 0.97, dark_val * 0.99, dark_val * 1.04], axis=-1)
        # 이불: 고급 딥 그라파이트-차콜 벨벳 (프레임보다 살짝 밝아 이불 주름이 또렷)
        blanket_l = np.clip((lum - 35.0) * 0.62 + 46.0, 34, 110)
        blanket_col = np.stack([blanket_l * 0.98, blanket_l * 1.00, blanket_l * 1.04], axis=-1)
        out = np.where(is_teal[..., None], blanket_col, out)
        # 매트리스·베개·이불 테두리: 선명한 호텔 린넨 화이트
        white_l = np.clip((lum - 140.0) * 1.08 + 152.0, 145, 250)
        white_col = np.stack([white_l * 0.995, white_l * 0.998, white_l * 1.005], axis=-1)
        out = np.where(is_white[..., None], white_col, out)

    elif mode == 'drawer':
        # 매트 옵시디언-차콜 (침대 프레임과 완벽 통일)
        dark_val = np.clip((lum - 6.0) * 0.92 + 12.0, 12, 95)
        out = np.stack([dark_val * 0.97, dark_val * 0.99, dark_val * 1.04], axis=-1)

    elif mode == 'plant':
        # 화분(밝은 흰색) -> 크리스프 매트 화이트 세라믹, 잎(초록) -> 세련된 뮤트 유칼립투스 세이지
        is_leaf = (g > r + 5) & (g > b + 8)
        white_l = np.clip(lum * 1.04 + 6.0, 40, 252)
        out = np.stack([white_l * 0.99, white_l * 0.995, white_l * 1.005], axis=-1)
        # 잎 채도를 45%로 차분히 낮춰 다크&화이트 공간의 고급 포인트로
        leaf_col = rgb * 0.48 + neutral * 0.52
        leaf_col[..., 1] = np.clip(leaf_col[..., 1] * 1.03, 0, 255)
        out = np.where(is_leaf[..., None], leaf_col, out)

    elif mode == 'desk':
        # 나무 책상 -> 매트 스모크드 에보니/차콜, 가죽 매트 -> 제트블랙, 스탠드 -> 펄 화이트 글로브 + 브러시드 샴페인 실버
        is_lamp_glow = (lum > 185)
        is_gold = (r > b + 22) & (g > b + 12) & (lum > 85) & (~is_lamp_glow)
        # 어두운 스모크드 차콜 에보니 우드 (나무결 하이라이트는 살리고 주황기 제거)
        wood_l = np.clip((lum - 10.0) * 0.78 + 14.0, 14, 96)
        out = np.stack([wood_l * 0.98, wood_l * 0.99, wood_l * 1.03], axis=-1)
        # 브러시드 샴페인 실버(스탠드 금속·손잡이·스티치)
        champagne = np.stack([lum * 1.04, lum * 1.01, lum * 0.94], axis=-1)
        out = np.where(is_gold[..., None], np.clip(champagne, 0, 245), out)
        # 램프 전구: 따뜻한 펄 화이트
        glow = np.stack([np.clip(lum * 1.02 + 8, 0, 255), np.clip(lum * 1.01 + 6, 0, 255), np.clip(lum * 0.98 + 2, 0, 255)], axis=-1)
        out = np.where(is_lamp_glow[..., None], glow, out)

    elif mode == 'chair':
        # 좌판·등받이 -> 크리스프 화이트, 다리 -> 매트 옵시디언 블랙
        is_dark = lum < 115
        white_l = np.clip(lum * 1.04 + 5.0, 100, 252)
        white_col = np.stack([white_l * 0.995, white_l * 0.998, white_l * 1.005], axis=-1)
        dark_l = np.clip(lum * 0.78 + 8.0, 12, 82)
        dark_col = np.stack([dark_l * 0.97, dark_l * 0.99, dark_l * 1.04], axis=-1)
        out = np.where(is_dark[..., None], dark_col, white_col)

    elif mode == 'shelf':
        # 선반 보드(갈색) -> 매트 에보니 차콜, 책(청록/남색/흰색) -> 화이트·스톤그레이·옵시디언 + 샴페인 금장
        is_gold = (r > b + 28) & (g > b + 15) & (lum > 90)
        is_white = (lum > 142) & (sat < 0.20)
        is_wood = (r > b + 10) & (lum < 125) & (~is_gold)
        is_teal = (b > r + 10) & (g > r + 6) & (~is_white)
        # 기본 어두운 책: 옵시디언 차콜
        base_l = np.clip(lum * 0.85 + 12.0, 14, 105)
        out = np.stack([base_l * 0.97, base_l * 0.99, base_l * 1.04], axis=-1)
        # 청록 책 -> 고급 스톤 그레이 / 쿨 실버 하드커버
        stone_l = np.clip(lum * 1.15 + 22.0, 68, 178)
        stone_col = np.stack([stone_l * 0.98, stone_l * 0.99, stone_l * 1.02], axis=-1)
        out = np.where(is_teal[..., None], stone_col, out)
        # 나무 선반 판 -> 매트 차콜 에보니 (책상과 통일)
        board_l = np.clip(lum * 0.68 + 12.0, 16, 86)
        board_col = np.stack([board_l * 0.98, board_l * 0.99, board_l * 1.03], axis=-1)
        out = np.where(is_wood[..., None], board_col, out)
        # 흰 책 -> 크리스프 아이보리 화이트
        white_l = np.clip(lum * 1.05 + 6.0, 145, 250)
        white_col = np.stack([white_l * 0.995, white_l * 0.998, white_l * 1.005], axis=-1)
        out = np.where(is_white[..., None], white_col, out)
        # 책등 금장 -> 은은한 샴페인 골드/실버
        champ = np.stack([lum * 1.08, lum * 1.02, lum * 0.90], axis=-1)
        out = np.where(is_gold[..., None], np.clip(champ, 0, 245), out)
    else:
        out = neutral

    res = np.concatenate([np.clip(out, 0, 255), a[..., None]], axis=-1)
    return Image.fromarray(res.astype(np.uint8))

def grade_dark_white_bg(im):
    """방 배경(벽·바닥·창틀·전구)을 고급 화이트 & 다크 모노크롬 톤으로 통일한다."""
    arr = np.array(im.convert('RGB')).astype(np.float32)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    lum = rgb_to_lum(arr)
    sat = (np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)) / (np.maximum(np.maximum(r, g), b) + 1e-5)

    # 1. 기본 쿨 옵시디언-모노크롬 변환 (보라빛·주황빛 제거)
    base = np.stack([lum * 0.97, lum * 0.99, lum * 1.03], axis=-1)

    # 2. 따뜻한 갈색 바닥판·창틀 (r > b + 16, lum < 195): 딥 스모크드 에보니/차콜 우드 플랭크로!
    is_warm_wood = (r > b + 16) & (lum < 195) & (lum > 24)
    # 어두운 바닥재: 고급 블랙-차콜 마루 질감과 베벨 하이라이트 유지
    wood_l = np.clip((lum - 18.0) * 0.56 + 18.0, 14, 108)
    wood_col = np.stack([wood_l * 0.97, wood_l * 0.99, wood_l * 1.03], axis=-1)

    # 3. 밝은 몰딩/걸레받이/벽 상단 트림 (저채도 밝은 회백색): 크리스프 알라바스터 화이트!
    is_trim = (lum > 145) & (sat < 0.20)
    trim_l = np.clip((lum - 140.0) * 1.08 + 155.0, 148, 252)
    trim_col = np.stack([trim_l * 0.995, trim_l * 0.998, trim_l * 1.005], axis=-1)

    # 4. 전구 알맹이(초고휘도 따뜻한 백색): 은은한 샴페인-화이트 진주빛 유지
    is_bulb = (lum > 205)
    bulb_col = np.stack([np.clip(lum * 1.01 + 6, 0, 255), np.clip(lum * 1.00 + 4, 0, 255), np.clip(lum * 0.97, 0, 255)], axis=-1)

    # 5. 바깥 배경 어두운 남보라 영역: 깊은 옵시디언 블랙
    is_outer = (lum < 38)
    outer_l = np.clip(lum * 0.72, 6, 28)
    outer_col = np.stack([outer_l * 0.94, outer_l * 0.97, outer_l * 1.05], axis=-1)

    # 부드러운 블렌딩으로 색상 경계 밴딩 방지
    w_wood = np.clip((r - b - 12.0) / 18.0, 0, 1) * np.clip((200.0 - lum) / 25.0, 0, 1) * np.clip((lum - 20.0) / 16.0, 0, 1)
    w_trim = np.clip((lum - 138.0) / 22.0, 0, 1) * np.clip((0.24 - sat) / 0.10, 0, 1)
    w_bulb = np.clip((lum - 196.0) / 18.0, 0, 1)
    w_outer = np.clip((38.0 - lum) / 16.0, 0, 1)

    out = base * (1 - w_wood[..., None]) + wood_col * w_wood[..., None]
    out = out * (1 - w_trim[..., None]) + trim_col * w_trim[..., None]
    out = out * (1 - w_outer[..., None]) + outer_col * w_outer[..., None]
    out = out * (1 - w_bulb[..., None]) + bulb_col * w_bulb[..., None]

    # 우측 하단 워터마크 다이아몬드 깔끔히 정리
    out[1385:1460, 2550:2645] = out[1385, 2550]

    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

def add_floor_shadow(crop_im, pad_bottom=14, strength=0.38):
    """가구 다리 바로 아래에 은은한 바닥 밀착 그림자(AO)를 더해 공중 부양 느낌을 없앤다."""
    w, h = crop_im.size
    out = Image.new('RGBA', (w, h + pad_bottom), (0, 0, 0, 0))
    arr = np.array(crop_im)
    a = arr[..., 3]
    # 각 열에서 가장 아래쪽 불투명 픽셀을 찾아 다리 바닥 바로 아래에 부드러운 접촉 그림자 생성
    sh = np.zeros((h + pad_bottom, w), dtype=np.float32)
    for x in range(w):
        ys = np.where(a[:, x] > 40)[0]
        if len(ys) == 0:
            continue
        yb = int(ys.max())
        # 가구 하단 35% 영역에 닿는 발(다리)에만 그림자 부여
        if yb >= h * 0.62:
            for dy in range(-2, 10):
                yy = yb + dy
                if 0 <= yy < h + pad_bottom:
                    falloff = max(0.0, 1.0 - abs(dy - 2) / 8.0)
                    sh[yy, x] = max(sh[yy, x], falloff * strength)
    sh_im = Image.fromarray((sh * 255).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4.5))
    sh_rgba = Image.new('RGBA', (w, h + pad_bottom), (6, 7, 10, 0))
    sh_rgba.putalpha(sh_im)
    out.alpha_composite(sh_rgba)
    out.alpha_composite(crop_im, (0, 0))
    return out

layout = {'size': [2720, 1530], 'H': H.tolist(), 'layers': {}}

def save(im, name, q=88):
    name = name if name.endswith('.webp') else name + '.webp'
    im.save(os.path.join(OUT, name), 'WEBP', quality=q, method=6)

def save_placed(crop_im, name, scale, x, y, shadow=False):
    nw, nh = round(crop_im.width * scale), round(crop_im.height * scale)
    im = crop_im.resize((nw, nh), Image.LANCZOS) if abs(scale - 1.0) > 1e-4 else crop_im
    if shadow:
        im = add_floor_shadow(im, pad_bottom=14, strength=0.44)
    save(im, name)
    layout['layers'][name] = {'x': round(x), 'y': round(y), 'w': im.width, 'h': im.height}
    return im

# 배경: 다크 & 화이트 럭셔리 모노크롬 그레이딩
save(grade_dark_white_bg(load('배경.png')), 'bg.webp', 88)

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
shelf_crop = grade_dark_white_furniture(shelf_im.crop(sh_b), 'shelf')

# ── 2. 서랍 + 화분 분리 + 화분 옆 액자(사진) 완전 제거 ──
drawer = load('서랍.png')
arr = np.array(drawer).astype(np.int32)
r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
lum = 0.3*r + 0.59*g + 0.11*b
navy = (b > r + 8) & (lum < 85)

back_left = 591.0 + (528.0 - 591.0) * (xx - 1235.0) / (1394.0 - 1235.0)
back_right = 528.0 + (615.0 - 528.0) * (xx - 1394.0) / (1576.0 - 1394.0)
backline = np.maximum(back_left, back_right) + 5.0 * np.exp(-np.abs(back_left - back_right) / 8.0)

ox, oy = 1200, 380
plant_reg = (xx >= ox+28) & (xx <= ox+208) & (yy >= oy+15) & (yy <= oy+238)
plant_mask = plant_reg & (a > 0) & ~navy
pm = Image.fromarray((plant_mask*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
pm = np.array(pm).astype(np.float32) / 255.0
plant = arr.copy().astype(np.float32)
plant[..., 3] = plant[..., 3] * pm
plant_im = Image.fromarray(plant.clip(0, 255).astype(np.uint8))
pl_b = bbox(plant_im)
plant_crop = grade_dark_white_furniture(plant_im.crop(pl_b), 'plant')

front_left = 606.0 + (684.0 - 606.0) * (xx - 1245.0) / (1440.0 - 1245.0)
front_right = 684.0 + (632.0 - 684.0) * (xx - 1440.0) / (1568.0 - 1440.0)
frontline = np.minimum(front_left, front_right)

frame_box = (xx >= 1400) & (xx <= 1556) & (yy >= 445) & (yy <= 652)
top_clean = (xx >= 1255) & (xx <= 1562) & (yy >= backline + 6) & (yy <= frontline - 6) & (pm < 0.02) & (~frame_box) & navy & (a > 240)
ty, tx = np.where(top_clean)
X_mat = np.column_stack([tx, ty, np.ones_like(tx)])
coefs = [np.linalg.lstsq(X_mat, arr[ty, tx, ch].astype(np.float32), rcond=None)[0] for ch in range(3)]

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

d_clean_mask = largest_cc((d[..., 3] > 20) & (xx < 2580) & (yy < 1400))
d[..., 3] = np.where(d_clean_mask, d[..., 3], 0.0)
drawer_im = Image.fromarray(d.clip(0, 255).astype(np.uint8))
dr_b = bbox(drawer_im)
drawer_crop = grade_dark_white_furniture(drawer_im.crop(dr_b), 'drawer')

# ── 3. set.png 레이아웃 기준 배치 (서랍 바닥 완벽 밀착 + 가구 간 겹침 없음!) ──
# 서랍 + 화분: 안쪽 코너 바닥(걸레받이 아래 마루 위)에 네 발이 단단히 닿도록 배치
DR_SCALE, DR_X, DR_Y = 0.86, 1226, 550
save_placed(drawer_crop, 'drawer', DR_SCALE, DR_X, DR_Y, shadow=True)
PL_X = DR_X + round((pl_b[0] - dr_b[0]) * DR_SCALE)
PL_Y = DR_Y + round((pl_b[1] - dr_b[1]) * DR_SCALE)
save_placed(plant_crop, 'plant', DR_SCALE, PL_X, PL_Y)

# 침대: 왼쪽 벽 전구 아래, 서랍·의자와 충분한 간격
bed_raw = load('침대.png')
bed_crop = grade_dark_white_furniture(bed_raw.crop(bbox(bed_raw)), 'bed')
save_placed(bed_crop, 'bed', 0.90, 682, 586, shadow=True)

# 책상: 오른쪽 벽, 서랍과 겹치지 않게 깔끔히 배치
desk_raw = load('책상.png')
desk_b = bbox(desk_raw)
desk_crop = grade_dark_white_furniture(desk_raw.crop(desk_b), 'desk')
DK_SCALE, DK_X, DK_Y = 0.92, 1554, 638
save_placed(desk_crop, 'desk', DK_SCALE, DK_X, DK_Y, shadow=True)

# 선반: 오른쪽 벽 책상 바로 위
save_placed(shelf_crop, 'shelf', 0.93, 1642, 326)

# 의자: set.png처럼 아담한 크기로 책상 앞쪽에 배치 (침대·서랍과 겹침 없음)
chair_raw = load('의자.png')
chair_crop = grade_dark_white_furniture(chair_raw.crop(bbox(chair_raw)), 'chair')
save_placed(chair_crop, 'chair', 0.275, 1502, 792, shadow=True)

# 주요 오브젝트 화면 좌표 기록 (main.js 조명/물주기용)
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
