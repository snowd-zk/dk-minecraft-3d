# 바이옴 제작 가이드

기존 차원에 바이옴을 추가하려면 `src/biomes/<차원>/<id>.biome.ts` 파일 1개를 만든다.
Vite가 파일을 수집하고 `BiomeRegistry.autoDiscover`가 기본 내보내기를 등록한다.

기본 바이옴은 14종이다. 오버월드에 8종, 네더에 4종, 엔드에 2종이 있다.

## 1. 15번째 바이옴으로 복숭아꽃 숲을 추가한다

- 프로젝트 루트에서 다음 명령을 실행한다. 같은 이름의 파일이 있으면 보존한다.

```sh
cp -n src/biomes/_template.biome.ts.example src/biomes/overworld/peach_grove.biome.ts
```

- 예제는 그대로 사용한다. 다른 바이옴을 만들 때는 파일명과 `id`를 함께 바꾼다.
- 폴더명과 `dimension`을 일치시킨다. 차원은 `overworld`, `nether`, `end` 중에서 선택한다.
- `name`, `englishName`, `description`, `previewColor`를 작성한다.
- `export default biome`을 유지한다. `.example` 파일은 자동 수집 대상에서 제외한다.
- 파일 추가 후 개발 화면을 다시 불러온다. 배포본에는 다시 빌드한 파일을 사용한다.
- 새 월드에서 `findBiomeCoordinates('peach_grove')`로 목적지를 찾는다.
- 목적지 근처에서 복숭아나무, 꽃잎 타일, 양의 스폰 규칙을 확인한다.

기존 초기화 코드가 `registerDefaultDimensions(dimensions)`와
`biomes.autoDiscover(blocks, items, atlas)`를 호출해야 한다.
블록, 아이템, 타일을 등록하려면 세 인수를 모두 전달한다.
새 파일마다 초기화 코드를 추가할 필요는 없다.

## 2. 기후를 선택한다

각 축의 기준 범위는 −1부터 1까지다. 아래 표는 기본 플러그인의 입력값이다.
가중치를 생략하면 코어가 1을 사용한다.

| 차원 | 바이옴 ID | 온도 | 습도 | 대륙성 | 가중치 |
| --- | --- | ---: | ---: | ---: | ---: |
| 오버월드 | plains_sky | 0.12 | 0.08 | −0.35 | 1.15 |
| 오버월드 | oak_birch_forest | −0.30 | 0.68 | 0.08 | 1 |
| 오버월드 | mountain_cavern | −0.46 | −0.28 | 0.70 | 1 |
| 오버월드 | village_farmland | 0.62 | 0.23 | 0.36 | 0.80 |
| 오버월드 | warm_coral_ocean | 0.65 | 0.85 | −0.75 | 1.35 |
| 오버월드 | frozen_peaks | −0.85 | 0.25 | 0.60 | 1.20 |
| 오버월드 | desert_pyramid | 0.90 | −0.85 | 0.15 | 1.20 |
| 오버월드 | cherry_grove | 0.25 | 0.55 | 0.40 | 1.15 |
| 네더 | crimson_forest | 0.25 | 0.64 | −0.24 | 1 |
| 네더 | nether_wastes | −0.36 | 0.12 | −0.38 | 1 |
| 네더 | emberland_depths | 0.58 | −0.52 | 0.40 | 0.95 |
| 네더 | soul_sand_valley | −0.45 | −0.55 | 0.35 | 1.20 |
| 엔드 | end_central_island | 0 | 0 | 0 | 1 |
| 엔드 | end_outer_islands | −0.24 | −0.62 | 0.35 | 1 |

- `temperature`는 온도, `humidity`는 습도, `continentalness`는 대륙성을 나타낸다.
- 코어는 같은 차원에서 각 축의 차이를 제곱해 더한다. `weirdness`를 지정하면 네 번째 축도 사용한다. 벚꽃 숲의 `weirdness`는 0.55다.
- 코어는 합계를 `weight`로 나눈다. 점수가 가장 낮은 바이옴을 선택한다.
- 같은 기후와 가중치를 중복 지정하면 먼저 등록한 바이옴이 우선한다.
- `atmosphere`에 하늘색, 안개 범위, 광원과 입자 효과를 지정한다. 색상은 6자리 16진수로 입력한다.
- 엔드는 원점에서 반경 160블록까지 본섬 플러그인을 선택한다.
- 본섬의 `landmarkCoord`는 `{ x: 0, y: 65, z: 0 }`으로 유지한다.
- 본섬 플러그인은 반경 52블록을 넘으면 `null`을 반환한다. 이 구간은 공허다.

## 3. 지형과 구조물을 만든다

- `surface`에 `topBlock`, `subBlock`, `stoneBlock`을 지정한다. 블록 키는 소문자로 쓴다.
- `baseHeight`와 `heightAmplitude`로 기본 높이와 고저차를 정한다.
- `frequency`로 지형의 변화 간격을 조정한다. `caveDensity`는 0부터 1까지 지정한다.
- `fluidBlock`과 `fluidLevel`로 물이나 용암의 수면을 정한다. 네더의 기준 천장 높이는 112다.
- `ores`의 각 항목에 `blockKey`, `minY`, `maxY`, `veinsPerChunk`, `veinSize`를 입력한다.
- 광맥은 기본적으로 `stoneBlock`을 대체한다. 다른 암석은 `replaceBlockKey`로 지정한다.
- 직접 높이를 계산하려면 `computeHeight(x, z, noise2D, seed)`를 구현한다.
- 이 함수가 기본 높이 계산을 대체한다. 유한한 높이나 공허를 뜻하는 `null`을 반환한다.
- 청크 크기는 16×16블록이다. 높이 범위는 0~127이다.
- 코어는 청크 중앙의 바이옴에만 `populateChunk(ctx)`를 호출한다.
- `ctx.chunkX * 16`과 `ctx.chunkZ * 16`으로 월드 시작 좌표를 계산한다.
- `ctx.getSurfaceY(x, z)`가 −1이면 해당 열에는 지면이 없다.
- `ctx.getSurfaceY`는 장식 전 지면의 높이를 반환한다. 지면을 조정하면 새 높이를 따로 보관한다.
- `ctx.placeTree(x, y + 1, z, kind)`에 지면 높이 `y`를 사용한다.
- 가문비나무는 `spruce`, 벚나무는 `cherry`, 야자수는 `palm`을 사용한다.
- 야자수는 참나무 원목과 잎으로 휘어진 줄기와 잎을 만든다.
- `ctx.rng()`, `ctx.noise2D()`, `ctx.noise3D()`만 사용해 지형과 구조물의 변화를 정한다.
- 블록은 `ctx.setBlock` 또는 `ctx.fillBox`로 기록한다. 두 함수는 월드 좌표를 받는다.
- 코어는 기본 설정에서 바로 이웃한 청크까지 기록을 재생한다.
- 더 큰 구조물은 엔드 기둥처럼 각 부분의 중심이 속한 청크에서 따로 생성한다.
- 같은 구조물의 마커는 한 청크에서 한 번만 추가한다. 코어가 마커 ID와 차원을 정한다.

## 4. 워프와 고정 구조물을 연결한다

- 자연 지형을 찾을 때는 `landmarkCoord`를 생략한다.
- 코어는 출발점에서 24블록 간격으로 최대 96겹까지 탐색한다. 실패하면 `null`을 반환한다.
- 고정 워프에는 `landmarkCoord`를 지정한다. 코어는 이 좌표를 바로 반환한다.
- 고정 좌표에서도 기후가 바이옴을 선택한다. 시드에 따라 현지 바이옴이 달라질 수 있다.
- 템플릿의 `if (decorateFixed(ctx)) return`을 유지한다. 이 함수가 시작 지점과 고정 구조물을 먼저 배치한다.
- 새 고정 구조물이 필요하면 같은 파일에서 `fixedFeature(ctx: StructureContext): boolean`을 이름으로 내보낸다.
- 함수에서 차원과 청크 좌표를 먼저 확인한다. 해당 위치를 전용으로 사용할 때만 `true`를 반환한다.
- 워프 지점에는 발판을 만든다. 발판 위 두 칸은 비운다.
- 실행 중 `register()`로 플러그인을 추가하면 이후 기후 선택에 반영한다. 이미 생성한 청크는 그대로 유지한다.

### 고정 탐험 지점

좌표는 플레이어의 발 위치다. 물속 구조물을 확인할 때는 부두를 중심으로 주변 1청크까지 불러온다.

| 바이옴 | 워프 좌표 (x, y, z) | 확인할 지형과 구조물 |
| --- | --- | --- |
| [산호초 바다](src/biomes/overworld/warm_coral_ocean.biome.ts) | (−120, 44, −120) | 모래섬에서 부두로 이동한다. 북쪽의 해저 신전과 동쪽의 침몰선을 확인한다. |
| [설원 빙하 봉우리](src/biomes/overworld/frozen_peaks.biome.ts) | (−152, 69, 127) | 얼음 호수와 이글루 안의 침대, 화로, 작업대를 확인한다. |
| [사막 피라미드 오아시스](src/biomes/overworld/desert_pyramid.biome.ts) | (184, 54, −129) | 야자수 연못과 쌍둥이 탑 사이의 보물실 입구를 확인한다. |
| [벚꽃 숲](src/biomes/overworld/cherry_grove.biome.ts) | (184, 57, 111) | 벌집과 꽃잎을 찾는다. 정자의 종을 확인한다. |
| [영혼 모래 골짜기](src/biomes/nether/soul_sand_valley.biome.ts) | (112, 46, −96) | 뼈 아치와 영혼 불꽃, 흑암 기둥, 용암 호수를 확인한다. |

- 산호초 바다는 5×5청크에 걸쳐 만을 만든다. 수면 높이는 42다. 신전과 침몰선의 바닥 높이는 28이다.
- 나머지 네 곳은 [landscape.ts](src/biomes/landscape.ts)의 `clearing`으로 중앙 청크에 구조물을 만든다.
- 주변 8개 청크에서는 지면을 원래 지형에 연결한다. 새 고정 지점을 정할 때는 기존 영역과 겹치지 않게 한다.
- 고정 지점의 구조물은 시드와 관계없이 생성한다. 하늘색과 일반 몹 출현 규칙은 현지 기후를 따른다.

## 5. 타일, 블록, 아이템을 등록한다

| 필드 | 작성 규칙 |
| --- | --- |
| `customTiles` | 고유한 `key`, `baseColor`, `paint(ctx, size, rng)`를 지정한다. 16×16 픽셀에 그린다. |
| `customBlocks` | `key`, `name`, `material`, `shape`, `solid`, `opaque`, `hardness`, `lightEmission`, `mapColor`, `faces`를 지정한다. |
| `faces` | `top`, `bottom`, `side`에 타일 키를 연결한다. 앞면이 다르면 `front`도 지정한다. |
| `customItems` | `id`, `name`, `category`, `maxStack`을 입력한다. 아이콘은 `iconTile` 또는 `iconColor`로 지정한다. |

- 등록 순서는 타일, 블록과 설치용 아이템, 추가 아이템 순이다.
- 블록 레지스트리가 200부터 숫자 ID를 배정한다. 코드에서는 블록 키를 사용한다.
- 기존 키를 재사용하면 블록 정의가 유지되거나 타일과 아이템 정의가 바뀔 수 있다.
- 새 키에는 바이옴별 접두사를 붙인다. `dropItem`에 채굴 보상 아이템의 ID를 지정한다.
- 불씨 지대의 등불은 `ember_shard`를 드롭한다. 별 씨앗은 기존 `star_seed` 아이템을 사용한다.
- 자동 등록 순서가 달라지면 숫자 ID도 달라질 수 있다. 기존 저장 데이터는 복사본으로 검증한다.

### 추가 블록 25종과 타일 29종

[pixelTiles.ts](src/biomes/pixelTiles.ts)의 `tile`로 픽셀을 그린다. 투명한 부분을 남기려면 마지막 인수에 `true`를 전달한다.
`timber`는 원목 옆면, 나이테, 판자 타일을 만든다.

| 바이옴 | 블록 키 | 채굴 및 접촉 효과 |
| --- | --- | --- |
| 산호초 바다 | `coral_pink`, `coral_blue`, `coral_yellow`, `kelp_block`, `sea_lantern`, `prismarine`, `prismarine_bricks`, `sponge` | 다시마는 `kelp`를 준다. 바다 랜턴의 밝기는 15다. |
| 설원 빙하 봉우리 | `snow_block`, `ice_block`, `packed_ice`, `spruce_log`, `spruce_leaves`, `spruce_planks` | 눈 블록은 눈덩이 4개를 준다. |
| 사막 피라미드 오아시스 | `sandstone`, `chiseled_sandstone`, `cactus_block` | 선인장의 접촉 피해는 초당 2다. |
| 벚꽃 숲 | `cherry_log`, `cherry_leaves`, `cherry_planks`, `pink_petals`, `beehive_block` | 벌집은 `honeycomb`을 준다. |
| 영혼 모래 골짜기 | `soul_soil`, `bone_block`, `soul_fire_block` | 뼈 블록은 뼈 3개를 준다. 영혼 불꽃의 밝기는 12다. 접촉 피해는 초당 2다. |

## 6. 몹과 마커를 지정한다

- `spawns`에서 `mobType`에 등록한 몹 ID를 입력한다. 예제는 `sheep`을 사용한다.
- `weight`는 양수로 정한다. 무리 크기는 `1 ≤ minPack ≤ maxPack ≤ maxPerArea`로 지정한다.
- `timeOfDay`에는 `day` 또는 `night`를 지정한다. 생략하면 시간 제한을 두지 않는다.
- `minDifficulty`에는 `peaceful`, `easy`, `normal`, `hard` 중 하나를 사용한다.
- 한 파일에서 기존 몹의 출현 규칙과 위치를 지정할 수 있다.
- 새 몹의 행동과 모델은 `MobRegistry.register`로 별도 등록한다.
- 몹 정의에는 `type`, `name`, `hostile`, `spawnInPeaceful`, `create(pos, dimension, data)`가 필요하다.
- 현재 `BiomeDefinition`에는 새 몹 생성 함수를 자동 등록하는 필드가 없다.

| 마커 | 용도 및 데이터 |
| --- | --- |
| `sky_ring`, `portal_ruin` | 비행 링의 순번과 반경을 기록한다. 차원문 폐허의 점화 위치를 표시한다. |
| `village_center`, `villager_spawn` | 종의 위치를 표시한다. 주민의 `data.profession`은 farmer, shepherd, carpenter, weaponsmith 중 하나다. |
| `bastion`, `mob_pack` | 보루 중심을 표시한다. 경비 무리는 `data.mobType`과 `data.count`로 지정한다. |
| `star_seed` | 별 씨앗의 위치를 표시한다. 수집 기록은 마커 ID를 사용한다. |
| `dragon_fountain`, `end_crystal`, `end_gateway` | 분수대, 기둥 정상의 수정, 외곽 제도 입구를 표시한다. |
| `shipwreck`, `ocean_monument` | 침몰선의 상자와 해저 신전의 황금 블록 위치를 표시한다. |
| `igloo`, `pyramid`, `cherry_shrine` | 이글루의 양탄자, 피라미드의 압력판, 정자의 종 위치를 표시한다. |
| `soul_fossil` | 화석 아치 아래의 통로를 표시한다. |

- 일반 지표 스폰은 물속을 건너뛴다. 수중 몹은 `spawns`와 `mob_pack`에 모두 지정한다.
- 부두 옆에는 `tropical_fish` 6마리와 `squid` 2마리를 지정한다. 신전 입구에는 `guardian` 3마리를 지정한다.
- 설원에서는 `polar_bear`와 `snow_golem`을 지정한다. 밤에는 `skeleton`과 `zombie`도 출현한다.
- 사막에서는 밤에 `zombie`, `skeleton`, `creeper`가 출현한다.
- 벚꽃 숲에서는 `bee`, `sheep`, `pig`를 지정한다.
- 영혼 모래 골짜기에서는 `ghast`, `skeleton`, `enderman`을 지정한다.
- 일반 야간 몬스터는 오버월드에서만 생성한다. 네더 화석에는 `mob_pack`으로 스켈레톤 2마리를 지정한다.

새 마커는 `ctx.addMarker({ type, x, y, z, data })`로 추가한다.
`world.getMarkers(type)`으로 불러온 청크의 마커를 조회한다.
새 마커에 상호작용이 필요하면 해당 시스템에 처리 함수를 연결한다.

## 7. 결과를 검증한다

```sh
npm run typecheck && npx vitest run tests/core.test.ts tests/biomes.test.ts
```

- 타입 오류와 실패한 테스트가 각각 0건인지 확인한다.
- 기본 14종과 추가 파일의 경로, 차원, ID가 일치하는지 확인한다.
- 테스트는 15번째 가상 바이옴 `peach_grove_test`도 메모리에 등록한다. 이 ID는 실제 파일에 사용하지 않는다.
- 시드 1, 42, 2026에서 고정 지점의 발판과 머리 위 공간을 확인한다.
- 고정 영역 밖에서는 각 바이옴만 등록한 월드에서 지형과 구조물을 확인한다.
- 지형이 보이지 않으면 기후 중복 여부와 `computeHeight`의 반환값을 확인한다.
- 블록이 보이지 않으면 `resolveId`의 반환값을 확인한다. 등록하지 않은 키는 공기 블록 ID인 0을 반환한다.
- 구조물이 끊기면 생성 기준 청크와 재생 범위를 확인한다.
- 계약은 [contracts.ts](src/core/contracts.ts)에서 확인한다.
- 등록 예제는 [불씨 지대](src/biomes/nether/emberland_depths.biome.ts)에서 확인한다.
- 검증 예제는 [바이옴 테스트](tests/biomes.test.ts)에서 확인한다.

## 8. 후렴초 연쇄 수확을 연결한다

- 외곽 제도 플러그인은 후렴초와 후렴화를 서로 붙여 생성한다.
- `autoDiscover`는 지형을 등록한다. 블록 파괴 이벤트는 게임 초기화 코드에서 연결한다.
- 월드와 이벤트 버스를 만든 뒤 다음 함수를 한 번 호출한다.

```ts
import { registerChorusHarvest } from './biomes/end/end_outer_islands.biome';

const stopHarvest = registerChorusHarvest(bus, world, () => player.gameMode);
```

- 함수를 연결하면 줄기를 끊을 때 엔드 돌과 분리된 부분만 제거한다.
- 생존 모드에서 후렴과와 후렴화를 떨어뜨린다. 월드를 종료할 때 `stopHarvest()`를 호출한다.
