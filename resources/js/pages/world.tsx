import { Head, usePage } from '@inertiajs/react';
import { TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import type { GameMap } from '@/game/sim/map';
import type { WorldView } from '@/game/render/world-view';
import { openSim } from '@/game/worker/client';
import type { Sim } from '@/game/worker/client';
import type { Snapshot, Speed } from '@/game/worker/runner';
import { cn } from '@/lib/utils';

const SIZES = [
    { name: 'medium', label: 'Medium', nodes: 128 },
    { name: 'large', label: 'Large', nodes: 192 },
    { name: 'huge', label: 'Huge', nodes: 256 },
] as const;

/** A map to look at, with every kind of ground. */
const GROUNDS = { name: 'grounds', label: 'Every ground', nodes: 128 } as const;

type Choice = (typeof SIZES)[number] | typeof GROUNDS;

const SPEEDS: { label: string; speed: Speed }[] = [
    { label: 'Pause', speed: 0 },
    { label: 'Normal speed', speed: 1 },
    { label: 'Top speed', speed: 'top' },
];

const SEED = 1;
/** Until players exist, the visitor is the first one. */
const PLAYER = 0;

type PictureState =
    | { is: 'opening'; progress?: string }
    | { is: 'open' }
    | { is: 'unsupported' }
    | { is: 'incomplete'; file: string }
    | { is: 'lost' };

export default function World() {
    const query = usePage().url.split('?')[1];
    const asked = new URLSearchParams(query);
    const world: Choice =
        asked.get('map') === GROUNDS.name
            ? GROUNDS
            : (SIZES.find((known) => known.name === asked.get('size')) ??
              SIZES[0]);

    return (
        <>
            <Head title="The valley" />
            {/* Nothing may carry over to another world. */}
            <Valley key={world.name} world={world} />
        </>
    );
}

function Valley({ world }: { world: Choice }) {
    const frameRef = useRef<HTMLDivElement>(null);
    const simRef = useRef<Sim>(null);
    const clicks = useRef(0);
    const [map, setMap] = useState<GameMap | null>(null);
    const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
    const [speed, setSpeed] = useState<Speed>(1);
    const [fingerprint, setFingerprint] = useState('');
    const [hasFailed, setHasFailed] = useState(false);
    const [picture, setPicture] = useState<WorldView | null>(null);
    const [pictureState, setPictureState] = useState<PictureState>({
        is: 'opening',
    });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const sim = openSim((reply) => {
            switch (reply.type) {
                case 'ready':
                    setMap(reply.map);
                    break;
                case 'snapshot':
                    setSnapshot(reply);
                    break;
                case 'hash':
                    setFingerprint(`${reply.hash} at tick ${reply.tick}`);
                    break;
                case 'failed':
                    sim.stop();
                    setHasFailed(true);
                    break;
            }
        });
        simRef.current = sim;
        sim.send({
            type: 'start',
            seed: SEED,
            size: world.nodes,
            map: world.name === GROUNDS.name ? GROUNDS.name : undefined,
        });

        return () => sim.stop();
    }, [world]);

    useEffect(() => {
        const frame = frameRef.current;

        if (!map || !frame || hasFailed) {
            return;
        }

        // A canvas serves one picture only, so each one gets its own.
        const canvas = document.createElement('canvas');
        canvas.className = 'absolute inset-0 size-full';
        frame.prepend(canvas);

        let isGone = false;
        let isLost = false;
        let opened: WorldView | null = null;

        const open = async () => {
            if (!canDraw()) {
                setPictureState({ is: 'unsupported' });

                return;
            }

            try {
                // three.js is large, and only this page needs it.
                const { createWorldView } =
                    await import('@/game/render/world-view');
                opened = await createWorldView(canvas, map, {
                    calm: matchMedia('(prefers-reduced-motion: reduce)')
                        .matches,
                    onProgress: (done, total) => {
                        if (!isGone) {
                            setPictureState({
                                is: 'opening',
                                progress: `${done} of ${total}`,
                            });
                        }
                    },
                    onLost: () => {
                        isLost = true;

                        if (!isGone) {
                            setPictureState({ is: 'lost' });
                        }
                    },
                    onPick: (node) =>
                        simRef.current?.send({
                            type: 'command',
                            command: {
                                player: PLAYER,
                                seq: clicks.current++,
                                type: 'mark',
                                node,
                            },
                        }),
                });

                if (isGone) {
                    opened.dispose();
                } else {
                    setPicture(opened);

                    if (!isLost) {
                        setPictureState({ is: 'open' });
                    }
                }
            } catch (error) {
                if (!isGone && !isLost) {
                    setPictureState({
                        is: 'incomplete',
                        file: error instanceof Error ? error.message : '',
                    });
                }
            }
        };

        void open();

        return () => {
            isGone = true;
            opened?.dispose();
            canvas.remove();
            setPicture(null);
        };
    }, [map, attempt, hasFailed]);

    useEffect(() => {
        if (picture && snapshot) {
            picture.setWind(snapshot.wind);
            picture.setMark(snapshot.marks[PLAYER]);
        }
    }, [picture, snapshot]);

    const changeSpeed = (next: Speed) => {
        simRef.current?.send({ type: 'speed', speed: next });
        setSpeed(next);
    };

    const tryAgain = () => {
        setPictureState({ is: 'opening' });
        setAttempt(attempt + 1);
    };

    const picked = snapshot?.marks[PLAYER] ?? -1;

    return (
        <main className="flex h-dvh flex-col bg-deepwater text-[18px] text-tallow">
            <h1 className="sr-only">The valley</h1>
            <div ref={frameRef} className="relative min-h-0 flex-1">
                {hasFailed ? (
                    <Notice isWarning>
                        The valley stopped. Reload to try again.
                    </Notice>
                ) : (
                    <PictureNotice state={pictureState} onRetry={tryAgain} />
                )}
            </div>
            <section
                aria-label="Test controls"
                className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-shallows bg-glaze px-4 py-3 text-[15px]"
            >
                <div
                    role="group"
                    aria-label="Speed"
                    className="flex flex-wrap gap-3"
                >
                    {SPEEDS.map((choice) => (
                        <QuietButton
                            key={choice.label}
                            aria-pressed={speed === choice.speed}
                            disabled={hasFailed}
                            onClick={() => changeSpeed(choice.speed)}
                        >
                            {choice.label}
                        </QuietButton>
                    ))}
                </div>
                <QuietButton
                    disabled={hasFailed}
                    onClick={() => simRef.current?.send({ type: 'hash' })}
                >
                    Read fingerprint
                </QuietButton>
                <dl className="flex flex-wrap gap-x-6 gap-y-1 tabular-nums">
                    <Fact name="Map">
                        {world.label}, {world.nodes} by {world.nodes}
                    </Fact>
                    <Fact name="Tick">
                        <span data-testid="tick">{snapshot?.tick ?? 0}</span>
                    </Fact>
                    <Fact name="Fingerprint">
                        <output>{fingerprint || 'Not read yet'}</output>
                    </Fact>
                    <Fact name="Frames per second">
                        <FrameRate />
                    </Fact>
                    <Fact name="Picked node">
                        {picked === -1 ? 'None' : picked}
                    </Fact>
                </dl>
            </section>
        </main>
    );
}

function canDraw(): boolean {
    const context = document.createElement('canvas').getContext('webgl2');
    // Browsers allow only a few at a time.
    context?.getExtension('WEBGL_lose_context')?.loseContext();

    return context !== null;
}

function PictureNotice({
    state,
    onRetry,
}: {
    state: PictureState;
    onRetry: () => void;
}) {
    switch (state.is) {
        case 'opening':
            return (
                <Notice>
                    Opening the valley
                    {state.progress && `, ${state.progress}`}
                </Notice>
            );
        case 'unsupported':
            return (
                <Notice isWarning>
                    This browser cannot draw the valley. Turn on graphics
                    acceleration or try another browser.
                </Notice>
            );
        case 'incomplete':
            return (
                <Notice isWarning>
                    <p>Part of the valley did not load</p>
                    <p className="text-[15px] break-all text-fog">
                        {state.file}
                    </p>
                    <QuietButton className="mt-3" onClick={onRetry}>
                        Try again
                    </QuietButton>
                </Notice>
            );
        case 'lost':
            return (
                <Notice isWarning>
                    The picture was lost. Reload to bring it back.
                </Notice>
            );
        case 'open':
            return null;
    }
}

function Notice({
    isWarning = false,
    children,
}: {
    isWarning?: boolean;
    children: ReactNode;
}) {
    return (
        <div className="absolute inset-0 grid place-items-center p-4">
            <div
                role={isWarning ? 'alert' : 'status'}
                className="flex max-w-lg gap-3 rounded-[6px] border-t border-shallows bg-glaze p-4"
            >
                {isWarning && (
                    <TriangleAlert
                        aria-hidden
                        className="mt-0.5 size-6 shrink-0 text-ember"
                    />
                )}
                <div>{children}</div>
            </div>
        </div>
    );
}

function QuietButton({ className, ...props }: ComponentProps<typeof Button>) {
    return (
        <Button
            className={cn(
                'h-11 min-w-11 rounded-[6px] bg-river text-[15px] text-tallow shadow-none hover:bg-river',
                'focus-visible:ring-0 focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-tallow focus-visible:outline-solid',
                'active:translate-y-0.5 aria-pressed:translate-y-0.5 aria-pressed:bg-fog aria-pressed:text-soot aria-pressed:underline',
                className,
            )}
            {...props}
        />
    );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
    return (
        <div className="flex gap-2">
            <dt className="text-fog">{name}</dt>
            <dd>{children}</dd>
        </div>
    );
}

/** Counts the frames of the whole page, with or without a picture. */
function FrameRate() {
    const [rate, setRate] = useState<number | null>(null);

    useEffect(() => {
        let frames = 0;
        let since = performance.now();
        let request = requestAnimationFrame(function count(now) {
            frames++;

            if (now - since >= 1000) {
                setRate(Math.round((frames * 1000) / (now - since)));
                frames = 0;
                since = now;
            }

            request = requestAnimationFrame(count);
        });

        return () => cancelAnimationFrame(request);
    }, []);

    return rate ?? 'Counting';
}
