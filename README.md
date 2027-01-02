# DK MINECRAFT 3D (v2.0)

> **3줄 핵심 요약**
> - **통합 완전판 v2.0 구축**: 3개 차원(오버월드·네더·엔드), 14종 바이옴(산호초 바다·설원 빙하·사막 피라미드·벚꽃 숲·영혼 모래 골짜기 포함), 21종 몹 및 보스, 4대 플레이 모드, 4단계 난이도, 28종 성취도, 7장 24미션, 동적 날씨, 건축 도구를 단일 웹 게임으로 집대성했다.
> - **바이옴 무수정 확장**: `dk_minecraft_unified/src/biomes/**/*.biome.ts` 자동 발견 구조를 유지해 코어 수정 없이 파일 1개 추가만으로 신규 바이옴을 등록한다.
> - **오프라인 및 온라인 즉시 실행**: 단독 오프라인 파일(`dk_minecraft_unified/dist/index.html`)과 GitHub Pages 라이브 주소로 별도 설치 없이 실행한다.

---

## 바로 실행

- **온라인 라이브 실행 (통합 완전판 v2.0)**: `https://snowd-zk.github.io/dk-minecraft-3d/`
- **온라인 시리즈 통합 런처 (통합 완전판 + 기존 8대 테마)**: `https://snowd-zk.github.io/dk-minecraft-3d/launcher.html`
- **로컬 오프라인 실행**: `dk_minecraft_unified/dist/index.html` 또는 `index.html` 브라우저 열기

---

## v2.0 주요 구성

- **4대 플레이 모드**: 생존 모드(`survival`), 바다 탐험(`ocean`), 건축 모드(`builder`), 보스 도전(`boss_rush`)
- **4단계 난이도**: 평화로움(`peaceful`), 쉬움(`easy`), 보통(`normal`), 어려움(`hard`, 피해 1.45배 및 처치 XP 1.5배)
- **14종 바이옴**: 오버월드 8종(하늘 초원, 참나무와 자작나무 숲, 산악 동굴, 마을과 농경지, 산호초 바다, 설원 빙하 봉우리, 사막 피라미드 오아시스, 벚꽃 숲), 네더 4종(네더 황무지, 진홍빛 숲, 불씨 지대, 영혼 모래 골짜기), 엔드 2종(엔드 본섬, 엔드 외곽 제도)
- **신규 기믹 및 아이템**: 수중 산소 및 거북 투구, 보트 항해, 삼지창 투척 및 급류 돌진, 물약 4종, 스펀지 흡수, 건축 지팡이(3×3 브러시, 설계도 4종, `Z` 되돌리기), 동적 날씨(맑음, 비, 눈 및 뇌우), 가스트 화염구 검 반사
- **성취도 및 가이드**: 28종 성취도(6단계 칭호), 7장 24미션, 5탭 통합 가이드(`G`), 저장 월드 일괄 선택 삭제

---

## 개발 및 검증 명령

```bash
cd dk_minecraft_unified
npm ci
npm run dev        # 개발 서버 실행 (http://127.0.0.1:5178)
npm run typecheck  # TypeScript strict 검사
npm test           # Vitest 전체 단위·통합 테스트 (333개)
npm run build      # 단독 실행 dist/index.html 프로덕션 빌드
```

---

## 신규 바이옴 추가

1. `dk_minecraft_unified/src/biomes/_template.biome.ts.example`을 `dk_minecraft_unified/src/biomes/<차원>/<바이옴_ID>.biome.ts`로 복사한다.
2. 기후, 분위기, 지형, 커스텀 블록, 타일, 아이템, 구조물 및 몹 스폰 규칙을 정의한다.
3. `npm run build` 실행 시 지형 생성, 미니맵 및 바이옴 워프(`B`) 목록에 자동 반영한다. 상세 규격은 `dk_minecraft_unified/BIOME_AUTHORING_GUIDE.md`를 참조한다.
