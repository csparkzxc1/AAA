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

## 도시 추가 (경주)

`TYCOON_CITY=gyeongju python -m tycoon.render --stage 5 --export` 로 경주 지도를 렌더링하고
`game/cities/gyeongju/` 에 게임 데이터를 내보냅니다. 도시 범위는 `tycoon/config.py` 의 `CITIES`,
거점 목록은 `tycoon/export.py` 의 `HUBS_BY_CITY`, 게임 쪽 단계 설정(목표, 열리는 기능)은
`game/index.html` 의 `CITIES` 에 있습니다. 경주 밸런스 시뮬레이션은 `node tools/balance_gyeongju.js`.
주소에 `?unlock` 을 붙이면 잠긴 도시를 바로 열 수 있습니다.
