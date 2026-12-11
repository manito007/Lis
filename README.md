# TOEIC Listening Trainer

빌드 과정이 없는 정적 웹앱입니다. 이 폴더 전체를 HTTPS 주소에 올리면 됩니다.

## 휴대폰에 설치하기

1. 폴더를 올립니다.
   - Netlify Drop(app.netlify.com/drop)에 폴더를 끌어다 놓기, 또는
   - GitHub 저장소에 올리고 Settings → Pages 켜기
2. 받은 https 주소를 휴대폰에서 엽니다.
3. iPhone: Safari → 공유 → "홈 화면에 추가"
   Android: Chrome → 메뉴(⋮) → "앱 설치" 또는 "홈 화면에 추가"

index.html 파일을 직접 더블클릭해도 PC에서 학습은 되지만, 설치와 오프라인 기능은 https 에서만 됩니다.

## 발음과 AI 음성

화면의 **미국 / 영국 / 호주 발음** 버튼으로 바꿉니다.

## 무료 AI 음성

기본 음성은 **온라인 AI 음성**입니다. Google 번역의 읽어주기 주소를 사용하므로 API 키와 결제가 필요 없습니다.

- 발음: 미국 translate.google.us, 영국 translate.google.co.uk, 호주 translate.google.com.au
- 인터넷이 필요합니다. 연결에 실패하면 기기 음성으로 자동 전환합니다.
- 공식으로 제공되는 API 가 아니라서 예고 없이 막히거나 제한될 수 있습니다. 개인 학습용으로만 쓰세요.

## 알아둘 점

- 기기 음성은 설치된 영어 음성을 사용하므로 기기마다 목소리가 다릅니다.
- iPhone 에서 소리가 안 나면 무음 모드와 음량을 확인하세요.
- 화면을 잠그거나 다른 앱으로 가면 브라우저가 음성을 멈출 수 있습니다.
- 학습 기록은 해당 기기의 브라우저에만 저장됩니다. Safari 에서 쓴 기록과 홈 화면 앱의 기록은 따로입니다.

## 파일

| 파일 | 내용 |
|---|---|
| data.js | 100개 학습 세트 (ID, Part, 순서, 영어, 해석) |
| speech.js | 음성 재생 |
| score.js | 받아쓰기 채점 |
| app.js | 화면과 학습 모드, 기록 저장 |
| sw.js, manifest.webmanifest | PWA (수정 후 배포할 때 sw.js 의 VERSION 올리기) |
