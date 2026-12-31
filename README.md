# DK MINECRAFT 3D

> **3줄 핵심 요약**
> - **통합 완전판 구축**: 기존 8대 단일 테마를 하나의 3차원(오버월드·네더·엔드), 9종 바이옴, 14종 몹·보스, 조합·제련·농사·레드스톤·차원문 기반 플레이어블 마인크래프트 게임으로 집대성했다.
> - **바이옴 무수정 확장**: `dk_minecraft_unified/src/biomes/**/*.biome.ts` 자동 발견 구조를 적용해 코어 수정 없이 파일 1개 추가만으로 신규 바이옴을 확장한다.
> - **오프라인 즉시 실행**: `dk_minecraft_unified/dist/index.html` 단독 파일과 통합 런처 `index.html`을 별도 서버나 네트워크 없이 실행한다.

---

## 바로 실행

- **통합 완전판**: `dk_minecraft_unified/dist/index.html` 브라우저 열기
- **시리즈 통합 런처 (통합 완전판 + 기존 8대 테마)**: `index.html` 브라우저 열기

---

## 개발 및 검증 명령

```bash
cd dk_minecraft_unified
npm install
npm run dev        # 개발 서버 실행 (http://127.0.0.1:5178)
npm run typecheck  # TypeScript strict 검사
npm test           # Vitest 전체 단위·통합 테스트 (107개)
npm run build      # 단독 실행 dist/index.html 프로덕션 빌드
```

---

## 신규 바이옴 추가

1. `dk_minecraft_unified/src/biomes/_template.biome.ts.example`을 `dk_minecraft_unified/src/biomes/<차원>/<바이옴_ID>.biome.ts`로 복사한다.
2. 기후, 분위기, 지형, 커스텀 블록, 타일 및 아이템, 구조물 및 몹 스폰 규칙을 정의한다.
3. `npm run build` 실행 시 지형 생성, 미니맵 및 바이옴 워프(`B`) 목록에 자동 반영된다. 상세 규격은 `dk_minecraft_unified/BIOME_AUTHORING_GUIDE.md`를 참조한다.
