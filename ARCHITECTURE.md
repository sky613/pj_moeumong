# 모으몽 아키텍처

Expo Router가 `app/` 폴더 구조로 화면을 구성한다. `app/_layout.tsx`가 로컬 DB를 열고 기본 보상 규칙(`assets/data/reward_rules.json`)을 저장한 뒤 `SavingsStore`를 Context로 제공한다. Supabase 공개 설정이 있으면 Store 생성 뒤 클라이언트를 초기화한다. 로컬 화면은 Supabase를 기다리지 않는다.

`app/(tabs)/`는 홈, 기록, 꾸미기, 설정의 네 탭을 연다. 로컬 프로필이 없으면 탭 대신 온보딩을 표시한다. 화면 구현은 `src/features/*`에 있다.

`SavingsStore`(`src/app/store.ts`)는 변경 작업을 직렬화하고 저장된 데이터를 다시 조회해 `useSyncExternalStore`로 화면에 전달한다. 앱이 활성화되면 알림 권한과 데이터를 갱신하고, 활성 중에는 1분마다 날짜·시간대 변경을 확인한다.

`SavingsRepository`는 목표, 납입, 회차 및 outbox 변경을 같은 expo-sqlite 트랜잭션으로 저장한다. `AppDatabase`는 트랜잭션을 큐로 순서대로 실행하고, `PRAGMA user_version`으로 스키마 버전을 관리한다. UUID v7을 기록 ID 및 멱등 키로 발급하고, 소프트 삭제된 기록은 집계에서 제외한다. `CycleEngine`은 주기별 예정일, 월말 보정, 유예일, 회차 상태를 계산한다. 날짜 전용 값은 `YYYY-MM-DD` 문자열로 다루고 저장하며, 문자열 비교가 날짜 순서와 같다. 작업 시각은 UTC ISO 8601로 저장한다. 시간대 계산은 `Intl.DateTimeFormat`을 사용한다.

로컬 알림(`LocalAlerts`)은 expo-notifications로 프로필 시간대와 알림 설정에 따라 예약한다. 소리·진동 조합마다 Android 채널을 만든다. 매일·매주 반복 알림은 첫 알림 시각의 기기 현지 시각으로 반복 트리거를 등록한다. 앱 시작·재개, 목표·납입 변경, 앱 활성 중 날짜·시간대 변경에서 예약을 갱신하고, 기기 재부팅 뒤 복원은 expo-notifications가 처리한다.

outbox는 데이터 종류, 로컬 행 식별자와 작업을 보관한다. Phase 5에서 서버 식별자 매핑, 충돌 처리, outbox 전송 및 적용을 연결한다.
