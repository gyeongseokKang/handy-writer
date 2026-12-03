/**
 * zip 안의 파일 이름을 겹치지 않게 만든다. 폴더가 달라도 이름이 같은 파일이 있으면
 * `사진.png`, `사진 (2).png`, `사진 (3).png`처럼 번호를 붙인다 (대소문자는 구분하지 않는다).
 */
export function uniqueZipNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const key = name.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count === 1) return name;
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    return `${stem} (${count})${ext}`;
  });
}
