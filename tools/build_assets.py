"""원본 이미지(image/)를 웹용 에셋(assets/)으로 변환한다. 원본은 건드리지 않는다.
- set.png 구도에 맞춰 겹침 없이 배치하고, 서랍을 바닥에 단단히 밀착
- 화분 옆 액자(사진) 제거 및 선반 하단 제거
- 화이트 & 소프트 다크 고급 베이스에 따뜻한 월넛·샴페인 골드·세련된 틸 블루·생기 있는 보태니컬 그린 포인트를 조화롭게 배합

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

def rgb_to_lum(rgb):
    return 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]

def grade_lively_luxury_furniture(im, mode='default'):
    """화이트 & 소프트 차콜 고급 베이스에 생기 있는 포인트 색상을 조화롭게 입힌다."""
    arr = np.array(im).astype(np.float32)
    rgb = arr[..., :3]
    a = arr[..., 3]
    lum = rgb_to_lum(rgb)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    sat = (np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)) / (np.maximum(np.maximum(r, g), b) + 1e-5)
    neutral = np.stack([lum * 0.99, lum * 1.00, lum * 1.02], axis=-1)

    if mode == 'bed':
        # 프레임: 입체감 살아있는 소프트 차콜-슬레이트, 매트리스/베개: 크리미 화이트, 이불: 고급 세이지-틸 블루!
        is_white = (lum > 145) & (sat < 0.22)
        is_teal = (b > r + 15) & (g > r + 8) & (lum > 40) & (lum < 155)
        dark_val = np.clip((lum - 4.0) * 1.05 + 28.0, 28, 108)
        out = np.stack([dark_val * 0.97, dark_val * 0.99, dark_val * 1.05], axis=-1)
        # 이불: 생기 있고 세련된 딥 세이지-틸 (채도와 명도를 고급스럽게 균형)
        bl_l = np.clip(lum * 1.05 + 16.0, 56, 155)
        teal_col = np.stack([bl_l * 0.52, bl_l * 0.88, bl_l * 0.96], axis=-1)
        out = np.where(is_teal[..., None], teal_col, out)
        # 매트리스·베개·이불 트리밍: 따뜻한 호텔 화이트
        white_l = np.clip((lum - 135.0) * 1.08 + 154.0, 150, 252)
        white_col = np.stack([white_l * 1.005, white_l * 1.00, white_l * 0.992], axis=-1)
        out = np.where(is_white[..., None], white_col, out)

    elif mode == 'drawer':
        # 침대 프레임과 통일된 소프트 차콜-슬레이트 (너무 까맣지 않게 입체감 살림)
        dark_val = np.clip((lum - 4.0) * 1.08 + 28.0, 28, 118)
        out = np.stack([dark_val * 0.97, dark_val * 0.99, dark_val * 1.05], axis=-1)

    elif mode == 'plant':
        # 화분: 크리미 매트 화이트, 잎: 싱그럽고 생기 넘치는 보태니컬 그린!
        is_leaf = (g > r + 5) & (g > b + 8)
        white_l = np.clip(lum * 1.05 + 8.0, 50, 253)
        out = np.stack([white_l * 1.005, white_l * 1.00, white_l * 0.99], axis=-1)
        leaf_col = rgb.copy()
        leaf_col[..., 0] = np.clip(rgb[..., 0] * 0.96 + 6.0, 0, 255)
        leaf_col[..., 1] = np.clip(rgb[..., 1] * 1.08 + 10.0, 0, 255)
        leaf_col[..., 2] = np.clip(rgb[..., 2] * 0.95 + 4.0, 0, 255)
        out = np.where(is_leaf[..., None], leaf_col, out)

    elif mode == 'desk':
        # 책상: 세련된 소프트 에보니-차콜, 스탠드/손잡이: 따뜻한 샴페인 골드, 전구: 포근한 웜 아이보리!
        is_lamp_glow = (lum > 182)
        is_gold = (r > b + 20) & (g > b + 10) & (lum > 78) & (~is_lamp_glow)
        wood_l = np.clip((lum - 6.0) * 0.96 + 26.0, 26, 118)
        # 아주 은은한 웜 차콜 톤
        out = np.stack([wood_l * 1.01, wood_l * 0.995, wood_l * 1.01], axis=-1)
        # 따뜻한 브러시드 샴페인 골드 (고급 생기의 핵심 포인트!)
        champagne = np.stack([np.clip(lum * 1.20 + 10, 0, 250), np.clip(lum * 1.06 + 4, 0, 238), np.clip(lum * 0.74, 0, 200)], axis=-1)
        out = np.where(is_gold[..., None], champagne, out)
        # 전구: 포근한 허니-아이보리 화이트
        glow = np.stack([np.clip(lum * 1.03 + 10, 0, 255), np.clip(lum * 1.01 + 6, 0, 255), np.clip(lum * 0.93, 0, 248)], axis=-1)
        out = np.where(is_lamp_glow[..., None], glow, out)

    elif mode == 'chair':
        # 등받이·좌판: 크리미 화이트, 다리: 침대/서랍과 통일된 소프트 차콜
        is_dark = lum < 115
        white_l = np.clip(lum * 1.05 + 8.0, 110, 253)
        white_col = np.stack([white_l * 1.005, white_l * 1.00, white_l * 0.992], axis=-1)
        dark_l = np.clip(lum * 0.98 + 24.0, 26, 102)
        dark_col = np.stack([dark_l * 0.97, dark_l * 0.99, dark_l * 1.05], axis=-1)
        out = np.where(is_dark[..., None], dark_col, white_col)

    elif mode == 'shelf':
        # 선반 보드: 소프트 차콜-에보니, 책: 크리미 화이트 + 세이지 틸 + 소프트 슬레이트 + 샴페인 골드 띠!
        is_gold = (r > b + 26) & (g > b + 14) & (lum > 85)
        is_white = (lum > 142) & (sat < 0.20)
        is_wood = (r > b + 10) & (lum < 125) & (~is_gold)
        is_teal = (b > r + 10) & (g > r + 6) & (~is_white)
        base_l = np.clip(lum * 1.02 + 24.0, 28, 122)
        out = np.stack([base_l * 0.97, base_l * 0.99, base_l * 1.05], axis=-1)
        # 틸 색 책: 침대 이불과 호응하는 세련된 세이지-틸
        tl_l = np.clip(lum * 1.12 + 18.0, 62, 168)
        teal_col = np.stack([tl_l * 0.56, tl_l * 0.90, tl_l * 0.98], axis=-1)
        out = np.where(is_teal[..., None], teal_col, out)
        # 선반 보드: 책상과 통일된 소프트 차콜
        board_l = np.clip(lum * 0.86 + 24.0, 28, 108)
        board_col = np.stack([board_l * 1.01, board_l * 0.995, board_l * 1.01], axis=-1)
        out = np.where(is_wood[..., None], board_col, out)
        # 흰 책: 크리미 아이보리
        white_l = np.clip(lum * 1.05 + 8.0, 150, 252)
        white_col = np.stack([white_l * 1.005, white_l * 1.00, white_l * 0.992], axis=-1)
        out = np.where(is_white[..., None], white_col, out)
        # 책등 금장: 따뜻한 샴페인 골드
        champ = np.stack([np.clip(lum * 1.22 + 10, 0, 250), np.clip(lum * 1.06 + 4, 0, 238), np.clip(lum * 0.70, 0, 195)], axis=-1)
        out = np.where(is_gold[..., None], champ, out)
    else:
        out = neutral

    res = np.concatenate([np.clip(out, 0, 255), a[..., None]], axis=-1)
    return Image.fromarray(res.astype(np.uint8))

def grade_lively_luxury_bg(im):
    """어둡지 않고 포근한 고급 화이트&차콜 방: 밝은 차콜 벽, 따뜻한 스모크드 월넛 마루, 샴페인 전구, 은은한 황혼 창문."""
    arr = np.array(im.convert('RGB')).astype(np.float32)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    lum = rgb_to_lum(arr)
    sat = (np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)) / (np.maximum(np.maximum(r, g), b) + 1e-5)

    # 1. 벽면: 너무 어둡지 않은 세련된 웜-그라파이트 차콜 (빛 번짐 살려서 부드럽고 밝게!)
    wall_l = np.clip(lum * 1.18 + 14.0, 16, 235)
    base = np.stack([wall_l * 0.99, wall_l * 1.00, wall_l * 1.04], axis=-1)

    # 2. 바닥 마루 & 창틀: 지나치게 주황빛이 아닌 고급 웜 스모크드 월넛 우드 (채도 58%, 명도 여유롭게!)
    wood_neutral = np.stack([lum * 1.02, lum * 0.98, lum * 0.95], axis=-1)
    wood_col = np.clip((arr * 0.56 + wood_neutral * 0.44) * 0.92 + 12.0, 22, 195)

    # 3. 몰딩/걸레받이/벽 트림: 선명한 크리미 화이트
    trim_l = np.clip((lum - 135.0) * 1.08 + 158.0, 152, 253)
    trim_col = np.stack([trim_l * 1.005, trim_l * 1.00, trim_l * 0.992], axis=-1)

    # 4. 전구: 따뜻하게 빛나는 샴페인-허니 진주빛
    bulb_col = np.stack([np.clip(lum * 1.04 + 10, 0, 255), np.clip(lum * 1.01 + 6, 0, 255), np.clip(lum * 0.91, 0, 245)], axis=-1)

    # 5. 바깥 배경: 묵직하지만 답답하지 않은 딥 미드나잇 슬레이트
    outer_l = np.clip(lum * 0.95 + 6.0, 14, 42)
    outer_col = np.stack([outer_l * 0.93, outer_l * 0.98, outer_l * 1.12], axis=-1)

    # 부드러운 마스크 블렌딩
    w_wood = np.clip((r - b - 12.0) / 18.0, 0, 1) * np.clip((200.0 - lum) / 25.0, 0, 1) * np.clip((lum - 20.0) / 16.0, 0, 1)
    w_trim = np.clip((lum - 138.0) / 22.0, 0, 1) * np.clip((0.24 - sat) / 0.10, 0, 1)
    w_bulb = np.clip((lum - 194.0) / 18.0, 0, 1)
    w_outer = np.clip((36.0 - lum) / 16.0, 0, 1)

    out = base * (1 - w_wood[..., None]) + wood_col * w_wood[..., None]
    out = out * (1 - w_trim[..., None]) + trim_col * w_trim[..., None]
    out = out * (1 - w_outer[..., None]) + outer_col * w_outer[..., None]
    out = out * (1 - w_bulb[..., None]) + bulb_col * w_bulb[..., None]

    # 우측 하단 워터마크 깔끔히 제거
    out[1385:1460, 2550:2645] = out[1385, 2550]

    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

def add_floor_shadow(crop_im, pad_bottom=14, strength=0.38):
    """가구 다리 바로 아래에 은은한 바닥 밀착 그림자(AO)를 더해 공중 부양 느낌을 없앤다."""
    w, h = crop_im.size
    out = Image.new('RGBA', (w, h + pad_bottom), (0, 0, 0, 0))
    arr = np.array(crop_im)
    a = arr[..., 3]
    sh = np.zeros((h + pad_bottom, w), dtype=np.float32)
    for x in range(w):
        ys = np.where(a[:, x] > 40)[0]
        if len(ys) == 0:
            continue
        yb = int(ys.max())
        if yb >= h * 0.62:
            for dy in range(-2, 10):
                yy = yb + dy
                if 0 <= yy < h + pad_bottom:
                    falloff = max(0.0, 1.0 - abs(dy - 2) / 8.0)
                    sh[yy, x] = max(sh[yy, x], falloff * strength)
    sh_im = Image.fromarray((sh * 255).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4.5))
    sh_rgba = Image.new('RGBA', (w, h + pad_bottom), (10, 11, 16, 0))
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
        im = add_floor_shadow(im, pad_bottom=14, strength=0.40)
    save(im, name)
    layout['layers'][name] = {'x': round(x), 'y': round(y), 'w': im.width, 'h': im.height}
    return im

# 배경: 생기 있고 따뜻한 화이트 & 소프트 다크 럭셔리 톤
save(grade_lively_luxury_bg(load('배경.png')), 'bg.webp', 88)

# ── 1. 선반: 위쪽 벽 선반만 깔끔히 분리 ──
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
shelf_crop = grade_lively_luxury_furniture(shelf_im.crop(sh_b), 'shelf')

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
plant_crop = grade_lively_luxury_furniture(plant_im.crop(pl_b), 'plant')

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
drawer_crop = grade_lively_luxury_furniture(drawer_im.crop(dr_b), 'drawer')

# ── 3. set.png 레이아웃 기준 배치 (서랍 바닥 밀착 + 가구 간 겹침 없음!) ──
DR_SCALE, DR_X, DR_Y = 0.86, 1226, 550
save_placed(drawer_crop, 'drawer', DR_SCALE, DR_X, DR_Y, shadow=True)
PL_X = DR_X + round((pl_b[0] - dr_b[0]) * DR_SCALE)
PL_Y = DR_Y + round((pl_b[1] - dr_b[1]) * DR_SCALE)
save_placed(plant_crop, 'plant', DR_SCALE, PL_X, PL_Y)

bed_raw = load('침대.png')
bed_crop = grade_lively_luxury_furniture(bed_raw.crop(bbox(bed_raw)), 'bed')
save_placed(bed_crop, 'bed', 0.90, 682, 586, shadow=True)

desk_raw = load('책상.png')
desk_b = bbox(desk_raw)
desk_crop = grade_lively_luxury_furniture(desk_raw.crop(desk_b), 'desk')
DK_SCALE, DK_X, DK_Y = 0.92, 1554, 638
save_placed(desk_crop, 'desk', DK_SCALE, DK_X, DK_Y, shadow=True)

save_placed(shelf_crop, 'shelf', 0.93, 1642, 326)

chair_raw = load('의자.png')
chair_crop = grade_lively_luxury_furniture(chair_raw.crop(bbox(chair_raw)), 'chair')
save_placed(chair_crop, 'chair', 0.275, 1502, 792, shadow=True)

lamp_x = round(DK_X + (1836 - desk_b[0]) * DK_SCALE)
lamp_y = round(DK_Y + (664 - desk_b[1]) * DK_SCALE)
plant_top_x = round(PL_X + layout['layers']['plant']['w'] * 0.52)
plant_top_y = round(PL_Y + layout['layers']['plant']['h'] * 0.62)
layout['anchors'] = {
    'lamp': [lamp_x, lamp_y],
    'plantTop': [plant_top_x, plant_top_y],
}

card = load('까마귀 캐릭터 id 카드.png').convert('RGB')
save(card, 'idcard_full.webp', 86)
save(card.crop((136, 340, 750, 1414)), 'idcard.webp', 90)
save(card.crop((250, 466, 636, 842)), 'portrait.webp', 90)

with open(os.path.join(OUT, 'layout.json'), 'w') as f:
    json.dump(layout, f, indent=1)
print(json.dumps(layout['layers'], indent=1))
print('anchors:', layout['anchors'])
