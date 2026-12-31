import { Head, usePage } from '@inertiajs/react';
import { ArrowRight, TriangleAlert } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ComponentProps, MouseEvent, ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { joinMatch } from '@/game/net/match';
import type { Match, Seat } from '@/game/net/match';
import type { PickedBy } from '@/game/render/picking';
import type { WorldView } from '@/game/render/world-view';
import { staffing } from '@/game/sim/carriers';
import type { Carrier, WaitingGood } from '@/game/sim/carriers';
import type { Command } from '@/game/sim/engine';
import { GOODS, KINDS, PEOPLE } from '@/game/sim/goods';
import type { Stock } from '@/game/sim/goods';
import { flagOf, headquartersAt } from '@/game/sim/headquarters';
import { neighbour } from '@/game/sim/map';
import type { GameMap } from '@/game/sim/map';
import {
    endOf,
    findRoad,
    flagRefusal,
    roadOwner,
    unflagRefusal,
} from '@/game/sim/roads';
import type { Flags, Network, Roads, RuleRefusal } from '@/game/sim/roads';
import { openSim } from '@/game/worker/client';
import type { Sim } from '@/game/worker/client';
import { TICKS_PER_REPORT } from '@/game/worker/runner';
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

/** The one main action. */
const LIT = 'bg-wick text-soot hover:bg-wick';

/**
 * Words get a row of their own where there is little room, or longer ones would
 * move the picture under the pointer.
 */
const SAYS = 'basis-full lg:basis-auto';

/** What needs even more room there lies over the picture. */
const OVER =
    'absolute right-0 bottom-full max-w-full border-t border-shallows bg-glaze px-4 py-3 lg:static lg:border-0 lg:p-0';

/** Milliseconds in which two clicks on one button count as one. */
const DOUBLE_CLICK = 500;

const WHY_NOT: Record<RuleRefusal, string> = {
    'node is in water': 'A flag cannot stand in water',
    'ground is not firm': 'A flag cannot stand on marsh, snow or lava',
    'timber is in the way': 'A tree is in the way',
    'stone is in the way': 'Stones are in the way',
    'headquarters is in the way': 'A headquarters is in the way',
    'land is not connected': 'Nobody can walk here from your headquarters',
    'flag is already here': 'There is already a flag here',
    'flag is too close': 'Too close to another flag',
    'flag is not here': 'There is no flag here',
    'flag is not yours': 'This flag belongs to another player',
    'flag belongs to a headquarters': 'The flag of your headquarters',
    'flag is in the way': 'A flag is in the way',
    'road is in the way': 'Another road is in the way',
    'road is not here': 'There is no road here',
    'road is not yours': 'This road belongs to another player',
    'road is too short': 'A road needs at least 2 steps',
    'road is too long': 'That is too far away for one road',
    'road is too steep': 'Too steep here',
    'road crosses itself': 'A road cannot cross itself',
    'road leaves the map': 'The map ends here',
};

/** What is different when a road was asked for. */
const WHY_NO_ROAD: Record<RuleRefusal, string> = {
    ...WHY_NOT,
    'node is in water': 'Water is in the way',
    'ground is not firm': 'Marsh, snow or lava is in the way',
    'flag is not here': 'The flag where the road starts is gone',
};

/** What a road says, unless its carrier does all its work alone. */
const ROAD_SAYS = {
    busy: 'Busy',
    helped: 'Busy, a donkey helps',
    waiting: 'Waiting for a carrier',
    unreachable:
        'No carrier can reach this road. Connect it to the headquarters.',
};

/** In the order of the `neighbour` directions. */
const DIRECTIONS = [
    'East',
    'South-east',
    'South-west',
    'West',
    'North-west',
    'North-east',
];

/** A road that the visitor is planning. At first it ends where it starts. */
interface Plan {
    start: number;
    end: number;
}

type PictureState =
    | { is: 'opening'; progress?: string }
    | { is: 'open' }
    | { is: 'unsupported' }
    | { is: 'incomplete'; file: string }
    | { is: 'lost' };

export default function World() {
    const { url, props } = usePage<{ match?: Match }>();
    const { match } = props;
    const asked = new URLSearchParams(url.split('?')[1]);
    const world: Choice =
        !match && asked.get('map') === GROUNDS.name
            ? GROUNDS
            : (SIZES.find((known) =>
                  match
                      ? known.nodes === match.size
                      : known.name === asked.get('size'),
              ) ?? SIZES[0]);

    return (
        <>
            <Head title="The valley" />
            {/* Nothing may carry over to another world. */}
            <Valley
                key={match ? `match ${match.id}` : world.name}
                world={world}
                match={match}
            />
        </>
    );
}

function Valley({ world, match }: { world: Choice; match?: Match }) {
    /** Outside a match, the visitor is the first player. */
    const player = match?.player ?? 0;
    const frameRef = useRef<HTMLDivElement>(null);
    const spotRef = useRef<HTMLDivElement>(null);
    const simRef = useRef<Sim>(null);
    /** Only in a match. */
    const seatRef = useRef<Seat>(null);
    /**
     * Every command so far. Its place in the list is its seq. In a match the
     * server gives the seq, so there are holes.
     */
    const ordered = useRef<{ type: Command['type']; shownAt: number }[]>([]);
    const lastClick = useRef(-Infinity);
    const [map, setMap] = useState<GameMap | null>(null);
    const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
    const [flags, setFlags] = useState<Flags | null>(null);
    const [roads, setRoads] = useState<Roads | null>(null);
    const [stocks, setStocks] = useState<Stock[] | null>(null);
    const [carriers, setCarriers] = useState<Carrier[] | null>(null);
    const [goods, setGoods] = useState<WaitingGood[] | null>(null);
    const [delivered, setDelivered] = useState<Stock[] | null>(null);
    const [plan, setPlan] = useState<Plan | null>(null);
    /** How far the view is turned, in radians. */
    const [turn, setTurn] = useState(0);
    /** Why the last refused command of this player failed, and where. */
    const [refused, setRefused] = useState<{
        node: number;
        why: string;
    } | null>(null);
    const [speed, setSpeed] = useState<Speed>(1);
    const [fingerprint, setFingerprint] = useState('');
    const [hasFailed, setHasFailed] = useState(false);
    /** In a match: the next turn is late, and the last order was not sent. */
    const [isWaiting, setIsWaiting] = useState(false);
    const [isUnsent, setIsUnsent] = useState(false);
    const [picture, setPicture] = useState<WorldView | null>(null);
    const [pictureState, setPictureState] = useState<PictureState>({
        is: 'opening',
    });
    const [attempt, setAttempt] = useState(0);

    const picked = snapshot?.marks[player] ?? -1;
    const network = map && flags && roads ? { map, flags, roads } : null;
    const road =
        network && plan
            ? findRoad(network, player, plan.start, plan.end)
            : null;

    /** A refusal of the command is shown while the node `shownAt` is picked. */
    const order = (
        type: Command['type'],
        node: number,
        {
            steps,
            kind,
            shownAt = node,
        }: { steps?: number[]; kind?: number; shownAt?: number } = {},
    ) => {
        setRefused(null);

        if (seatRef.current) {
            // Nothing happens here until it comes back in a turn.
            seatRef.current.send({ type, node, steps, kind });

            return;
        }

        const seq = ordered.current.push({ type, shownAt }) - 1;
        simRef.current?.send({
            type: 'command',
            command: { player, seq, type, node, steps, kind },
        });
    };

    const endPlan = () => {
        // The button that has the focus goes away, so the row takes it.
        if (spotRef.current?.contains(document.activeElement)) {
            spotRef.current.focus();
        }

        setPlan(null);
    };

    /** Builds the planned road to this end, or shows why it cannot be. */
    const build = (end: number) => {
        if (!network || !plan) {
            return;
        }

        const found = findRoad(network, player, plan.start, end);

        if ('steps' in found) {
            order('road', plan.start, { steps: found.steps, shownAt: end });
            // The next road can go on from there.
            order('mark', end);
            endPlan();
        } else {
            setPlan({ ...plan, end });
        }
    };

    /**
     * A click that is not the second half of a double click. The buttons change
     * under the pointer, so that half would undo the first one. Keys have no
     * detail and always count.
     */
    const isNewClick = ({ detail, timeStamp }: MouseEvent) => {
        const waited = timeStamp - lastClick.current;
        lastClick.current = timeStamp;

        return detail === 0 || waited > DOUBLE_CLICK;
    };

    const onPick = useEffectEvent((node: number, by: PickedBy) => {
        if (!plan) {
            order('mark', node);
        } else if (by === 'touch') {
            // A finger cannot show the way first, so it has its own buttons.
            setPlan({ ...plan, end: node });
        } else {
            build(by === 'key' ? plan.end : node);
        }
    });

    const onHover = useEffectEvent((node: number) => {
        if (plan) {
            setPlan({ ...plan, end: node });
        }
    });

    const onEscape = useEffectEvent(endPlan);

    useEffect(() => {
        const sim = openSim((reply) => {
            switch (reply.type) {
                case 'ready':
                    setMap(reply.map);
                    break;
                case 'snapshot':
                    setSnapshot(reply);

                    if (reply.flags) {
                        setFlags(reply.flags);
                    }

                    if (reply.roads) {
                        setRoads(reply.roads);
                    }

                    if (reply.stocks) {
                        setStocks(reply.stocks);
                    }

                    if (reply.carriers) {
                        setCarriers(reply.carriers);
                    }

                    if (reply.goods) {
                        setGoods(reply.goods);
                    }

                    if (reply.delivered) {
                        setDelivered(reply.delivered);
                    }

                    break;
                case 'event':
                    if (reply.player === player) {
                        const { type, shownAt } = ordered.current[reply.seq];
                        const words = type === 'road' ? WHY_NO_ROAD : WHY_NOT;
                        setRefused({
                            node: shownAt,
                            why: words[reply.reason],
                        });
                    }

                    break;
                case 'hash':
                    setFingerprint(`${reply.hash} at tick ${reply.tick}`);

                    if (reply.tick > 0 && reply.tick % TICKS_PER_REPORT === 0) {
                        seatRef.current?.report(reply.tick, reply.hash);
                    }

                    break;
                case 'failed':
                    sim.stop();
                    seatRef.current?.leave();
                    setHasFailed(true);
                    break;
            }
        });
        simRef.current = sim;
        sim.send({
            type: 'start',
            seed: match?.seed ?? SEED,
            size: world.nodes,
            map: world.name === GROUNDS.name ? GROUNDS.name : undefined,
            inTurns: match !== undefined,
        });

        if (match) {
            seatRef.current = joinMatch(match, {
                onTurns: (turns) => {
                    for (const command of turns.flatMap((t) => t.commands)) {
                        const { type, node, steps } = command;

                        if (command.player === player) {
                            ordered.current[command.seq] = {
                                type,
                                shownAt: steps
                                    ? endOf(match.size, node, steps)
                                    : node,
                            };
                        }
                    }

                    sim.send({ type: 'turns', turns });
                },
                onWaiting: setIsWaiting,
                onSent: (isSent) => setIsUnsent(!isSent),
            });
        }

        return () => {
            sim.stop();
            seatRef.current?.leave();
            seatRef.current = null;
        };
    }, [world, match, player]);

    useEffect(() => {
        const frame = frameRef.current;

        if (!map || !frame || hasFailed) {
            return;
        }

        // A canvas serves one picture only, so each one gets its own.
        const canvas = document.createElement('canvas');
        canvas.className =
            'absolute inset-0 size-full outline-none focus-visible:outline-[3px] focus-visible:-outline-offset-[3px] focus-visible:outline-tallow focus-visible:outline-solid';
        canvas.tabIndex = 0;
        canvas.role = 'application';
        canvas.ariaLabel =
            'The valley. Arrow keys move the view. Enter picks the spot in the middle, or builds the planned road.';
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
                    isSample: world.name === GROUNDS.name,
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
                    onPick,
                    onHover,
                    onTurn: setTurn,
                });

                if (isGone) {
                    opened.dispose();
                } else {
                    if (match) {
                        opened.lookAt(map.starts[player]);
                    }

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
    }, [map, attempt, hasFailed, world, match, player]);

    useEffect(() => {
        if (picture && snapshot) {
            picture.setWind(snapshot.wind);
        }
    }, [picture, snapshot]);

    useEffect(() => {
        picture?.setMark(plan ? plan.end : picked);
    }, [picture, plan, picked]);

    useEffect(() => {
        if (picture && flags) {
            picture.setFlags(flags);
        }
    }, [picture, flags]);

    useEffect(() => {
        if (picture && flags && roads) {
            picture.setRoads(flags, roads);
        }
    }, [picture, flags, roads]);

    const tick = snapshot?.tick ?? 0;

    useEffect(() => {
        if (picture && carriers && goods && flags && roads) {
            picture.setTraffic({ tick, carriers, goods, flags, roads });
        }
    }, [picture, tick, carriers, goods, flags, roads]);

    useEffect(() => {
        if (!plan || !road || plan.start === plan.end) {
            picture?.setPreview(null);
        } else {
            picture?.setPreview(
                'steps' in road ? { ...road, start: plan.start } : road,
            );
        }
    }, [picture, plan, road]);

    const isPlanning = plan !== null;

    useEffect(() => {
        if (!isPlanning) {
            return;
        }

        const listen = ({ key }: KeyboardEvent) => {
            if (key === 'Escape') {
                onEscape();
            }
        };
        window.addEventListener('keydown', listen);

        return () => window.removeEventListener('keydown', listen);
    }, [isPlanning]);

    const changeSpeed = (next: Speed) => {
        simRef.current?.send({ type: 'speed', speed: next });
        setSpeed(next);
    };

    const tryAgain = () => {
        setPictureState({ is: 'opening' });
        setAttempt(attempt + 1);
    };

    const isOpen = pictureState.is === 'open' && !hasFailed;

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
                {!hasFailed && (isWaiting || isUnsent) && (
                    <MatchNotice isUnsent={isUnsent} />
                )}
            </div>
            <section
                aria-label="Test controls"
                className="relative flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-shallows bg-glaze px-4 py-3 text-[15px]"
            >
                {/* Always one full row, and two on a small screen, or the picture
                    would change its size at every click. */}
                <div
                    ref={spotRef}
                    role="group"
                    aria-label={plan ? 'New road' : 'Picked spot'}
                    tabIndex={-1}
                    className="flex min-h-20 basis-full flex-wrap items-center gap-3 outline-none lg:min-h-11"
                >
                    {network && isOpen && !plan && (
                        <SpotActions
                            network={network}
                            player={player}
                            carriers={carriers ?? []}
                            node={picked}
                            refused={
                                refused?.node === picked ? refused.why : null
                            }
                            isNewClick={isNewClick}
                            onOrder={(type) => order(type, picked)}
                            onPlan={() =>
                                setPlan({ start: picked, end: picked })
                            }
                        />
                    )}
                    {network && isOpen && !plan && stocks && (
                        <SendGoods
                            network={network}
                            player={player}
                            node={picked}
                            stock={stocks[player]}
                            onSend={(kind) => order('send', picked, { kind })}
                        />
                    )}
                    {network && isOpen && plan && road && (
                        <RoadActions
                            says={
                                plan.start === plan.end
                                    ? 'Choose where the road ends'
                                    : 'steps' in road
                                      ? `Road of ${road.steps.length} steps`
                                      : WHY_NO_ROAD[road.reason]
                            }
                            canBuild={'steps' in road}
                            turn={turn}
                            isNewClick={isNewClick}
                            onMove={(direction) => {
                                const end = neighbour(
                                    network.map.size,
                                    plan.end,
                                    direction,
                                );
                                setPlan({
                                    ...plan,
                                    end: end === -1 ? plan.end : end,
                                });
                            }}
                            onBuild={() => build(plan.end)}
                            onCancel={endPlan}
                        />
                    )}
                </div>
                {!match && (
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
                )}
                <QuietButton
                    disabled={hasFailed}
                    onClick={() => simRef.current?.send({ type: 'hash' })}
                >
                    Read fingerprint
                </QuietButton>
                {stocks && !hasFailed && <StockTable stock={stocks[player]} />}
                <dl className="flex flex-wrap gap-x-6 gap-y-1 tabular-nums">
                    <Fact name="Map">
                        {world.label}, {world.nodes} by {world.nodes}
                    </Fact>
                    <Fact name="Tick">
                        <span data-testid="tick">{tick}</span>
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
                    <Fact name="Delivered">
                        {delivered?.[player].reduce((a, b) => a + b) ?? 0}
                    </Fact>
                </dl>
                {flags && isOpen && !plan && (
                    <OwnFlags
                        flags={flags}
                        player={player}
                        onReach={(node) => {
                            order('mark', node);
                            picture?.lookAt(node);
                        }}
                        onPlan={(node) => setPlan({ start: node, end: node })}
                    />
                )}
            </section>
        </main>
    );
}

/** What can be done at the picked node, or why nothing can. */
function SpotActions({
    network,
    player,
    carriers,
    node,
    refused,
    isNewClick,
    onOrder,
    onPlan,
}: {
    network: Network;
    player: number;
    carriers: Carrier[];
    node: number;
    refused: string | null;
    isNewClick: (event: MouseEvent) => boolean;
    onOrder: (type: 'flag' | 'unflag' | 'unroad') => void;
    onPlan: () => void;
}) {
    if (node === -1) {
        return <p role="status">Pick a spot to place a flag</p>;
    }

    const owner = headquartersAt(network.map, node);

    if (owner !== -1) {
        return (
            <p role="status">
                {owner === player
                    ? 'Your headquarters'
                    : 'The headquarters of another player'}
            </p>
        );
    }

    const hasFlag = network.flags[node] !== -1;
    const reason = hasFlag
        ? unflagRefusal(network, player, node)
        : flagRefusal(network, player, node);
    const isRoad = roadOwner(network, node) === player;
    const staff = isRoad ? staffing(network, carriers, node) : 'staffed';
    const says = staff === 'staffed' ? null : ROAD_SAYS[staff];

    return (
        <>
            {!reason && (
                <QuietButton
                    className={hasFlag ? '' : LIT}
                    onClick={(event) => {
                        if (isNewClick(event)) {
                            onOrder(hasFlag ? 'unflag' : 'flag');
                        }
                    }}
                >
                    {hasFlag ? 'Remove flag' : 'Place flag'}
                </QuietButton>
            )}
            {network.flags[node] === player && (
                <QuietButton
                    className={LIT}
                    onClick={(event) => {
                        if (isNewClick(event)) {
                            onPlan();
                        }
                    }}
                >
                    Build road
                </QuietButton>
            )}
            {isRoad && (
                <QuietButton
                    onClick={(event) => {
                        if (isNewClick(event)) {
                            onOrder('unroad');
                        }
                    }}
                >
                    Remove road
                </QuietButton>
            )}
            {/* Over the picture, clicks go through the words to the land. */}
            <p
                role="status"
                className={
                    !refused && says ? cn(OVER, 'pointer-events-none') : SAYS
                }
            >
                {refused ?? says ?? (reason && WHY_NOT[reason])}
            </p>
        </>
    );
}

/** At an own flag: orders goods for it from the headquarters. */
function SendGoods({
    network: { map, flags },
    player,
    node,
    stock,
    onSend,
}: {
    network: Network;
    player: number;
    node: number;
    stock: Stock;
    onSend: (kind: number) => void;
}) {
    const [kind, setKind] = useState(KINDS.indexOf('boards'));

    if (
        flags[node] !== player ||
        node === flagOf(map.size, map.starts[player])
    ) {
        return null;
    }

    return (
        <div
            role="group"
            aria-label="Send goods"
            // Narrow where it lies over the picture, to leave land to click on.
            className={cn(OVER, 'flex items-center gap-2 p-2 lg:gap-3')}
        >
            <select
                aria-label="Goods to send"
                value={kind}
                onChange={({ target }) => setKind(Number(target.value))}
                className="h-11 w-30 rounded-[6px] bg-river px-2 text-tallow focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-tallow focus-visible:outline-solid lg:w-auto lg:px-3"
            >
                {Object.keys(GOODS).map(
                    (name, i) =>
                        // What is chosen stays, also when the last one leaves.
                        (stock[i] > 0 || i === kind) && (
                            <option key={name} value={i}>
                                {name} ({stock[i]})
                            </option>
                        ),
                )}
            </select>
            <QuietButton onClick={() => onSend(kind)}>Send here</QuietButton>
        </div>
    );
}

/** Moves the end of a planned road, and builds it or gives it up. */
function RoadActions({
    says,
    canBuild,
    turn,
    isNewClick,
    onMove,
    onBuild,
    onCancel,
}: {
    says: string;
    canBuild: boolean;
    turn: number;
    isNewClick: (event: MouseEvent) => boolean;
    onMove: (direction: number) => void;
    onBuild: () => void;
    onCancel: () => void;
}) {
    return (
        <>
            <div
                role="group"
                aria-label="Move the end of the road"
                className="flex gap-1"
            >
                {DIRECTIONS.map((name, i) => (
                    <QuietButton
                        key={name}
                        aria-label={name}
                        title={name}
                        // The keyboard goes on where the road does.
                        autoFocus={i === 0}
                        onClick={() => onMove(i + 1)}
                    >
                        <ArrowRight
                            aria-hidden
                            className="size-6"
                            // It points where the end will go on the screen.
                            style={{
                                rotate: `${(i * Math.PI) / 3 + turn}rad`,
                            }}
                        />
                    </QuietButton>
                ))}
            </div>
            <QuietButton
                className={LIT}
                disabled={!canBuild}
                onClick={(event) => {
                    if (isNewClick(event)) {
                        onBuild();
                    }
                }}
            >
                Build
            </QuietButton>
            <QuietButton
                onClick={(event) => {
                    if (isNewClick(event)) {
                        onCancel();
                    }
                }}
            >
                Cancel
            </QuietButton>
            <p role="status" className={SAYS}>
                {says}
            </p>
        </>
    );
}

/** What the own headquarters holds. It lies over the picture, so nothing moves. */
function StockTable({ stock }: { stock: Stock }) {
    const [isShown, setIsShown] = useState(false);

    return (
        <>
            <QuietButton
                aria-expanded={isShown}
                onClick={() => setIsShown(!isShown)}
            >
                Stock
            </QuietButton>
            {isShown && (
                <div
                    role="region"
                    aria-label="Stock of your headquarters"
                    // It may scroll, and the keyboard must be able to do that.
                    tabIndex={0}
                    // 100% is the strip, so the rest of the window is the picture.
                    className="absolute right-0 bottom-full left-0 max-h-[min(40dvh,calc(100dvh-100%))] overflow-y-auto border-t border-shallows bg-glaze px-4 py-3 focus-visible:outline-[3px] focus-visible:-outline-offset-[3px] focus-visible:outline-tallow focus-visible:outline-solid lg:right-auto lg:w-3xl"
                >
                    {[
                        { title: 'Goods', kinds: Object.keys(GOODS) },
                        { title: 'People', kinds: Object.keys(PEOPLE) },
                    ].map(({ title, kinds }) => (
                        <section key={title} className="mb-3 last:mb-0">
                            <h2 className="mb-1 font-semibold">{title}</h2>
                            <dl className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-6 gap-y-1 tabular-nums">
                                {kinds.map((kind) => {
                                    const count =
                                        stock[
                                            KINDS.findIndex((k) => k === kind)
                                        ];

                                    return (
                                        count > 0 && (
                                            <div
                                                key={kind}
                                                className="flex justify-between gap-2"
                                            >
                                                <dt className="text-fog first-letter:uppercase">
                                                    {kind}
                                                </dt>
                                                <dd>{count}</dd>
                                            </div>
                                        )
                                    );
                                })}
                            </dl>
                        </section>
                    ))}
                </div>
            )}
        </>
    );
}

/**
 * Lets the keyboard go from flag to flag. Each button is seen only while it has
 * the focus, and lies over the picture, so nothing moves.
 */
function OwnFlags({
    flags,
    player,
    onReach,
    onPlan,
}: {
    flags: Flags;
    player: number;
    onReach: (node: number) => void;
    onPlan: (node: number) => void;
}) {
    const nodes = [...flags.keys()].filter((node) => flags[node] === player);

    return nodes.map((node, i) => (
        <QuietButton
            key={node}
            className={cn(
                'sr-only focus:not-sr-only focus:absolute focus:right-4 focus:bottom-full focus:mb-20 focus:h-11 focus:px-4 lg:focus:mb-4',
                LIT,
            )}
            onFocus={() => onReach(node)}
            onClick={() => onPlan(node)}
        >
            Build a road from flag {i + 1} of {nodes.length}
        </QuietButton>
    ));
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

/** At the top of the picture, so the valley can be seen and clicked. */
function MatchNotice({ isUnsent }: { isUnsent: boolean }) {
    return (
        <p
            role={isUnsent ? 'alert' : 'status'}
            className="pointer-events-none absolute inset-x-4 top-4 mx-auto w-fit rounded-[6px] border-t border-shallows bg-glaze px-4 py-3"
        >
            {isUnsent
                ? 'That could not be sent. Try again.'
                : 'Waiting for the other players'}
        </p>
    );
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
