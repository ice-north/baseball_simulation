// 長い計算を小さく区切って進める。区切りの間に、画面が描かれ、押したことが届く。
// 計算は `yield` を挟んだ関数（function*）で1つだけ書き、`drain`（一気に。検査とサーバー）と
// `runInSlices`（区切って。画面）のどちらでも同じ順に同じ計算をする（乱数の引き方も同じ）。

/** 一気に最後まで進めて、返り値を返す */
export function drain(steps) {
  let step;
  do step = steps.next(); while (!step.done);
  return step.value;
}

// setTimeout は、裏に回ったタブで1回1秒まで遅らされる。MessageChannel は遅らされない
const nextTurn = () => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(0);
});

const SLICE_MS = 24;

/** `yield` のたびに時間を見て、`SLICE_MS` を超えていたら画面に順番を譲る */
export async function runInSlices(steps) {
  let begin = performance.now();
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    if (performance.now() - begin < SLICE_MS) continue;
    await nextTurn();
    begin = performance.now();
  }
}
