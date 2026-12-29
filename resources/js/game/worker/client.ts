import type { Reply, Request } from './runner';

export interface Sim {
    send: (request: Request) => void;
    stop: () => void;
}

/** Starts the engine in its own thread. Call it in the browser only. */
export function openSim(onReply: (reply: Reply) => void): Sim {
    let worker: Worker;

    try {
        worker = startWorker();
    } catch (error) {
        // The caller does not have its Sim yet, so the bad news must wait.
        queueMicrotask(() =>
            onReply({ type: 'failed', message: String(error) }),
        );

        return { send: () => {}, stop: () => {} };
    }

    worker.onmessage = ({ data }: MessageEvent<Reply>) => onReply(data);
    // Both a worker that cannot start and an error inside it end up here.
    worker.onerror = ({ message }) => onReply({ type: 'failed', message });

    return {
        send: (request) => worker.postMessage(request),
        stop: () => {
            // A reply may already be on its way to a page that is gone.
            worker.onmessage = null;
            worker.onerror = null;
            worker.terminate();
        },
    };
}

function startWorker(): Worker {
    if (import.meta.env.DEV) {
        // The development server has another address than the page. Browsers
        // refuse a worker from there, but let a local script import it.
        // `here` keeps the build from copying the source file as an asset.
        const here = import.meta.url;
        const { href } = new URL('./sim.worker.ts', here);
        const script = new Blob([`import ${JSON.stringify(href)};`], {
            type: 'text/javascript',
        });

        return new Worker(URL.createObjectURL(script), { type: 'module' });
    }

    return new Worker(new URL('./sim.worker.ts', import.meta.url), {
        type: 'module',
    });
}
