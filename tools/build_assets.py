"""원본 이미지(image/)를 웹용 에셋(assets/)으로 변환한다.
- 방 배경(bg.webp)은 기존 빈 방(배경.png)을 고급 화이트&소프트 다크 톤으로 그레이딩
- 가구 6종(bed, drawer, plant, desk, chair, shelf)은 새로 디자인된 절제된 고급 가구 시트(luxury_room.jpg)에서
  정밀한 차분+기하 마스크로 깔끔하게 분리해 레이어별 투명 WebP로 추출

실행: python3 -I tools/build_assets.py  (프로젝트 루트에서)
"""
from collections import deque
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'image')
OUT = os.path.join(ROOT, 'assets')
os.makedirs(OUT, exist_ok=True)

# 바닥 호모그래피: 월드 (x,z) ∈ [0,10]² → 원본 픽셀(2720×1530)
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

W, H_IM = 2720, 1530

def rgb_to_lum(rgb):
    return 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]

def grade_lively_luxury_bg(im):
    """방 배경을 고급 화이트&소프트 차콜 + 따뜻한 스모크드 월넛 마루 톤으로 맞춘다."""
    arr = np.array(im.convert('RGB')).astype(np.float32)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    lum = rgb_to_lum(arr)
    sat = (np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)) / (np.maximum(np.maximum(r, g), b) + 1e-5)

    wall_l = np.clip(lum * 1.18 + 14.0, 16, 235)
    base = np.stack([wall_l * 0.99, wall_l * 1.00, wall_l * 1.04], axis=-1)

    wood_neutral = np.stack([lum * 1.02, lum * 0.98, lum * 0.95], axis=-1)
    wood_col = np.clip((arr * 0.56 + wood_neutral * 0.44) * 0.92 + 12.0, 22, 195)

    trim_l = np.clip((lum - 135.0) * 1.08 + 158.0, 152, 253)
    trim_col = np.stack([trim_l * 1.005, trim_l * 1.00, trim_l * 0.992], axis=-1)

    bulb_col = np.stack([np.clip(lum * 1.04 + 10, 0, 255), np.clip(lum * 1.01 + 6, 0, 255), np.clip(lum * 0.91, 0, 245)], axis=-1)

    outer_l = np.clip(lum * 0.95 + 6.0, 14, 42)
    outer_col = np.stack([outer_l * 0.93, outer_l * 0.98, outer_l * 1.12], axis=-1)

    w_wood = np.clip((r - b - 12.0) / 18.0, 0, 1) * np.clip((200.0 - lum) / 25.0, 0, 1) * np.clip((lum - 20.0) / 16.0, 0, 1)
    w_trim = np.clip((lum - 138.0) / 22.0, 0, 1) * np.clip((0.24 - sat) / 0.10, 0, 1)
    w_bulb = np.clip((lum - 194.0) / 18.0, 0, 1)
    w_outer = np.clip((36.0 - lum) / 16.0, 0, 1)

    out = base * (1 - w_wood[..., None]) + wood_col * w_wood[..., None]
    out = out * (1 - w_trim[..., None]) + trim_col * w_trim[..., None]
    out = out * (1 - w_outer[..., None]) + outer_col * w_outer[..., None]
    out = out * (1 - w_bulb[..., None]) + bulb_col * w_bulb[..., None]
    out[1385:1460, 2550:2645] = out[1385, 2550]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

def poly_mask(pts, shape=(H_IM, W)):
    m = Image.new('L', (shape[1], shape[0]), 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return np.array(m) > 127

def fill_holes(mask):
    """바깥 테두리에서 flood-fill해 닫힌 내부 구멍을 모두 채운다."""
    ys, xs = np.where(mask)
    if len(ys) == 0:
        return mask
    y0, y1 = max(0, int(ys.min()) - 2), min(mask.shape[0], int(ys.max()) + 3)
    x0, x1 = max(0, int(xs.min()) - 2), min(mask.shape[1], int(xs.max()) + 3)
    sub = mask[y0:y1, x0:x1]
    h, w = sub.shape
    outside = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if not sub[0, x]: outside[0, x] = True; q.append((0, x))
        if not sub[h-1, x]: outside[h-1, x] = True; q.append((h-1, x))
    for y in range(h):
        if not sub[y, 0]: outside[y, 0] = True; q.append((y, 0))
        if not sub[y, w-1]: outside[y, w-1] = True; q.append((y, w-1))
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not outside[ny, nx] and not sub[ny, nx]:
                outside[ny, nx] = True
                q.append((ny, nx))
    out = mask.copy()
    out[y0:y1, x0:x1] = ~outside
    return out

def morph_close(mask, k=5):
    im = Image.fromarray((mask * 255).astype(np.uint8))
    im = im.filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.MinFilter(k))
    return np.array(im) > 127

def morph_open(mask, k=3):
    im = Image.fromarray((mask * 255).astype(np.uint8))
    im = im.filter(ImageFilter.MinFilter(k)).filter(ImageFilter.MaxFilter(k))
    return np.array(im) > 127

def largest_cc(mask, min_area=0):
    ys, xs = np.where(mask)
    if len(ys) == 0:
        return mask
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    vis = np.zeros((y1 - y0, x1 - x0), dtype=np.uint8)
    sub = mask[y0:y1, x0:x1]
    h, w = sub.shape
    comps = []
    for y in range(h):
        for x in range(w):
            if sub[y, x] and not vis[y, x]:
                q = deque([(y, x)])
                vis[y, x] = 1
                pts = [(y, x)]
                while q:
                    cy, cx = q.popleft()
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and sub[ny, nx] and not vis[ny, nx]:
                            vis[ny, nx] = 1
                            q.append((ny, nx))
                            pts.append((ny, nx))
                comps.append(pts)
    out = np.zeros_like(mask)
    if min_area > 0:
        for pts in comps:
            if len(pts) >= min_area:
                for y, x in pts:
                    out[y + y0, x + x0] = True
    elif comps:
        best = max(comps, key=len)
        for y, x in best:
            out[y + y0, x + x0] = True
    return out

def add_floor_shadow(crop_im, pad_bottom=14, strength=0.38):
    w, h = crop_im.size
    out = Image.new('RGBA', (w, h + pad_bottom), (0, 0, 0, 0))
    a = np.array(crop_im)[..., 3]
    sh = np.zeros((h + pad_bottom, w), dtype=np.float32)
    for x in range(w):
        ys = np.where(a[:, x] > 40)[0]
        if len(ys) == 0:
            continue
        yb = int(ys.max())
        if yb >= h * 0.55:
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

layout = {'size': [W, H_IM], 'H': H.tolist(), 'layers': {}}

def save(im, name, q=88):
    name = name if name.endswith('.webp') else name + '.webp'
    im.save(os.path.join(OUT, name), 'WEBP', quality=q, method=6)

def save_layer(rgb_arr, alpha_mask, name, feather=0.9, shadow=False):
    ys, xs = np.where(alpha_mask > 0.05)
    x0, x1 = max(0, int(xs.min()) - 2), min(W, int(xs.max()) + 3)
    y0, y1 = max(0, int(ys.min()) - 2), min(H_IM, int(ys.max()) + 3)
    sub_rgb = rgb_arr[y0:y1, x0:x1].astype(np.uint8)
    sub_a = (np.clip(alpha_mask[y0:y1, x0:x1], 0, 1) * 255).astype(np.uint8)
    a_im = Image.fromarray(sub_a)
    if feather > 0:
        a_im = a_im.filter(ImageFilter.GaussianBlur(feather))
    im = Image.fromarray(sub_rgb, 'RGB').convert('RGBA')
    im.putalpha(a_im)
    if shadow:
        im = add_floor_shadow(im, pad_bottom=14, strength=0.36)
    save(im, name, q=90)
    layout['layers'][name] = {'x': x0, 'y': y0, 'w': im.width, 'h': im.height}
    return x0, y0, im.width, im.height

# ── 1. 방 배경(bg.webp) & 레퍼런스 럭셔리 룸 로드 ──
bg_raw = Image.open(os.path.join(SRC, '배경.png')).convert('RGBA')
bg_im = grade_lively_luxury_bg(bg_raw)
save(bg_im, 'bg.webp', 88)

ref_im = Image.open(os.path.join(SRC, 'luxury_room.jpg')).convert('RGB').resize((W, H_IM), Image.LANCZOS)
bg_arr = np.array(bg_im, dtype=np.float32)
ref_arr = np.array(ref_im, dtype=np.float32)

# 픽셀 차분(색 변화량)
diff_max = np.max(np.abs(ref_arr - bg_arr), axis=2)
diff_mean = np.mean(np.abs(ref_arr - bg_arr), axis=2)
ref_lum = rgb_to_lum(ref_arr)
ref_r, ref_g, ref_b = ref_arr[..., 0], ref_arr[..., 1], ref_arr[..., 2]
yy, xx = np.mgrid[0:H_IM, 0:W]

# ── 2. 선반 (shelf): 오른쪽 벽 상단 플로팅 선반 + 책 + 세라믹 화병 (벽 그림자 제외!) ──
shelf_roi = poly_mask([(1702, 475), (1702, 378), (1758, 362), (1850, 392), (1945, 495), (2005, 495), (2045, 555), (2045, 588), (1972, 608), (1662, 504)])
shelf_board = poly_mask([(1664, 480), (1704, 464), (2039, 558), (2039, 579), (1972, 603), (1664, 501)])
shelf_books = shelf_roi & ((ref_lum > 88) | ((ref_b > ref_r + 3) & (ref_lum > 68)))
shelf_dark_book = poly_mask([(1814, 506), (1894, 530), (1936, 514), (1936, 526), (1894, 548), (1814, 522)])
shelf_mask = largest_cc(fill_holes(morph_close(shelf_board | shelf_books | shelf_dark_book, 3)))
save_layer(ref_arr, shelf_mask.astype(np.float32), 'shelf', feather=0.7)

# ── 3. 화분 (plant) & 서랍 (drawer): 안쪽 코너 플루티드 2단 서랍 + 크림 세라믹 화분 ──
# 화분: 정확한 원통형 립 크림 세라믹 화분 + 싱그러운 초록 잎
pot_dx = (xx - 1158.0) / 41.0
pot_bot = 664.0 + 13.0 * np.sqrt(np.clip(1.0 - pot_dx * pot_dx, 0.0, 1.0))
pot_body = (xx >= 1117) & (xx <= 1199) & (yy >= 596) & (yy <= pot_bot)
leaves_roi = (xx >= 1085) & (xx <= 1242) & (yy >= 492) & (yy <= 616)
is_leaf = leaves_roi & (
    ((ref_g > ref_r + 4) & (ref_g > ref_b + 6)) |
    ((diff_max > 26) & (ref_g >= ref_r) & (ref_g > ref_b + 3) & (ref_lum < 185))
)
plant_mask = largest_cc(fill_holes(morph_close(pot_body | is_leaf, 3)))
save_layer(ref_arr, plant_mask.astype(np.float32), 'plant', feather=0.6)

# 서랍 본체: 정확한 직선 육각 외곽 + 슬림 다리 (침대에 살짝 가리는 하단 왼쪽 모서리까지 깔끔히 구성)
drawer_body = poly_mask([
    (1053, 650), (1222, 592), (1349, 646),
    (1349, 774), (1182, 845), (1053, 784)
])
drawer_leg_r = poly_mask([(1301, 786), (1323, 778), (1327, 836), (1315, 839)])
drawer_leg_m = poly_mask([(1172, 838), (1192, 832), (1193, 868), (1180, 868)])
drawer_mask = drawer_body | drawer_leg_r | drawer_leg_m

# 서랍 상판에서 화분 영역을 매끄러운 플랫 차콜 상판 그라데이션으로 인페인팅
drawer_rgb = ref_arr.copy()
top_poly = poly_mask([(1062, 650), (1222, 596), (1339, 646), (1181, 702)])
# 화분·그림자 제외 깨끗한 오른쪽 상판 픽셀로 선형 평면 피팅
pot_and_shadow = (xx >= 1102) & (xx <= 1216) & (yy >= 590) & (yy <= 690)
clean_top = top_poly & (~pot_and_shadow)
ty, tx = np.where(clean_top)
X_mat = np.column_stack([tx, ty, np.ones_like(tx)])
coefs = [np.linalg.lstsq(X_mat, ref_arr[ty, tx, ch], rcond=None)[0] for ch in range(3)]
fill_zone = top_poly & pot_and_shadow
fz_blur = np.array(Image.fromarray((fill_zone * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5))).astype(np.float32) / 255.0
for y in range(592, 705):
    for x in range(1098, 1222):
        m = fz_blur[y, x]
        if m > 0.01 and top_poly[y, x]:
            pred = np.array([coefs[c][0]*x + coefs[c][1]*y + coefs[c][2] for c in range(3)], np.float32)
            drawer_rgb[y, x] = pred * m + drawer_rgb[y, x] * (1 - m)
save_layer(drawer_rgb, drawer_mask.astype(np.float32), 'drawer', feather=0.8, shadow=True)

# ── 4. 침대 (bed): 채널 스티치 차콜 헤드보드 + 크림 린넨 이불 + 세이지 틸 블랭킷 ──
bed_head = poly_mask([
    (676, 697), (989, 577), (1012, 588), (1012, 765),
    (718, 995), (696, 1002), (684, 960), (676, 706)
])
# 침대 본체(매트리스·베개·이불·프레임·다리) ROI (서랍 x>=1055 위쪽 제외)
bed_roi = poly_mask([
    (672, 695), (992, 574), (1018, 588), (1022, 745),
    (1120, 788), (1205, 812), (1440, 938), (1502, 1048),
    (1485, 1098), (1450, 1110), (1446, 1142), (1425, 1142),
    (1176, 1225), (1145, 1222), (715, 1005), (672, 985)
])
# 침대 본체(매트리스·베개·이불·프레임·다리) — 갈색 바닥 그림자 제외!
is_wood_floor = (ref_r > ref_b + 14) & (ref_lum < 145)
bed_fg = bed_roi & (~is_wood_floor) & (
    (diff_max > 20) |
    (ref_lum > 112) |
    ((ref_b > ref_r - 2) & (ref_lum < 90) & (yy > 900) & (yy < 1185))
)
bed_frame_low = poly_mask([
    (692, 932), (1152, 1188), (1454, 1044), (1454, 1080),
    (1165, 1210), (692, 976)
])
bed_leg_l = poly_mask([(698, 972), (717, 982), (715, 1018), (700, 1016)])
bed_leg_f = poly_mask([(1156, 1185), (1176, 1185), (1174, 1226), (1158, 1226)])
bed_leg_r = poly_mask([(1424, 1084), (1446, 1074), (1445, 1136), (1428, 1136)])
bed_mask = largest_cc(fill_holes(morph_close(bed_head | bed_fg | bed_frame_low | bed_leg_l | bed_leg_f | bed_leg_r, 3)))
bed_mask &= ~poly_mask([(1022, 580), (1360, 580), (1360, 770), (1150, 795), (1022, 745)])
save_layer(ref_arr, bed_mask.astype(np.float32), 'bed', feather=0.7, shadow=True)

# ── 5. 의자 (chair): 곡선 크림 부클레 등받이·방석 + 4개 슬림 다크 다리 ──
# 등받이(흰 걸레받이 앞쪽 겹침 영역까지 빈틈없이 포함!) + 타원형 방석
chair_back = poly_mask([
    (1574, 785), (1584, 765), (1608, 760), (1628, 770),
    (1646, 796), (1702, 818), (1754, 834), (1766, 854),
    (1758, 882), (1715, 898), (1648, 892), (1600, 868), (1576, 828)
])
chair_seat = ((((xx - 1698.0) / 108.0) ** 2 + ((yy - 902.0) / 48.0) ** 2) <= 1.0) & (ref_lum > 102)
chair_leg_fl = poly_mask([(1591, 862), (1607, 870), (1574, 1037), (1564, 1035)])
chair_leg_fc = poly_mask([(1675, 886), (1689, 886), (1681, 1086), (1669, 1086)])
chair_leg_fr = poly_mask([(1783, 912), (1796, 908), (1804, 1037), (1793, 1039)])
chair_leg_bl = poly_mask([(1685, 930), (1699, 930), (1700, 991), (1689, 991)])
chair_brace  = poly_mask([(1596, 894), (1636, 926), (1600, 940), (1592, 910)])
chair_mask = largest_cc(fill_holes(morph_close(chair_back | chair_seat | chair_leg_fl | chair_leg_fc | chair_leg_fr | chair_leg_bl | chair_brace, 3)))
save_layer(ref_arr, chair_mask.astype(np.float32), 'chair', feather=0.6, shadow=True)

# ── 6. 책상 (desk): 슬림 차콜 원목 데스크 + 황동 손잡이 + 매트 + 노트 + 글로우 돔 스탠드 ──
desk_top_apron = poly_mask([
    (1545, 692), (1691, 636), (2051, 772), (2051, 808),
    (1904, 878), (1545, 738)
])
desk_leg_bl = poly_mask([(1571, 745), (1590, 754), (1564, 924), (1553, 922)])
desk_leg_fr = poly_mask([(1898, 870), (1916, 866), (1911, 1071), (1900, 1071)])
desk_leg_br = poly_mask([(2006, 822), (2022, 814), (2034, 1005), (2024, 1007)])
# 스탠드 돔 + 브라스 기둥 + 원형 받침 (벽 빛 번짐 없이 돔 전체 깔끔 포함!)
lamp_dome = (((xx - 1966.0) / 45.0) ** 2 + ((yy - 684.0) / 43.0) ** 2 <= 1.0) & (yy <= 718)
lamp_stem = (xx >= 1960) & (xx <= 1972) & (yy >= 710) & (yy <= 774)
lamp_base = (((xx - 1966.0) / 34.0) ** 2 + ((yy - 771.0) / 15.0) ** 2 <= 1.0)
desk_mask = largest_cc(fill_holes(morph_close(desk_top_apron | desk_leg_bl | desk_leg_fr | desk_leg_br | lamp_dome | lamp_stem | lamp_base, 3)))
desk_mask &= ~chair_mask
save_layer(ref_arr, desk_mask.astype(np.float32), 'desk', feather=0.6, shadow=True)

# ── 7. 앵커 좌표(조명·화분 물주기) & ID 카드 ──
layout['anchors'] = {
    'lamp': [1967, 678],
    'plantTop': [1158, 558],
}

card = Image.open(os.path.join(SRC, '까마귀 캐릭터 id 카드.png')).convert('RGB')
save(card, 'idcard_full.webp', 86)
save(card.crop((136, 340, 750, 1414)), 'idcard.webp', 90)
save(card.crop((250, 466, 636, 842)), 'portrait.webp', 90)

with open(os.path.join(OUT, 'layout.json'), 'w') as f:
    json.dump(layout, f, indent=1)
print(json.dumps(layout['layers'], indent=1))
print('anchors:', layout['anchors'])
