# junggu-tycoon

서울 중구(bbox 37.540–37.575N, 126.960–127.030E)를 롤러코스터 타이쿤풍 픽셀 아이소메트릭 지도로 렌더링합니다.

```
pip install -r requirements.txt
python -m tycoon.fetch            # 데이터 받아 data/ 에 캐시 (재실행 시 재다운로드 없음)
python -m tycoon.render --all     # out/stage1..5 PNG 생성 (약 3분)
python -m tycoon.render --stage 5 # 최종본만
```

| 단계 | 파일 | 내용 |
|---|---|---|
| 1 | `out/stage1_flat.png` | 평면 지도 (도로·물·녹지) |
| 2 | `out/stage2_terrain.png` | 아이소메트릭 투영 + DEM 높이 변위 + 경사 음영 |
| 3 | `out/stage3_buildings.png` | 건물 extrude |
| 4 | `out/stage4_textured.png` | 픽셀 질감 (나무, 지붕, 유리, 물 디더링, 차선, 선로) |
| 5 | `out/stage5_final.png` | 랜드마크 보정 (N서울타워, 서울역, 덕수궁, 서울시청, DDP) |

## 구조
- `tycoon/config.py` – bbox, 스케일, 시점(`VIEW_AZIMUTH=135` = 북서쪽 카메라), 34색 팔레트
- `tycoon/fetch.py` – Overpass(3개 서버 순차 시도) + AWS Terrarium DEM, `data/` 캐시
- `tycoon/overture.py` – Overpass에 접속할 수 없을 때의 대체 소스(AWS S3의 Overture Maps, OSM 기반)
- `tycoon/osm.py` – 원본 → (태그, EPSG:5179 도형)
- `tycoon/view.py` – EPSG:5179 → 회전·2:1 압축 평행 투영
- `tycoon/ground.py` – 지면 분류 래스터 + 픽셀 질감
- `tycoon/terrain.py` – DEM 샘플링, 음영, 높이 변위(먼 행부터 그리는 painter's algorithm)
- `tycoon/buildings.py` – 높이 추정, 스타일, extrude, 지형-건물 깊이 합성
- `tycoon/landmarks.py` – 랜드마크 수동 보정 (좌표로 OSM footprint 매칭)

안티앨리어싱은 쓰지 않고, 마지막에 모든 픽셀을 팔레트 최근접색으로 양자화해 팔레트 PNG로 저장합니다.

## 버스 노선 게임 시제품 (`game/`)

```
python -m tycoon.render --stage 5 --export   # game/data/*.json + game/tiles/ 다시 내보내기 (이미 들어 있음)
cd game && python -m http.server 8000        # http://localhost:8000
node tools/balance.js                        # 헤드리스 밸런스 시뮬레이션
```
- `game/index.html` – 캔버스 UI(터치), `game/sim.js` – 게임 규칙·숫자(`C` 상수)
- `game/data/projection.json` – 위경도→화면 변환(2차식 + 지형 높이 격자). 렌더러 객체에서 직접 내보내고 자체검증 오차를 함께 기록
- `game/data/roads.json` – 차도 그래프, `game/data/demand.json` – 100m 격자 수요점
- 주소 뒤에 `?debug` 를 붙이면 도로 그래프·수요점을 배경 위에 겹쳐 그립니다
- 폰: PC와 같은 Wi-Fi에서 `http://<PC의 IP>:8000`

## 도시 추가 (경주, 세종, 동탄, 검단, 송도)

`TYCOON_CITY=gyeongju python -m tycoon.render --stage 5 --export` 로 경주 지도를 렌더링하고
`game/cities/gyeongju/` 에 게임 데이터를 내보냅니다. 도시 범위는 `tycoon/config.py` 의 `CITIES`,
거점 목록은 `tycoon/export.py` 의 `HUBS_BY_CITY`, 게임 쪽 단계 설정(목표, 열리는 기능)은
`game/index.html` 의 `CITIES` 에 있습니다. 경주 밸런스 시뮬레이션은 `node tools/balance_gyeongju.js`.
주소에 `?unlock` 을 붙이면 잠긴 도시를 바로 열 수 있습니다.

세종(`TYCOON_CITY=sejong`)은 범위가 넓어 `CITY_SCALE` 로 0.8 px/m 로 그립니다. 게임에서는 2단계이며
(경주 → 세종 → 동탄 → 검단 → 송도 → 서울 중구) 버스 속도·시작 자금을 `CITIES.sejong` 의 `tune`, `money` 로 따로 줍니다.
밸런스 시뮬레이션은 `node tools/balance_sejong.js`.

동탄(`TYCOON_CITY=dongtan`)도 0.8 px/m 이며 3단계입니다. 광역버스와 관문 5곳이 여기서 열립니다.
밸런스 시뮬레이션은 `node tools/balance_dongtan.js`.

검단(`geomdan`)은 4단계로, 수요가 매일 늘어나는 규칙(`sim.js` 의 `GROW`)을 씁니다. 송도(`songdo`)는 5단계로,
같은 `GROW` 를 고정 배율(0.7)로 써서 수요를 낮추고 임금·예산·요금 조절이 열립니다.
밸런스 시뮬레이션은 `node tools/balance_geomdan.js`, `node tools/balance_songdo.js`.

## 건물 도색과 자동차

아파트는 단지(260 m 격자)마다 한 가지 도색(`tycoon/buildings.py` 의 `APT_SCHEMES`: 아이보리, 살구, 민트, 크림+남색,
흰색+와인/청록/주황, 회색, 웜톤)을 쓰고 측벽 띠·상하단 띠·동 번호 점을 그립니다. 상가에는 간판 띠, 옥상에는
녹색 방수 페인트와 물탱크가 들어갑니다. 팔레트는 44색입니다.
게임의 자동차는 장식입니다(`game/index.html` 의 `CAR`): 화면에 보이는 도로에 최대 180대, 버스 속도에 영향 없음.

## 그림자, 땅, 도로 표시

건물 그림자(`buildings.shadow_mask`), 건물 주변 포장·아파트 단지 잔디(`buildings.grounds`), 빈 땅의 풀밭 얼룩,
인도·가로수·노란 중앙선·차선·횡단보도(`ground.py`), 건물 윤곽선과 옥상 설비를 그립니다. 팔레트는 45색입니다.

## 미니 지도 (용도 지도)

`--export` 때 도시마다 `data/minimap.png`(가로 720px)를 함께 만든다. 건물을 주거·상업·업무·교육·공공·산업·기타로 나눠 색칠한 축소 지도다.
게임에서는 오른쪽 위 썸네일로 보이고, 탭하면 범례와 함께 커지며, 큰 지도를 탭하면 그곳으로 이동한다.
분류는 `tycoon/buildings.py`의 `category()`가 하며, 태그가 없는 건물은 주변 토지 이용·건물 형태·높이로 추정한다.

## 순환 노선 · 날씨 · 축제

- 노선을 만들 때 첫 정류장을 다시 탭하면 한 방향으로 도는 순환 노선이 된다. 같은 도로를 지나는 노선은 나란히 벌려 그린다.
- 날씨(맑음·흐림·비·눈·폭염)는 날마다 바뀌며 승객 수요, 버스 속도, 승객 인내심에 영향을 준다. 숫자는 `game/sim.js`의 `WEATHER`.
- 3일마다 거점 한 곳에서 축제가 열려 그날 그 거점의 수요가 4배가 된다(`FEST_EVERY`, `FEST_BOOST`). 전날 공문으로 예고된다.
- `EVENTS: false`로 두면 날씨와 축제가 꺼진다. 모든 도시는 처음부터 열려 있고 `?lock`을 붙이면 단계 순서대로 잠긴다.
- 밤낮: 게임 시각(05~24시)에 따라 새벽·노을·밤으로 화면이 바뀌고, 밤에는 건물 창에 불이 켜진다. 규칙에는 영향이 없다(`game/index.html`의 `nightOf`, `drawNight`).
- 하루 길이는 실제 4분(`DAY_SEC: 240`)이다. 초당 승객 발생률(`KC`, `KH`)을 절반으로 낮춰 하루 수요 총량은 2분일 때와 같다.
- 밤에는 큰길 가로등, 자동차 전조등·후미등이 켜지고, 창문 불빛은 건물 벽 쪽에만 찍는다.
- 사람: 인도를 걷는 보행자, 정류장 옆에 줄 선 승객, 버스에 타고 내리는 모습을 그린다(장식, 규칙 영향 없음).
- `occlusion.png`의 B 채널은 건물 벽 픽셀 표시다. 밤 창문 불빛은 벽에만 찍는다.
- 작은 건물(600㎡ 이하, 사각형에 가까운 것)은 화면에서 계단이 고르게 찍히는 방향(수평·수직·2:1)으로 최대 22.5° 돌려 반듯한 사각형으로 그린다(`tycoon/buildings.py`의 `regularise`, `TYCOON_REGULAR=0`으로 끔).
- 실험용: `TYCOON_BBOX=lat0,lat1,lon0,lon1`, `TYCOON_SCALE=px/m`로 작은 구역만 다른 축척으로 그릴 수 있다.
- 저장·이어하기: 매일 결산 때와 화면을 떠날 때 도시별로 브라우저에 자동 저장한다(`sim.save()` / `sim.load()`). 시작 화면의 "이어하기"로 불러오며, 버스는 종점에서 빈 차로 다시 출발하고 정류장 대기 승객은 비워진다. 클리어·파산하면 저장이 지워진다.
- 4분짜리 하루에 맞춘 밸런스: 기본 요금 2,000원(1,200~3,200), 간선 운영비 하루 28만(임금 14 + 연료 11 + 정비 3), 지선 23만, 광역 34만. 환승 승객은 두 번째 노선에 요금의 절반을 낸다(`XFER_FARE`). 목표는 경주 1,500 / 세종 1,700 / 동탄 2,100 / 검단 2,300 / 송도 2,500 / 서울 중구 2,700명.
- 날씨와 축제 순서는 판마다 무작위다(`?seed`를 붙이면 고정). 축제에는 이름이 붙는다(`FEST_NAMES`).
- 노선 수정: 수정 모드에서 노선의 정류장을 탭하면 빼고, 다른 정류장을 탭하면 노선이 가장 덜 길어지는 자리에 끼워 넣는다. 노선 패널에서 운행 방식(왕복 → 순환 → 양방향 순환)과 버스 종류를 바꿀 수 있다(`setRun`, `setLineType`).
- 환승은 두 번까지(`XFER2`). 두 번 갈아타는 구간은 직행 수요의 25%가 추가로 생긴다.
- `roads.json`의 간선에 도로 폭(m)이 붙는다. 정류장 줄은 그 폭을 써서 차도 밖에 선다. 일방통행은 받아 둔 지도 데이터에 없어 여전히 무시한다.
- 지도: 큰 직각 건물도 깔끔한 픽셀 방향으로 돌려 그리고(`align`), 높은 이웃 건물의 그림자가 낮은 건물 지붕에 진다. 이름으로 찾을 수 있는 랜드마크(경주 고분·첨성대, 세종 정부청사 옥상정원)는 `landmarks.generic`이 그린다.
- 주민 요청: 반나절쯤마다 "주거지 ↔ 이름 있는 거점" 연결 요청이 최대 2건 뜬다. 기한(2일) 안에 두 곳 300m 안에 정류장을 두고 버스가 다니는 노선(환승 포함)으로 이으면 30~90만의 보상을 받는다(`REQ_*`). 하루 승객이 목표의 25·50·75%를 처음 넘을 때 장려금 20·30·50만이 나온다(`MILES`).
- 트램(동탄·송도·서울 중구): 노선을 만들 때 궤도 건설비(km당 120만, 환불 없음)를 내고, 길어지게 수정하면 늘어난 만큼 더 낸다. 전차는 대당 250만, 정원 70명, 속도 110%, 하루 운영비 39만이며 비·눈에도 느려지지 않는다(`TYPES.tram`).
- 트램 궤도: 전차 노선 아래에 복선 궤도(노반·침목·레일)를 지도 위에 그리고, 폭 11m 이상 도로에서는 자동차가 궤도 바깥 차로로 비켜 달린다. 궤도와 트램 정류장은 폭 11m 이상 도로에만 놓을 수 있고(`sim.js`의 `TYPES.tram.minW`), 트램 노선을 그리는 동안 그 도로가 보라색으로 표시된다. 트램이 있는 도시는 하단 버튼이 "버스·전차"다.
- 광역버스 시외 운행: 왕복 광역 노선의 종점이 관문 정류장이면, 버스가 승객을 내린 뒤 관문 도로를 따라 지도 밖으로 나가 `AWAY_SEC`(6초) 동안 "시외 운행 중"이었다가 돌아와 통근객을 태운다(`sim.js`의 `outPath`, `b.out`).
- 고속도로: `roads.json` 간선의 8번째 값이 고속도로(motorway) 표시다. 고속도로에는 정류장·트램 궤도·보행자가 없고, 지선버스와 트램은 타지 않으며, 광역버스는 1.5배 빨리 달린다(`sim.js`의 `TYPES.*.hw`). 정류장 모드에서 빨간 점선으로 표시된다. 현재 동탄(약 67km)과 송도(약 14km)에만 있다.
