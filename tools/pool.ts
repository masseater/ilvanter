import { availableParallelism } from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

export async function pool<J, R>(url: string, jobs: J[], work: (job: J) => R): Promise<R[]> {
  if (!isMainThread) {
    const list = workerData as J[];
    parentPort!.on("message", (i: number) => parentPort!.postMessage({ i, r: work(list[i]!) }));
    return new Promise(() => {});
  }
  const out: R[] = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    Array.from(
      { length: Math.min(jobs.length, availableParallelism()) },
      () =>
        new Promise<void>((done, fail) => {
          const w = new Worker(new URL(url), { workerData: jobs, argv: process.argv.slice(2) });
          const give = () => {
            if (next >= jobs.length) return void w.terminate().then(() => done(), fail);
            w.postMessage(next++);
          };
          w.on("message", (m: { i: number; r: R }) => {
            out[m.i] = m.r;
            give();
          });
          w.on("error", fail);
          give();
        }),
    ),
  );
  return out;
}
