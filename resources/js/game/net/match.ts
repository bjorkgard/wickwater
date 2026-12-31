import { http } from '@inertiajs/react';
import { configureEcho, echo } from '@laravel/echo-react';
import { command, report, turns } from '@/routes/match';
import type { Command } from '../sim/engine';
import type { MapSize } from '../sim/map';
import type { Turn } from '../worker/runner';
import { TurnFeed } from './turn-feed';
import type { Answer, HeardTurn } from './turn-feed';

/** Milliseconds before a request counts as failed. */
const TIMEOUT = 5000;

/** What the server tells a page about its match. */
export interface Match {
    id: number;
    seed: number;
    size: MapSize;
    /** The number of this player in the engine. */
    player: number;
    /** Where Reverb listens. */
    socket: {
        key: string | null;
        host: string;
        port: number;
        isSecure: boolean;
    };
}

export type Order = Pick<Command, 'type' | 'node' | 'steps' | 'kind'>;

export interface Seat {
    /** Orders reach the server in the order in which they were given. */
    send: (order: Order) => void;
    report: (tick: number, hash: number) => void;
    leave: () => void;
}

/** Connects a page to its match. Call it in the browser only. */
export function joinMatch(
    { id, socket }: Match,
    {
        onTurns,
        onWaiting,
        onSent,
    }: {
        onTurns: (turns: Turn[]) => void;
        /** Whether the next turn is late. */
        onWaiting: (isWaiting: boolean) => void;
        /** Whether the last order has reached the server. */
        onSent: (isSent: boolean) => void;
    },
): Seat {
    const feed = new TurnFeed(
        async (after) => {
            const { url } = turns(id, { query: { after } });

            return JSON.parse(await request('get', url)) as Answer;
        },
        onTurns,
        onWaiting,
    );
    let leaveChannel = () => {};

    // Without a socket the page still gets its turns by asking.
    if (socket.key) {
        configureEcho({
            broadcaster: 'reverb',
            key: socket.key,
            wsHost: socket.host,
            wsPort: socket.port,
            wssPort: socket.port,
            forceTLS: socket.isSecure,
        });
        const live = echo();
        const channel = `match.${id}`;
        live.private(channel).listen('TurnClosed', (turn: HeardTurn) =>
            feed.hear(turn),
        );
        const stopListening = live.connector.onConnectionChange((status) => {
            if (status === 'connected') {
                void feed.ask();
            }
        });
        leaveChannel = () => {
            stopListening();
            live.disconnect();
        };
    }

    feed.start();
    let sending = Promise.resolve();

    return {
        send: (order) => {
            sending = sending.then(() =>
                request('post', command(id).url, order).then(
                    () => onSent(true),
                    () => onSent(false),
                ),
            );
        },
        report: (tick, hash) => {
            // Only a proof run reads it, and that one fails without it.
            request('post', report(id).url, { tick, hash }).catch(() => {});
        },
        leave: () => {
            feed.stop();
            leaveChannel();
        },
    };
}

async function request(
    method: 'get' | 'post',
    url: string,
    data?: object,
): Promise<string> {
    const answer = await http.getClient().request({
        method,
        url,
        data,
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT),
    });

    return answer.data;
}
