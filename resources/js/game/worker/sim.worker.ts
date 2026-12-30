import { Runner } from './runner';
import type { Request } from './runner';

const runner = new Runner(
    () => performance.now(),
    (reply) => postMessage(reply),
);
let timer: ReturnType<typeof setTimeout> | undefined;

function work(): void {
    const wait = runner.run();
    timer = wait === null ? undefined : setTimeout(work, wait);
}

addEventListener('message', ({ data }: MessageEvent<Request>) => {
    clearTimeout(timer);
    runner.receive(data);
    timer = setTimeout(work, 0);
});
