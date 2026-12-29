import fs from 'node:fs';

// 주제 파일을 읽고 랜덤하게 뽑아서 리턴하는 도우미 함수
export function getTheme() {
  const themes = fs.readFileSync(new URL('./themes.txt', import.meta.url),'utf8')
      .split('\n')
      .map((line: string) => line.trim())
      .filter(Boolean);
  return themes[Math.floor(Math.random() * themes.length)];
}
