// 3つの試作を、同じ物差し（腕の差、支配的な方針の有無、結果のばらつき）で比べる
import { runA, VARIANTS_A, POLICIES_A } from "./a-salvage-tide.ts";
import { runB, VARIANTS_B, POLICIES_B } from "./b-floodwork.ts";
import { randomDesign, mutate, winRate, show, type Design } from "./c-blockframe.ts";
import { rng, stats } from "./rng.ts";

const N = 300;
function table(
  name: string,
  policies: string[],
  variants: { name: string }[],
  run: (p: string, seed: number, v: any) => { score: number },
) {
  console.log(`\n## ${name}`);
  console.log(["方針", ...variants.map((v) => v.name)].join(" | "));
  const best: Record<string, string> = {};
  const means: Record<string, number[]> = {};
  for (const p of policies) {
    const row = [p];
    means[p] = [];
    for (const v of variants) {
      const xs = Array.from({ length: N }, (_, i) => run(p, 1000 + i, v).score);
      const st = stats(xs);
      means[p]!.push(st.mean);
      row.push(`${st.mean}±${st.sd}`);
    }
    console.log(row.join(" | "));
  }
  variants.forEach((v, i) => {
    best[v.name] = policies
      .slice()
      .sort((a, b) => means[b]![i]! - means[a]![i]!)
      .join(">");
  });
  console.log("順位:", JSON.stringify(best));
}

table("A 白潮と部位破壊", POLICIES_A, VARIANTS_A, runA);
table("B 治水", POLICIES_B, VARIANTS_B, runB);

console.log("\n## C 組み立て機体の自動戦闘");
const r = rng(7);
const pool: Design[] = Array.from({ length: 24 }, () => randomDesign(r));
const champions: Design[] = [];
for (let run = 0; run < 4; run++) {
  let best = randomDesign(r);
  for (let gen = 0; gen < 150; gen++) {
    const m = mutate(best, r);
    const score = (d: Design) => pool.reduce((a, e, i) => a + winRate(d, e, gen * 31 + i, 12), 0);
    if (score(m) >= score(best)) best = m;
  }
  champions.push(best);
  console.log(
    `進化${run}: ${show(best)} 対ランダム平均勝率 ${(pool.reduce((a, e, i) => a + winRate(best, e, 99 + i, 40), 0) / pool.length).toFixed(2)}`,
  );
}
console.log("進化同士の総当たり（行が列に勝つ率）");
for (const a of champions) console.log(champions.map((b) => winRate(a, b, 5, 60).toFixed(2)).join(" "));
